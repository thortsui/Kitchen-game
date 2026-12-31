// 權威狀態：格子、地上和飛行的東西、加熱、火、客人、錢、廚房分區。只有房主跑；不碰 DOM、three.js。
// 用固定步長 step(DT) 推進；玩家的動作走 act()，能不能做一律問 rules.js 的 interact()。狀態 state 是純資料，可以直接 JSON 化。
import { KINDS, ZONES, PAINTS, HEAT, TORCH, FIRE, RESTOCK, LOST, MOVE, THROW, ROB_SAFE, PAINT_TIME, GUEST, LIMIT, DT } from './config.js';
import { CELLS, SEATS, SEAT_ORDER, ROOM, SPAWN, layoutAt, layoutOf, stageOf, countOf, homesOf, fencesOf, fenceBox, fenceNear, isFree, nearestFree, guestAt, snapYaw } from './layout.js';
import { targetOf, interact, partsOf, workable, cooks, isFood, isVessel, isPan, isWare, isPart, heatAfter, torchHeat, openDishes, dishOf, UNLOCKS, goalOf, flyAt } from './rules.js';
export { DT };

const copy = o => JSON.parse(JSON.stringify(o)), r3 = v => Math.round(v * 1000) / 1000, vals = Object.values, STATIC = ['source', 'sink', 'trash'];

