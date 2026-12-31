// 廚房的格子、牆、碰撞、客人位置。純資料和純函式，不碰畫面。座標：X 往右、Z 往客人那邊、Y 往上；原點在房間地板中央。
// 角度：物件 yaw 0＝正面朝 +Z；玩家 yaw 0＝看向 −Z（three.js 相機），往前是 (−sin yaw, −cos yaw)。
// 階段 stage＝已經蓋好幾區（0、1、2）。格子和牆會隨階段改變，一律用 layoutAt(stage) 或 layoutOf(state) 取，不要寫死。
import { MOVE, FENCE, GUEST, KINDS, ZONES } from './config.js';

// 家具照模型的實際尺寸排：檯面、爐台、水槽、冰箱都是 1 公尺寬、.65 深；爐台只用前排左右兩口；工具角是 tool_rack（尺寸見 assets/models/manifest.json）。
export const ROOM = { x: 7.5, z: 4.5, h: 3, front: 2.2, out: 3.35 };   // 半寬、半深、高；front＝廚房和客人區的分界（櫃檯內緣）；out＝櫃檯外側
const H = Math.PI / 2, BACK = -4.17, DEEP = .33;                        // BACK＝靠後牆家具的中心
/** 要擺的家具：{model, x, z, yaw, from, to}，畫面照這張表擺就會和格子對齊 */
export const FURNITURE = [];
const put = (model, x, z, yaw = 0, from = 0, to = 99) => { FURNITURE.push({ model, x, y: 0, z, yaw, from, to }); };
/** 所有階段的格子。type：source 拿料、counter 檯面、stove 爐口、sink 水槽、trash 垃圾桶、rack 盤碗架（可疊放）、home 專用位置（只收 kind）、bar 客人的位子
 *  from～to＝哪些階段存在；pos＝東西放的位置（底部中心）；site＝在工地裡（會被圍欄擋住）；stand＝站在前面的位置 */
