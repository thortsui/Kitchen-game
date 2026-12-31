// 遊戲中的介面：點餐卡、鍋子熟度、警告、名牌、按鈕文字、金額、通知。只讀 session，不改狀態；3D 位置由 main.js 給的 project() 換算。
import { KINDS, HEAT, TORCH, FIRE } from './config.js';
import { layoutOf, guestAt } from './layout.js';
import { dishOf, partName, partsOf, isPan, cooks, torchHeat } from './rules.js';
import { el, ico, partKey, svg, I, money } from './ico.js';
import { Guide } from './guide.js';

const $ = i => document.getElementById(i), HEAD = 1.86, GAP = 5, vals = Object.values;
const set = (e, t) => { if (e.textContent !== t) e.textContent = t; };
/** 三樣以上就只列前三樣，句子才不會太長 */
const few = l => { const m = new Map(); for (const n of l) m.set(n, (m.get(n) || 0) + 1); const a = [...m].map(([n, c]) => c > 1 ? `${n}×${c}` : n); return a.length > 5 ? a.slice(0, 4).join('、') + `…等 ${a.length} 種` : a.join('、'); };
/** 同樣的組成合成一行：[{key, name}] */
const recipe = d => { const m = new Map(); for (const p of d.parts) { const k = partKey(p), o = m.get(k); o ? o.n++ : m.set(k, { key: k, name: partName(p), n: 1 }); } return [...m.values()].map(o => ({ key: o.key, name: o.n > 1 ? `${o.name}×${o.n}` : o.name })); };

/** 在畫面上找空位：不壓到已經放好的，離想要的位置越近越好 */
export class Placer {
  reset(w, h, top, bottom, blocks) { this.W = w; this.top = top; this.bottom = bottom; this.b = blocks.slice(); }
  /** 想放在左上角 (x,y)、大小 w×h。回傳 {x,y,cost}，沒位置回傳 null。不會自己佔位，要用 take() */
  find(x, y, w, h, far = 1e9) {
    const lo = 6, hi = this.W - 6 - w; if (hi < lo || this.bottom - h < this.top) return null; const X = Math.max(lo, Math.min(hi, x)), Y = Math.max(this.top, Math.min(this.bottom - h, y)), ys = [Y]; for (const r of this.b) for (const v of [r.t - h - GAP, r.b + GAP]) if (v >= this.top && v <= this.bottom - h) ys.push(v); let best = null;
    for (const v of ys) { const hit = this.b.filter(r => r.t < v + h + GAP && r.b > v - GAP), xs = [X]; for (const r of hit) xs.push(r.l - w - GAP, r.r + GAP); for (const u of xs) { if (u < lo || u > hi) continue; const cost = Math.abs(u - x) + 1.2 * Math.abs(v - y); if (cost > far || (best && cost >= best.cost) || hit.some(r => r.l < u + w + GAP - .5 && r.r > u - GAP + .5)) continue; best = { x: u, y: v, cost }; } } return best;
  }
  take(p, w, h) { this.b.push({ l: p.x, t: p.y, r: p.x + w, b: p.y + h }); }
}

