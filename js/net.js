// 多人連線的底層：房間、傳輸、驗證、自由配對、位置格式。不懂遊戲規則，也不碰存檔；遊戲怎麼接在 session.js。
// 移植自 Ice cream game 的 net.js，自由配對的槽位做法移植自 Sheep year game 的 match.js。前綴和儲存鍵名都是這個遊戲自己的，不會互通。
// PeerJS 只在真的要連線時才下載。
import { NET, MATCH, ROOM_KEYS as KEYS } from './config.js';
export { NET, MATCH };
export class NetError extends Error { constructor(code, msg) { super(msg || WHY[code] || code); this.code = code; } }
/** 給玩家看的說明；key 是 NetError.code 或 end 事件的原因 */
export const WHY = {
  full: '這間廚房已經滿了（最多 6 人）', version: '遊戲版本不同，請兩邊都重新整理網頁', nobody: '找不到這個房號，請確認號碼，或請房主重新開房', unreachable: '找到房間，但兩邊的網路連不起來。請連同一個 Wi-Fi，或都改用另一種網路再試',
  signal: '連不上媒合服務，請稍後再試', lib: '連線程式下載失敗，請確認網路', unsupported: '這個瀏覽器不支援連線功能', code: '房號是 6 位數字', timeout: '房主離開太久，房間結束了', 'host-left': '房主關店了', kicked: '你已離開這個房間', left: '已離開房間', busy: '現在加入的人太多，請再試一次', wait: '房主還沒開始', host: '只有房主可以這樣做',
};
const now = () => Date.now(), noop = () => { }; export const wait = ms => new Promise(r => setTimeout(r, ms));
export const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
/** 0～999999 平均分布 */
export const newCode = () => { const a = new Uint32Array(1); do crypto.getRandomValues(a); while (a[0] >= 4294000000); return String(a[0] % 1e6).padStart(6, '0'); };
export const okCode = s => typeof s === 'string' && /^\d{6}$/.test(s);
/** 從網址取房號；沒有或格式不對回傳 null */
export const codeFrom = (search = location.search) => { const c = new URLSearchParams(search).get('room'); return okCode(c) ? c : null; };
/** 給 QR Code 用的網址：目前頁面，只留房號 */
export const linkFor = (code, href = location.href) => { const u = new URL(href); u.search = '?room=' + code; u.hash = ''; return u.href; };

/* ================= 驗證：訪客送來的一律不可信 ================= */
/** 規則：['int',最小,最大]、['num',最小,最大]、['bool']、['one',...值]、['str',最長]、['list',規則,最多幾個]、['opt',規則]、或 {欄位:規則}。
 *  合格回傳只含已知欄位的新物件，不合格回傳 undefined */
export function check(r, v) {
  if (!Array.isArray(r)) { if (v === null || typeof v !== 'object' || Array.isArray(v)) return undefined; const o = {}; for (const k in r) { const has = Object.prototype.hasOwnProperty.call(v, k); if (!has && r[k][0] === 'opt') continue; const x = has ? check(r[k], v[k]) : undefined; if (x === undefined) return undefined; o[k] = x; } return o; }
  const [t, a, b] = r;
  if (t === 'int') return Number.isInteger(v) && v >= a && v <= b ? v : undefined; if (t === 'num') return typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b ? v : undefined;
  if (t === 'bool') return typeof v === 'boolean' ? v : undefined; if (t === 'one') return r.indexOf(v, 1) > 0 ? v : undefined; if (t === 'str') return typeof v === 'string' && v.length <= a ? v : undefined; if (t === 'opt') return check(a, v);
  if (t === 'list') { if (!Array.isArray(v) || v.length > b) return undefined; const o = []; for (const e of v) { const x = check(a, e); if (x === undefined) return undefined; o.push(x); } return o; }
  return undefined;
}
/** 每秒限量：rate 是平均、burst 是一次最多 */
class Bucket { constructor(rate, burst) { this.r = rate; this.b = this.n = burst; this.t = now(); } take() { const t = now(); this.n = Math.min(this.b, this.n + Math.max(0, t - this.t) / 1000 * this.r); this.t = t; if (this.n < 1) return false; this.n--; return true; } }
export const parse = (s, max) => { if (typeof s !== 'string' || s.length > max) return null; try { const o = JSON.parse(s); return o && typeof o === 'object' && !Array.isArray(o) && typeof o.k === 'string' ? o : null; } catch { return null; } };
const session = () => { try { return globalThis.sessionStorage || null; } catch { return null; } };
const isId = v => Number.isInteger(v) && v >= 1 && v <= NET.max, isRoster = l => Array.isArray(l) && l.length <= NET.max && l.every(p => Array.isArray(p) && isId(p[0]));

