// 自製造型：圓角碎塊、泥、起司片、肉排、水泥、施工區地面。只用頂點色，沒有貼圖；亂數固定，重跑結果相同。
import {T, imp, lin, xf, move} from './lib.mjs';
const {mergeVertices} = await imp('three/addons/utils/BufferGeometryUtils.js');
export const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 306783378); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
/** 平滑雜訊 0～1 */
export function noise(x, y, z) { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = t => t * t * (3 - 2 * t), a = s(x - i), b = s(y - j), c = s(z - k), L = (p, q, t) => p + (q - p) * t, h = (u, v, w) => hash(i + u, j + v, k + w);
  return L(L(L(h(0, 0, 0), h(1, 0, 0), a), L(h(0, 1, 0), h(1, 1, 0), a), b), L(L(h(0, 0, 1), h(1, 0, 1), a), L(h(0, 1, 1), h(1, 1, 1), a), b), c); }
/** three 幾何 → 我們的格式。paint(x,y,z,nx,ny,nz) 回傳線性 RGB */
export function geo(g, paint, mat = 'food') {
  g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-5); g.computeVertexNormals();
  const pos = new Float32Array(g.attributes.position.array), nor = new Float32Array(g.attributes.normal.array), col = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) col.set(paint(pos[i], pos[i + 1], pos[i + 2], nor[i], nor[i + 1], nor[i + 2]), i);
  return {mat, pos, nor, col, uv: null, idx: new Uint32Array(g.index.array)};
}
export const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * Math.min(1, Math.max(0, t))), mul = (a, k) => a.map(x => x * k);
/** 圓角碎塊：n 越大越方；wob 是捏過的歪斜 */
export function chunk({w, h, d, n = 5, seg = 3, wob = .1, seed = 1, paint, mat}) {
  const g = new T.BoxGeometry(2, 2, 2, seg, seg, seg), P = g.attributes.position, v = new T.Vector3();
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); v.set(...v.toArray().map(x => Math.tan(x * .72) / Math.tan(.72))); const q = (Math.abs(v.x) ** n + Math.abs(v.y) ** n + Math.abs(v.z) ** n) ** (1 / n); v.divideScalar(q);
    const k = 1 + (noise(v.x * 1.3 + seed * 7.1, v.y * 1.3 + 3, v.z * 1.3 + seed) - .5) * 2 * wob; P.setXYZ(i, v.x * w / 2 * k, v.y * h / 2 * k, v.z * d / 2 * k); }
  return geo(g, paint, mat);
}
const ao = (L, h, lo = .55) => { for (const g of L) for (let i = 0; i < g.pos.length; i += 3) { const k = lo + (1 - lo) * Math.min(1, g.pos[i + 1] / h + .15); for (let a = 0; a < 3; a++) g.col[i + a] *= k; } return L; };
/** 把碎塊堆成小丘：每圈 [幾個, 半徑, 高度] */
function heap(rings, make, seed, tilt = 35) { const R = rng(seed), out = []; let k = 0;
  for (const [n, r, y] of rings) { const a0 = R() * 6.28; for (let i = 0; i < n; i++) { const a = a0 + i / n * 6.283 + (R() - .5) * .35, q = r * (.88 + R() * .24); out.push(...move([make(k++, R)].flat(), xf({t: [Math.cos(a) * q, y + (R() - .5) * .004, Math.sin(a) * q], r: [(R() - .5) * tilt * 2, R() * 360, (R() - .5) * tilt * 2]}))); } }
  let lo = 9; for (const g of out) for (let i = 1; i < g.pos.length; i += 3) lo = Math.min(lo, g.pos[i]); return move(out, xf({t: [0, -lo, 0]})); }
const vary = (hex, j, k, seed) => { const c = lin(hex), s = 1 + (j - .5) * k; return (x, y, z) => mul(c, s * (.92 + .16 * noise(x * 90 + seed * 3.7, y * 90, z * 90))); };