export const CELLS = {};
const add = (id, type, x, y, z, yaw, o = {}) => { const d = o.reach || DEEP + .27; delete o.reach; CELLS[id] = { id, type, pos: [x, y, z], yaw, from: 0, to: 99, ...o, stand: [x + Math.sin(yaw) * d, z + Math.cos(yaw) * d] }; };
/** 一座爐台＝左右兩個爐口 */
const stove = (ids, x, z, yaw, o = {}) => { put('stove', x, z, yaw, o.from); [-.2, .2].forEach((u, i) => add(ids[i], 'stove', x + u * Math.cos(yaw) + .124 * Math.sin(yaw), .94, z - u * Math.sin(yaw) + .124 * Math.cos(yaw), yaw, { ...o, reach: DEEP + .15 })); };
const counter = (id, x, z, yaw, o = {}) => { put('counter', x, z, yaw, o.from); add(id, 'counter', x, .9, z, yaw, o); };
/* 後牆，由左到右：工具角、冰箱、檯面、兩座爐台、檯面、水槽、垃圾桶、盤碗架 */
const RACK = { x: -6.15, z: -4.15 }; put('tool_rack', RACK.x, RACK.z);
put('fridge', -4, BACK); [['chicken', -4.25, 1.5], ['patty', -3.75, 1.5], ['beef', -4.25, .8], ['cheese', -3.75, .8]].forEach(([k, x, y]) => add('fridge_' + k, 'source', x, y, BACK, 0, { kind: k, on: 'fridge' }));
counter('b1', -3, BACK, 0); add('hook', 'home', -3, 1.55, -4.4, 0, { kind: 'extinguisher', reach: .85 }); stove(['s1', 's2'], -2, BACK, 0); stove(['s3', 's4'], -1, BACK, 0); counter('b2', 0, BACK, 0);
put('sink', 1, BACK); add('sink', 'sink', 1, .9, BACK, 0); put('trash', 1.75, BACK); add('trash', 'trash', 1.75, .7, BACK, 0); put('counter', 2.5, BACK); FURNITURE.push({ model: 'rack_plate', x: 2.34, y: .9, z: BACK, yaw: 0, from: 0, to: 99 }); add('rack_plate', 'rack', 2.26, .96, BACK, 0, { kind: 'plate' }); add('rack_bowl', 'rack', 2.8, .9, BACK, 0, { kind: 'bowl' });
/* 左牆：三個檯面上放四箱食材，再一個空檯面 */
[-2.1, -1.1, -.1].forEach(z => put('counter', -7.17, z, H)); ['lettuce', 'tomato', 'potato', 'bun'].forEach((k, i) => { FURNITURE.push({ model: 'crate_' + k, x: -7.17, y: .9, z: -2.225 + i * .75, yaw: H, from: 0, to: 99 }); add('crate_' + k, 'source', -7.17, .95, -2.225 + i * .75, H, { kind: k, on: 'crate' }); }); counter('l1', -7.17, .9, H);
/* 中島：i1～i4 靠爐台，i5～i8 靠客人 */
[-3.3, -2.3, -1.3, -.3].forEach((x, i) => { put(i % 3 ? 'island_mid' : 'island_end', x, -.8, i ? 0 : Math.PI); add('i' + (i + 1), 'counter', x, .9, -1.05, Math.PI, { island: true, reach: .5 }); }); [-3.3, -2.3, -1.3, -.3].forEach((x, i) => add('i' + (i + 5), 'counter', x, .9, -.55, 0, { island: true, reach: .5 }));
/* 排餐區完工後（右後）：後牆一排、和燉菜區之間一排 */
const G = { from: 1, zone: 'grill' }, T = { from: 2, zone: 'stew' }; counter('g1', 3.8, BACK, 0, G); stove(['g2', 'g3'], 4.8, BACK, 0, G); counter('g4', 5.8, BACK, 0, G); counter('g5', 6.8, BACK, 0, G); [3.8, 4.8, 5.8, 6.8].forEach((x, i) => counter('p' + (i + 1), x, -1, Math.PI, G));
/* 燉菜區完工後（右前）：右牆一排 */
counter('t1', 7.17, -.15, -H, T); stove(['t2', 't3'], 7.17, .85, -H, T);
/** 怪工具在工地裡的位置 [x,y,z,yaw]：放在還沒蓋好的檯面上，水泥和砸地機放地上 */
const SITE = { hammer: [3.8, .9, BACK, 0], brick: [4.8, .9, BACK, 0], paint: [5.8, .9, BACK, 0], cement: [6.8, .2, -4.05, 0], drill: [7.17, .9, -.4, -H], torch: [7.17, .9, .1, -H], chainsaw: [7.17, .9, .85, -H], rammer: [7.17, .1, 1.75, -H] };
/** 工具角：tool_rack 的 slot_<kind> 節點 */
const SLOT = { chainsaw: [-.716, .847, .131], drill: [.274, .847, .131], torch: [.024, .847, -.109], paint: [-.186, .847, .111], hammer: [-.946, .847, -.149], brick: [-.446, .847, -.169], cement: [-.616, .147, .011], rammer: [.844, .102, .011] };
ZONES.forEach((Z, n) => Z.tools.forEach(k => { const type = KINDS[k].type === 'tool' ? 'home' : 'source', s = SITE[k], c = SLOT[k]; add('site_' + k, type, ...s, { kind: k, site: true, zone: Z.id, from: n, to: n }); add('tc_' + k, type, RACK.x + c[0], c[1], RACK.z + c[2], 0, { kind: k, corner: true, from: n + 1, reach: .62 - c[2] }); }));
/* 櫃檯：座位 0～5。單人先用中間四個 */
[-6.5, -4.5, -2.5, -.5, 1.5, 3.5, 5.5].forEach(x => put('bar', x, 2.675));
export const SEATS = [-3.7, -2.4, -1.1, .2, 1.5, 2.8].map((x, i) => ({ id: i, x, z: 3.42, cell: 'bar' + i })), SEAT_ORDER = [1, 2, 3, 4, 0, 5];
SEATS.forEach(s => { put('stool', s.x, s.z); add(s.cell, 'bar', s.x, 1.08, 2.85, Math.PI, { seat: s.id, reach: .9 }); });