/* ================= 房間 ================= */
class Room {
  constructor(role, o) {
    Object.assign(this, { role, cfg: { ...NET, ...o.cfg, guest: { ...NET.guest, ...(o.cfg && o.cfg.guest) } }, ver: String(o.version ?? 'dev').slice(0, 32), pub: !!o.pub, tr: o.transport, rules: o.rules || {}, store: o.store === undefined ? session() : o.store, input: o.input || null, ev: {}, on1: new Map(), state: 'joining', code: null, id: role === 'host' ? 1 : 0, players: new Map(), handler: null, last: now(), stats: { in: 0, out: 0, bytesIn: 0, bytesOut: 0, bad: 0, dials: 0 } });
    this.timer = setInterval(() => this.beat(), this.cfg.tick);
  }
  /** 事件：join/leave/away/back(玩家)、pause({left})、resume、end(原因)、msg(類型,資料,誰)、cast(資料,誰)、signal(媒合服務是否連著) */
  on(t, f) { (this.ev[t] ||= []).push(f); return this; }
  emit(t, ...a) { for (const f of this.ev[t] || []) try { f(...a); } catch (e) { console.error(e); } }
  get isHost() { return this.role === 'host'; }
  get others() { return [...this.players.values()].filter(p => p.id !== this.id); }
  put(l, o) { if (!l) return; const s = JSON.stringify(o), P = this.cfg.part; if (s.length <= P + 200) this.raw(l, s); else { const id = this.pid = (this.pid || 0) + 1, n = Math.ceil(s.length / P); for (let i = 0; i < n; i++) this.raw(l, JSON.stringify({ k: '#', id, i, n, s: s.slice(i * P, i * P + P) })); } }
  raw(l, d, fast) { this.stats.out++; this.stats.bytesOut += d.length ?? d.byteLength; try { l.send(d, fast); } catch { } }
  got(d) { this.stats.in++; this.stats.bytesIn += d.length ?? d.byteLength ?? 0; }
  save(k, v) { try { v ? this.store && this.store.setItem(k, JSON.stringify(v)) : this.store && this.store.removeItem(k); } catch { } }
  read(k) { try { return this.store && JSON.parse(this.store.getItem(k)); } catch { return null; } }
  /** 頁面切到背景／回來；瀏覽器裡自動接好 */
  watch() { if (typeof document === 'undefined') return; const f = () => document.hidden ? this.hide() : this.show(), h = () => this.hide(), s = () => { if (!document.hidden) this.show(); }; document.addEventListener('visibilitychange', f); addEventListener('pagehide', h); addEventListener('pageshow', s); this.unwatch = () => { document.removeEventListener('visibilitychange', f); removeEventListener('pagehide', h); removeEventListener('pageshow', s); }; }
  hide() { } show() { }
  stop(why) { if (this.state === 'closed') return false; this.state = 'closed'; clearInterval(this.timer); this.unwatch && this.unwatch(); this.emit('end', why); return true; }
}