export const chopped = {
  lettuce: () => ao(heap([[9, .052, .012], [8, .032, .026], [5, .018, .038], [1, 0, .05]], (k, R) => { // 皺皺的菜絲
    const g = new T.BoxGeometry(.052 + R() * .014, .0045, .026 + R() * .01, 7, 1, 3), P = g.attributes.position, s = R() * 9, bend = 5 + R() * 5, pale = k % 4 === 3; for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), e = Math.abs(z) / .015; P.setXYZ(i, x, P.getY(i) - x * x * bend + Math.sin(x * 210 + s) * .0035 * e + z * z * 9, z * (1 - x * x * 160) + Math.sin(x * 140 + s) * .002); }
    const a = lin(pale ? '#cfdc9a' : k % 3 ? '#7fae4a' : '#5f9440'), b = lin(pale ? '#e6ebc2' : '#a9c96a'); return geo(g, (x, y, z) => mix(b, a, Math.abs(z) / .011 + noise(x * 80, k, z * 80) * .3 - .2)); }, 11, 26), .05, .62),
  tomato: () => ao(heap([[8, .05, .014], [6, .03, .032], [2, .012, .048]], (k, R) => { const s = .027 + R() * .005, red = vary('#cc3f2c', R(), .2, k), flesh = lin('#e8765a'), out = [chunk({w: s, h: s * .9, d: s * 1.05, n: 6, wob: .1, seed: k, paint: (x, y, z) => mix(red(x, y, z), flesh, y > s * .32 ? .8 : 0)})];
    if (k % 2 === 0) for (let i = 0; i < 3; i++) { const a = i * 2.1 + k; out.push(...move([chunk({w: .0065, h: .003, d: .0045, n: 2, seg: 2, wob: 0, seed: i, paint: () => lin('#f0d08a')})], xf({t: [Math.cos(a) * s * .24, s * .46, Math.sin(a) * s * .24], r: [0, a * 57, 0]}))); } return out; }, 22, 24), .06, .62),
  potato: () => ao(heap([[8, .05, .014], [6, .03, .034], [2, .013, .053]], (k, R) => { const s = .029 + R() * .005, c = vary('#e6c56e', R(), .12, k), skin = lin('#a9793f'); return chunk({w: s * 1.1, h: s * .9, d: s, n: 9, wob: .07, seed: k, paint: (x, y, z) => k % 3 === 0 && z > s * .44 ? skin : c(x, y, z)}); }, 33, 24), .065, .68),
  chicken: () => ao(heap([[7, .048, .012], [5, .027, .028], [2, .012, .042]], (k, R) => { const s = .03 + R() * .006, c = vary('#e6ab96', R(), .12, k), f = lin('#f3d6c4'); return chunk({w: s * 1.45, h: s * .72, d: s * .85, n: 3.4, seg: 4, wob: .2, seed: k + 5, paint: (x, y, z) => mix(c(x, y, z), f, (Math.sin(x * 420 + z * 90 + k) > .55 ? .55 : 0))}); }, 44, 26), .055, .68),
  beef: () => ao(heap([[8, .05, .014], [6, .03, .033], [2, .012, .05]], (k, R) => { const s = .03 + R() * .005, c = vary('#a8382f', R(), .25, k), f = lin('#dfa595'); return chunk({w: s * 1.15, h: s * .85, d: s, n: 5, seg: 4, wob: .12, seed: k + 9, paint: (x, y, z) => k % 3 === 1 && x > s * .42 ? f : mix(c(x, y, z), f, noise(x * 150 + k * 5, y * 60, z * 150) > .76 ? .5 : 0)}); }, 55, 24), .062, .62),
};
/** 泥：一灘有厚度、邊緣不規則的東西。top(ρ,θ,x,z) 是表面起伏，bits 是浮在上面的小東西 */
export function puddle({r = .082, h = .03, edge = .1, seed = 1, rings = 14, seg = 56, top = () => 0, paint, bits, flat = 3, mat = 'food'}) {
  const P = [], I = [], R = a => r * (1 + edge * (noise(Math.cos(a) * 1.6 + seed * 5, Math.sin(a) * 1.6, seed) - .5) * 2.4), Y = (q, a) => h * Math.pow(Math.max(0, 1 - Math.pow(q, flat)), .55) + top(q, a, Math.cos(a) * R(a) * q, Math.sin(a) * R(a) * q) * Math.min(1, (1 - q) * 5);
  P.push(0, Y(0, 0), 0); for (let i = 1; i <= rings; i++) for (let j = 0; j < seg; j++) { const q = Math.sin(i / rings * Math.PI / 2), a = j / seg * 6.28318; P.push(Math.cos(a) * R(a) * q, Math.max(.0005, Y(q, a)), Math.sin(a) * R(a) * q); }
  const id = (i, j) => i ? 1 + (i - 1) * seg + j % seg : 0; for (let j = 0; j < seg; j++) I.push(0, id(1, j + 1), id(1, j)); for (let i = 1; i < rings; i++) for (let j = 0; j < seg; j++) I.push(id(i, j), id(i, j + 1), id(i + 1, j), id(i, j + 1), id(i + 1, j + 1), id(i + 1, j));
  const c = P.length / 3; P.push(0, 0, 0); for (let j = 0; j < seg; j++) I.push(c, id(rings, j), id(rings, j + 1));
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I);
  const out = [geo(g, (x, y, z, nx, ny) => mul(paint(x, y, z), .66 + .34 * Math.min(1, y / h * .7 + Math.max(0, ny) * .45)), mat)]; if (bits) for (const [a, q, m] of bits) { const x = Math.cos(a) * R(a) * q, z = Math.sin(a) * R(a) * q; out.push(...move([m], xf({t: [x, Y(q, a), z], r: [Math.sin(a) * q * 25, a * 80, -Math.cos(a) * q * 25]}))); } return out;
}
const bit = (hex, w, h, d, n = 2.5, seed = 1) => chunk({w, h, d, n, seg: 2, wob: .15, seed, paint: () => lin(hex)});
const scatter = (n, seed, f, q0 = .15, q1 = .85) => { const R = rng(seed); return Array.from({length: n}, (_, i) => [i * 2.4 + R() * .5, q0 + (q1 - q0) * Math.sqrt((i + .5) / n), f(i, R)]); };
const swirl = (k, turns, amp) => (q, a) => amp * (.5 + .5 * Math.sin(q * turns * 6.283 - a + k)) * Math.min(1, q * 4);
export const tone = (a, b, f, seed) => { const A = lin(a), B = lin(b); return (x, y, z) => mix(A, B, (noise(x * f + seed, y * f, z * f) - .3) * 1.6); };
export const mashed = {
  lettuce: () => puddle({seed: 3, h: .026, edge: .16, paint: tone('#5f8f38', '#8fb552', 60, 1), top: (q, a, x, z) => (noise(x * 75, 2, z * 75) - .5) * .012, bits: scatter(12, 5, (i, R) => bit(i % 3 ? '#a9c96a' : '#d3dea0', .016 + R() * .006, .004, .008, 2.5, i))}),
  tomato: () => puddle({seed: 8, r: .09, h: .02, edge: .2, paint: tone('#b8301f', '#d9523a', 60, 2), top: (q, a, x, z) => (noise(x * 70, 5, z * 70) - .5) * .009, bits: [...scatter(16, 6, i => bit('#f0d08a', .006, .0032, .0042, 2, i)), ...scatter(5, 9, (i, R) => bit('#a3271b', .02, .004, .012, 2.5, i), .3, .75)]}),
  potato: () => puddle({seed: 5, r: .08, h: .038, edge: .07, flat: 2.2, paint: tone('#e6c878', '#f5e2a2', 45, 3), top: (q, a) => swirl(0, 2.3, .011)(q, a) + .006 * (1 - q)}),
  chicken: () => puddle({seed: 12, h: .03, edge: .13, paint: tone('#dd9d88', '#f0c4b0', 60, 4), top: (q, a, x, z) => (noise(x * 80, 7, z * 80) - .5) * .013, bits: scatter(9, 3, (i, R) => bit('#f5dccb', .012, .004, .006, 2.5, i))}),
  beef: () => puddle({seed: 17, h: .032, edge: .12, paint: tone('#8f2c26', '#bb4c40', 60, 6), top: (q, a, x, z) => (noise(x * 80, 11, z * 80) - .5) * .015, bits: scatter(15, 8, (i, R) => bit('#efd9c6', .008 + R() * .004, .004, .006, 2.5, i))}),
};
export const cement = () => puddle({seed: 21, r: .08, h: .044, edge: .13, flat: 1.8, paint: tone('#85837d', '#a8a59c', 70, 7), top: (q, a, x, z) => swirl(1, 1.4, .009)(q, a) + (noise(x * 75, 4, z * 75) - .5) * .008, bits: scatter(11, 4, (i, R) => bit(i % 2 ? '#6b6964' : '#c2beb2', .011 + R() * .006, .008, .009, 2.6, i), .25, .85)});
/** 肉排：生的粉紅色，表面有絞肉顆粒 */
export function patty() { const r = .074, h = .026, seed = 31, paint = tone('#b9564a', '#d98a78', 55, 9), S = new T.SphereGeometry(1, 48, 22), P = S.attributes.position, v = new T.Vector3();
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const q = Math.hypot(v.x, v.z), n = 3.4, k = (q ** n + Math.abs(v.y) ** n) ** (-1 / n), x = v.x * k * r, y = v.y * k * h / 2, z = v.z * k * r, w = (noise(x * 58 + seed, y * 58, z * 58) - .5) * .0096, m = 1 + (noise(v.x * 2 + seed, 0, v.z * 2) - .5) * .08; P.setXYZ(i, (x + v.x * w) * m, y + (Math.abs(v.y) > .3 ? w * .7 * Math.sign(v.y) : 0) + h / 2, (z + v.z * w) * m); }
  return [geo(S, (x, y, z) => mul(paint(x, y, z), .74 + .26 * Math.min(1, y / h * 1.2)))]; }
