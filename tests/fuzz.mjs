// 隨機亂按：多個種子，每一步檢查物品守恆、一格一物、一手一物、沒有怪數字、人沒有卡住。用法：node tests/fuzz.mjs [種子數=12] [步數=6000]
import { ok, end, rng } from './lib.mjs';
import { Sim } from '../js/sim.js';
import { MOVE, GUEST } from '../js/config.js';
import { walk, isFree, nearestFree, layoutOf } from '../js/layout.js';
import { aim, look, spots, dishOf } from '../js/rules.js';
const seeds = +process.argv[2] || 12, steps = +process.argv[3] || 6000, seen = {}, ev = {}, RARE = ['work', 'wash', 'spray', 'torch', 'pour', 'dye', 'serve', 'food', 'scoop', 'add'];
for (let seed = 1; seed <= seeds; seed++) {
  const R = rng(seed * 7919), pick = l => l[Math.floor(R() * l.length)], start = pick([0, 400, 500, 1400, 1500]), s = new Sim({ seed, total: start }); s.addPlayer(1, { cash: start }); let bad = null, stuck = 0, n = 1; const vel = {}; let paid = 0;
  for (let i = 0; i < steps && !bad; i++) {
    if (R() < .004 && n < 6) { const id = [2, 3, 4, 5, 6].find(k => !s.state.players[k]); if (id) { s.addPlayer(id, { cash: Math.floor(R() * 300) }); n++; } } if (R() < .002 && n > 1) { const id = pick(Object.keys(s.state.players).filter(k => k !== '1')); s.removePlayer(+id); n--; } if (R() < .003) { const id = pick(Object.keys(s.state.players)); s.setOn(+id, !s.state.players[id].on); }
    if (R() < .0008) { s.state.players[1].cash += 200; s.tally(); } if (R() < .001) { const id = pick(Object.keys(s.state.cells)); if (layoutOf(s.state).near[id]) s.ignite(id, 'fire'); }
    for (const k in s.state.players) {
      const p = s.state.players[k], id = +k; if (!p.on) continue; const v = vel[k] ||= [0, 0]; if (p.hold) { v[0] = v[1] = 0; if (R() < .985) continue; } if (R() < .04) { const a = R() * 6.28, w = R() < .5 && !p.hold ? MOVE.walk : 0; v[0] = Math.cos(a) * w; v[1] = Math.sin(a) * w; } walk(p, v[0] / 30, v[1] / 30, s.state); if (!isFree(p.x, p.z, MOVE.r - .03, s.state)) { stuck++; const q = nearestFree(p.x, p.z, MOVE.r, s.state); p.x = q.x; p.z = q.z; } else if (R() < .02) { p.yaw = R() * 6.28 - 3.14; p.pitch = -R() * .9; }
      if (R() < .01) { const all = spots(s.state, id).filter(q => (v => RARE.includes(v) || (v === 'grab' && /:(site|tc|hook)/.test(q.ref)))(look(s.state, id, q.ref, 99).verb)); if (all.length) { const q = pick(all), c = layoutOf(s.state).cells[q.ref.slice(5)], f = nearestFree(c ? c.stand[0] : q.x, c ? c.stand[1] : q.z, MOVE.r, s.state), v = look(s.state, id, q.ref, 99).verb; p.x = f.x; p.z = f.z; const a = s.act(id, { a: 'press', ref: q.ref, v }); if (a.ok) seen[v] = (seen[v] || 0) + 1; continue; } }   // 偶爾直接走去做少見的動作
      const r = R(); if (r < .12) { let ref; if (R() < .4) ref = aim(s.state, id, p); else { const near = spots(s.state, id).filter(q => Math.hypot(q.x - p.x, q.z - p.z) < MOVE.reach && look(s.state, id, q.ref).ok); ref = near.length ? pick(near).ref : p.held?.kind === 'fence' ? 'ground' : 'cell:b1'; } const l = ref && look(s.state, id, ref, MOVE.reach + MOVE.slack), had = ref && JSON.stringify([p.held, l.ok]); if (ref) { const a = s.act(id, { a: 'press', ref, v: l.verb }); if (l.ok !== !!a.ok) bad = `畫面說 ${l.ok}、執行說 ${!!a.ok}：${ref} ${had}`; if (a.ok) seen[a.verb] = (seen[a.verb] || 0) + 1; } }
      else if (r < .135) s.act(id, { a: 'stop' }); else if (r < .15 && p.held) { s.act(id, { a: 'throw', yaw: R() * 6.28, pitch: R() * 2 - 1, power: R() }); seen.throw = (seen.throw || 0) + 1; }
      if (R() < .01) { const g = Object.values(s.state.guests).find(g => g.state === 'wait' && !s.state.cells['bar' + g.seat].item); if (g && !p.held) { const d = dishOf(g.dish), w = s.state.cells['rack_' + d.ware].stack.pop(); if (w) { w.items = d.parts.map(([kind, cut, cook]) => Object.assign(s.make(kind), { cut, cook })); if (R() < .4) w.items.push(s.make('cement')); if (w.items.length > 6) s.end(w.items.pop()); p.held = w; } } }   // 偶爾直接給一盤做好的，才走得到出餐
    }
    s.step(); bad ||= s.audit(); for (const e of s.drain()) { ev[e.t] = (ev[e.t] || 0) + 1; if (e.t === 'pay') paid += e.v; } if (Object.keys(s.state.guests).length > GUEST.team) bad = '客人太多';
  }
  ok(`種子 ${seed}（起始 ${start}，結束階段 ${s.state.stage}，出餐 $${paid}）`, !bad, bad); if (stuck > steps / 100) ok('人卡在東西裡', false, stuck);
}
const verbs = ['take', 'grab', 'food', 'pick', 'put', 'fence', 'add', 'pour', 'scoop', 'work', 'dye', 'splash', 'dump', 'trash', 'wash', 'steal', 'pass', 'serve', 'spray', 'torch', 'throw'], events = ['smash', 'spill', 'catch', 'land', 'drop', 'gone', 'back', 'restock', 'snap', 'knock', 'startle', 'built', 'unlock', 'react', 'cooked', 'burnt', 'fire', 'spread', 'out', 'washed', 'thud', 'left', 'shake'];
if (seeds >= 10) { ok('每種動作都有按到', verbs.every(v => seen[v]), verbs.filter(v => !seen[v])); ok('每種事件都有發生', events.every(v => ev[v]), events.filter(v => !ev[v])); } if (process.env.V) console.log(seen, ev);
end(`亂按（${seeds} 個種子 × ${steps} 步）`);