class Host extends Room {
  constructor(o) { super('host', o); this.o = o; this.seats = new Map(); this.fresh = new Set(); this.alias = null; this.slot = null; this.olds = []; this.tendAt = 0; this.players.set(1, { id: 1, on: true, rtt: 0 }); }
  async open(resume) {
    const C = this.cfg, old = resume && this.read(KEYS.room), good = old && okCode(old.code) && now() - old.at < C.grace && Array.isArray(old.seats); this.sid = good ? old.sid : hex(8); this.token = good ? old.token : hex(16); this.resumed = !!good; if (good && old.pub) this.pub = true;
    await this.claim(good ? old.code : null); // 撞號就換一個
    if (this.state === 'closed') { this.end.close(); throw new NetError('left'); }
    if (good) for (const s of old.seats.slice(0, C.max - 1)) if (isId(s.id) && s.id > 1) { this.seats.set(s.id, this.seat(s.id, s.token, s.n, old.at)); this.players.set(s.id, { id: s.id, on: false, rtt: 0 }); }
    this.hook(); this.state = 'open'; this.last = now(); this.keep(); this.watch(); return this;
  }
  /** 登記一個房號 */
  async claim(first) { for (let i = 0; ; i++) { this.code = first && !i ? first : newCode(); try { this.end = await this.tr.host(this.cfg.prefix + this.code, this.token); return; } catch (e) { if (e.code !== 'taken' || i > 5) { clearInterval(this.timer); throw e; } } } }
  hook() { this.end.onlink = l => this.meet(l); this.end.onsignal = v => this.emit('signal', v); }
  /** 單人改成開放連線：換成真的傳輸並登記房號，遊戲照常進行 */
  async publish({ transport, store, grace = NET.grace }) { const old = [this.tr, this.end, this.code], timer = this.timer; this.tr = transport; try { await this.claim(null); } catch (e) { [this.tr, this.end, this.code] = old; if (this.state !== 'closed') { clearInterval(timer); this.timer = setInterval(() => this.beat(), this.cfg.tick); } throw e; } if (this.state === 'closed') { this.end.close(); throw new NetError('left'); } this.store = store === undefined ? session() : store; this.cfg.grace = grace; this.hook(); this.keep(); return this; }
  /* ----- 自由配對的公開槽位：沒滿就掛著，滿了讓出來 ----- */
  get open_() { return this.state === 'open' && this.seats.size < this.cfg.max - 1 ? this.cfg.max - 1 - this.seats.size : 0; }
  info() { return { k: 'mi', sid: this.sid, open: this.open_, n: [...this.players.values()].filter(p => p.on).length }; }
  /** 接手一個已經占到的槽位 */
  enlist(slot, end) { this.slot = slot; this.alias = end; end.onlink = l => this.meet(l); }
  /** 讓出槽位；經由它連進來的人不能斷 */
  unlist() { const a = this.alias; this.alias = null; this.slot = null; if (a) { a.release(); this.olds.push(a); } }
  async tend() {
    if (this.tending) return; this.tending = true; try { if (!this.open_) { if (this.alias && this.state === 'open') this.unlist(); return; } if (this.alias) return;
      for (let i = 0; i < MATCH.slots; i++) { let e; try { e = await this.tr.host(slotId(this.ver, i, this.o), hex(16)); } catch (x) { if (x.code === 'taken') continue; break; } if (this.state === 'closed' || !this.open_) { e.close(); return; } this.enlist(i, e); return; }
    } finally { this.tending = false; this.tendAt = now() + (this.alias ? 1000 : MATCH.tend[0] + Math.random() * (MATCH.tend[1] - MATCH.tend[0])); }
  }
  seat(id, token, n = 0, lostAt = 0) { const G = this.cfg.guest; return { id, token, n, link: null, on: false, heard: now(), lostAt, done: [], strikes: 0, flood: 0, msgs: new Bucket(G.rate, G.burst), casts: new Bucket(G.castRate, G.castBurst) }; }
  keep() { this.save(KEYS.room, { code: this.code, token: this.token, sid: this.sid, pub: this.pub, at: now(), seats: [...this.seats.values()].map(s => ({ id: s.id, token: s.token, n: s.n })) }); }
  roster() { return [...this.players.values()].map(p => [p.id, p.on ? 1 : 0]); }
  tell(e, id) { for (const s of this.seats.values()) if (s.on && s.id !== id) this.put(s.link, { k: 'pl', e, id, ps: this.roster() }); this.keep(); }
  /** 新的連線：先看第一則訊息，合格才給位置 */
  meet(l) {
    if (this.fresh.size >= this.cfg.pending || this.state === 'closed') { l.close(); return; } this.fresh.add(l); const t = setTimeout(() => { this.fresh.delete(l); l.close(); }, this.cfg.hello), off = () => { clearTimeout(t); this.fresh.delete(l); };
    l.onclose = off; l.onmessage = d => {
      off(); l.onmessage = noop; this.got(d); const m = parse(d, 512), no = why => { this.put(l, { k: 'no', why, ver: this.ver }); setTimeout(() => l.close(), 400); };
      if (m && m.k === 'mq') { this.put(l, this.info()); setTimeout(() => l.close(), 400); return; } // 只是來問還有沒有空位
      if (!m || m.k !== 'hi' || typeof m.t !== 'string' || !/^[0-9a-f]{32}$/.test(m.t)) { this.stats.bad++; l.close(); return; } if (m.p !== this.cfg.proto || m.v !== this.ver) return no('version');
      let s = [...this.seats.values()].find(q => q.token === m.t), back = !!s; if (!s) { let id = 2; while (this.seats.has(id)) id++; if (id > this.cfg.max) return no('full'); s = this.seat(id, m.t); this.seats.set(id, s); }
      const o = s.link; s.link = l; if (o) { o.onmessage = o.onclose = noop; o.close(); } // 同一個人換了新連線：舊的作廢，舊連線上還沒處理的訊息不再理會
      s.on = true; s.heard = now(); s.strikes = s.flood = 0; l.onmessage = d => this.take(s, l, d); l.onclose = () => { if (s.link === l) this.lose(s); };
      const p = { id: s.id, on: true, rtt: 0 }; this.players.set(s.id, p); this.put(l, { k: 'ok', id: s.id, sid: this.sid, code: this.code, pub: this.pub, n: s.n, ps: this.roster(), hold: this.state === 'paused' ? Math.max(1, this.heldAt + this.cfg.grace - now()) : 0, back }); this.tell(back ? 'back' : 'join', s.id); this.emit(back ? 'back' : 'join', p);
    };
  }
  /** 訪客的一則訊息 */
  take(s, l, d) {
    if (s.link !== l || this.state === 'closed') return; s.heard = now(); this.got(d); const G = this.cfg.guest, bin = typeof d !== 'string';
    if (!(bin ? s.casts : s.msgs).take()) { if (++s.flood > G.flood) this.kick(s.id, 'flood'); return; }
    if (bin) { if (!(d instanceof ArrayBuffer) || d.byteLength > G.cast) return this.bad(s.id); const v = this.input ? this.input(d) : d; if (v == null) return this.bad(s.id); this.emit('cast', v, s.id); return; }
    const m = parse(d, G.msg); if (!m) return this.bad(s.id);
    if (m.k === 'p') { if (typeof m.t === 'number') this.put(l, { k: 'q', t: m.t }); else this.bad(s.id); } else if (m.k === 'q') { if (typeof m.t === 'number' && Number.isFinite(m.t)) { const p = this.players.get(s.id); p.rtt = Math.max(0, Math.min(9999, now() - m.t)); } else this.bad(s.id); }
    else if (m.k === 'bye') this.free(s, 'left');
    else if (m.k === 'm' || m.k === 'a') {
      const R = typeof m.t === 'string' && Object.prototype.hasOwnProperty.call(this.rules, m.t) ? this.rules[m.t] : null, v = R ? check(R, m.d) : undefined, ask = m.k === 'a'; if (ask && !(Number.isInteger(m.n) && m.n > 0 && m.n < 1e9)) return this.bad(s.id);
      if (v === undefined) { this.bad(s.id); if (ask && m.n > s.n) { s.n = m.n; this.put(l, { k: 'r', n: m.n, d: { no: 'bad' } }); } return; }
      if (!ask) { this.emit('msg', m.t, v, s.id); return; }
      if (m.n <= s.n) { const e = s.done.find(e => e[0] === m.n); this.put(l, { k: 'r', n: m.n, d: e ? e[1] : { no: 'old' } }); return; } // 重送的：回上次的結果，不再做一次
      s.n = m.n; const r = this.run(m.t, v, s.id); s.done.push([m.n, r]); if (s.done.length > 32) s.done.shift(); this.put(l, { k: 'r', n: m.n, d: r });
    } else this.bad(s.id);
  }
  run(t, d, from) { if (this.state === 'paused') return { no: 'pause' }; try { return (this.handler && this.handler(t, d, from)) || { ok: 1 }; } catch (e) { console.error(e); return { no: 'error' }; } }
  bad(id) { this.stats.bad++; const s = this.seats.get(id); if (s && ++s.strikes > this.cfg.guest.strikes) this.kick(id, 'bad'); }
  lose(s) { if (!s.on) return; s.on = false; s.lostAt = now(); const l = s.link; s.link = null; if (l) { l.onmessage = l.onclose = noop; l.close(); } const p = this.players.get(s.id); p.on = false; this.tell('away', s.id); this.emit('away', p); }
  free(s, why) { const l = s.link; s.link = null; s.on = false; if (l) { l.onmessage = l.onclose = noop; setTimeout(() => l.close(), 400); } this.seats.delete(s.id); const p = this.players.get(s.id); this.players.delete(s.id); this.tell('leave', s.id); this.emit('leave', p, why); }
  /** 請某人離開 */
  kick(id, why = 'kicked') { const s = this.seats.get(id); if (!s) return; this.put(s.link, { k: 'bye', why: 'kicked' }); this.free(s, why); }
  beat() {
    if (this.state === 'closed' || this.state === 'joining') return; const t = now(), slept = t - this.last, C = this.cfg; this.last = t; if (slept > 2000) { if (slept > C.grace) return this.leave('timeout'); for (const s of this.seats.values()) if (s.on) s.heard = t; else s.lostAt += slept; this.end.wake(); } // 手機凍結過：不能怪訪客沒消息
    if (this.state === 'paused' && t - this.heldAt > C.grace) return this.leave('timeout'); const ping = t - (this.pinged || 0) >= C.ping; if (ping) this.pinged = t; if (t - (this.kept || 0) > 5000) { this.kept = t; this.keep(); }
    for (const s of [...this.seats.values()]) if (s.on) { if (t - s.heard > C.quiet) this.lose(s); else if (ping) this.put(s.link, { k: 'p', t }); } else if (t - s.lostAt > C.grace) this.free(s, 'timeout');
    if (this.pub && t > this.tendAt) this.tend();
  }
  hide() { if (this.state !== 'open') return; this.state = 'paused'; this.heldAt = now(); this.keep(); for (const s of this.seats.values()) if (s.on) this.put(s.link, { k: 'hold', left: this.cfg.grace }); this.emit('pause', { left: this.cfg.grace }); }
  show() { if (this.state !== 'paused') return; if (now() - this.heldAt > this.cfg.grace) return this.leave('timeout'); if (now() - this.heldAt > 2000) this.end.wake(); this.state = 'open'; this.last = now(); for (const s of this.seats.values()) if (s.on) { s.heard = now(); this.put(s.link, { k: 'go' }); } this.emit('resume'); }
  /** 可靠：給全部或某一位（to） */
  send(t, d, to) { for (const s of this.seats.values()) if (s.on && (to == null || s.id === to)) this.put(s.link, { k: 'm', t, d }); }
  /** 不可靠：位置快照。塞車的人這一份就跳過 */
  cast(buf, to) { for (const s of this.seats.values()) if (s.on && (to == null || s.id === to) && s.link.buffered() < 16384) this.raw(s.link, buf, true); }
  ask(t, d) { return Promise.resolve(this.run(t, d, 1)); }
  leave(why = 'left') { if (this.state === 'closed') return; for (const s of this.seats.values()) if (s.on) this.put(s.link, { k: 'bye', why: why === 'timeout' ? 'timeout' : 'host-left' }); const l = [this.end, this.alias, ...this.olds]; this.alias = null; setTimeout(() => { for (const e of l) e && e.close(); }, 400); this.save(KEYS.room, null); this.stop(why); }
}