/** 起司片：圓角方形，四角微微垂下 */
export const cheese = () => { const g = new T.BoxGeometry(2, 2, 2, 12, 2, 12), P = g.attributes.position, r = .072, c = lin('#f0b93a'), e = lin('#d99a2a'); for (let i = 0; i < P.count; i++) { let x = P.getX(i), y = P.getY(i), z = P.getZ(i); const n = 9, q = (Math.abs(x) ** n + Math.abs(z) ** n) ** (1 / n), m = Math.max(Math.abs(x), Math.abs(z)); if (q > 0) { x *= m / q; z *= m / q; } const s = y === 0 ? 1.012 : 1; P.setXYZ(i, x * r * s, y * .0045 - (x * x * z * z) * .007 + Math.sin(x * 4 + 1) * .0008, z * r * s); }
  return [geo(g, (x, y, z, a, ny) => mix(e, c, .4 + ny * .6 + noise(x * 60, 0, z * 60) * .2))]; };
/** 施工區地面 2×2 公尺：四周剩破磁磚，中間挖開露出泥土，頂面和廚房地板同高 .09 */
export function siteFloor() {
  const N = 26, g = new T.BoxGeometry(2, .06, 2, N, 1, N), P = g.attributes.position, out = [], R = rng(77), top = (x, z) => .058 + (noise(x * 3 + 9, 1, z * 3) - .5) * .03 + (noise(x * 14, 4, z * 14) - .5) * .009;
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), e = Math.max(Math.abs(x), Math.abs(z)); P.setY(i, P.getY(i) > 0 ? (e > .99 ? .06 : top(x, z)) : 0); }
  const a = lin('#7d5a3c'), b = lin('#a07a52'), dk = lin('#5b412c'); out.push(geo(g, (x, y, z) => mix(mix(a, b, noise(x * 5, 2, z * 5) * 1.3 - .1), dk, noise(x * 22, 9, z * 22) - .55), 'dirt'));
  const C = ['#e7dfcd', '#4c5a58'], s = .25; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const x = (i - 3.5) * s, z = (j - 3.5) * s, d = Math.hypot(x * .95, z) + (noise(i * 1.7, 3, j * 1.7) - .5) * .5; if (d < .74) continue;
    const c = lin(C[(i + j) % 2]), k0 = .92 + R() * .12, f = mul(c, k0), pt = (x, y, z) => mul(f, .93 + .12 * noise(x * 20, y, z * 20)); // 靠邊完整，靠中間裂成幾片、歪掉
    if (d > .98) out.push(...move([chunk({w: s - .006, h: .03, d: s - .006, n: 22, seg: 3, wob: 0, paint: pt, mat: 'tile'})], xf({t: [x, .075, z]})));
    else { const n = 3, a0 = R() * 6.28, cs = Array.from({length: n}, (_, k) => a0 + k * 2.094 + (R() - .5) * .5); cs.forEach((q, k) => { if (R() < .22) return; out.push(shard(s / 2 - .003, q, cs[(k + 1) % n] + (k === n - 1 ? 6.283 : 0), pt, xf({t: [x + Math.cos(q + 1) * .012, .071 + R() * .006, z + Math.sin(q + 1) * .012], r: [(R() - .5) * 9, (R() - .5) * 10, (R() - .5) * 9]}))); }); } }
  for (let i = 0; i < 22; i++) { const q = R() * 6.28, r = .15 + R() * .7, x = Math.cos(q) * r, z = Math.sin(q) * r, w = .025 + R() * .045, t = i % 3; out.push(...move([chunk({w, h: w * .6, d: w * (.7 + R() * .4), n: t === 2 ? 6 : 2.6, seg: 2, wob: .25, seed: i, mat: t === 2 ? 'tile' : 'dirt', paint: () => lin(t === 2 ? C[i % 2] : t ? '#8d8578' : '#6e665c')})], xf({t: [x, top(x, z) + w * .16, z], r: [R() * 20, R() * 360, R() * 20]}))); }
  for (const o of out) for (let i = 0; i < o.pos.length; i++) if (i % 3 !== 1) o.pos[i] = Math.min(1, Math.max(-1, o.pos[i])); // 不超出 2×2，才能和地板拼接
  return out;
}
/** 磁磚裂片：從中心切出的一塊，外緣貼著方形 */
function shard(h, a, b, paint, M) { const sq = t => { const c = Math.cos(t), s = Math.sin(t), k = h / Math.max(Math.abs(c), Math.abs(s)); return [c * k, s * k]; }, pts = [[Math.cos((a + b) / 2) * .008, Math.sin((a + b) / 2) * .008], sq(a + .03)]; for (let k = -8; k < 16; k++) { const t = Math.PI / 4 + k * Math.PI / 2; if (t > a + .06 && t < b - .06) pts.push(sq(t)); } pts.push(sq(b - .03));
  const sh = new T.Shape(pts.map(p => new T.Vector2(p[0], -p[1]))), g = new T.ExtrudeGeometry(sh, {depth: .02, bevelEnabled: true, bevelThickness: .004, bevelSize: .004, bevelOffset: -.004, bevelSegments: 1}); g.rotateX(-Math.PI / 2); g.translate(0, -.012, 0); return move([flat(g, paint, 'tile')], M)[0]; }