/** 擋人的方塊 {x0,x1,z0,z1,h}，from～to＝哪些階段存在 */
const box = (x0, x1, z0, z1, h, name, from = 0, to = 99) => ({ x0, x1, z0, z1, h, name, from, to }), F = -3.83;
export const SOLIDS = [
  box(-7.5, -4.92, -4.5, F, .847, 'tool_rack'), box(-4.5, -3.5, -4.5, F, 2.4, 'fridge'), box(-3.5, .5, -4.5, F, .9, 'back'), box(.5, 1.5, -4.5, F, .9, 'sink'), box(1.5, 2, -4.5, F, .75, 'trash'), box(2, 3, -4.5, F, .9, 'racks'), box(3, 3.3, -4.5, F, 3, 'pillar'),
  box(-7.5, -6.83, -2.6, .4, .9, 'crates'), box(-7.5, -6.83, .4, 1.4, .9, 'left'), box(-3.84, .24, -1.29, -.31, .9, 'island'), box(-7.5, 7.5, 2.2, 3.15, 1.08, 'bar'),
  box(3.3, 6.3, -4.5, F, .9, 'site_grill', 0, 0), box(6.3, 7.5, -4.5, F, .2, 'site_cement', 0, 0), box(3.3, 7.5, -1.35, 2.2, 2.2, 'cover_stew', 0, 0),   // A：排餐區工地、燉菜區防塵布
  box(3.3, 7.5, -4.5, F, .9, 'grill_back', 1), box(3.3, 7.5, -1.35, -.65, .9, 'grill_mid', 1),
  box(6.83, 7.5, -.65, 1.35, .9, 'site_stew', 1, 1), box(6.83, 7.5, 1.35, 2.2, .1, 'site_rammer', 1, 1),       // B：燉菜區工地
  box(6.83, 7.5, -.65, 1.35, .9, 'stew_side', 2),                                                              // C
];
/** 每一區的範圍（畫工地、防塵布、進度牌用） */
export const AREAS = { grill: { x0: 3.3, x1: 7.5, z0: -4.5, z1: -1.35 }, stew: { x0: 3.3, x1: 7.5, z0: -.65, z1: 2.2 }, corner: { x0: -7.5, x1: -4.92, z0: -4.5, z1: -2.6 } };
/** 圍欄的原位，依階段：圍著正在蓋的那一區；全部蓋好後靠在工具角旁的牆邊。yaw 只有 0（沿 X）和 π/2（沿 Z） */
export const FENCES = [
  [-3.17, -2.01].map(z => ({ x: 3.3, z, yaw: H })), [.133, 1.417].map(z => ({ x: 3.3, z, yaw: H })), [-7.4, -7.2].map(x => ({ x, z: -3.2, yaw: H })),
];
export const SPAWN = [-2, -.7, .6, -3.3, 1.9, -4.5].map(x => ({ x, z: 1, yaw: 0 }));