export class Sim {
  /** o：{ seed 亂數種子, total 一開始的累計營業額（直接是對應的階段，不會有完工事件）, state 要接回的狀態（snapshot() 的結果） } */
  constructor({ seed = 1, total = 0, state = null } = {}) {
    this.events = []; this.who = new Map(); this.pushed = new Map();
    if (state) { this.state = copy(state); for (const p of vals(this.state.players)) { p.on = false; p.hold = null; } return; }
    const s = this.state = { time: 0, seed: seed >>> 0, nextId: 1, total: Math.min(LIMIT.cash, total), stage: stageOf(total), cells: {}, players: {}, guests: {}, loose: {}, restock: [], spread: 0, nextGuest: GUEST.first, made: {}, gone: {} };
    this.fit(); for (const k in KINDS) this.supply(k); for (const f of layoutOf(s).fences) { const it = this.make('fence'); s.loose[it.id] = { item: it, x: f.x, y: 0, z: f.z, yaw: f.yaw }; }
  }
  /** 完整狀態的複本 */
  snapshot() { return copy(this.state); }
  /** 事件：{t 種類, …}。session 每次更新後取走 */
  emit(t, o) { this.events.push({ t, ...o }); }
  drain() { const e = this.events; this.events = []; return e; }
  rnd() { let t = this.state.seed = this.state.seed + 0x6D2B79F5 >>> 0; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  between([a, b]) { return a + (b - a) * this.rnd(); }

  /* ================= 物品的產生與消失（只有 make、end 兩個入口，所以數得清楚） ================= */
  make(kind) { const s = this.state, K = KINDS[kind], it = { id: s.nextId++, kind }; s.made[kind] = (s.made[kind] || 0) + 1; if (K.type === 'food') { it.cut = 'whole'; it.cook = 'raw'; } if (K.type === 'vessel') it.items = []; if (K.tool?.paint) it.color = 0; return it; }
  /** 消失：裡面的料一起；數量固定的東西（盤碗、菜板、磚頭…）排進補貨 */
  end(it) { const s = this.state; for (const i of it.items || []) this.end(i); s.gone[it.kind] = (s.gone[it.kind] || 0) + 1; if (KINDS[it.kind].count) s.restock.push({ kind: it.kind, t: RESTOCK }); }
  /** 補到這個階段該有的數量，放在原位 */
  supply(kind) { const s = this.state, K = KINDS[kind]; if (!K.count || K.type === 'fence') return; const have = (s.made[kind] || 0) - (s.gone[kind] || 0) + s.restock.filter(r => r.kind === kind).length; for (let i = have; i < countOf(kind, s.stage); i++) { const it = this.make(kind), h = homesOf(kind, s.stage).filter(id => !s.cells[id].item && !s.cells[id].fire).pop(); K.rack ? s.cells[K.rack].stack.push(it) : h ? s.cells[h].item = it : this.rehome(it, 0, 0); } }
  /** 空的、沒著火的檯面，離 (x,z) 最近的 */
  spare(x, z) { let b = null, d = 1e9; for (const c of vals(layoutOf(this.state).cells)) { if (c.type !== 'counter') continue; const q = this.state.cells[c.id]; if (q.item || q.fire) continue; const e = Math.hypot(c.pos[0] - x, c.pos[2] - z); if (e < d) { d = e; b = c.id; } } return b; }
  vacant(kind) { return homesOf(kind, this.state.stage).find(id => !this.state.cells[id].item && !this.state.cells[id].fire); }
  /** 放回：先原位，再最近的空檯面，都沒有才放地上。回傳放到哪（ref） */
  rehome(it, x, z) {
    const s = this.state; if (it.kind === 'fence') { const l = layoutOf(s).fences, h = l.find(f => !fencesOf(s).some(l => Math.hypot(l.x - f.x, l.z - f.z) < .1)) || l[0], f = fenceNear(h.x, h.z, h.yaw, s) || h; s.loose[it.id] = { item: it, x: r3(f.x), y: 0, z: r3(f.z), yaw: f.yaw }; return 'floor:' + it.id; }
    const h = this.vacant(it.kind) || this.spare(x, z); if (h) { s.cells[h].item = it; return 'cell:' + h; } this.lay(it, x, z); return 'floor:' + it.id;
  }
  /** 放在地上 */
  lay(it, x, z, yaw = 0) {
    const s = this.state; if (it.kind === 'fence') { const f = fenceNear(x, z, snapYaw(yaw), s); if (!f) { this.rehome(it, x, z); return; } x = f.x; z = f.z; yaw = f.yaw; } else { const p = nearestFree(x, z, .16, s); x = p.x; z = p.z; }
    s.loose[it.id] = { item: it, x: r3(x), y: 0, z: r3(z), yaw: r3(yaw), at: r3(s.time) }; const junk = vals(s.loose).filter(l => !l.v && isPart(l.item) && !KINDS[l.item.kind].count); if (junk.length > LIMIT.loose) { const o = junk.sort((a, b) => a.at - b.at || a.item.id - b.item.id)[0]; delete s.loose[o.item.id]; this.end(o.item); this.emit('gone', { id: o.item.id, kind: o.item.kind, x: o.x, y: 0, z: o.z }); }
  }

  /* ================= 廚房分區 ================= */
  /** 讓 state.cells 和目前階段的格子一致；回傳從消失的格子收下來的東西 */
  fit() { const s = this.state, L = layoutOf(s).cells, out = []; for (const id in s.cells) if (!L[id]) { const c = s.cells[id]; if (c.item) out.push(c.item); delete s.cells[id]; } for (const id in L) if (!s.cells[id] && !STATIC.includes(L[id].type)) s.cells[id] = L[id].type === 'rack' ? { stack: [] } : { item: null }; return out; }
  /** 下一區完工：格子和牆換成新階段，工具搬到工具角，人和地上的東西讓開，圍欄圍到下一區（全部蓋好就收到工具角） */
  advance() {
    const s = this.state, Z = ZONES[s.stage]; s.stage++; const kept = this.fit(), next = ZONES[s.stage] || null;
    const fences = vals(s.loose).filter(l => l.item.kind === 'fence' && !l.v); for (const l of fences) delete s.loose[l.item.id];
    for (const p of vals(s.players)) if (!isFree(p.x, p.z, MOVE.r - .01, s)) { const q = nearestFree(p.x, p.z, MOVE.r, s); p.x = r3(q.x); p.z = r3(q.z); this.emit('move', { p: p.id, x: p.x, z: p.z, why: 'built' }); }
    for (const it of kept) this.rehome(it, 0, 0); for (const k in KINDS) this.supply(k); for (const l of fences) this.rehome(l.item, 0, 0);
    for (const l of vals(s.loose)) if (!l.v && !l.out && l.item.kind !== 'fence' && !isFree(l.x, l.z, .15, s)) { const q = nearestFree(l.x, l.z, .16, s); l.x = r3(q.x); l.z = r3(q.z); }
    this.emit('built', { zone: Z.id, name: Z.name, stage: s.stage, tools: Z.tools, next: next ? next.id : null, nextTools: next ? next.tools : [] });
  }

  /* ================= 玩家 ================= */
  /** who：這支裝置的隨機代號，同一支只算一次錢 */
  addPlayer(id, { cash = 0, name = '玩家' + id, skin = (id - 1) % 6, who = 0 } = {}) {
    const s = this.state, o = s.players[id]; if (who) this.who.set(+id, who); else this.who.delete(+id);
    if (o) { o.on = true; o.name = name; o.skin = skin; o.cash = cash; } else { const q = SPAWN[(id - 1) % SPAWN.length], p = nearestFree(q.x, q.z, MOVE.r, s); s.players[id] = { id: +id, name, skin, on: true, cash, x: r3(p.x), z: r3(p.z), yaw: q.yaw, pitch: 0, charge: 0, dash: false, held: null, hold: null, safe: 0 }; } this.tally(); return s.players[id];
  }
  /** 斷線或回來：東西先留在手上，還可以被搶 */
  setOn(id, on) { const p = this.state.players[id]; if (p) { p.on = on; if (!on) this.halt(p); this.tally(); } }
  /** 真的離開：手上的東西放回原位或空檯面 */
  removePlayer(id) { const s = this.state, p = s.players[id]; if (!p) return; delete s.players[id]; this.who.delete(+id); this.pushed.delete(+id); if (p.held) { const at = this.rehome(p.held, p.x, p.z); this.emit('back', { id: p.held.id, kind: p.held.kind, ref: at }); } }
  /** 全房間的累計營業額：在場的人相加，只增不減；變多就檢查解鎖和完工 */
  tally() {
    const s = this.state, m = new Map(); for (const p of vals(s.players)) if (p.on) { const k = this.who.get(p.id) || 'id' + p.id; m.set(k, Math.max(m.get(k) || 0, p.cash)); } const v = Math.min(LIMIT.cash, [...m.values()].reduce((a, b) => a + b, 0)), old = s.total; if (v <= old) return; s.total = v;
    while (s.stage < stageOf(v)) this.advance(); const l = UNLOCKS.filter(u => u.what !== 'zone' && u.at > old && u.at <= v); if (l.length) this.emit('unlock', { list: l.map(({ what, id, name }) => ({ what, id, name })), total: v }); this.emit('progress', { total: v, goal: goalOf(v) });
  }
  halt(p, done = false) { if (!p.hold) return; const { verb, ref } = p.hold; p.hold = null; this.emit('holdend', { p: p.id, verb, ref, done }); }
  hands(p, it) { p.held = it; this.halt(p); }

  /* ================= 動作 ================= */
  /** a：{a:'press', ref, v? 畫面上看到的動作}、{a:'stop'}、{a:'throw', yaw, pitch, power, it? 手上那件的編號}。回傳 {ok:1,…} 或 {no:代碼, why} */
  act(id, a) {
    const s = this.state, p = s.players[id]; if (!p || !p.on) return { no: 'gone', why: '還沒進店' }; if (a.a === 'stop') { this.halt(p); return { ok: 1 }; } if (a.a === 'throw') return this.toss(p, a); if (a.a !== 'press') return { no: 'bad', why: '沒有這個動作' };
    const T = targetOf(s, a.ref, id), r = interact(p.held, T, { total: s.total, reach: MOVE.reach + MOVE.slack }); if (!r.ok) { this.halt(p); if (r.shake) this.emit('shake', { p: p.id, seat: T.guest.seat, missing: r.judge.missing, extra: r.judge.extra, ware: r.judge.ware }); return { no: 'cant', why: r.why }; }
    if (a.v && a.v !== r.verb) return { no: 'changed', why: '東西剛剛被動過了' }; this.halt(p);
    if (r.hold) { p.hold = { verb: r.verb, ref: a.ref, t: 0, need: r.hold === Infinity ? 0 : r.hold, it: T.item ? T.item.id : 0 }; this.emit('hold', { p: p.id, verb: r.verb, ref: a.ref, tool: p.held.kind, ...(r.tool && { fx: r.tool.fx }) }); return { ok: 1, verb: r.verb, hold: true }; }
    this.run(p, T, r, a.ref); return { ok: 1, verb: r.verb };
  }
  run(p, T, r, ref) {
    const s = this.state, c = T.cell && s.cells[T.cell.id], it = T.item, h = p.held, say = (t, o) => this.emit(t, { p: p.id, ref, ...o });
    switch (r.verb) {
      case 'take': this.hands(p, this.make(T.cell.kind)); say('take', { kind: T.cell.kind }); break;
      case 'grab': { const got = T.stack ? c.stack.pop() : it; if (!T.stack) c.item = null; this.hands(p, got); say('grab', { kind: got.kind }); break; }
      case 'food': this.hands(p, this.pull(it)[0]); say('grab', { kind: p.held.kind }); break;
      case 'pick': delete s.loose[it.id]; this.hands(p, it); say('grab', { kind: it.kind }); break;
      case 'put': this.hands(p, null); T.stack ? c.stack.push(h) : c.item = h; say('put', { kind: h.kind }); break;
      case 'fence': { const f = T.spot; this.hands(p, null); s.loose[h.id] = { item: h, x: r3(f.x), y: 0, z: r3(f.z), yaw: f.yaw }; say('put', { kind: 'fence' }); break; }
      case 'add': this.hands(p, null); this.pour(it, [h]); say('add', { kind: h.kind, into: it.kind }); break;
      case 'pour': { const l = this.pull(h); this.pour(it, l); say('pour', { from: h.kind, into: it.kind, kinds: l.map(i => i.kind) }); break; }
      case 'scoop': { const l = isVessel(it) ? this.pull(it) : [it]; if (!isVessel(it)) c.item = null; this.pour(h, l); say('pour', { from: isVessel(it) ? it.kind : 'counter', into: h.kind, kinds: l.map(i => i.kind) }); break; }
      case 'work': this.work(p, T, r.tool, ref); break;
      case 'dye': for (const i of partsOf(it)) i.paint = h.color; say('dye', { color: h.color }); h.color = (h.color + 1) % PAINTS.length; break;
      case 'splash': this.splash(h, T.guest || s.players[T.id], T.guest ? 'guest:' + T.guest.seat : 'player:' + T.id, p.id); break;
      case 'dump': { const l = this.pull(h); say('dump', { from: h.kind, kinds: l.map(i => i.kind) }); for (const i of l) this.end(i); break; }
      case 'trash': this.hands(p, null); this.end(h); say('trash', { kind: h.kind }); break;
      case 'wash': delete h.dirty; say('washed', { kind: h.kind }); break;
      case 'steal': { const q = s.players[T.id], got = q.held; this.hands(q, null); q.safe = r3(s.time + ROB_SAFE); this.hands(p, got); say('steal', { from: q.id, kind: got.kind }); break; }
      case 'pass': this.hands(p, null); this.hands(s.players[T.id], h); say('pass', { to: T.id, kind: h.kind }); break;
      case 'serve': this.serve(p, T, r.judge, ref); break;
      default: throw new Error('沒有實作的動作 ' + r.verb);
    }
  }
  /** 倒出全部的料 */
  pull(c) { const l = c.items; c.items = []; delete c.heat; return l; }
  pour(c, l) { const had = c.items.length; c.items.push(...l); if (isPan(c)) c.heat = heatAfter(c, had, l.length); }
  /** 工具處理完成；side＝連左右兩格一起 */
  work(p, T, tool, ref) {
    const s = this.state, done = [], broke = []; for (const id of [T.cell.id, ...(tool.side ? layoutOf(s).side[T.cell.id] || [] : [])]) {
      const c = s.cells[id], it = c.item; if (c.fire || !it || !tool.targets.includes(it.kind)) continue; const l = it.items.filter(workable); if (!l.length) continue; for (const i of l) i.cut = tool.cut; done.push({ cell: id, kinds: l.map(i => i.kind), in: it.kind });
      if (tool.breaks === it.kind) { c.item = this.pull(it)[0]; this.end(it); broke.push(id); }
    }
    this.emit('work', { p: p.id, ref, tool: p.held.kind, fx: tool.fx, cut: tool.cut, done }); for (const cell of broke) this.emit('snap', { cell, kind: tool.breaks });
  }
  splash(can, who, ref, by) { if (!who) return; who.paint = { c: can.color, until: r3(this.state.time + PAINT_TIME) }; this.emit('splash', { p: by, ref, color: can.color }); can.color = (can.color + 1) % PAINTS.length; }
  serve(p, T, j, ref) {
    const s = this.state, g = T.guest, d = dishOf(g.dish), h = p.held; this.hands(p, null); s.cells[T.cell.id].item = h; g.state = 'eat'; g.t = 0; g.by = p.id; g.react = null; g.next = j.reacts; g.last = Math.max(GUEST.eat, GUEST.bite + .5 + Math.max(0, ...j.reacts.map(r => r.time)));
    p.cash = Math.min(LIMIT.cash, p.cash + d.price); this.emit('serve', { p: p.id, seat: g.seat, ref, dish: d.id }); this.emit('pay', { p: p.id, v: d.price, dish: d.id, seat: g.seat }); this.tally();
  }

  /* ================= 丟 ================= */
  toss(p, { yaw, pitch, power, it }) {
    const h = p.held; if (!h || (it && h.id !== it)) return { no: 'gone', why: '手上沒有東西' }; if (![yaw, pitch, power].every(Number.isFinite)) return { no: 'bad', why: '方向不對' };
    pitch = Math.max(-1.5, Math.min(1.5, pitch)); power = Math.max(0, Math.min(1, power)); const c = Math.cos(pitch), v = THROW.min + THROW.more * power, dx = -Math.sin(yaw), dz = -Math.cos(yaw), f = Math.min(THROW.from, THROW.from * c + .1);
    this.hands(p, null); this.fly(h, p.x + dx * f, MOVE.eye - .15, p.z + dz * f, [dx * c * v, Math.sin(pitch) * v + THROW.up, dz * c * v], { by: p.id, yaw: r3(yaw) }); this.emit('throw', { p: p.id, id: h.id, kind: h.kind, power: r3(power) }); return { ok: 1, verb: 'throw', id: h.id };
  }
  /** b：已經撞過東西，只會往下掉，不再接住、不再落進容器 */
  fly(it, x, y, z, v, o = {}) { this.state.loose[it.id] = { item: it, x: r3(x), y: r3(y), z: r3(z), v: v.map(r3), t0: r3(this.state.time), ...o }; }
  /** 從 q 彈到地上的 (tx,tz) */
  bounce(l, q, tx, tz) { const T = .5; this.fly(l.item, q.x, q.y, q.z, [(tx - q.x) / T, (THROW.g * T * T / 2 - q.y) / T, (tz - q.z) / T], { by: l.by, yaw: l.yaw, b: true }); }
  /** 第一次撞到東西：盤碗碎掉、容器裡的料灑掉。回傳 true＝這一件沒了 */
  impact(l, q) {
    const it = l.item, at = { x: r3(q.x), y: r3(Math.max(0, q.y)), z: r3(q.z) }; if (isWare(it)) { delete this.state.loose[it.id]; this.emit('smash', { id: it.id, kind: it.kind, dirty: !!it.dirty, kinds: it.items.map(i => i.kind), ...at }); this.end(it); return true; }
    if (isVessel(it) && it.items.length) { const l = this.pull(it); this.emit('spill', { from: it.kind, kinds: l.map(i => i.kind), ...at }); for (const i of l) this.end(i); } return false;
  }
  flights(dt) {
    const s = this.state; for (const id of Object.keys(s.loose)) for (let k = 1; k <= 2; k++) { const l = s.loose[id]; if (!l || !l.v) break; if (this.flight(l, flyAt(l, s.time - dt + dt * (k - 1) / 2), flyAt(l, s.time - dt + dt * k / 2))) break; }
    for (const l of vals(s.loose)) if (l.out && s.time >= l.until) { delete s.loose[l.item.id]; const ref = this.rehome(l.item, 0, 1); this.emit('back', { id: l.item.id, kind: l.item.kind, ref }); }
  }
  /** 飛一小段 a → q；撞到、接住、落地時回傳 true */
  flight(l, a, q) {
    const s = this.state, L = layoutOf(s), it = l.item, v = l.v, wide = it.kind === 'fence' ? .3 : .1, paint = KINDS[it.kind].tool?.paint;
    if (!l.b) {
      for (const p of vals(s.players)) { if (p.id === l.by || !p.on || q.y > 2 || q.y < .1) continue; const d = Math.hypot(p.x - q.x, p.z - q.z);
        if (!p.held && d < THROW.catchR) { delete s.loose[it.id]; this.hands(p, it); this.emit('catch', { p: p.id, from: l.by, id: it.id, kind: it.kind }); return true; }
        if (d < THROW.hitR) { const n = Math.hypot(v[0], v[2]) || 1; this.emit('knock', { p: p.id, x: r3(v[0] / n), z: r3(v[2] / n), d: THROW.kick, why: 'hit', kind: it.kind }); if (paint) this.splash(it, p, 'player:' + p.id, l.by); this.bounce(l, q, q.x - v[0] / n * .5, q.z - v[2] / n * .5); return true; } }
      for (const g of vals(s.guests)) { const p = guestAt(g); if (q.y > 1.75 || Math.hypot(p.x - q.x, p.z - q.z) > .34) continue; this.emit('startle', { seat: g.seat, kind: it.kind, p: l.by }); if (paint) this.splash(it, g, 'guest:' + g.seat, l.by); if (!this.impact(l, q)) this.bounce(l, q, q.x, q.z - .3); return true; }
    }
    /* 牆和天花板 */
    if (Math.abs(q.x) > ROOM.x - wide || Math.abs(q.z) > ROOM.z - wide) { this.emit('thud', { kind: it.kind, x: r3(q.x), y: r3(q.y), z: r3(q.z) }); if (this.impact(l, q)) return true; const lx = ROOM.x - wide - .01, lz = ROOM.z - wide - .01, ox = Math.abs(q.x) > lx, oz = Math.abs(q.z) > lz; this.fly(it, Math.max(-lx, Math.min(lx, q.x)), Math.max(0, q.y), Math.max(-lz, Math.min(lz, q.z)), [ox ? -v[0] * .3 : v[0] * .6, Math.min(0, v[1] - THROW.g * (s.time - l.t0)) * .5, oz ? -v[2] * .3 : v[2] * .6], { by: l.by, yaw: l.yaw, ...(l.b && { b: true }) }); return true; }
    if (q.y > ROOM.h - .1 && q.y > a.y) { this.fly(it, q.x, ROOM.h - .1, q.z, [v[0] * .7, -.3, v[2] * .7], { by: l.by, yaw: l.yaw, ...(l.b && { b: true }) }); return true; }
    /* 家具、圍欄 */
    if (!l.b) {
      for (let i = 0; i < L.solids.length; i++) { const b = L.solids[i]; if (q.x < b.x0 || q.x > b.x1 || q.z < b.z0 || q.z > b.z1 || q.y >= b.h) continue; return a.y >= b.h - .02 ? this.land(l, q, L.tops[i], b) : this.side(l, a, q); }
      for (const f of fencesOf(s)) { const b = fenceBox(f); if (q.x > b.x0 - .06 && q.x < b.x1 + .06 && q.z > b.z0 - .06 && q.z < b.z1 + .06 && q.y < b.h) return this.side(l, a, q); }
    }
    if (q.y > 0) return false;
    /* 落地 */
    if (this.impact(l, q)) return true; delete s.loose[it.id]; if (q.z > ROOM.front) { if (KINDS[it.kind].count) s.loose[it.id] = { item: it, x: r3(q.x), y: 0, z: r3(Math.max(ROOM.out, q.z)), yaw: l.yaw || 0, out: true, until: r3(s.time + LOST) }; else { this.end(it); this.emit('gone', { id: it.id, kind: it.kind, x: r3(q.x), y: 0, z: r3(q.z) }); } return true; }
    this.lay(it, q.x, q.z, l.yaw || 0); const n = s.loose[it.id]; this.emit('drop', { id: it.id, kind: it.kind, x: n ? n.x : r3(q.x), z: n ? n.z : r3(q.z) }); return true;
  }
  side(l, a, q) { this.emit('thud', { kind: l.item.kind, x: r3(q.x), y: r3(q.y), z: r3(q.z) }); if (this.impact(l, q)) return true; const n = Math.hypot(l.v[0], l.v[2]) || 1; this.bounce(l, { ...a, y: Math.max(.05, a.y) }, a.x - l.v[0] / n * .35, a.z - l.v[2] / n * .35); return true; }
  /** 落在家具上：能放就放（和手上拿著一樣的規則），不能放就彈到前面的地上 */
  land(l, q, cells, b) {
    const s = this.state, it = l.item; let c = null, d = 1e9; for (const x of cells) { const e = Math.hypot(x.pos[0] - q.x, x.pos[2] - q.z); if (e < d) { d = e; c = x; } } if (this.impact(l, { ...q, y: b.h })) return true;
    if (c) { const ref = 'cell:' + c.id, T = targetOf(s, ref, 0), r = interact(it, T, { total: s.total, thrown: true }); if (r.ok && ['add', 'put', 'trash'].includes(r.verb)) { delete s.loose[it.id]; if (r.verb === 'add') this.pour(T.item, [it]); else if (r.verb === 'trash') this.end(it); else s.cells[c.id].item = it; this.emit('land', { p: l.by, ref, id: it.id, kind: it.kind, into: r.verb === 'add' ? T.item.kind : null, verb: r.verb }); return true; } }
    const f = c ? { x: c.stand[0], z: c.stand[1] } : nearestFree(q.x, q.z, .2, s); this.emit('thud', { kind: it.kind, x: r3(q.x), y: b.h, z: r3(q.z) }); this.bounce(l, { ...q, y: b.h + .02 }, f.x + (this.rnd() - .5) * .3, f.z + (this.rnd() - .5) * .3); return true;
  }

  /* ================= 每一步 ================= */
  step(dt = DT) {
    const s = this.state; s.time += dt; this.holds(dt); this.heating(dt); this.fires(dt); this.flights(dt);
    for (const r of [...s.restock]) { r.t -= dt; if (r.t > 0) continue; const K = KINDS[r.kind], id = K.rack || this.vacant(r.kind) || this.spare(0, 0); if (!id) { r.t = 1; continue; } s.restock.splice(s.restock.indexOf(r), 1); const it = this.make(r.kind); K.rack ? s.cells[id].stack.push(it) : s.cells[id].item = it; this.emit('restock', { kind: r.kind, ref: 'cell:' + id }); }
    this.visitors(dt); for (const q of [...vals(s.players), ...vals(s.guests)]) if (q.paint && s.time >= q.paint.until) delete q.paint;
  }
  /** 按住的動作：每一步都重新問規則，條件一變就停 */
  holds(dt) {
    const s = this.state; for (const p of vals(s.players)) {
      const h = p.hold; if (!h) continue; const T = targetOf(s, h.ref, p.id), r = interact(p.held, T, { total: s.total, reach: MOVE.reach + MOVE.slack }); if (!r.ok || r.verb !== h.verb || (T.item ? T.item.id : 0) !== h.it) { this.halt(p); continue; } h.t += dt;
      if (h.verb === 'spray') { const c = s.cells[T.cell.id]; c.fire.hp -= dt; c.fire.wet = s.time; if (c.fire.hp <= 0) { delete c.fire; if (T.item && isPan(T.item) && T.item.items.some(cooks)) T.item.heat = KINDS[T.item.kind].cook + HEAT.burn; for (const i of partsOf(T.item)) if (i.heat) i.heat = TORCH.cook + TORCH.burn; this.emit('out', { cell: T.cell.id, p: p.id }); this.halt(p, true); } }
      else if (h.verb === 'torch') this.burn(p, T, dt); else if (h.t >= h.need - 1e-9) { this.halt(p, true); this.run(p, T, r, h.ref); }
    }
  }
  ripe(it, to) { if (it.cook === 'burnt' || it.cook === to) return false; it.cook = to; return true; }
  burn(p, T, dt) {
    const it = T.item, l = partsOf(it).filter(cooks); let fire = false, ev = null; for (const i of l) { i.heat = torchHeat(i) + dt; if (i.heat >= TORCH.cook + TORCH.burn) { if (this.ripe(i, 'burnt')) ev = 'burnt'; } else if (i.heat >= TORCH.cook && this.ripe(i, 'cooked')) ev ||= 'cooked'; if (i.heat >= TORCH.cook + TORCH.burn + TORCH.fire) fire = true; }
    if (isPan(it)) { const D = KINDS[it.kind].cook; if (l.some(i => i.cook === 'burnt')) it.heat = Math.max(it.heat || 0, D + HEAT.burn); else if (l.every(i => i.cook === 'cooked')) it.heat = Math.max(it.heat || 0, D); }
    if (ev) this.emit(ev, { cell: T.cell.id, kind: it.kind, by: 'torch', p: p.id }); if (fire && this.ignite(T.cell.id, 'fire')) this.halt(p);
  }
  heating(dt) {
    const s = this.state, L = layoutOf(s).cells; for (const id in s.cells) { if (L[id].type !== 'stove') continue; const c = s.cells[id], it = c.item; if (!it || c.fire || !it.items.some(cooks)) continue; const D = KINDS[it.kind].cook, a = it.heat || 0, b = it.heat = a + dt, pass = v => a < v && b >= v, l = it.items.filter(cooks);
      if (b >= D && b < D + HEAT.burn && l.map(i => this.ripe(i, 'cooked')).some(Boolean)) this.emit('cooked', { cell: id, kind: it.kind }); if (pass(D + HEAT.burn - HEAT.smoke)) this.emit('smoke', { cell: id, kind: it.kind }); if (b >= D + HEAT.burn && l.map(i => this.ripe(i, 'burnt')).some(Boolean)) this.emit('burnt', { cell: id, kind: it.kind }); if (b >= D + HEAT.burn + HEAT.fire) { it.heat = D + HEAT.burn + HEAT.fire; this.ignite(id, 'fire'); } }
  }
  burning() { return Object.keys(this.state.cells).filter(id => this.state.cells[id].fire); }
  /** 起火：上面的食材變焦。放著滅火器的那一格不會著火，不然滅火器拿不起來，火就永遠滅不掉 */
  ignite(id, ev) {
    const s = this.state, c = s.cells[id], n = this.burning().length; if (c.fire || n >= FIRE.max || c.item?.kind === 'extinguisher') return false; if (!n) s.spread = FIRE.spread; c.fire = { hp: FIRE.out, wet: 0 }; for (const i of partsOf(c.item).filter(cooks)) i.cook = 'burnt'; if (c.item && isPan(c.item) && c.item.items.some(cooks)) c.item.heat = KINDS[c.item.kind].cook + HEAT.burn; this.emit(ev, { cell: id }); return true;
  }
  fires(dt) {
    const s = this.state, l = this.burning(), L = layoutOf(s); if (!l.length) return; for (const id of l) { const f = s.cells[id].fire; if (s.time - f.wet > .1) f.hp = Math.min(FIRE.out, f.hp + FIRE.regrow * dt); } s.spread -= dt;
    if (s.spread <= 0) { s.spread = FIRE.spread; const o = [...new Set(l.flatMap(id => L.near[id]))].filter(id => !s.cells[id].fire && s.cells[id].item?.kind !== 'extinguisher'); if (o.length) this.ignite(o[Math.floor(this.rnd() * o.length)], 'spread'); }
    for (const p of vals(s.players)) { if (!p.on || s.time - (this.pushed.get(p.id) ?? -9) < FIRE.pushEvery) continue; for (const id of l) { const [x, , z] = CELLS[id].pos, d = Math.hypot(p.x - x, p.z - z); if (d >= FIRE.push) continue; this.pushed.set(p.id, s.time); this.emit('knock', { p: p.id, x: r3(d > .01 ? (p.x - x) / d : 0), z: r3(d > .01 ? (p.z - z) / d : 1), d: FIRE.kick, why: 'fire' }); break; } }
  }
  visitors(dt) {
    const s = this.state, all = vals(s.guests); for (const g of all) {
      g.t += dt; if (g.state === 'in') { if (guestAt(g).done) { g.state = 'wait'; g.t = 0; this.emit('sit', { seat: g.seat, dish: g.dish }); } } else if (g.state === 'out') { if (guestAt(g).done) delete s.guests[g.seat]; }
      else if (g.state === 'eat') { if (g.next && g.t >= GUEST.bite) { g.react = g.next.length ? g.next : null; g.next = null; if (g.react) this.emit('react', { seat: g.seat, list: g.react }); } if (g.t >= g.last) { const it = s.cells[SEATS[g.seat].cell].item; for (const i of this.pull(it)) this.end(i); it.dirty = true; g.state = 'out'; g.t = 0; g.react = null; this.emit('left', { seat: g.seat }); } }
    }
    const n = vals(s.players).filter(p => p.on).length; if (!n) return; s.nextGuest -= dt; if (s.nextGuest > 0) return; const seat = SEAT_ORDER.slice(0, n > 1 ? GUEST.team : GUEST.solo).filter(i => !s.guests[i]); if (!seat.length) { s.nextGuest = 1; return; }
    s.nextGuest = this.between(GUEST.gap); const at = seat[Math.floor(this.rnd() * seat.length)], open = openDishes(s.total), top = open[open.length - 1], bag = open.length > 1 ? [...open, ...Array(GUEST.newest - 1).fill(top)] : open, used = new Set(all.map(g => g.look)), free = [...Array(GUEST.looks).keys()].filter(i => !used.has(i));
    s.guests[at] = { id: s.nextId++, seat: at, look: free[Math.floor(this.rnd() * free.length)] ?? 0, dish: bag[Math.floor(this.rnd() * bag.length)].id, state: 'in', t: 0 }; this.emit('come', { seat: at, dish: s.guests[at].dish });
  }

  /* ================= 自我檢查（測試用） ================= */
  /** 物品守恆、一格一物、一手一物、階段和格子一致、沒有怪數字。正常回傳 null，否則回傳問題說明 */
  audit() {
    const s = this.state, L = layoutAt(s.stage), seen = new Set(), n = {}; let bad = null; const err = m => { bad ||= m; }, see = (it, where, inside) => {
      if (!it) return; if (Array.isArray(it) || !KINDS[it.kind]) return err('不是物品：' + where); if (seen.has(it.id)) err(`重複 ${it.kind}#${it.id} 在 ${where}`); seen.add(it.id); n[it.kind] = (n[it.kind] || 0) + 1; if (isFood(it) && (!['whole', 'chopped', 'mashed'].includes(it.cut) || !['raw', 'cooked', 'burnt'].includes(it.cook))) err('食材狀態不對');
      if (inside && !isPart(it)) err(`${where} 裡面有 ${it.kind}`); if (isVessel(it)) { if (it.items.length > KINDS[it.kind].max) err(`${it.kind} 裝太多`); if (it.dirty && it.items.length) err('髒盤裡有東西'); for (const i of it.items) see(i, where + '>' + it.kind, true); }
    };
    if (s.stage < stageOf(s.total)) err('階段落後'); for (const id in L.cells) if (!STATIC.includes(L.cells[id].type) && !s.cells[id]) err('少了格子 ' + id);
    for (const id in s.cells) { const c = s.cells[id], C = L.cells[id]; if (!C) { err('這個階段不該有格子 ' + id); continue; } if (c.stack) for (const i of c.stack) { see(i, id); if (i.kind !== C.kind || i.dirty || i.items.length) err('盤碗架上不該有這個'); } else { see(c.item, id); if (c.item && ((C.type === 'stove' && !isPan(c.item)) || (C.type === 'home' && c.item.kind !== C.kind) || (C.type === 'bar' && !isWare(c.item)) || c.item.kind === 'fence')) err(`${id} 上不該有 ${c.item.kind}`); } if (c.fire && !L.near[id]) err('不該著火的地方著火'); }
    for (const k in s.players) { const p = s.players[k]; see(p.held, '玩家' + k); if (p.hold && !p.held) err('空手卻按住'); } for (const k in s.loose) { const l = s.loose[k]; see(l.item, '地上'); if (+k !== l.item.id) err('地上編號不符'); if (!l.v && !l.out && l.item.kind !== 'fence' && !isFree(l.x, l.z, .1, { stage: s.stage, loose: {} })) err(`${l.item.kind} 卡在家具裡`); } if (this.burning().length > FIRE.max) err('火太多格');
    for (const k in KINDS) { const have = n[k] || 0, m = (s.made[k] || 0) - (s.gone[k] || 0), c = countOf(k, s.stage); if (have !== m) err(`${k} 不守恆：場上 ${have}，應該 ${m}`); if (KINDS[k].count && have + s.restock.filter(r => r.kind === k).length !== c) err(`${k} 總數不是 ${c}`); }
    (function walk(o, path) { if (typeof o === 'number' && !Number.isFinite(o)) err('怪數字 ' + path); else if (o === undefined) err('undefined ' + path); else if (o && typeof o === 'object') for (const k in o) walk(o[k], path + '.' + k); })(s, ''); return bad;
  }
}