/** 保留硬邊的版本（每面自己的法線） */
export function flat(g, paint, mat) { const f = g.index ? g.toNonIndexed() : g; f.computeVertexNormals(); const pos = new Float32Array(f.attributes.position.array), nor = new Float32Array(f.attributes.normal.array), col = new Float32Array(pos.length); for (let i = 0; i < pos.length; i += 3) col.set(paint(pos[i], pos[i + 1], pos[i + 2]), i); return {mat, pos, nor, col, uv: null, idx: Uint32Array.from({length: pos.length / 3}, (_, i) => i)}; }

/** 從 x=0 把菜板鋸斷，留 x<0 那半，鋸口呈粗糙鋸齒。L 是菜板的零件 */
export function sawHalf(L) {
  const S = 44, z0 = -.13, z1 = .13, jag = Array.from({length: S + 1}, (_, i) => (noise(i * .9, 3, 5) - .5) * .012 + (i % 2 ? .0032 : -.0032)), J = z => { const t = Math.min(S - 1e-6, Math.max(0, (z - z0) / (z1 - z0) * S)), i = Math.floor(t); return jag[i] + (jag[i + 1] - jag[i]) * (t - i); }, out = [];
  let lo = 9, hi = -9, za = 9, zb = -9; const W0 = g => { let a = 9, b = -9; for (let i = 0; i < g.pos.length; i += 3) { a = Math.min(a, g.pos[i]); b = Math.max(b, g.pos[i]); } return b - a; }, main = L.reduce((a, g) => W0(a) > W0(g) ? a : g); // 最寬的那塊才是板子
  for (const g of L) { const keys = ['pos', 'nor', 'col', ...(g.uv ? ['uv'] : [])], o = Object.fromEntries(keys.map(k => [k, []])), idx = [], W = k => k === 'uv' ? 2 : 3;
    const vert = (a, b, t) => { for (const k of keys) for (let q = 0; q < W(k); q++) o[k].push(g[k][a * W(k) + q] * (1 - t) + g[k][b * W(k) + q] * t); const n = o.pos.length / 3 - 1; if (a !== b && g === main) { const y = o.pos[n * 3 + 1], z = o.pos[n * 3 + 2]; lo = Math.min(lo, y); hi = Math.max(hi, y); za = Math.min(za, z); zb = Math.max(zb, z); } return n; };
    for (let i = 0; i < g.idx.length; i += 3) { const t = [g.idx[i], g.idx[i + 1], g.idx[i + 2]], p = []; for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3], x = g.pos[a * 3], y = g.pos[b * 3]; if (x <= 0) p.push(vert(a, a, 0)); if ((x <= 0) !== (y <= 0)) p.push(vert(a, b, x / (x - y))); }
      for (let k = 2; k < p.length; k++) idx.push(p[0], p[k - 1], p[k]); }
    if (idx.length) out.push({mat: g.mat, pos: Float32Array.from(o.pos), nor: Float32Array.from(o.nor), col: Float32Array.from(o.col), uv: g.uv ? Float32Array.from(o.uv) : null, idx: Uint32Array.from(idx)}); }
  // 鋸口：一片起伏的厚片，稍微往外凸，蓋住平切的邊
  const n = 60, m = 5, g = new T.BoxGeometry(1, 1, 1, 2, m, n), P = g.attributes.position, a = lin('#e2c08a'), b = lin('#b98a52');
  for (let i = 0; i < P.count; i++) { const u = P.getX(i), y = lo + .0004 + (hi - lo - .0008) * (P.getY(i) + .5), z = za + .001 + (zb - za - .002) * (P.getZ(i) + .5); P.setXYZ(i, u < -.4 ? -.012 : u < .1 ? -.002 : .004 + J(z) * .8 + (noise(z * 260, y * 400, 1) - .5) * .007, y, z); }
  out.push(flat(g, (x, y, z) => mix(b, a, noise(z * 300, y * 500, 2) * 1.2), 'cut')); return out;
}
/** 紅肉的綠、藍不要太低，乘上熟的顏色才會變咖啡色而不是暗紅色 */
export const soften = L => L.map(g => g.mat !== 'food' ? g : {...g, col: g.col.map((v, i, c) => { const r = c[i - i % 3]; return .8 * (i % 3 === 1 ? Math.max(v, r * .17) : i % 3 === 2 ? Math.max(v, r * .12) : v); })});
// ---- 工地：木料、骨架、防塵布、工具角。會用素材庫的 wood、cloth 貼圖，座標用方塊投影（每 .65 公尺重複，和素材庫相同） ----
export function boxUV(g, turn) { const n = g.idx.length, o = {...g, pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), col: new Float32Array(n * 3), uv: new Float32Array(n * 2), idx: Uint32Array.from({length: n}, (_, i) => i)}, a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
  for (let i = 0; i < n; i += 3) { const [p, q, r] = [0, 1, 2].map(k => g.idx[i + k] * 3); a.fromArray(g.pos, p); b.fromArray(g.pos, q).sub(a); c.fromArray(g.pos, r).sub(a); b.cross(c); const x = Math.abs(b.x), y = Math.abs(b.y), z = Math.abs(b.z), k = x > y && x > z ? [2, 1] : y > z ? [0, 2] : [0, 1]; if (turn) k.reverse();
    for (let j = 0; j < 3; j++) { const s = g.idx[i + j] * 3; for (let t = 0; t < 3; t++) { o.pos[(i + j) * 3 + t] = g.pos[s + t]; o.nor[(i + j) * 3 + t] = g.nor[s + t]; o.col[(i + j) * 3 + t] = g.col[s + t]; } o.uv[(i + j) * 2] = g.pos[s + k[0]] / .65; o.uv[(i + j) * 2 + 1] = g.pos[s + k[1]] / .65; } } return o; }