class Guest extends Room {
  constructor(code, o) { super('guest', o); this.code = code; this.addr = o.addr || null; const s = this.read(KEYS.seat); this.token = s && s.code === code && /^[0-9a-f]{32}$/.test(s.token) ? s.token : hex(16); if (code) this.save(KEYS.seat, { code, token: this.token }); this.want = new Map(); this.n = 0; this.link = null; this.parts = null; }
  async open() { try { await this.dial(); } catch (e) { clearInterval(this.timer); throw e; } this.watch(); return this; }
  /** 連一次並報到。失敗丟 NetError */
  async dial(ms = this.cfg.dial) {
    this.stats.dials++; const l = await this.tr.connect(this.addr || this.cfg.prefix + this.code, ms); if (this.state === 'closed') { l.close(); throw new NetError('left'); }
    const m = await new Promise((r, j) => { const t = setTimeout(() => { l.close(); j(new NetError('unreachable')); }, this.cfg.hello); l.onclose = () => { clearTimeout(t); j(new NetError('unreachable')); }; l.onmessage = d => { const m = parse(d, this.cfg.big); if (!m || (m.k !== 'ok' && m.k !== 'no')) return; clearTimeout(t); l.onmessage = noop; r(m); }; this.put(l, { k: 'hi', p: this.cfg.proto, v: this.ver, t: this.token }); });
    if (m.k === 'no') { l.onclose = noop; l.close(); throw new NetError(['full', 'version', 'busy'].includes(m.why) ? m.why : 'unreachable'); } if (!isId(m.id) || m.id < 2 || typeof m.sid !== 'string' || !okCode(m.code) || !Number.isInteger(m.n) || !isRoster(m.ps) || (this.sid && this.sid !== m.sid)) { l.onclose = noop; l.close(); throw new NetError('nobody'); } // sid 不同＝別人撿走了這個房號
    const o = this.link; if (o) { o.onmessage = o.onclose = noop; o.close(); } this.link = l; this.sid = m.sid; this.id = m.id; this.pub = m.pub === true; this.addr = null; if (this.code !== m.code) { this.code = m.code; this.save(KEYS.seat, { code: m.code, token: this.token }); } /* 從槽位進來的，之後重連改用房號 */ this.heard = this.last = now(); this.parts = null; l.onmessage = d => { if (this.link === l) this.take(d); }; l.onclose = () => { if (this.link === l) { this.link = null; this.pause(); } };
    this.seated(m.ps); this.n = Math.max(this.n, m.n); for (const [n, a] of [...this.want]) if (m.back) this.put(l, a.m); else { this.want.delete(n); a.r({ no: 'lost' }); } // 位置還在：沒收到結果的動作依序補送；位置沒了：全部作廢
    if (m.hold > 0) { this.quietPause = false; if (this.state === 'paused') this.until = now() + Math.min(this.cfg.grace, m.hold); else this.pause(m.hold); } else if (this.state === 'paused') { this.state = 'open'; this.emit('resume', { fresh: !m.back }); } else this.state = 'open';
  }
  seated(ps) { const N = new Map(); for (const [id, on] of ps) N.set(id, { id, on: !!on, rtt: 0 }); this.players = N; }
  take(d) {
    this.heard = now(); this.got(d); if (typeof d !== 'string') { if (d instanceof ArrayBuffer) this.emit('cast', d, 1); return; } let m = parse(d, this.cfg.part * 8); if (!m) return;
    if (m.k === '#') { const N = Math.ceil(this.cfg.big / this.cfg.part); if (!Number.isInteger(m.n) || m.n < 1 || m.n > N || typeof m.s !== 'string') return; if (m.i === 0) this.parts = { id: m.id, n: m.n, l: [] }; const q = this.parts; if (!q || q.id !== m.id || q.l.length !== m.i) { this.parts = null; return; } q.l.push(m.s); if (q.l.length < q.n) return; this.parts = null; m = parse(q.l.join(''), this.cfg.big * 2); if (!m) return; }
    if (m.k === 'p') { this.put(this.link, { k: 'q', t: m.t }); if (this.quietPause && this.state === 'paused') { this.quietPause = false; this.state = 'open'; this.emit('resume', {}); } } else if (m.k === 'q') { this.rtt = Math.max(0, now() - m.t); } else if (m.k === 'm') { if (typeof m.t === 'string') this.emit('msg', m.t, m.d, 1); } else if (m.k === 'r') { const a = this.want.get(m.n); if (a) { this.want.delete(m.n); a.r(m.d && typeof m.d === 'object' ? m.d : { no: 'bad' }); } }
    else if (m.k === 'pl') { if (!isRoster(m.ps)) return; const old = this.players; this.seated(m.ps); if (['join', 'leave', 'away', 'back'].includes(m.e)) this.emit(m.e, this.players.get(m.id) || old.get(m.id) || { id: m.id, on: false }); } else if (m.k === 'hold') this.pause(m.left); else if (m.k === 'go') { this.quietPause = false; if (this.state === 'paused') { this.state = 'open'; this.emit('resume', {}); } } else if (m.k === 'bye') this.finish(Object.prototype.hasOwnProperty.call(WHY, m.why) ? m.why : 'host-left');
  }
  /** 房主沒消息：先暫停，同時在背景重連；left 是房主說的剩餘毫秒 */
  pause(left) { const G = this.cfg.grace, l = Number.isFinite(left) ? Math.min(G, Math.max(0, left)) : G; if (this.state !== 'open' && this.state !== 'joining') return; this.state = 'paused'; this.quietPause = left == null; this.until = now() + l; this.emit('pause', { left: l }); }
  /** 重撥：邀請可能剛好送到正在關掉的舊頁面而沒有任何回音，所以前幾次等短一點（5 秒、6.5 秒…）就再撥 */
  async again() { if (this.dialing) return; this.dialing = true; this.tryN = (this.tryN || 0) + 1; try { await this.dial(Math.min(this.cfg.dial, 3500 + this.tryN * 1500)); this.tryN = 0; } catch (e) { if (e.code === 'version' || e.code === 'full') this.finish(e.code); else await wait(this.cfg.redial); } this.dialing = false; }
  beat() {
    if (this.state === 'closed' || this.state === 'joining') return; const t = now(), slept = t - this.last, C = this.cfg; this.last = t; if (slept > 2000) { this.heard = Math.max(this.heard, t - C.quiet + 1500); if (this.state === 'paused') this.until += slept; } // 自己剛從背景回來：給 1.5 秒，還沒聽到就重連
    if (t - (this.pinged || 0) >= C.ping && this.link) { this.pinged = t; this.put(this.link, { k: 'p', t }); } const quiet = !this.link || t - this.heard > C.quiet; if (quiet) { this.pause(); this.again(); } if (this.state === 'paused' && t > this.until + C.slack) this.finish('timeout');
  }
  show() { this.beat(); }
  /** 送一個動作給房主，等裁定結果：{ok:1,…} 或 {no:'原因'}。斷線會等重連後補送，房主保證只做一次 */
  ask(t, d) { if (this.state === 'closed') return Promise.resolve({ no: 'closed' }); if (this.want.size >= 40) return Promise.resolve({ no: 'busy' }); const n = ++this.n, m = { k: 'a', n, t, d }; return new Promise(r => { this.want.set(n, { m, r }); this.put(this.link, m); }); }
  send(t, d) { this.put(this.link, { k: 'm', t, d }); }
  cast(buf) { if (this.link && this.link.buffered() < 4096) this.raw(this.link, buf, true); }
  finish(why) { const l = this.link; this.link = null; if (l) { l.onmessage = l.onclose = noop; setTimeout(() => l.close(), 400); } for (const a of this.want.values()) a.r({ no: 'closed' }); this.want.clear(); if (why !== 'timeout') this.save(KEYS.seat, null); this.tr.idle && this.tr.idle(); this.stop(why); }
  leave() { if (this.state === 'closed') return; this.put(this.link, { k: 'bye' }); this.finish('left'); }
}
/** 開房。o：{version, rules, input, transport, store, cfg, resume:true＝重新整理後接回 60 秒內的同一間房} */
export async function host(o = {}) { return new Host({ ...o, transport: o.transport || peerTransport() }).open(o.resume); }
/** 用房號加入。失敗會丟 NetError（code 對照 WHY） */
export async function join(code, o = {}) { if (!okCode(code)) throw new NetError('code'); return new Guest(code, { ...o, transport: o.transport || peerTransport() }).open(); }