class Hud {
  init(S) {
    if (this.S) return this; this.S = S; this.place = new Placer(); this.ticks = new Map(); this.pans = new Map(); this.tags = new Map(); this.sides = new Map(); this.list = []; this.boxes = []; this.boxAt = 0; this.clock = 0; this.diff = null; this.guide = new Guide(S, this);
    this.label = $('btnAct').querySelector('.label'); this.lib = 0; S.on('event', e => this.event(e)); S.on('room', i => this.room(i)); S.on('end', () => this.clear()); S.on('cash', ({ v }) => { const e = $('mine'); e.classList.remove('up'); void e.offsetWidth; e.classList.add('up'); this.note(`賺到 ${money(v)}`, 'gold', 'cash'); }); this.room(S.info); return this;
  }
  /** 卡片、圓圈、陰影第一次出現時，瀏覽器也要編譯繪圖程式，會頓 0.2～0.5 秒。所以在首頁先用幾乎看不見的透明度各畫一次，一下子就收掉 */
  warm() {
    if (document.body.dataset.screen === 'play') return;
    const add = (to, c, html, css = '') => { const e = el('div', c); e.innerHTML = html; e.style.cssText = css; $(to).append(e); return e; }, at = (x, y) => `transform:translate(${x}.3px,${y}.6px)`, dish = '<div class="dish"><span class="ic"></span><b>沙拉</b></div><ul class="parts"><li><span class="ic"></span><span>碎番茄</span></li><li><span class="ic"></span><span>碎生菜</span></li></ul>', ring = '--k:.4;--c:#d3301a';
    const l = [add('marks', 'tick full', dish, at(20, 120)), add('marks', 'tick full focus', dish, at(20, 230)), add('marks', 'tick mini ok', dish, at(190, 120)), add('marks', 'stem', '', at(200, 200) + ';height:30px'), add('marks', 'pan', `<i style="${ring}"></i><b></b>`, at(190, 250)), add('marks', 'pan warn', `<i style="${ring}"></i><b>快焦了</b>`, at(190, 300)), add('marks', 'tag', '隊友', at(20, 330)), add('marks', 'arrow', '', at(150, 340)), add('notes', 'note gold', '<span>賺到</span>'), add('notes', 'note bad', '<span>起火</span>'), add('edges', 'L fire', '<span>著火了</span>', 'top:380px'), add('edges', 'R smoke', '<span>快焦了</span>', 'top:380px')];
    const w = $('why'), a = $('aim'), b = $('btnAct'); w.textContent = '先做好'; a.classList.add('on'); b.style.setProperty('--k', .5); document.body.dataset.warm = '1'; const cool = () => { if (!document.body.dataset.warm) return; delete document.body.dataset.warm; for (const e of l) e.remove(); w.textContent = ''; a.classList.remove('on'); b.style.setProperty('--k', 0); }; this.S.on('room', cool); setTimeout(cool, 900);
  }
  clear() { for (const m of [this.ticks, this.pans, this.tags, this.sides]) { for (const o of m.values()) { o.e.remove(); o.stem?.remove(); } m.clear(); } this.list = []; $('notes').replaceChildren(); this.diff = null; $('why').textContent = ''; $('why').className = ''; this.guide.stop(); }
  /** 金額和大目標 */
  room(i) {
    if (!this.S.state) return;   // 還沒進店：沒有目標不等於全部完工
    const g = i.goal; $('goal').classList.toggle('all', !g); set($('gname'), g ? `下一區：${g.name}` : '廚房全部完工！'); set($('gnum'), g ? `${money(g.now)}／${money(g.at)}` : `全店 ${money(i.total)}`); $('goal').querySelector('.gbar i').style.transform = `scaleX(${g ? g.k : 1})`; set($('mcash'), money(i.cash));
  }

  /* ================= 通知 ================= */
  toast(text) { this.note(text); }
  /** kind：''、gold、bad；同一個 tag 只留最新的一則；最多兩則 */
  note(text, kind = '', tag = text, icon = null, time = 3.2) {
    const box = $('notes'), old = this.list.find(n => n.tag === tag); if (old) this.drop(old); const e = el('div', 'note ' + kind); if (icon) e.append(ico(icon)); e.append(el('span', '', text)); box.append(e); const n = { e, tag, end: this.clock + time }; this.list.push(n); while (this.list.length > 2) this.drop(this.list[0]); this.boxAt = 0;
  }
  drop(n) { n.e.remove(); this.list = this.list.filter(q => q !== n); this.boxAt = 0; }

  event(e) {
    const { S } = this, me = S.me, who = id => S.state?.players[id]?.name || '隊友'; this.guide.event(e);
    switch (e.t) {
      case 'shake': if (e.p === me) { this.diff = { ...e, end: this.clock + 4 }; $('why').classList.remove('shake'); void $('why').offsetWidth; $('why').classList.add('shake'); } break;
      case 'serve': if (e.p !== me) this.note(`${who(e.p)}送出${dishOf(e.dish).name}`, '', 'mate'); else this.diff = null; break;
      case 'unlock': for (const u of e.list) if (u.what === 'dish') this.note(`新料理：${u.name}`, 'gold', 'dish' + u.id, u.id, 5); break;
      case 'built': this.note(`${e.name}完工！怪工具搬到左後方的工具角`, 'gold', 'built', null, 6); break;
      case 'fire': this.note('起火了！拿牆上的滅火器', 'bad', 'fire', null, 5); break;
      case 'out': if (!vals(S.state.cells).some(c => c.fire)) this.note('火滅了', '', 'fire'); break;
      case 'steal': if (e.from === me) this.note(`${who(e.p)}搶走你的${KINDS[e.kind].name}`, 'bad', 'steal'); break;
      case 'pass': if (e.to === me) this.note(`${who(e.p)}遞給你${KINDS[e.kind].name}`, '', 'steal'); break;
      case 'snap': this.note('菜板鋸斷了，馬上補新的', '', 'snap'); break;
      case 'smash': this.note(`${KINDS[e.kind].name}摔碎了，馬上補新的`, '', 'smash'); break;
      case 'join': if (e.p !== me) this.note(`${who(e.p)}進店了`, '', 'join' + e.p); break;
    }
  }