/** 圓角木條：size [x,y,z]、at 中心、r 角度 */
let plankSeed = 0; const plank = (size, at, {hex = '#c79a62', r = [0, 0, 0], mat = 'wood', n = 20, wob = .012} = {}) => { const s = ++plankSeed, k = .9 + (s * 37 % 20) / 100, c = mul(lin(hex), k), long = size.indexOf(Math.max(...size)), g = boxUV(chunk({w: size[0], h: size[1], d: size[2], n, seg: 3, wob, seed: s % 7, mat, paint: () => c}), long === 1); return move([g], xf({t: at, r}))[0]; };
const rod = (len, rad, at, r, hex, mat = 'metal') => move([geo(new T.CapsuleGeometry(rad, len, 3, 10), () => lin(hex), mat)], xf({t: at, r}))[0];
const nail = (x, y, z) => move([geo(new T.SphereGeometry(.007, 6, 4), () => lin('#8a8d8f'), 'metal')], xf({t: [x, y, z]}))[0];
const pine = '#d8b27a', ply = '#e0c596';
/** 只有木骨架的檯面，寬 1、高 .9 */
export function counterFrame() { const o = [], P = (s, a, k) => o.push(plank(s, a, {hex: pine, ...k})); plankSeed = 0;
  for (const x of [-.465, 0, .465]) for (const z of [.04, .6]) P([.055, .84, .055], [x, .42, z]);
  for (const z of [.04, .6]) { P([.99, .055, .05], [0, .868, z]); P([.99, .055, .05], [0, .12, z]); } for (const x of [-.465, 0, .465]) { P([.045, .05, .52], [x, .865, .32]); P([.045, .05, .52], [x, .125, .32]); }
  P([.045, .9, .03], [-.235, .49, .635], {r: [0, 0, 31]}); // 斜撐
  P([.52, .022, .66], [-.24, .908, .32], {hex: ply}); for (const x of [-.46, -.24, .0]) for (const z of [.04, .6]) o.push(nail(x, .92, z)); // 只鋪了半邊檯面底板
  P([.4, .02, .3], [.22, .165, .3], {hex: ply, r: [0, 14, 0]}); P([.36, .02, .26], [.24, .187, .31], {hex: ply, r: [0, -8, 0]}); return o; }