/** 單人：同一套房主，只是沒有網路。不會逾時、不存房間 */
export const solo = (o = {}) => new Host({ ...o, transport: nullTransport(), store: null, cfg: { ...o.cfg, grace: Infinity } }).open();

/* ================= 自由配對 =================
 * 沒有自己的伺服器，也列不出房間，所以用幾個固定的公開位址當「槽位」：還有空位的房主占一個，找人的把每個槽都問一次，
 * 有空位就加入人最多的那間；都沒有就自己占一個空槽當房主。廚房是無限經營，所以不用等湊滿，進去就能玩，途中也能加入。 */
const slotId = (ver, i, o = {}) => `${o.slotPrefix || MATCH.prefix}${ver}-${i}`;
/** 問一個槽位還有幾個空位：{open,n,sid}；沒人登記回 {none:1}，沒回應回 {dead:1} */
async function askSlot(tr, id) {
  let l; try { l = await tr.connect(id, MATCH.ask); } catch (e) { return e.code === 'nobody' ? { none: 1 } : e.code === 'signal' || e.code === 'lib' || e.code === 'unsupported' ? { err: e } : { dead: 1 }; }
  try { return await new Promise(r => { const t = setTimeout(() => r({ dead: 1 }), MATCH.ask), end = v => { clearTimeout(t); r(v); }; l.onclose = () => end({ dead: 1 }); l.onmessage = d => { const m = parse(d, 512); end(m && m.k === 'mi' && Number.isInteger(m.open) && Number.isInteger(m.n) && typeof m.sid === 'string' ? m : { dead: 1 }); }; l.send(JSON.stringify({ k: 'mq' })); }); } finally { l.onclose = l.onmessage = null; l.close(); }
}
/** 找一間進去，沒有就自己開。回傳 Host 或 Guest。o 同 host()，另有 signal（AbortSignal，取消用）、slotPrefix（測試用） */
export async function match(o = {}) {
  const tr = o.transport || peerTransport(), ver = String(o.version ?? 'dev').slice(0, 32), bad = new Set(), t0 = now(), gone = () => { if (o.signal?.aborted) throw new NetError('left'); }; let miss = 0;
  for (let n = 0; ; n++) {
    gone(); const l = await Promise.all([...Array(MATCH.slots).keys()].map(async i => ({ i, ...await askSlot(tr, slotId(ver, i, o)) }))); gone(); const err = l.find(q => q.err);
    if (err && l.every(q => q.err)) { if (++miss > 2 || err.err.code !== 'signal') throw err.err; await wait(1000); continue; }
    for (const q of l.filter(q => q.open > 0 && !bad.has(q.sid)).sort((a, b) => b.n - a.n || a.i - b.i)) { try { const g = await new Guest(null, { ...o, transport: tr, addr: slotId(ver, q.i, o), cfg: { ...o.cfg } }).open(); if (o.signal?.aborted) { g.leave(); gone(); } return g; } catch (e) { gone(); if (e.code !== 'full') bad.add(q.sid); } }
    const free = l.find(q => q.none); let end = null; if (free) try { end = await tr.host(slotId(ver, free.i, o), hex(16)); } catch (e) { if (e.code !== 'taken') throw e; } // 剛好被別人占走：再問一輪，就會看到他
    if (end || (!free && now() - t0 > 5000) || now() - t0 > MATCH.giveUp) {
      const early = []; if (end) end.onlink = c => { c.onmessage = d => early.push([c, d]); }; let h; try { gone(); h = await new Host({ ...o, transport: tr, pub: true }).open(); } catch (e) { end && end.close(); throw e; } if (o.signal?.aborted) { end && end.close(); h.leave(); gone(); }
      if (end) { h.enlist(free.i, end); for (const [c, d] of early) { h.meet(c); c.onmessage && c.onmessage(d); } } return h;
    } await wait(200 + Math.random() * 600);
  }
}

