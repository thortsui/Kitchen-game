// 把模擬接上連線：單人、開房、加入、自由配對都從這裡進，畫面只和 session 溝通。介面說明見 docs/核心說明.md。
// 房主跑 sim，收動作、送狀態；訪客送動作、收狀態，state 的形狀和房主一樣，所以畫面不用分房主或訪客。單人就是沒有網路的房主。
import { VERSION, NET, ROOM_KEYS as KEYS, SKINS, KINDS, MOVE, LIMIT, DT } from './config.js';
import { layoutOf, isFree, nearestFree } from './layout.js';
import { look, aim, cooks, partsOf, torchHeat, goalOf } from './rules.js';
import { Sim } from './sim.js';
import { NetError, WHY, Bank, Timeline, solo, host, join, match, peerTransport, packPose, unpackPose, packPoses, unpackPoses, linkFor, wait } from './net.js';
import { createSave } from './save.js';
export { WHY, NetError } from './net.js';
export { codeFrom, okCode } from './net.js';

/** 訪客訊息的格式；不合的一律丟掉 */
export const RULES = {
  press: { ref: ['str', 24], v: ['str', 12] }, stop: {}, throw: { yaw: ['num', -7, 7], pitch: ['num', -1.6, 1.6], power: ['num', 0, 1], it: ['int', 1, 1e9] }, bye: {},
  enter: { c: ['int', 0, LIMIT.cash], n: ['int', 0, 1e9], w: ['int', 1, 4294967295], name: ['opt', ['str', 40]], skin: ['opt', ['int', 0, SKINS - 1]] }, look: { name: ['opt', ['str', 40]], skin: ['opt', ['int', 0, SKINS - 1]] }, got: { n: ['int', 0, 1e9] }, need: {},
};
const NO = { pause: '暫停中', wait: '房主還沒開始', lost: '連線斷過，再試一次', closed: '房間已經結束', busy: '太快了，等一下', bad: '沒有成功，再試一次', old: '沒有成功，再試一次', error: '沒有成功，再試一次' };
const POSE = ['x', 'z', 'yaw', 'pitch', 'charge', 'dash'], HOSTONLY = ['seed', 'nextId', 'made', 'gone', 'restock', 'spread', 'nextGuest'], SETS = { c: 'cells', p: 'players', g: 'guests', l: 'loose' };
const clock = () => performance.now(), copy = o => JSON.parse(JSON.stringify(o)), norm = a => { a = (a + Math.PI) % (Math.PI * 2); return (a < 0 ? a + Math.PI * 2 : a) - Math.PI; }, fin = v => Number.isFinite(v) ? v : 0;
/** 一直在變、訪客可以自己推算的欄位不拿來比較，才不會每次都送 */
const sig = (k, o) => JSON.stringify(o, function (n, v) { return n === 'heat' || n === 't' || n === 'wet' || (k === 'p' && this === o && POSE.includes(n)) ? undefined : n === 'hp' ? Math.ceil(v * 4) : v; });
/** 整理名字：去掉控制字元、隱形字元、改變方向的字元；1～8 個字，不合格回傳 null。顯示時一律用 textContent */
export function cleanName(v) { if (typeof v !== 'string' || v.length > 200) return null; const s = v.normalize('NFC').replace(/[\p{Cc}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\u3164\uffa0\u115f\u1160]/gu, '').replace(/\s+/g, ' ').replace(/\p{M}{3,}/gu, '').trim(), n = [...s].length; return n >= 1 && n <= 8 ? s : null; }

/** o：{ name 名字, skin 造型 0～5 或 null, save 存檔（預設 localStorage）, transport 傳輸（測試用）, store 房間暫存（預設 sessionStorage）, seed 亂數種子, version, cfg, slotPrefix } */
export const createSession = (o = {}) => new Session(o);
export class Session {
  constructor(o = {}) { this.o = o; this.saves = o.save || createSave(); this.name = cleanName(o.name ?? this.saves.name()); this.skin = o.skin ?? this.saves.skin(); this.ev = {}; this.reset(); }
  reset() { Object.assign(this, { mode: null, room: null, sim: null, state: null, phase: null, paused: false, until: 0, synced: false, rev: 0, sent: null, queue: [], acc: 0, holding: false, tl: new Timeline(), t0: clock(), timers: { diff: 0, pose: 0, slow: 0, keep: 0 }, seq: 0, pace: new Map(), bank: null, cancel: null }); }
  on(t, f) { (this.ev[t] ||= []).push(f); return this; }
  off(t, f) { this.ev[t] = (this.ev[t] || []).filter(g => g !== f); return this; }
  emit(t, ...a) { for (const f of this.ev[t] || []) try { f(...a); } catch (e) { console.error(e); } }