  /* ================= 每一格 ================= */
  frame({ look = null, charge = 0, dashK = 0, project = null, dt = 0 } = {}) { if (this.shop !== this.S.room) { this.shop = this.S.room; this.room(this.S.info); }
    const { S } = this; this.clock += dt; if (!S.state || S.phase !== 'play') return; for (const n of this.list) if (this.clock > n.end) this.drop(n);
    this.buttons(look, charge, dashK); if (!project) return; const W = innerWidth, H = innerHeight; if ((this.boxAt -= dt) <= 0 || W !== this.W || H !== this.H) this.measure(W, H);
    this.place.reset(W, H, this.y0, H - 8, this.boxes); this.orders(project, look, W, H); this.heat(project); this.names(project); this.warn(); this.guide.frame({ project, dt });
  }
  buttons(look, charge, dashK) {
    const b = $('btnAct'), me = this.S.self, h = me?.hold; if (look) { set(this.label, look.label); b.classList.toggle('off', !look.ok); } b.style.setProperty('--k', h && h.need ? Math.min(1, h.t / h.need).toFixed(3) : h ? 1 : 0); $('btnThrow').style.setProperty('--k', charge.toFixed(3)); $('btnDash').style.setProperty('--k', (1 - Math.max(0, Math.min(1, dashK))) % 1 ? (1 - dashK).toFixed(3) : 0);
    $('aim').classList.toggle('on', !!look?.ok); const w = $('why'), now = look?.shake ? look.judge : null, d = this.diff && this.clock < this.diff.end ? this.diff : now; if (!d || !me?.held) this.diff = null;
    if (d) { const sig = 'd' + JSON.stringify([d.ware, d.missing, d.extra]); if (this.whyIs !== sig) { this.whyIs = sig; const l = []; const row = (a, t) => { const p = el('p'); p.append(el('b', '', a), el('span', '', t)); l.push(p); }; if (d.ware === false) row('餐具', '不對，要換一種'); if (d.missing.length) row('少了', few(d.missing)); if (d.extra.length) row('多了', few(d.extra)); if (!l.length) row('餐具', '先洗乾淨'); w.replaceChildren(...l); w.classList.add('diff'); this.boxAt = 0; } return; }
    let t = look && !look.ok && look.why && look.why !== '沒有對準東西' ? look.why : ''; if (t === '這裡沒有東西' && /^(guest|cell:bar)/.test(this.S.aim() || '')) t = '先做好客人點的餐'; if (this.whyIs !== t) { this.whyIs = t; w.textContent = t; w.classList.remove('diff', 'shake'); this.boxAt = 0; }
  }
  /** 固定元件佔掉的地方，跟著 3D 走的卡片要避開 */
  measure(W, H) { this.W = W; this.H = H; this.boxAt = .25; this.boxes = []; for (const id of ['goal', 'tools', 'teach', 'stick', 'btnAct', 'btnThrow', 'btnDash', 'why']) { const e = $(id), r = e.getBoundingClientRect(); if (r.width && r.height && e.textContent + e.children.length) this.boxes.push({ l: r.left, t: r.top, r: r.right, b: r.bottom }); } for (const n of this.list) { const r = n.e.getBoundingClientRect(); this.boxes.push({ l: r.left, t: r.top, r: r.right, b: r.bottom }); } this.boxes.push({ l: W / 2 - 14, t: H / 2 - 14, r: W / 2 + 14, b: H / 2 + 14 }); this.y0 = 8; }