/** 只有骨架的爐台：鐵架、瓦斯管、兩個露出來的爐頭 */
export function stoveFrame() { const o = [], g = '#8d9498', B = (s, a, k) => o.push(plank(s, a, {hex: g, mat: 'metal_frame', n: 14, wob: 0, ...k})); plankSeed = 3;
  for (const x of [-.47, .47]) for (const z of [.04, .6]) B([.045, .88, .045], [x, .44, z]); for (const y of [.1, .5, .87]) { for (const z of [.04, .6]) B([.92, .04, .04], [0, y, z]); for (const x of [-.47, .47]) B([.04, .04, .54], [x, y, .32]); } B([.04, .04, .54], [0, .87, .32]);
  const C = '#b9743c'; o.push(rod(.78, .014, [0, .8, .32], [0, 0, 90], C, 'pipe')); for (const x of [-.22, .22]) { o.push(rod(.06, .012, [x, .835, .32], [0, 0, 0], C, 'pipe')); o.push(move([geo(new T.CylinderGeometry(.075, .06, .035, 20, 1), (x1, y) => lin(y > .01 ? '#4a4d50' : '#35373a'), 'burner')], xf({t: [x, .888, .32]}))[0]); o.push(move([geo(new T.TorusGeometry(.115, .008, 6, 24).rotateX(Math.PI / 2), () => lin('#3a3c3f'), 'burner')], xf({t: [x, .9, .32]}))[0]); }
  o.push(rod(.62, .014, [.39, .48, .2], [0, 0, 0], C, 'pipe')); o.push(move([geo(new T.TorusGeometry(.03, .008, 6, 14), () => lin('#c0402e'), 'burner')], xf({t: [.39, .55, .235]}))[0]);
  o.push(plank([.44, .36, .018], [-.23, .3, .625], {hex: '#cfcac0', mat: 'metal_frame', n: 24, wob: 0})); o.push(plank([.5, .4, .02], [.16, .3, .58], {hex: ply, r: [-9, 0, 4]})); return o; }