  /* ================= 進入 ================= */
  get opt() { const { o } = this; return { version: o.version ?? VERSION, rules: RULES, input: unpackPose, ...(o.store !== undefined && { store: o.store }), ...(o.cfg && { cfg: o.cfg }), ...(o.slotPrefix && { slotPrefix: o.slotPrefix }) }; }
  get tr() { return this.wires ||= this.o.transport || peerTransport(); }
  async begin(mode, f) { if (this.mode) throw new Error('已經在房間裡，先 leave()'); this.mode = mode; const c = this.cancel = new AbortController(); try { const room = await f(c.signal); if (c.signal.aborted) { room.leave(); throw new NetError('left'); } this.attach(room, mode); return this; } catch (e) { if (this.cancel === c) this.reset(); throw e; } }
  /** 單人 */
  solo() { return this.begin('solo', () => solo(this.opt)); }
  /** 開房間，先進等待室；resume：重新整理後接回 60 秒內的同一間 */
  host({ resume = false } = {}) { return this.begin('host', () => host({ ...this.opt, transport: this.tr, resume })); }
  join(code) { return this.begin('guest', () => join(code, { ...this.opt, transport: this.tr })); }
  /** 自由配對：有空位就加入，沒有就自己開一間，直接開始 */
  match() { return this.begin('match', signal => match({ ...this.opt, transport: this.tr, signal })); }
  /** 單人玩到一半改成開放連線，遊戲不中斷 */
  async invite() { if (this.mode !== 'solo' || !this.room) throw new NetError('host'); const room = this.room; await room.publish({ transport: this.tr, store: this.o.store, ...(this.o.cfg?.grace && { grace: this.o.cfg.grace }) }); this.mode = 'host'; this.bank = this.makeBank(); this.changed(); return this; }
  /** 房主：等待室 → 開始 */
  start() { if (!this.isHost || this.phase !== 'lobby') return false; this.phase = 'play'; this.flush(true); this.changed(); return true; }
  /** 離開。訪客會先等最後一筆入帳送到（最多 1.5 秒） */
  async leave() { const { room } = this; if (!room) { this.cancel?.abort(); this.tr.idle?.(); this.reset(); return; } if (!room.isHost && room.state === 'open') await Promise.race([room.ask('bye', {}), wait(1500)]); if (this.isHost) this.collect(); room.leave(); }
  kick(id) { if (this.isHost && id !== 1) this.room.kick(id); }
  /** 改名字或造型（等待室） */
  setLook({ name, skin } = {}) { if (name !== undefined) { this.name = cleanName(name); this.saves.setName(this.name); } if (skin !== undefined) { this.skin = skin; this.saves.setSkin(skin); } if (!this.room) return; const d = this.looks(); this.isHost ? this.relook(1, d) : this.room.send('look', d); }
  looks() { const d = {}; if (this.name && !this.room?.pub) d.name = this.name; if (this.skin != null) d.skin = this.skin; return d; }   // 自由配對的房間不送名字，大家都是「玩家N」

  attach(room, mode) {
    this.room = room; this.cancel = null; this.mode = mode === 'match' ? (room.isHost ? 'host' : 'guest') : mode; this.t0 = clock();
    room.on('pause', e => { this.paused = true; this.until = clock() + e.left; if (this.isHost) this.keep(); else this.synced = false; this.holding = false; this.emit('pause', { left: e.left }); });
    room.on('resume', () => { this.paused = false; this.tl = new Timeline(); this.acc = 0; if (!this.isHost) this.enter(); this.emit('resume'); });
    room.on('end', why => { if (this.isHost) room.save(KEYS.sim, null), room.save(KEYS.shop, null); this.reset(); this.emit('end', { why, text: WHY[why] || '房間結束了' }); }); room.on('signal', v => this.emit('signal', v));
    if (room.isHost) this.lead(room, mode); else this.follow(room);
  }