  /* ----- 點餐卡：先放對準的，再放離畫面中央近的；放不下就縮成小卡，再放不下只剩圖 ----- */
  tick(g) {
    let o = this.ticks.get(g.seat); if (o && o.id === g.id) return o; if (o) { o.e.remove(); o.stem.remove(); } const d = dishOf(g.dish), e = el('div', 'tick'), h = el('div', 'dish'), l = recipe(d), u = el('ul', 'parts' + (l.length < 2 ? ' one' : '')); h.append(ico(d.id), el('b', '', d.name)); for (const p of l) { const li = el('li'); li.append(ico(p.key), el('span', '', p.name)); u.append(li); } e.append(h, u); const stem = el('div', 'stem'); $('marks').append(stem, e); e.dataset.seat = g.seat;
    o = { id: g.id, e, stem, mode: '', size: {} }; for (const m of ['full', 'mini', 'dot']) { e.className = 'tick ' + m; o.size[m] = [e.offsetWidth, e.offsetHeight]; } o.wide = innerWidth; this.ticks.set(g.seat, o); return o;
  }
  orders(project, look, W, H) {
    const s = this.S.state, L = []; for (const [k, o] of this.ticks) { const g = s.guests[k]; if (!g || g.id !== o.id || g.state !== 'wait' || (o.wide >= 900) !== (W >= 900)) { o.e.remove(); o.stem.remove(); this.ticks.delete(k); } }
    const aim = this.S.aim(), at = aim?.startsWith('guest:') ? +aim.slice(6) : aim?.startsWith('cell:bar') ? +aim.slice(8) : -1;
    for (const g of vals(s.guests)) { if (g.state !== 'wait') continue; const q = guestAt(g), p = project(q.x, HEAD, q.z), o = this.tick(g); o.on = p.visible && p.x > -30 && p.x < W + 30 && p.y > -H * .4 && p.y < H; if (!o.on) { o.e.style.visibility = o.stem.style.visibility = 'hidden'; continue; } o.x = p.x; o.y = p.y; o.focus = g.seat === at; o.far = o.focus ? -1e6 : Math.abs(p.x - W / 2) - (o.mode === 'full' ? 36 : 0); L.push(o); }
    L.sort((a, b) => a.far - b.far); const base = this.place.b.length, fits = (modes, cap) => { this.place.b.length = base; const r = []; for (let i = 0; i < L.length; i++) { const o = L[i], [w, h] = o.size[modes[i]], p = this.place.find(o.x - w / 2, o.y - h - 9, w, h, i ? cap : 1e9); if (!p) return null; this.place.take(p, w, h); r.push(p); } return r; };
    const n = L.length, all = k => L.map((_, i) => i < k ? 'full' : 'mini'); let modes = all(n), r = n && fits(modes, this.wideOpen ? 90 : 50); this.wideOpen = !!r; if (n && !r) { modes = all(1); r = fits(modes, 1e9); } if (n && !r) { modes = L.map((_, i) => i ? 'dot' : 'full'); r = fits(modes, 1e9); } if (n && !r) { modes = L.map(() => 'mini'); r = fits(modes, 1e9); } if (n && !r) { modes = L.map(() => 'dot'); r = fits(modes, 1e9); }
    L.forEach((o, i) => { const p = r?.[i], v = p ? 'visible' : 'hidden'; o.e.style.visibility = v; if (!p) { o.stem.style.visibility = v; return; } const c = `tick ${modes[i]}${o.focus ? look?.verb === 'serve' ? ' focus ok' : ' focus' : ''}`; if (o.e.className !== c) o.e.className = c; o.mode = modes[i]; const [w, h] = o.size[o.mode]; o.e.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`; const sx = Math.max(p.x + 14, Math.min(p.x + w - 14, o.x)), len = o.y - p.y - h; o.stem.style.visibility = len > 3 && len < 300 ? 'visible' : 'hidden'; o.stem.style.height = Math.max(0, len - 4) + 'px'; o.stem.style.transform = `translate(${(sx - 1.5).toFixed(1)}px,${(p.y + h).toFixed(1)}px)`; });
  }

  /* ----- 鍋子熟度圈 ----- */
  /** 這一格現在要顯示什麼：{k 進度, c 顏色, i 圖示, t 文字, warn} */
  stage(it, cell, torched) {
    const pan = isPan(it) && cell.type === 'stove', l = partsOf(it).filter(cooks); if (!l.length || (!pan && !torched)) return null; const D = pan && !torched ? KINDS[it.kind].cook : TORCH.cook, B = pan && !torched ? HEAT.burn : TORCH.burn, F = pan && !torched ? HEAT.fire : TORCH.fire, S = pan && !torched ? HEAT.smoke : 2, h = pan && !torched ? it.heat || 0 : Math.max(...l.map(torchHeat));
    if (h < D) return { k: h / D, c: '#e39a22', i: I.heat, t: '' }; if (h < D + B) { const left = D + B - h; return left <= S ? { k: left / B, c: '#d3301a', i: I.fire, t: '快焦了', warn: 1 } : { k: left / B, c: '#2f8f6c', i: I.ok, t: '' }; } const left = D + B + F - h; return { k: Math.max(0, left / F), c: '#2b1c14', i: I.bad, t: left < F * .6 ? '快起火' : '焦了', warn: 1 };
  }
  heat(project) {
    const s = this.S.state, L = layoutOf(s).cells, on = new Set(), hot = new Set(vals(s.players).filter(p => p.hold?.verb === 'torch').map(p => p.hold.ref.slice(5))); this.alarm = [];
    for (const id in s.cells) { const c = s.cells[id]; if (!c.item && !c.fire) continue; const st = c.fire ? { k: c.fire.hp / FIRE.out, c: '#e2401c', i: I.fire, t: '著火', warn: 1 } : this.stage(c.item, L[id], hot.has(id)); if (!st) continue; const [x, y, z] = L[id].pos; const p = project(x, y + .34, z); if (st.warn && !(p.visible && p.x > 0 && p.x < innerWidth && p.y > 0 && p.y < innerHeight)) this.alarm.push({ x, z, fire: !!c.fire }); if (!p.visible || p.dist > 9) continue;
      let o = this.pans.get(id); if (!o) { const e = el('div', 'pan'), i = el('i'), b = el('b'); e.append(i, b); $('marks').append(e); this.pans.set(id, o = { e, i, b }); } if (o.svg !== st.i) { o.svg = st.i; o.i.replaceChildren(svg(st.i, 3)); o.i.style.color = st.c; } o.i.style.setProperty('--k', Math.min(1, st.k).toFixed(3)); o.i.style.setProperty('--c', st.c); set(o.b, st.t); o.e.classList.toggle('warn', !!st.warn); const w = 34 + (st.t ? 17 + st.t.length * 14.5 : 0), q = this.place.find(p.x - 17, p.y - 34, w, 34, 130); if (!q) { o.e.style.visibility = 'hidden'; on.add(id); continue; } this.place.take(q, w, 34); o.e.style.visibility = 'visible'; o.e.style.transform = `translate(${q.x.toFixed(1)}px,${q.y.toFixed(1)}px)`; on.add(id); }
    for (const [id, o] of this.pans) if (!on.has(id)) { o.e.remove(); this.pans.delete(id); }
  }
  /* ----- 隊友名牌 ----- */
  names(project) {
    const on = new Set(); for (const m of this.S.mates()) { const p = project(m.x, 2.02, m.z); if (!p.visible || p.dist < .5) continue; const t = m.on ? m.name : `${m.name}（斷線）`; let o = this.tags.get(m.id); if (!o) { const e = el('div', 'tag'); $('marks').append(e); this.tags.set(m.id, o = { e }); } if (o.t !== t) { o.t = t; o.e.textContent = t; o.e.classList.toggle('off', !m.on); o.w = o.e.offsetWidth; o.h = o.e.offsetHeight; } on.add(m.id); const q = this.place.find(p.x - o.w / 2, p.y - o.h, o.w, o.h, 70); o.e.style.visibility = q ? 'visible' : 'hidden'; if (!q) continue; this.place.take(q, o.w, o.h); o.e.style.transform = `translate(${q.x.toFixed(1)}px,${q.y.toFixed(1)}px)`; }
    for (const [id, o] of this.tags) if (!on.has(id)) { o.e.remove(); this.tags.delete(id); }
  }
  /** 這個位置在左邊還是右邊（正後方就挑近的那邊）；確定看不到時才呼叫 */
  side(x, z) { const me = this.S.self; let a = Math.atan2(-(x - me.x), -(z - me.z)) - me.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); return a > 0 ? 'L' : 'R'; }
  /** 畫面邊緣的提示：每邊一種只留一個 */
  edge(key, side, cls, text) { let o = this.sides.get(key); if (!side) { if (o) { o.e.remove(); this.sides.delete(key); } return; } if (!o) { o = { e: el('div') }; o.e.append(el('span')); $('edges').append(o.e); this.sides.set(key, o); } const c = `${side} ${cls}`; if (o.e.className !== c) o.e.className = c; set(o.e.firstChild, text); const p = this.place.find(side === 'L' ? 6 : innerWidth - 104, innerHeight * .4, 98, 30); o.e.style.top = (p ? p.y : innerHeight * .4) + 'px'; o.e.style.visibility = p && (side === 'L' ? p.x < 12 : p.x > innerWidth - 118) ? 'visible' : 'hidden'; if (p) this.place.take(p, 98, 30); }
  warn() { const c = { Lf: 0, Rf: 0, Ls: 0, Rs: 0 }; for (const a of this.alarm) { const s = this.side(a.x, a.z); if (s) c[s + (a.fire ? 'f' : 's')]++; } for (const s of ['L', 'R']) { this.edge(s + 'f', c[s + 'f'] ? s : null, 'fire', c[s + 'f'] > 1 ? `著火×${c[s + 'f']}` : '著火了'); this.edge(s + 's', c[s + 's'] ? s : null, 'smoke', c[s + 's'] > 1 ? `快焦×${c[s + 's']}` : '快焦了'); } }
}
export const hud = new Hud();
export const initHUD = S => hud.init(S);