/** 防塵布本體：把上下前後包起來的一整塊布，寬 2 公尺，兩端切齊可以接續 */
export function dustCover() { const W = 2, D = .8, H = 1.12, nx = 44, prof = []; // prof：從後面地板往上、過頂、到前面地板
  const push = (n, f) => { for (let i = 0; i < n; i++) prof.push(f(i / n)); }; push(9, t => [-D / 2 - .03 * (1 - t), H * t * .97, 1 - t, -1]); push(9, t => [-D / 2 + D * t, H * (.97 + .03 * Math.sin(Math.PI * Math.min(1, t * 1.0))), 0, 0]); push(10, t => [D / 2 + .05 * t, H * .97 * (1 - t), t, 1]); prof.push([D / 2 + .05, .004, 1, 1]);
  const P = [], I = [], m = prof.length, end = x => 1 - Math.abs(x) ** 6; for (let i = 0; i <= nx; i++) { const x = -1 + i / nx * 2, e = end(x); prof.forEach(([z, y, hang, side], j) => { const fold = Math.sin(x * Math.PI * 5) * .5 + Math.sin(x * Math.PI * 9 + 1) * .35 * e + (noise(x * 4 + 5, j * .25, 2) - .5) * .8 * e, bump = side ? 0 : .13 * Math.exp(-(((x + .45) / .2) ** 2) - ((z + .05) / .22) ** 2) + .07 * Math.exp(-(((x - .4) / .26) ** 2) - ((z - .02) / .25) ** 2), sag = side ? 0 : -.02 * (.5 + .5 * Math.cos(x * Math.PI * 2)); P.push(x * W / 2, Math.max(.004, y + bump + sag + (side ? 0 : (noise(x * 6, 3, z * 7) - .5) * .02 * e)), z + side * fold * .05 * (.15 + hang)); }); }
  for (let i = 0; i < nx; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + m; I.push(a, a + 1, b, a + 1, b + 1, b); }
  for (const [i, f] of [[0, 1], [nx, 0]]) { const c = P.length / 3, x = P[i * m * 3]; P.push(x, .004, 0); for (let j = 0; j < m - 1; j++) f ? I.push(c, i * m + j + 1, i * m + j) : I.push(c, i * m + j, i * m + j + 1); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); return [boxUV(geo(g, clothPaint(H), 'cloth'))]; }