/* ================= 傳輸：PeerJS（WebRTC） ================= */
/* 傳輸要提供 host(id,token)→{onlink,onsignal,wake(),close()} 與 connect(id,ms)→link；
 * link 是 {send(資料,不可靠?),close(),buffered(),onmessage,onclose} */
export const PEER = { url: 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js', sri: 'sha384-x0YgkOr/3UOZP2CRDxGW9e0Q+2Qjyr3uJrm4xU32Y7ZCNAo7Cc7bjhrZMi/dwczu', ice: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }] }; // PeerJS 內建的 TURN 已停用，所以自己指定
let lib = null;
function loadPeer() { return lib ||= new Promise((r, j) => { if (typeof RTCPeerConnection === 'undefined') return j(new NetError('unsupported')); if (globalThis.Peer) return r(globalThis.Peer); const s = document.createElement('script'), bad = () => { clearTimeout(t); s.remove(); lib = null; j(new NetError('lib')); }, t = setTimeout(bad, 20000); s.src = PEER.url; s.integrity = PEER.sri; s.crossOrigin = 'anonymous'; s.onload = () => { clearTimeout(t); globalThis.Peer ? r(globalThis.Peer) : bad(); }; s.onerror = bad; document.head.append(s); }).catch(e => { lib = null; throw e; }); }
/** 把 PeerJS 的連線包成 link。PeerJS 的 reliable:false 只是不排序、仍會重送，所以真正的「不可靠」通道另外開一條 */
function wrap(c) {
  let fast = null, dead = false; const L = { onmessage: null, onclose: null, buffered: () => fast && fast.readyState === 'open' ? fast.bufferedAmount : 1e9, send(d, un) { if (dead) return; if (un) { if (fast && fast.readyState === 'open') try { fast.send(d); } catch { } } else if (c.open) c.send(d); }, close() { if (dead) return; dead = true; try { fast && fast.close(); } catch { } try { c.close(); } catch { } } };
  L.ready = new Promise(r => c.on('open', () => { try { fast = c.peerConnection.createDataChannel('fast', { negotiated: true, id: 100, ordered: false, maxRetransmits: 0 }); fast.binaryType = 'arraybuffer'; fast.onmessage = e => { if (!dead && L.onmessage) L.onmessage(e.data); }; } catch (e) { console.warn(e); } r(); }));
  const early = []; c.on('data', d => { if (dead) return; if (L.onmessage) L.onmessage(d); else if (early.length < 8) early.push(d); }); L.flush = () => { for (const d of early.splice(0)) L.onmessage && L.onmessage(d); }; const gone = () => { if (dead) return; dead = true; L.onclose && L.onclose(); }; c.on('close', gone); c.on('error', () => { if (!c.open) gone(); }); return L;
}
export function peerTransport(o = {}) {
  const opt = { debug: 0, config: { iceServers: o.ice || PEER.ice }, ...o.peer }; let me = null, ready = null; // 訪客自己的 Peer，重連時沿用
  return {
    async host(id, token) {
      const Peer = await loadPeer(); let peer, shut = false, tries = 0, dog = 0, retry = 0; const E = { onlink: null, onsignal: null, wake() { if (shut) return; tries = 0; clearTimeout(retry); if (peer.destroyed) make(); else { if (!peer.disconnected) peer.disconnect(); again(0); } }, /** 讓出這個 id，但已經連進來的人不斷線 */ release() { shut = true; clearTimeout(dog); clearTimeout(retry); if (!peer.destroyed && !peer.disconnected) peer.disconnect(); }, close() { shut = true; clearTimeout(dog); clearTimeout(retry); peer.destroy(); } };
      let up, fail; const ready = new Promise((r, j) => { up = r; fail = j; });
      /** 同一組 id 和 token 可以重新登記；舊的登記還在時伺服器不會回 OPEN，所以 4 秒沒消息就斷開再來一次 */
      const guard = () => { clearTimeout(dog); dog = setTimeout(() => { if (shut || peer.open) return; if (up && ++tries > 6) { fail(new NetError('signal')); E.close(); return; } if (!peer.destroyed && !peer.disconnected) peer.disconnect(); again(300); }, 4000); };
      const again = ms => { clearTimeout(retry); retry = setTimeout(() => { if (shut) return; if (peer.destroyed) return make(); if (peer.disconnected) { try { peer.reconnect(); } catch { } } guard(); }, ms); };
      const make = () => { const p = peer = new Peer(id, { ...opt, token }); guard();
        p.on('open', () => { if (p !== peer) return; clearTimeout(dog); tries = 0; E.onsignal && E.onsignal(true); if (up) { up(); up = null; } });
        p.on('connection', c => { const l = wrap(c); l.ready.then(() => { if (shut || !E.onlink) return l.close(); E.onlink(l); l.flush(); }); });
        p.on('error', e => { if (up && e.type === 'unavailable-id') { shut = true; clearTimeout(dog); p.destroy(); fail(new NetError('taken')); } else if (up && e.type === 'browser-incompatible') { E.close(); fail(new NetError('unsupported')); } });
        p.on('disconnected', () => { if (p !== peer || shut) return; E.onsignal && E.onsignal(false); if (++tries > 6 && up) { fail(new NetError('signal')); E.close(); return; } again(Math.min(8000, 500 * 2 ** tries)); }); }; // 只是和媒合服務斷線，已連上的玩家不受影響
      make(); await ready; return E;
    },
    async connect(id, ms) {
      const Peer = await loadPeer(); if (!me || me.destroyed || me.disconnected || (!me.open && !ready)) { me && me.destroy(); const p = me = new Peer(NET.prefix + 'g-' + hex(12), { ...opt }); ready = new Promise((r, j) => { const bad = () => { clearTimeout(t); p.destroy(); j(new NetError('signal')); }, t = setTimeout(bad, Math.min(ms, 10000)); p.on('open', () => { clearTimeout(t); r(); }); p.on('error', e => { if (!p.open && e.type !== 'peer-unavailable') bad(); }); }); ready.catch(noop); } await ready; if (!me) throw new NetError('left');
      const p = me, c = p.connect(id, { reliable: true, serialization: 'raw' }), l = c && wrap(c); if (!l) throw new NetError('signal'); let t, no; try { await Promise.race([l.ready, new Promise((_, j) => { no = e => { if (e.type === 'peer-unavailable' && String(e.message).includes(id)) j(new NetError('nobody')); }; p.on('error', no); l.onclose = () => j(new NetError('unreachable')); t = setTimeout(() => j(new NetError('unreachable')), ms); })]); } catch (e) { l.onclose = null; l.close(); throw e; } finally { clearTimeout(t); no && p.off('error', no); } return l;
    },
    idle() { const p = me; me = ready = null; p && setTimeout(() => p.destroy(), 600); },
  };
}

/** 完全不連網 */
export const nullTransport = () => ({ async host() { return { onlink: null, onsignal: null, wake() { }, release() { }, close() { } }; }, async connect() { throw new NetError('nobody'); } });

/* ================= 傳輸：假的（測試用，同一台電腦的分頁或 Node 之間） ================= */
/** delay、jitter 毫秒；loss 0～1（可靠通道不會掉，改成晚到）。down=true 模擬這台裝置凍結或斷網 */
export function localTransport({ delay = 0, jitter = 0, loss = 0, seed = 1, name = 'kitchen-net' } = {}) {
  let s = seed >>> 0; const rnd = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, bc = new BroadcastChannel(name), links = new Map(), rooms = new Map(), asks = new Map(); let seq = 0; const me = hex(6);
  const post = m => { if (!T.down) try { bc.postMessage(m); } catch { } }, lag = () => delay + rnd() * jitter; bc.unref && bc.unref();
  const link = id => { let at = 0, dead = false; const q = []; const L = { id, onmessage: null, onclose: null, buffered: () => 0, send(d, un) { if (dead) return; const lost = rnd() < loss; if (un) { if (!lost) setTimeout(() => { if (!dead) post({ op: 'd', id, d }); }, lag()); return; } at = Math.max(at, now() + lag() + (lost ? delay * 2 + 60 : 0)); q.push(d); setTimeout(() => { const d = q.shift(); post({ op: 'd', id, d }); }, at - now()); }, close() { if (dead) return; dead = true; links.delete(id); setTimeout(() => post({ op: 'x', id }), Math.max(0, at - now()) + 1); }, take(d) { if (dead) return; L.onmessage && L.onmessage(d); }, gone() { if (dead) return; dead = true; links.delete(id); L.onclose && L.onclose(); } }; links.set(id, L); return L; };
  const T = {
    down: false, close() { bc.close(); },
    async host(id, token) { let taken = false; asks.set(id, t => { if (t !== token) taken = true; }); post({ op: 'who', id, by: me }); await wait(40); asks.delete(id); if (taken) throw new NetError('taken'); const E = { onlink: null, onsignal: null, wakes: 0, wake() { E.wakes++; }, release() { if (rooms.get(id) === E) rooms.delete(id); }, close() { E.release(); }, token }; rooms.set(id, E); return E; },
    async connect(id, ms) { const k = me + '-' + ++seq; let L, t; try { await new Promise((r, j) => { asks.set(k, () => { L = link(k + '/g'); r(); }); setTimeout(() => post({ op: 'dial', id, k }), lag()); t = setTimeout(() => j(new NetError('nobody')), Math.min(ms, 800 + delay * 4)); }); } finally { clearTimeout(t); asks.delete(k); } return L; },
  };
  bc.onmessage = e => { if (T.down) return; const m = e.data; if (m.op === 'who') { const r = rooms.get(m.id); if (r) post({ op: 'mine', id: m.id, token: r.token }); else if (asks.has(m.id) && me < m.by) post({ op: 'mine', id: m.id, token: me }); } /* 兩邊同時登記：只給一邊 */ else if (m.op === 'mine') { const f = asks.get(m.id); f && f(m.token); } else if (m.op === 'dial') { const r = rooms.get(m.id); if (r && r.onlink) { const L = link(m.k + '/h'); setTimeout(() => { post({ op: 'up', k: m.k }); r.onlink(L); }, lag()); } } else if (m.op === 'up') { const f = asks.get(m.k); f && f(); } else { const o = m.id.slice(0, -1) + (m.id.endsWith('g') ? 'h' : 'g'), L = links.get(o); if (L) m.op === 'd' ? L.take(m.d) : L.gone(); } };
  return T;
}

/* ================= 位置格式（二進位） =================
 * 一位玩家 9 位元組：x、z（毫米）、yaw、pitch、蓄力、旗標（1＝衝刺中）。其他狀態走可靠通道，不在這裡 */
const TAU = Math.PI * 2, lim = (v, a, b) => Math.max(a, Math.min(b, v)), BODY = 9;
const body = (v, i, o) => { v.setInt16(i, lim(Math.round(o.x * 1000), -32767, 32767)); v.setInt16(i + 2, lim(Math.round(o.z * 1000), -32767, 32767)); v.setUint16(i + 4, Math.round(o.yaw / TAU * 65536) & 65535); v.setInt8(i + 6, lim(Math.round(o.pitch * 80), -127, 127)); v.setUint8(i + 7, Math.round(lim(o.charge || 0, 0, 1) * 255)); v.setUint8(i + 8, o.dash ? 1 : 0); };
const unbody = (v, i) => { const a = v.getUint16(i + 4) / 65536 * TAU; return { x: v.getInt16(i) / 1000, z: v.getInt16(i + 2) / 1000, yaw: a > Math.PI ? a - TAU : a, pitch: v.getInt8(i + 6) / 80, charge: v.getUint8(i + 7) / 255, dash: !!(v.getUint8(i + 8) & 1) }; };
/** 訪客 → 房主 */
export function packPose(seq, o) { const v = new DataView(new ArrayBuffer(3 + BODY)); v.setUint8(0, 1); v.setUint16(1, seq & 65535); body(v, 3, o); return v.buffer; }
export function unpackPose(b) { if (!(b instanceof ArrayBuffer) || b.byteLength !== 3 + BODY) return null; const v = new DataView(b); return v.getUint8(0) === 1 ? { seq: v.getUint16(1), ...unbody(v, 3) } : null; }
/** 房主 → 訪客：t 是房主開房後的毫秒 */
export function packPoses(t, l) { const v = new DataView(new ArrayBuffer(6 + l.length * (1 + BODY))); v.setUint8(0, 2); v.setUint32(1, t >>> 0); v.setUint8(5, l.length); l.forEach((p, i) => { v.setUint8(6 + i * (1 + BODY), p.id); body(v, 7 + i * (1 + BODY), p); }); return v.buffer; }
export function unpackPoses(b) { if (!(b instanceof ArrayBuffer) || b.byteLength < 6) return null; const v = new DataView(b), n = v.getUint8(5); if (v.getUint8(0) !== 2 || n > NET.max || b.byteLength !== 6 + n * (1 + BODY)) return null; const players = []; for (let i = 0; i < n; i++) players.push({ id: v.getUint8(6 + i * (1 + BODY)), ...unbody(v, 7 + i * (1 + BODY)) }); return { t: v.getUint32(1), players }; }

/* ================= 帳（只有房主用） ================= */
/** 訪客賺的錢：記下編號、先存起來再送；對方回報存好了才刪。房主重新整理後同一間房（sid 相同）接著用 */
export class Bank {
  constructor(io, sid) { this.io = io; this.sid = sid; this.owed = new Map(); const o = io.read(); if (o && o.sid === sid && Array.isArray(o.owed)) for (const e of o.owed) if (Array.isArray(e) && typeof e[0] === 'string' && Number.isInteger(e[1]) && Array.isArray(e[2])) this.owed.set(e[0], { n: e[1], l: e[2] }); }
  save() { this.io.save({ sid: this.sid, owed: [...this.owed].map(([t, o]) => [t, o.n, o.l]) }); }
  owe(token, v) { let o = this.owed.get(token); if (!o) this.owed.set(token, o = { n: 0, l: [] }); o.l.push([++o.n, v]); this.save(); return o.l; }
  ack(token, n) { const o = this.owed.get(token); if (!o) return; const l = o.l.filter(e => e[0] > n); if (l.length !== o.l.length) { o.l = l; this.save(); } }
  pending(token) { return this.owed.get(token)?.l || []; }
}

/** 快照的播放時間軸：晚一點點播放，把網路的忽快忽慢吃掉。push 收到的快照，at(現在) 回傳 {a,b,k}：畫面＝a 往 b 走 k；晚到時 k 會稍微超過 1（最多往前推 80 毫秒），b 是 null 代表只有一筆 */
export class Timeline {
  constructor({ delay = 140, min = 80, max = 350 } = {}) { Object.assign(this, { l: [], off: null, gap: 50, delay, min, max, late: 0, play: -1e15 }); }
  push(s, recv) { const o = recv - s.t; if (this.off == null) this.off = o; else this.off += o < this.off ? (o - this.off) * .5 : Math.min(.4, (o - this.off) * .01); const e = o - this.off; this.late = Math.max(e, this.late * .985); this.delay += (Math.max(this.min, Math.min(this.max, this.gap * 1.5 + this.late * 1.1)) - this.delay) * .08; { const e = this.l[this.l.length - 1], g = e ? s.t - e.t : 0; if (g > 5 && g < 250) this.gap += (g - this.gap) * .05; } let i = this.l.length; while (i && this.l[i - 1].t > s.t) i--; if (i && this.l[i - 1].t === s.t) return; if (s.t < this.play - 1000) return; this.l.splice(i, 0, s); if (this.l.length > 40) this.l.shift(); }
  at(t) { if (!this.l.length) return null; this.play = Math.max(this.play, t - this.off - this.delay); const p = this.play, L = this.l; while (L.length > 2 && L[1].t <= p) L.shift(); if (L.length < 2 || p <= L[0].t) return { a: L[0], b: null, k: 0, t: p }; return { a: L[0], b: L[1], k: (Math.min(p, L[1].t + 80) - L[0].t) / (L[1].t - L[0].t), t: p }; }
}