  /* ================= 房主 ================= */
  makeBank() { const r = this.room; return new Bank({ read: () => r.read(KEYS.shop), save: d => r.save(KEYS.shop, d) }, r.sid); }
  lead(room, mode) {
    const old = room.resumed ? room.read(KEYS.sim) : null, mine = this.saves.load().cash, back = old && old.sid === room.sid && old.state ? old : null; this.sim = new Sim(back ? { state: back.state } : { seed: this.o.seed ?? (Math.random() * 4294967296 >>> 0), total: mine }); this.state = this.sim.state; this.phase = back ? back.phase : mode === 'host' ? 'lobby' : 'play'; this.bank = this.makeBank();
    if (back) for (const id of Object.keys(this.state.players)) if (+id !== 1 && !room.seats.has(+id)) this.sim.removePlayer(+id);
    const d = this.looks(); this.sim.addPlayer(1, { cash: mine, who: this.saves.phone(), name: d.name || '玩家1', skin: d.skin ?? 0 }); if (!back) this.sim.drain();
    room.handler = (t, d, from) => { if (this.room !== room || !this.sim) return { no: 'closed' }; if (t === 'bye') return { ok: 1 }; if (this.phase !== 'play') return { no: 'wait' }; if (!this.state.players[from]) return { no: 'wait' }; const r = this.sim.act(from, { a: t, ...d }); this.collect(); this.flush(true); return r; };
    const live = f => (...a) => { if (this.room === room && this.sim) f(...a); };   // 關店之後才到的通知不理
    room.on('msg', live((t, d, from) => t === 'enter' ? this.welcome(from, d) : t === 'got' ? this.bank.ack(this.token(from), d.n) : t === 'need' ? this.full(from) : t === 'look' ? this.relook(from, d) : 0));
    room.on('cast', live((d, from) => this.moved(from, d))); room.on('away', live(p => { this.sim.setOn(p.id, false); this.after(); })); room.on('leave', live(p => { this.sim.removePlayer(p.id); this.pace.delete(p.id); this.after(); }));
  }
  after() { this.collect(); this.flush(true); this.changed(); }
  token(id) { return this.room.seats.get(id)?.token || ''; }
  /** 訪客準備好了：報上自己的累計營業額，換一份完整狀態 */
  welcome(id, d) { const tk = this.token(id), name = !this.room.pub && cleanName(d.name); this.bank.ack(tk, d.n); const p = this.sim.addPlayer(id, { cash: Math.min(LIMIT.cash, d.c + this.bank.pending(tk).reduce((a, e) => a + e[1], 0)), who: d.w, name: name || '玩家' + id, skin: d.skin ?? (id - 1) % SKINS }); this.pace.set(id, { left: 4, t: clock(), seq: null }); this.collect(); this.flush(true); this.full(id); const l = this.bank.pending(tk); if (l.length) this.room.send('pay', { l }, id); this.emit('event', { t: 'join', p: p.id }); this.changed(); }
  relook(id, d) { const p = this.state.players[id]; if (!p) return; p.name = (!this.room.pub && cleanName(d.name)) || '玩家' + id; if (d.skin != null) p.skin = d.skin; this.flush(true); this.changed(); }
  full(id) { const s = {}; for (const k in this.state) if (!HOSTONLY.includes(k)) s[k] = this.state[k]; if (!this.sent) this.sent = this.scan(); this.room.send('full', { r: this.rev, phase: this.phase, state: s }, id); }
  /** 訪客的位置：檢查速度和有沒有站進家具，不合格就拉回來 */
  moved(id, d) {
    const p = this.state.players[id], q = this.pace.get(id); if (!p || !q || !p.on) return; if (q.seq !== null && ((d.seq - q.seq) & 65535) > 32768) return; q.seq = d.seq; const t = clock(); q.left = Math.min(4, q.left + (t - q.t) / 1000 * (MOVE.walk * 1.25 + 1.6)); q.t = t; const n = Math.hypot(d.x - p.x, d.z - p.z); p.yaw = d.yaw; p.pitch = Math.max(-1.55, Math.min(1.55, d.pitch)); p.charge = p.held ? d.charge : 0; p.dash = d.dash;
    const fine = n <= q.left && isFree(d.x, d.z, MOVE.r - .06, { stage: this.state.stage, loose: {} }); if (fine) { q.left -= n; p.x = d.x; p.z = d.z; } else if (t - (q.fix || -1e9) > 300) { q.fix = t; if (n <= q.left) { const f = nearestFree(d.x, d.z, MOVE.r, this.state); p.x = f.x; p.z = f.z; } this.room.send('fix', { x: p.x, z: p.z }, id); }
  }
  /** 取出 sim 的事件：入帳、推人先處理，其他排隊送出，也交給自己的畫面 */
  collect() {
    for (const e of this.sim.drain()) {
      if (e.t === 'pay') { if (e.p === 1) this.emit('cash', { cash: this.saves.earn(e.v), v: e.v }); else if (this.room.seats.has(e.p)) this.room.send('pay', { l: this.bank.owe(this.token(e.p), e.v) }, e.p); }
      if (e.t === 'move') { if (e.p === 1) this.emit('fix', { x: e.x, z: e.z }); else this.room.send('fix', { x: e.x, z: e.z }, e.p); } if (e.t === 'knock' && this.pace.has(e.p)) this.pace.get(e.p).left += 1; this.queue.push(e); this.emit('event', e); if (e.t === 'progress' || e.t === 'built') this.changed();
    }
  }
  scan() { const o = {}; for (const k in SETS) { const m = o[k] = {}, S = this.state[SETS[k]]; for (const id in S) m[id] = sig(k, S[id]); } return o; }
  /** 把改變的格子、玩家、客人、地上的東西送給大家；each＝不管間隔馬上送 */
  flush(now) {
    const { room, state: s, timers: T } = this, t = clock(); if (!room.others.some(p => p.on)) { this.sent = null; this.queue = []; return; } if (!now && t - T.diff < NET.diff) return; T.diff = t; const next = this.scan(), old = this.sent || { c: {}, p: {}, g: {}, l: {} }, d = {}; let n = 0;
    for (const k in SETS) { const o = {}; let m = 0; for (const id in next[k]) if (next[k][id] !== old[k][id]) { o[id] = s[SETS[k]][id]; m++; } for (const id in old[k]) if (!(id in next[k])) { o[id] = null; m++; } if (m) { d[k] = o; n += m; } }
    const head = `${s.total}|${s.stage}|${this.phase}`, slow = t - T.slow > 1000; if (head !== this.head) { d.h = { total: s.total, stage: s.stage, phase: this.phase }; this.head = head; n++; }
    if (slow) { T.slow = t; d.s = { heat: Object.fromEntries(Object.entries(s.cells).filter(([, c]) => c.item?.heat).map(([id, c]) => [id, c.item.heat])), t: Object.fromEntries(Object.entries(s.guests).map(([id, g]) => [id, g.t])) }; n++; }
    if (!n && !this.queue.length) return; this.sent = next; d.r = ++this.rev; d.t = s.time; if (this.queue.length) d.ev = this.queue; this.queue = []; room.send('d', d);
  }
  /** 存在這個分頁裡，房主不小心重新整理還能接回來 */
  keep() { if (this.sim && this.mode === 'host') this.room.save(KEYS.sim, { sid: this.room.sid, phase: this.phase, state: this.sim.state }); }

