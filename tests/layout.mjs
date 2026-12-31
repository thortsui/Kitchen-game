// 廚房配置：每個階段都走得到每一格、走道夠寬、圍欄真的圍住、站在哪都不會卡死。用法：node tests/layout.mjs
import { ok, end } from './lib.mjs';
import { Sim } from '../js/sim.js';
import { MOVE, FENCE } from '../js/config.js';
import { aim } from '../js/rules.js';
import { layoutAt, isFree, nearestFree, ROOM, SPAWN, AREAS, fencesOf, SEATS } from '../js/layout.js';
const STEP = .05;
/** 從 (x,z) 走得到的格點 */
function flood(state, x, z, r = MOVE.r) { const k = (i, j) => i * 1000 + j, seen = new Set(), q = [[Math.round((x + ROOM.x) / STEP), Math.round((z + ROOM.z) / STEP)]]; seen.add(k(...q[0])); while (q.length) { const [i, j] = q.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = k(i + a, j + b); if (!seen.has(n) && isFree((i + a) * STEP - ROOM.x, (j + b) * STEP - ROOM.z, r, state)) { seen.add(n); q.push([i + a, j + b]); } } } return [...seen].map(n => [Math.floor(n / 1000) * STEP - ROOM.x, (n % 1000) * STEP - ROOM.z]); }
const inside = (a, [x, z]) => x > a.x0 && x < a.x1 && z > a.z0 && z < a.z1;
/** 站在正前方對準它，準心選到的就是它 */
function hard(sim) { const s = sim.state, bad = []; s.players = { 1: { id: 1, on: true, held: null, x: 0, z: 0 } }; const loose = s.loose; s.loose = {}; for (const c of Object.values(layoutAt(s.stage).cells)) { if (c.type === 'bar') continue; const p = s.players[1], f = nearestFree(c.stand[0], c.stand[1], MOVE.r, s); p.x = f.x; p.z = f.z; const dx = c.pos[0] - p.x, dz = c.pos[2] - p.z, y = c.pos[1] + .08 - MOVE.eye, v = { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(y, Math.hypot(dx, dz)) }; if (aim(s, 1, v) !== 'cell:' + c.id) bad.push(c.id); } s.loose = loose; s.players = {}; return bad; }
for (const stage of [0, 1, 2]) {
  const total = [0, 500, 1500][stage], sim = new Sim({ total }), s = sim.state, L = layoutAt(stage), open = { ...s, loose: {} }, all = flood(open, SPAWN[0].x, SPAWN[0].z), shut = flood(s, SPAWN[0].x, SPAWN[0].z);
  ok(`階段 ${stage}：起點都站得下`, SPAWN.every(p => isFree(p.x, p.z, MOVE.r, s)));
  const far = Object.values(L.cells).filter(c => !all.some(([x, z]) => Math.hypot(x - c.pos[0], z - c.pos[2]) <= MOVE.reach - .3)); ok(`階段 ${stage}：每一格都走得到、搆得到`, !far.length, far.map(c => c.id));
  const work = ['counter', 'stove', 'source', 'sink', 'trash', 'rack'], own = Object.values(L.cells).filter(c => work.includes(c.type) && !c.site && !c.corner && !all.some(([x, z]) => Math.hypot(x - c.stand[0], z - c.stand[1]) < .12)); ok(`階段 ${stage}：每一格正前方都站得到`, !own.length, own.map(c => c.id));
  ok(`階段 ${stage}：圍欄都在原位`, fencesOf(s).length === 2 && fencesOf(s).every((f, i) => Math.hypot(f.x - L.fences[i].x, f.z - L.fences[i].z) < .01), fencesOf(s).map(f => [f.x, f.z]));
  if (stage < 2) { const A = AREAS[['grill', 'stew'][stage]]; ok(`階段 ${stage}：圍欄圍住工地，進不去`, !shut.some(p => inside(A, p)) && all.some(p => inside(A, p))); for (const f of fencesOf(s)) { const l = { ...s.loose }; delete l[f.item.id]; ok(`階段 ${stage}：搬走任一片就進得去`, flood({ ...s, loose: l }, SPAWN[0].x, SPAWN[0].z).some(p => inside(A, p))); } }
  if (!stage) ok('燉菜區被防塵布蓋住，進不去', !all.some(p => inside(AREAS.stew, p)));
  const wide = flood(open, SPAWN[0].x, SPAWN[0].z, .6), need = ['b1', 's1', 's4', 'sink', 'crate_lettuce', 'i1', 'i4', 'i5', 'i8', 'bar0', 'bar5', ...(stage > 0 ? ['g2', 'p3'] : []), ...(stage > 1 ? ['t1', 't3'] : [])], tight = need.filter(id => { const c = L.cells[id]; return !wide.some(([x, z]) => Math.hypot(x - c.stand[0], z - c.stand[1]) < .75); }); ok(`階段 ${stage}：主要走道至少 1.2 公尺寬`, !tight.length, tight);
  const cs = Object.values(L.cells); ok(`階段 ${stage}：格子不重疊`, cs.every(a => cs.every(b => a === b || (a.corner && b.corner) || Math.hypot(...a.pos.map((v, i) => v - b.pos[i])) > .35))); ok(`階段 ${stage}：每一格都瞄得到`, !hard(sim).length, hard(sim));
}
ok('圍欄比人寬', FENCE.w > MOVE.r * 2); ok('客人座位間隔夠', SEATS.every((s, i) => !i || s.x - SEATS[i - 1].x > .9));
end('配置');