const clothPaint = H => { const c = lin('#ddd3bd'), d = lin('#a99c84'); return (x, y, z, nx, ny, nz) => mix(d, c, .35 + .45 * y / H + .25 * noise(x * 7, y * 7, z * 7) + ny * .15); };
/** 直掛的防塵布幕：寬 2、高 2.3，上面一根木條，下緣微微翻起 */
export function dustCurtain() { const W = 2, H = 2.24, nx = 60, ny = 12, P = [], I = []; for (const s of [1, -1]) for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) { const x = -1 + i / nx * 2, t = j / ny, e = 1 - Math.abs(x) ** 8, f = Math.sin(x * Math.PI * 7) * .6 + (Math.sin(x * Math.PI * 12 + t * 2) * .3 + (noise(x * 5, t * 2, 1) - .5) * .8) * e; P.push(x * W / 2, H * (1 - t) + .012, f * (.018 + .05 * t) + s * .005); }
  const m = ny + 1, S = (nx + 1) * m; for (let s = 0; s < 2; s++) for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const a = s * S + i * m + j, b = a + m; s ? I.push(a, b, a + 1, a + 1, b, b + 1) : I.push(a, a + 1, b, a + 1, b + 1, b); }
  for (let i = 0; i < nx; i++) { const a = i * m + ny, b = a + m; I.push(a, a + S, b, b, a + S, b + S); } for (const [i, f] of [[0, 0], [nx, 1]]) for (let j = 0; j < ny; j++) { const a = i * m + j, b = a + 1; f ? I.push(a, b, a + S, b, b + S, a + S) : I.push(a, a + S, b, b, a + S, b + S); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); plankSeed = 1; return [boxUV(geo(g, clothPaint(H), 'cloth')), plank([2, .06, .06], [0, 2.27, 0], {hex: pine}), ...[-.8, -.4, 0, .4, .8].map(x => nail(x, 2.262, .034))]; }
/** 工具角：左邊工作台＋下層板，右邊砸地機的低台，後面一整片洞洞板。寬 2.4、深 .7、高 1.75 */
export function toolRack() { const o = [], P = (s, a, k) => o.push(plank(s, a, k)); plankSeed = 5; const dk = '#8c6238', g = '#6f9482';
  for (const x of [-1.16, .42]) for (const z of [-.3, .3]) P([.07, .8, .07], [x, .4, z], {hex: dk}); for (let i = 0; i < 4; i++) P([1.68, .045, .165], [-.37, .822, -.255 + i * .17], {hex: '#c08f56'}); for (let i = 0; i < 4; i++) P([1.62, .03, .15], [-.37, .13, -.24 + i * .16], {hex: '#a87c4a'});
  for (const z of [-.3, .3]) P([1.6, .06, .04], [-.37, .765, z], {hex: dk}); for (const x of [-1.16, .42]) P([.05, .05, .56], [x, .1, 0], {hex: dk});
  for (let i = 0; i < 4; i++) P([.68, .05, .165], [.84, .075, -.255 + i * .17], {hex: '#c08f56'}); for (const z of [-.25, .25]) P([.66, .05, .06], [.84, .025, z], {hex: dk});
  for (const x of [-1.16, 1.16]) P([.07, 1.75, .05], [x, .875, -.335], {hex: dk}); P([2.4, .07, .06], [0, 1.72, -.33], {hex: dk}); P([2.4, .06, .055], [0, .88, -.33], {hex: dk});
  o.push(chunk({w: 2.28, h: .8, d: .025, n: 40, seg: 3, wob: 0, mat: 'board', paint: (x, y, z) => mul(lin(g), .92 + noise(x * 5, y * 5, 1) * .14)})); o[o.length - 1] = move([o[o.length - 1]], xf({t: [0, 1.3, -.335]}))[0];
  for (let i = 0; i < 17; i++) for (let j = 0; j < 5; j++) o.push(move([geo(new T.CircleGeometry(.011, 8), () => lin('#2f4038'), 'board')], xf({t: [-1.04 + i * .13, 1.04 + j * .13, -.3215]}))[0]);
  for (const x of [-.95, -.62, -.3, .1, .5, .9]) o.push(rod(.05, .008, [x, 1.5, -.295], [90, 0, 0], '#9aa0a3')); return o; }