  /* ================= 訪客 ================= */
  follow(room) {
    room.on('msg', (t, d) => { if (this.room !== room || !d || typeof d !== 'object') return; if (t === 'full') this.whole(d); else if (t === 'd') this.patch(d); else if (t === 'pay') { const r = this.saves.credit(room.sid, d.l); room.send('got', { n: r.n }); if (r.v) this.emit('cash', { cash: r.cash, v: r.v }); } else if (t === 'fix' && Number.isFinite(d.x) && Number.isFinite(d.z)) { const p = this.state?.players[this.me]; if (p) { p.x = d.x; p.z = d.z; } this.emit('fix', { x: d.x, z: d.z }); } });
    room.on('cast', b => { const s = this.room === room && unpackPoses(b); if (s) this.tl.push(s, clock()); }); this.enter();
  }
  enter() { this.synced = false; this.room.send('enter', { c: this.saves.load().cash, n: this.saves.got(this.room.sid), w: this.saves.phone(), ...this.looks() }); }
  whole(d) { if (!d.state || !d.state.players?.[this.me]) return; const first = !this.state; this.state = d.state; this.phase = d.phase; this.rev = d.r; this.synced = true; const p = d.state.players[this.me]; this.emit(first ? 'ready' : 'sync'); this.emit('fix', { x: p.x, z: p.z }); this.changed(); }
  patch(d) {
    if (!this.synced) return; if (d.r !== this.rev + 1) { this.synced = false; this.room.send('need', {}); return; } this.rev = d.r; const s = this.state, me = s.players[this.me]; let ui = false;
    for (const k in SETS) if (d[k]) { const S = s[SETS[k]]; for (const id in d[k]) { const v = d[k][id]; if (v === null) delete S[id]; else { if (k === 'p' && S[id]) for (const q of POSE) v[q] = S[id][q]; S[id] = v; } } ui ||= k === 'p'; }
    if (d.h) { s.total = d.h.total; s.stage = d.h.stage; this.phase = d.h.phase; ui = true; } if (Number.isFinite(d.t)) s.time += Math.abs(d.t - s.time) > .3 ? d.t - s.time : (d.t - s.time) * .1; if (d.s) { for (const id in d.s.heat) if (s.cells[id]?.item) s.cells[id].item.heat = d.s.heat[id]; for (const id in d.s.t) if (s.guests[id]) s.guests[id].t = d.s.t[id]; }
    if (me && !s.players[this.me]) s.players[this.me] = me; for (const e of d.ev || []) this.emit('event', e); if (ui) this.changed();
  }
  /** 訪客自己推算會一直變的數字，畫面才順 */
  guess(dt) {
    const s = this.state, L = layoutOf(s).cells; s.time += dt; for (const id in s.cells) { const c = s.cells[id]; if (L[id]?.type === 'stove' && c.item && !c.fire && c.item.items.some(cooks)) c.item.heat = (c.item.heat || 0) + dt; } for (const k in s.guests) s.guests[k].t += dt;
    for (const k in s.players) { const h = s.players[k].hold; if (!h) continue; h.t += dt; if (h.verb === 'torch') { const c = s.cells[h.ref.slice(5)]; for (const i of partsOf(c?.item).filter(cooks)) i.heat = torchHeat(i) + dt; } }
  }