/* ================= 階段 ================= */
/** 累計營業額 → 已經蓋好幾區 */
export const stageOf = total => ZONES.filter(z => total >= z.at).length;
/** 某個階段的廚房：{ stage, cells {id:格子}, solids, tops 每個方塊上的格子, fences 圍欄原位, near 會延燒到的格子, side 左右相鄰的格子 } */
const memo = [];
export function layoutAt(stage) {
  if (memo[stage]) return memo[stage]; const on = o => stage >= o.from && stage <= o.to, cells = {}, near = {}, side = {}; for (const id in CELLS) if (on(CELLS[id])) cells[id] = CELLS[id]; const l = Object.values(cells), burns = l.filter(c => c.type === 'counter' || c.type === 'stove'), solids = SOLIDS.filter(on);
  for (const a of burns) { const n = burns.filter(b => a !== b && Math.hypot(a.pos[0] - b.pos[0], a.pos[2] - b.pos[2]) < (a.type === 'stove' && b.type === 'stove' ? .65 : 1.05)); near[a.id] = n.map(b => b.id); side[a.id] = n.filter(b => b.yaw === a.yaw && b.type === 'counter' && a.type === 'counter').map(b => b.id); }
  return memo[stage] = { stage, cells, solids, near, side, fences: FENCES[Math.min(stage, FENCES.length - 1)], tops: solids.map(b => l.filter(c => c.pos[0] >= b.x0 && c.pos[0] <= b.x1 && c.pos[2] >= b.z0 && c.pos[2] <= b.z1)) };
}
/** 這個階段要擺的家具（工地外觀、防塵布由畫面依 AREAS 另外加） */
export const furnitureAt = stage => FURNITURE.filter(f => stage >= f.from && stage <= f.to);
export const layoutOf = state => layoutAt(state ? state.stage : 0);
/** 某種東西現在的原位（格子編號） */
export const homesOf = (kind, stage) => (KINDS[kind].home || ['site_' + kind, 'tc_' + kind]).filter(id => layoutAt(stage).cells[id]?.type === 'home' || layoutAt(stage).cells[id] && KINDS[kind].home);
/** 某種東西在這個階段總共該有幾個；不限量的回傳 0 */
export function countOf(kind, stage) { const K = KINDS[kind]; if (!K.count) return 0; const z = ZONES.findIndex(z => z.tools.includes(kind)); if (z >= 0) return stage >= z ? K.count : 0; return K.count + ZONES.slice(0, stage).reduce((n, z) => n + (z.gear[kind] || 0), 0); }

