// 測試共用：ok() 計數、廚師機器人（真的走到能站的位置，再照畫面的流程按）
import { Sim, DT } from '../js/sim.js';
import { MOVE, KINDS, DISHES } from '../js/config.js';
import { layoutOf, isFree, nearestFree } from '../js/layout.js';
import { look } from '../js/rules.js';
export let pass = 0, fail = 0;
export function ok(name, v, more) { if (v) { pass++; if (process.env.V) console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name, more === undefined ? '' : typeof more === 'string' ? more : JSON.stringify(more)); } return !!v; }
export const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), { 得到: a, 應該: b });
export function end(title) { console.log(`${title}：通過 ${pass}，失敗 ${fail}`); if (fail) process.exitCode = 1; }
export const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const run = (sim, sec) => { for (let i = 0; i < Math.round(sec / DT); i++) sim.step(); };
/** 測試直接造一樣東西（走 make，所以數量還是對得起來） */
export const food = (sim, kind, o = {}) => Object.assign(sim.make(kind), o);
/** 站到離格子最近、站得下的地方 */
export function go(sim, id, ref) {
  const p = sim.state.players[id], [t, k] = ref.split(':'); let x, z; if (t === 'cell') [x, z] = layoutOf(sim.state).cells[k].stand; else if (t === 'guest') [x, z] = layoutOf(sim.state).cells['bar' + k].stand; else if (t === 'floor') ({ x, z } = sim.state.loose[k]); else { x = sim.state.players[k].x; z = sim.state.players[k].z + .6; }
  const f = nearestFree(x, z, MOVE.r, sim.state); p.x = f.x; p.z = f.z; if (!isFree(p.x, p.z, MOVE.r, sim.state)) throw new Error('站不下 ' + ref);
}
/** 走過去、看按鈕、按下去；要按住的就按到好。不成功丟錯 */
export function use(sim, id, ref, sec = 0) {
  go(sim, id, ref); const l = look(sim.state, id, ref); if (!l.ok) throw new Error(`${ref} 不能做：${l.why}`); const r = sim.act(id, { a: 'press', ref, v: l.verb }); if (r.no) throw new Error(`${ref} 被拒絕：${r.why}`);
  if (r.hold) { const T = sec || l.hold + .1; run(sim, Number.isFinite(T) ? T : 3); if (sec) sim.act(id, { a: 'stop' }); } return l;
}
export const cellWith = (sim, f) => Object.keys(sim.state.cells).find(id => sim.state.cells[id].item && f(sim.state.cells[id].item, id)), free = (sim, type = 'counter') => Object.keys(sim.state.cells).find(id => layoutOf(sim.state).cells[id].type === type && !sim.state.cells[id].item && !sim.state.cells[id].fire);
const src = k => ({ lettuce: 'crate_', tomato: 'crate_', potato: 'crate_', bun: 'crate_' }[k] || 'fridge_') + k;
const emptyBoard = i => i.kind === 'board' && !i.items.length, emptyPan = kind => i => i.kind === kind && !i.items.length;
/** 從空廚房做一道菜，裝進餐具拿在手上。只用一般玩家會按的東西 */
export function cook(sim, id, dish) {
  const d = DISHES.find(x => x.id === dish), at = f => 'cell:' + cellWith(sim, f), put = () => use(sim, id, 'cell:' + free(sim)), p = () => sim.state.players[id];
  use(sim, id, 'cell:' + KINDS[d.ware].rack); const ware = p().held.id, spot = free(sim); use(sim, id, 'cell:' + spot); const W = 'cell:' + spot;
  const cut = (kind, how) => { // 生的切好放在菜板上，回傳菜板
    use(sim, id, 'cell:' + src(kind)); const b = at(emptyBoard); use(sim, id, b); if (how === 'chopped') { const k = cellWith(sim, i => i.kind === 'knife'); use(sim, id, 'cell:' + k); use(sim, id, b); use(sim, id, 'cell:' + free(sim)); } else { use(sim, id, at(emptyBoard)); use(sim, id, b); use(sim, id, 'cell:' + free(sim)); } return b; };
  const pour = (b, to) => { const home = b; use(sim, id, b); use(sim, id, to); use(sim, id, home); };
  const stew = d.ware === 'bowl';
  if (stew) { const pot = at((i, c) => emptyPan('pot')(i) && layoutOf(sim.state).cells[c].type === 'stove'); for (const [k, how] of d.parts) pour(cut(k, how), pot); run(sim, 14.5); use(sim, id, pot); use(sim, id, W); use(sim, id, pot); }
  else for (const [k, how, done] of d.parts) {
    const onStove = kind => at((i, c) => emptyPan(kind)(i) && layoutOf(sim.state).cells[c].type === 'stove');
    if (done === 'raw') { if (how === 'whole') { use(sim, id, 'cell:' + src(k)); use(sim, id, W); } else pour(cut(k, how), W); }
    else if (how === 'mashed') { const pan = onStove('pan'); pour(cut(k, how), pan); run(sim, 10.2); use(sim, id, pan); use(sim, id, W); use(sim, id, pan); }
    else { const pan = onStove('pan'); use(sim, id, 'cell:' + src(k)); use(sim, id, pan); run(sim, 10.2); use(sim, id, pan); if (how === 'whole') use(sim, id, W); else { const b = at(emptyBoard); use(sim, id, b); use(sim, id, pan); const kn = cellWith(sim, i => i.kind === 'knife'); use(sim, id, 'cell:' + kn); use(sim, id, b); put(); pour(b, W); continue; } use(sim, id, pan); }
  }
  use(sim, id, W); if (p().held.id !== ware) throw new Error('拿錯東西');
}
/** 等某個客人點這道菜（直接改他的菜單），回傳座位 */
export function guest(sim, dish) { for (let i = 0; i < 40; i++) { const g = Object.values(sim.state.guests).find(g => g.state === 'wait' && !sim.state.cells['bar' + g.seat].item); if (g) { g.dish = dish; return g.seat; } run(sim, 1); } throw new Error('沒有客人'); }
export const make = (o = {}) => { const s = new Sim(o); s.addPlayer(1, { cash: o.total || 0 }); s.drain(); return s; };