  /* ================= 給畫面用 ================= */
  get me() { return this.room ? this.room.id : 0; }
  get isHost() { return !!this.sim; }
  /** 自己：位置、手上的東西 held、按住的動作 hold */
  get self() { return this.state?.players[this.me] || null; }
  get ready() { return !!this.self; }
  get code() { return this.room && this.mode !== 'solo' ? this.room.code : null; }
  /** 大廳和介面用的摘要；有變動時會送 'room' 事件 */
  get info() { const s = this.state; return { mode: this.mode, phase: this.phase, isHost: this.isHost, me: this.me, match: !!this.room?.pub, code: this.code, link: this.code && typeof location !== 'undefined' ? linkFor(this.code) : null, paused: this.paused, left: this.paused && Number.isFinite(this.until) ? Math.max(0, this.until - clock()) : 0, total: s ? s.total : 0, stage: s ? s.stage : 0, goal: s ? goalOf(s.total) : null, cash: this.self?.cash ?? this.saves.load().cash, players: s ? Object.values(s.players).map(p => ({ id: p.id, name: p.name, skin: p.skin, on: p.on, cash: p.cash, host: p.id === 1, me: p.id === this.me })) : [] }; }
  changed() { this.emit('room', this.info); }
  /** 每一格畫面呼叫一次；dt 秒 */
  update(dt) {
    if (!this.room || !this.state) return; dt = Math.max(0, Math.min(.25, fin(dt))); const t = clock(), T = this.timers; if (this.paused) return;
    if (this.isHost) { if (this.phase === 'play') { this.acc += dt; while (this.acc >= DT - 1e-9) { this.acc -= DT; this.sim.step(DT); } this.collect(); if (!this.room) return; } this.flush(); if (t - T.keep > 5000) { T.keep = t; this.keep(); } } else if (this.synced && this.phase === 'play') { this.guess(dt); for (const m of this.mates()) { const p = this.state.players[m.id]; p.x = m.x; p.z = m.z; } } // 準心和距離要用隊友現在的位置，不是進房那一刻的
    if (t - T.pose >= NET.pose && this.mode !== 'solo') { T.pose = t; if (this.isHost) { const b = packPoses(t - this.t0, Object.values(this.state.players).filter(p => p.on)); this.room.cast(b); this.tl.push(unpackPoses(b), t); } else if (this.self) this.room.cast(packPose(this.seq = this.seq + 1 & 65535, this.self)); }
  }
  /** 畫面算好的自己的位置和視線（走路、碰撞用 layout.js 的 walk） */
  pose({ x, z, yaw, pitch, charge = 0, dash = false }) { const p = this.self; if (p) Object.assign(p, { x: fin(x), z: fin(z), yaw: norm(fin(yaw)), pitch: fin(pitch), charge: fin(charge), dash: !!dash }); }
  /** 其他玩家現在該畫在哪（已經平滑過）：[{...玩家資料, x, z, yaw, pitch, charge, dash}] */
  mates() {
    const s = this.state; if (!s) return []; const q = this.tl.at(clock()), at = (S, id) => S?.players.find(p => p.id === id); return Object.values(s.players).filter(p => p.id !== this.me).map(p => { const a = at(q?.a, p.id), b = at(q?.b, p.id); if (!p.on || (!a && !b)) return { ...p }; if (!a || !b || Math.hypot(b.x - a.x, b.z - a.z) > 1.5) return { ...p, ...(b || a) }; const k = q.k, m = (u, v) => u + (v - u) * k; return { ...p, x: m(a.x, b.x), z: m(a.z, b.z), yaw: a.yaw + norm(b.yaw - a.yaw) * k, pitch: m(a.pitch, b.pitch), charge: b.charge, dash: b.dash }; });
  }
  /** 準心指到什麼（ref 或 null） */
  aim(v = this.self) { return this.state && v ? aim(this.state, this.me, v) : null; }
  /** 對準 ref 時按鈕要顯示什麼：{ok, verb, label, why?, hold?, lock?} */
  look(ref) { return this.state ? look(this.state, this.me, ref) : { ok: false, verb: null, label: '互動', why: '還沒進店' }; }
  /** 按下互動。回傳 Promise：{ok:1, verb, hold?} 或 {no, why}。hold 是 true 時要等 release() */
  async press(ref) { const r = this.look(ref); if (!r.ok && !r.shake) return { no: 'cant', why: r.why }; this.holding = !!r.hold; return this.ask('press', { ref: String(ref), v: r.verb || '' }); }
  /** 放開互動，或準心移開時。沒有在按住就什麼都不做 */
  async release() { if (!this.holding && !this.self?.hold) return { ok: 1 }; this.holding = false; return this.ask('stop', {}); }
  /** 丟出手上的東西；power 0～1 */
  async throw({ yaw, pitch, power }) { const h = this.self?.held; if (!h) return { no: 'gone', why: '手上沒有東西' }; this.holding = false; return this.ask('throw', { yaw: norm(fin(yaw)), pitch: Math.max(-1.5, Math.min(1.5, fin(pitch))), power: Math.max(0, Math.min(1, fin(power))), it: h.id }); }
  async ask(t, d) { if (!this.room) return { no: 'closed', why: NO.closed }; const r = await this.room.ask(t, d); return r.no && !r.why ? { ...r, why: NO[r.no] || NO.bad } : r; }
}