/* ================= 碰撞：state 給目前的遊戲狀態（階段和圍欄會變） ================= */
export const fenceBox = f => { const along = Math.abs(Math.sin(f.yaw || 0)) > .5, a = FENCE.w / 2, b = FENCE.d / 2; return along ? box(f.x - b, f.x + b, f.z - a, f.z + a, FENCE.h, 'fence') : box(f.x - a, f.x + a, f.z - b, f.z + b, FENCE.h, 'fence'); };
/** 立在地上的圍欄 */
export const fencesOf = state => { const o = []; if (state) for (const k in state.loose) { const l = state.loose[k]; if (l.item.kind === 'fence' && !l.v && !l.out) o.push(l); } return o; };
const wallsOf = state => { const f = fencesOf(state), s = layoutOf(state).solids; return f.length ? [...s, ...f.map(fenceBox)] : s; };
const depth = (b, x, z, r) => { const nx = Math.max(b.x0, Math.min(b.x1, x)), nz = Math.max(b.z0, Math.min(b.z1, z)); return r - Math.hypot(x - nx, z - nz); };
/** 這裡站得下嗎 */
export function isFree(x, z, r = MOVE.r, state = null, walls = wallsOf(state)) { if (Math.abs(x) > ROOM.x - r + 1e-6 || z < -ROOM.z + r - 1e-6 || z > ROOM.front - r + 1e-6) return false; for (const b of walls) if (depth(b, x, z, r) > 1e-6) return false; return true; }
/** 把圓推出所有障礙物 */
export function pushOut(p, r = MOVE.r, state = null, walls = wallsOf(state)) {
  for (let n = 0; n < 4; n++) {
    let hit = false; for (const b of walls) {
      if (p.x <= b.x0 - r || p.x >= b.x1 + r || p.z <= b.z0 - r || p.z >= b.z1 + r) continue; const nx = Math.max(b.x0, Math.min(b.x1, p.x)), nz = Math.max(b.z0, Math.min(b.z1, p.z)), dx = p.x - nx, dz = p.z - nz, d = Math.hypot(dx, dz); if (d >= r) continue; hit = true;
      if (d > 1e-6) { p.x = nx + dx / d * r; p.z = nz + dz / d * r; } else { const o = [[p.x - b.x0, -1, 0], [b.x1 - p.x, 1, 0], [p.z - b.z0, 0, -1], [b.z1 - p.z, 0, 1]].sort((a, b) => a[0] - b[0])[0]; p.x += o[1] * (o[0] + r); p.z += o[2] * (o[0] + r); }
    }
    p.x = Math.max(-ROOM.x + r, Math.min(ROOM.x - r, p.x)); p.z = Math.max(-ROOM.z + r, Math.min(ROOM.front - r, p.z)); if (!hit) break;
  } return p;
}
/** 走一步：p 就地改，碰到東西會沿著滑。走路、衝刺、擊退都用這個 */
export function walk(p, dx, dz, state = null, r = MOVE.r) { const w = wallsOf(state), n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .05)); for (let i = 0; i < n; i++) { p.x += dx / n; p.z += dz / n; pushOut(p, r, state, w); } return p; }
/** 最近的空地 */
export function nearestFree(x, z, r = .2, state = null) {
  const w = wallsOf(state), p = pushOut({ x, z }, r, state, w); if (isFree(p.x, p.z, r, state, w)) return p;
  for (let d = .1; d < 8; d += .1) for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, q = { x: x + Math.cos(a) * d, z: z + Math.sin(a) * d }; if (isFree(q.x, q.z, r, state, w)) return q; } return { x: SPAWN[0].x, z: SPAWN[0].z };
}
/** 圍欄放得下嗎：不壓到家具、牆、別的圍欄、任何玩家 */
export function fenceFits(f, state) {
  const b = fenceBox(f), e = .03, cross = c => b.x0 < c.x1 - e && b.x1 > c.x0 + e && b.z0 < c.z1 - e && b.z1 > c.z0 + e; if (b.x0 < -ROOM.x - e || b.x1 > ROOM.x + e || b.z0 < -ROOM.z - e || b.z1 > ROOM.front + e) return false;
  if (wallsOf(state).some(cross)) return false; for (const k in state.players) { const q = state.players[k]; if (depth(b, q.x, q.z, MOVE.r + .02) > 0) return false; } return true;
}
export const snapYaw = yaw => Math.abs(Math.sin(yaw)) > .7072 ? H : 0;
/** 玩家手上的圍欄會放在哪：正前方，和視線垂直 */
export const fenceSpot = p => { const yaw = snapYaw(p.yaw), sx = -Math.sin(p.yaw), sz = -Math.cos(p.yaw), a = FENCE.ahead; return yaw ? { x: p.x + Math.sign(sx) * a, z: p.z, yaw } : { x: p.x, z: p.z + Math.sign(sz) * a, yaw }; };
/** 圍欄附近放得下的位置；沒有就回傳 null */
export function fenceNear(x, z, yaw, state) { for (let d = 0; d < 9; d += .2) for (let i = 0; i < (d ? 12 : 1); i++) for (const w of [yaw, yaw ? 0 : H]) { const a = i * Math.PI / 6, f = { x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, yaw: w }; if (fenceFits(f, state)) return f; } return null; }
/** 兩點之間有沒有圍欄擋著 */
export function fenced(x0, z0, x1, z1, state) { for (const f of fencesOf(state)) { const b = fenceBox(f), n = Math.max(4, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / .04)); for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n; if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return true; } } return false; }

/* ================= 客人 ================= */
export const DOOR = { x: 7.1, z: 4.05 };
const LANE = 4.05;
/** 客人現在在哪：由狀態和經過的時間算出來，所以連線只要傳 state 和 t。done＝走完了 */
export function guestAt(g) {
  const s = SEATS[g.seat]; if (g.state !== 'in' && g.state !== 'out') return { x: s.x, z: s.z, yaw: Math.PI, moving: false, done: true };
  let pts = [[DOOR.x, DOOR.z], [s.x, LANE], [s.x, s.z]]; if (g.state === 'out') pts = pts.reverse(); let d = g.t * GUEST.speed;
  for (let i = 1; i < 3; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = Math.hypot(bx - ax, bz - az); if (d < l) return { x: ax + (bx - ax) * d / l, z: az + (bz - az) * d / l, yaw: Math.atan2(bx - ax, bz - az), moving: true, done: false }; d -= l; }
  const e = pts[2]; return { x: e[0], z: e[1], yaw: g.state === 'in' ? Math.PI : Math.PI / 2, moving: false, done: true };
}
