// 物品的樣子：整塊、碎、泥；生、熟、焦；上漆；盤、碗、鍋、菜板裡的料；漢堡堆疊；湯面；髒餐具。
// drawItem() 只回答「這樣東西由哪些零件、放在哪、什麼顏色」，畫的事交給 Pool（同材質一次畫完）。
import * as THREE from 'three';
import {HEAT, KINDS, PAINTS, TORCH} from './config.js';
import { models, mats, own, ownMat } from './assets.js';
import { V, clamp, back, lin, meshSDF, smin } from './view_kit.js';

const M4 = THREE.Matrix4, Q = THREE.Quaternion, E = THREE.Euler, WHITE = new THREE.Color(1, 1, 1);
export const paintColor = PAINTS.map(p => lin(p.hex)); const DARK = new THREE.Color(.012, .013, .02);
/** 每種食材煮成湯的顏色、比重；也拿來當汁液和碎屑的顏色 */
export const JUICE = { tomato: ['#e2391f', 2.2], lettuce: ['#9ccf4a', 1], potato: ['#f0d98c', 1], chicken: ['#f1c79c', .8], beef: ['#a33a26', 1.3], patty: ['#b0503c', 1], bun: ['#e0a656', 1], cheese: ['#ffc93c', 1], cement: ['#a5a7a8', 2], brick: ['#a84a34', .3] };
const juice = {}; for (const k in JUICE) juice[k] = lin(JUICE[k][0]); export const juiceOf = i => i.paint != null ? paintColor[i.paint] : i.cook === 'burnt' ? lin('#2b2019') : juice[i.kind] || WHITE;

let ready = false;
/** 程式做的零件：湯面、髒污、牙齒、泡泡 */
export function prepItems() {
  if (ready) return; ready = true;
  const coat = new THREE.MeshStandardMaterial({ roughness: .3 }); coat.onBeforeCompile = h => { h.vertexShader = h.vertexShader.replace('#include <color_vertex>', THREE.ShaderChunk.color_vertex.replace(/vColor \*= color;/g, 'vColor *= vec3( mix( dot( color.rgb, vec3( .3, .59, .11 ) ), 1., .75 ) );')); }; ownMat('coat', coat); // 上漆要蓋過食物本來的顏色，只留一點明暗
  ownMat('sauce', new THREE.MeshStandardMaterial({ roughness: .22 })); ownMat('flat', new THREE.MeshStandardMaterial({ roughness: .75 }));
  const disc = (r, h, amp) => { const g = new THREE.CircleGeometry(r, 40, 0, Math.PI * 2), P = [], N = [], I = [], R = 7, S = 36; for (let j = 0; j <= R; j++) for (let i = 0; i < S; i++) { const a = i / S * Math.PI * 2, q = j / R, w = r * q * (1 + amp * (Math.sin(a * 3 + 1) * .5 + Math.sin(a * 5 + 2) * .35) * q), y = h * (1 - q * q * q * q) + (q < 1 ? Math.sin(a * 2 + q * 5) * h * .12 : 0); P.push(Math.cos(a) * w, y, Math.sin(a) * w); N.push(Math.cos(a) * q * q * .5, 1, Math.sin(a) * q * q * .5); } for (let j = 0; j < R; j++) for (let i = 0; i < S; i++) { const a = j * S + i, b = j * S + (i + 1) % S; I.push(a, b, a + S, b, b + S, a + S); } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(N.map((v, i) => v / Math.hypot(...N.slice(i - i % 3, i - i % 3 + 3))), 3)); o.setIndex(I); g.dispose(); return o; };
  own('soup', [[disc(1, .03, 0), 'sauce']]); own('smear', [[disc(1, .05, .5), 'flat']]); own('blob', [[new THREE.SphereGeometry(1, 12, 8), 'sauce']]); own('bubble', [[new THREE.SphereGeometry(1, 12, 7, 0, 7, 0, Math.PI / 2), 'sauce']]);
  own('tooth', [[meshSDF((x, y, z) => { const q = V(Math.abs(x) - .5, Math.abs(y) - .8, Math.abs(z) - .22).max(V()); return smin(q.length() - .2, Math.hypot(x, y + .3, z) - .55, .3); }, [-1, -1.3, -.8], [1, 1.3, .8], .12), 'coat', 0xffffff]]);
  // 把焦掉時不在調色表裡的零件（葉子、芝麻）也一起變暗用的顏色
}
/** 熟、焦的顏色：manifest 的 tint */
const tintMemo = {};
function tintOf(key, name, cook) { const k = key + '|' + name + '|' + cook; if (k in tintMemo) return tintMemo[k]; const t = cook === 'raw' || !cook ? null : models[key].info.tint?.[cook]?.[name]; return tintMemo[k] = t ? new THREE.Color(...t) : cook === 'burnt' ? new THREE.Color(.12, .1, .1) : null; }

/** 還沒變到下一級的進度：生 → 熟、熟 → 焦慢慢變色。回傳 [下一級, 0～1] */
function prog(i, o) { if (i.paint != null || i.cook === 'burnt') return null; const raw = i.cook === 'raw', K = o.heat, a = K ? (raw ? K[0] / K[1] : (K[0] - K[1] - HEAT.burn + HEAT.smoke) / HEAT.smoke) : 0, b = i.heat ? (raw ? i.heat / TORCH.cook : (i.heat - TORCH.cook) / TORCH.burn) : 0, k = clamp(Math.max(a, b), 0, 1); return k > .02 ? [raw ? 'cooked' : 'burnt', k * (raw ? .9 : .7)] : null; }
const _c = new THREE.Color();
const _a = new M4(), _q = new Q(), _e = new E(), _p = V(), _s = V();
/** 由位置、尤拉角、縮放做出矩陣（每次都是新的） */
export const mx = (x = 0, y = 0, z = 0, ry = 0, s = 1, rx = 0, rz = 0) => new M4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), Array.isArray(s) ? _s.set(...s) : _s.set(s, s, s));
/** 畫一個模型。o：{cook, paint, lock} */
export function drawModel(key, m, emit, o = {}) {
  const D = models[key]; if (!D) return; for (const p of D.parts) { const name = p.mat.split('|')[0];
    if (o.lock) emit(p.geo, 'coat', m, DARK); else if (o.paint != null) emit(p.geo, 'coat', m, paintColor[o.paint]); else if (name === 'paint_color') emit(p.geo, p.mat, m, paintColor[o.color ?? 1]); else emit(p.geo, p.mat, m, o.pr ? _c.copy(tintOf(key, name, o.cook) || WHITE).lerp(tintOf(key, name, o.pr[0]) || WHITE, o.pr[1]) : tintOf(key, name, o.cook)); }
}
export const foodModel = i => i.kind === 'cement' ? 'cement_scoop' : i.kind === 'brick' ? 'brick' : i.cut === 'chopped' || i.cut === 'mashed' ? `${i.kind}_${i.cut}` : { patty: 'patty', bun: 'bun_whole', cheese: 'cheese_slice' }[i.kind] || i.kind + '_whole';
const PILE = i => i.cut === 'chopped' || i.cut === 'mashed' || i.kind === 'cement';
/** 模型的大小（XZ 半徑、高） */
const sizeOf = key => { const s = models[key].size ||= (() => { const b = new THREE.Box3(); for (const p of models[key].parts) b.union(p.geo.boundingBox); const v = b.getSize(V()); return { r: Math.max(v.x, v.z) / 2, w: v.x, d: v.z, h: v.y }; })(); return s; };

/* ================= 裝在裡面的料 ================= */
/** 每一樣第一次出現的時間：剛放進去時彈一下 */
const born = new Map(); let now = 0; export const setItemClock = t => { now = t; if (born.size > 900) for (const [k, v] of born) if (t - v > 30) born.delete(k); };
const pop = (i, still) => { if (still || i.id < 0) return 1; let b = born.get(i.id); if (b === undefined) born.set(i.id, b = now); return .35 + .65 * back((now - b) / .22); };
export const isBurger = l => l.some(i => i.kind === 'bun');
const LAYER = { 'lettuce': 1, 'tomato': 4, 'patty': 2, 'cheese': 3 };

/** 漢堡：下片、生菜、肉、起司、（肉）、番茄、上片。其他料放旁邊 */
function burger(l, m, y0, emit, o) {
  const bun = l.find(i => i.kind === 'bun'), rest = l.filter(i => i !== bun), piles = [], meats = rest.filter(i => ['patty', 'chicken', 'beef'].includes(i.kind) && !PILE(i)), ch = rest.filter(i => i.kind === 'cheese'), lt = rest.filter(i => i.kind === 'lettuce' && PILE(i)), tm = rest.filter(i => i.kind === 'tomato' && PILE(i)), used = new Set([...meats, ...ch, ...lt, ...tm]), side = rest.filter(i => !used.has(i)); let y = y0; const eat = o.eat || 0; if (eat > .97) return; if (eat) m = m.clone().multiply(mx(0, 0, 0, 0, [1 - eat * .5, 1 - eat * .62, 1 - eat * .5])); const s = .98, put = (i, key, sc, h, dy = 0, ry = 0) => { const k = pop(i, o.still); drawModel(key, m.clone().multiply(mx(0, y + dy, 0, ry, [sc[0] * k, sc[1] * k, sc[2] * k])), emit, { cook: i.cook, paint: i.paint, pr: prog(i, o) }); y += h; };
  if (!rest.length || rest.length === side.length) { put(bun, 'bun_whole', [s, s, s], .07); }
  else {
    put(bun, 'bun_bottom', [s, s, s], .021); lt.forEach((i, n) => put(i, `lettuce_${i.cut}`, [1.0, .42, 1.0], .019, -.004, n * 1.3)); const cheese = [...ch]; meats.forEach((i, n) => { const q = sizeOf(foodModel(i)); put(i, foodModel(i), [.148 / q.w, 1, .148 / q.d], q.h - .004, 0, n); if (cheese.length) { const c = cheese.shift(); put(c, 'cheese_slice', [1, 1, 1], .008, -.003, n * .5 + .6); } }); for (const c of cheese) put(c, 'cheese_slice', [1, 1, 1], .009, -.003, .6);
    tm.forEach((i, n) => put(i, `tomato_${i.cut}`, [.98, .4, .98], i.cut === 'mashed' ? .012 : .024, -.004, n * 2)); y -= .004; const k = pop(bun, o.still); drawModel('bun_top', m.clone().multiply(mx(0, y, 0, .4, s * k)), emit, { cook: bun.cook, paint: bun.paint, pr: prog(bun, o) });
  }
  side.forEach((i, n) => { const a = .5 + n * 1.2, k = pop(i, o.still); drawModel(foodModel(i), m.clone().multiply(mx(Math.cos(a) * .1, y0, Math.sin(a) * .1, a, .42 * k)), emit, { cook: i.cook, paint: i.paint, pr: prog(i, o) }); });
}
/** 平放在圓盤上：一樣放中間，多樣圍成一圈；整塊的肉配一坨泥時左右並排 */
function spread(l, m, y0, R, emit, o) {
  const n = l.length, big = l.filter(i => !PILE(i)), eat = o.eat || 0; l.forEach((i, k) => {
    const key = foodModel(i), q = sizeOf(key); let x = 0, z = 0, s = 1, ry = i.id * 1.7 % 6.28, y = y0; if (n === 2 && big.length === 1) { const main = i === big[0]; x = main ? -R * .32 : R * .56; z = main ? 0 : R * .12; ry = main ? Math.PI / 2 : .4; s = main ? Math.min(1, R * 1.55 / q.w) : R * .52 / q.r; } else if (n === 1) { s = Math.min(1, R * (big.length ? 1.12 : .95) / q.r); if (big.length) ry = .35; } else { const a = (k + .15) / n * Math.PI * 2 - .6, ring = n === 2 ? .47 : n === 3 ? .5 : n < 6 ? .58 : .6; x = Math.cos(a) * R * ring; z = Math.sin(a) * R * ring; s = R * (n === 2 ? .6 : n === 3 ? .6 : n === 4 ? .5 : .43) / q.r; if (i.kind === 'brick') s = Math.min(s * 1.25, 1); y += (k % 2) * .003; }
    const f = s * pop(i, o.still) * (1 - eat * .55), fy = f * (1 - eat * .5); if (eat > .97) return; drawModel(key, m.clone().multiply(mx(x, y, z, ry, [f, fy, f])), emit, { cook: i.cook, paint: i.paint, pr: prog(i, o) });
  });
}
export function soupColor(l) { const c = new THREE.Color(0, 0, 0); let t = 0; for (const i of l) { const w = i.paint != null ? 3 : (JUICE[i.kind] || [0, 1])[1], k = juiceOf(i); c.r += k.r * w; c.g += k.g * w; c.b += k.b * w; t += w; } return t ? c.multiplyScalar(1 / t) : c; }
/** 湯：液面加上浮著的料。r 液面半徑、y 液面高、cook 0～1 煮到幾成（顏色由清變濃） */
function soup(l, m, r, y, emit, o) {
  const k = o.done ?? 1, c = soupColor(l), burnt = l.some(i => i.cook === 'burnt'); if (!burnt && !l.some(i => i.paint != null)) c.lerp(lin('#d9cda6'), (1 - k) * .55); const eat = o.eat || 0, yy = y - eat * o.deep; emit(models.soup.parts[0].geo, 'sauce', m.clone().multiply(mx(0, yy - .006, 0, 0, [r * (1 - eat * .3), .2, r * (1 - eat * .3)])), c);
  const t = o.still ? 0 : o.boil ? now : 0, show = l.filter(i => i.cut !== 'mashed' || i.kind === 'cement'), n = show.length; if (eat < .6) show.forEach((i, j) => {
    const key = foodModel(i), q = sizeOf(key), a = j / Math.max(1, n) * 6.283 + .7, d = n > 1 ? r * .43 : 0, s = Math.min(1, r * (n === 1 ? .82 : n === 2 ? .56 : .5) / q.r) * pop(i, o.still), h = q.h * s, bob = o.boil ? Math.sin(t * 5 + j * 2) * .003 : 0, up = i.kind === 'brick' ? .5 : i.cut === 'chopped' ? .52 : .4;
    drawModel(key, m.clone().multiply(mx(Math.cos(a) * d, yy - h * (1 - up) + bob, Math.sin(a) * d, i.id * 1.3 % 6.28 + (o.boil ? Math.sin(t * .7 + j) * .15 : 0), s, i.kind === 'brick' ? .5 : 0)), emit, { cook: i.cook, paint: i.paint, pr: prog(i, o) });
  });
  if (o.boil) for (let j = 0; j < 7; j++) { const f = (t * (1 + j % 3 * .22) + j * .37) % 1, a = j * 2.4 + Math.floor(t * (1 + j % 3 * .22) + j * .37) * 1.9, d = r * (.25 + (j * .618 % 1) * .6), s = r * .1 * Math.sin(f * Math.PI) * (.7 + j % 2 * .4); if (s > .001) emit(models.bubble.parts[0].geo, 'sauce', m.clone().multiply(mx(Math.cos(a) * d, yy, Math.sin(a) * d, 0, s)), c.clone().lerp(WHITE, .18)); }
}
/** 畫一件物品。emit(幾何, 材質代號, 矩陣, 顏色|null)。o：{ still 靜止（拍小圖）, boil 正在爐上滾, eat 吃掉幾成, lock 剪影 } */
export function drawItem(it, m, emit, o = {}) {
  const K = KINDS[it.kind]; if (K.type === 'food' || it.kind === 'cement' || it.kind === 'brick') { drawModel(foodModel(it), m, emit, { cook: it.cook, paint: it.paint, pr: prog(it, o), lock: o.lock }); return; }
  if (it.kind === 'paint') { drawModel('paint', m, emit, { color: it.color }); return; } drawModel(it.kind, m, emit); if (K.type !== 'vessel') return;
  const l = it.items || [], N = models[it.kind].nodes, I = models[it.kind].info;
  if (it.dirty) { const bowl = it.kind === 'bowl', y = bowl ? .024 : .0125, c = lin('#8a4a22'), d = lin('#c4803a'); for (const [x, z, s, a, k] of bowl ? [[0, 0, .05, 0, c], [.012, .02, .03, 2, d]] : [[-.02, .01, .062, 0, c], [.055, -.035, .026, 1, d], [.03, .06, .02, 3, c], [-.06, -.055, .017, 4, d]]) emit(models.smear.parts[0].geo, 'flat', m.clone().multiply(mx(x, y, z, a, [s, .06, s])), k); return; }
  if (!l.length) return;
  if (it.kind === 'board') { drawModel(foodModel(l[0]), m.clone().multiply(mx(0, N.top.y, 0, PILE(l[0]) ? .3 : .15, pop(l[0], o.still))), emit, { cook: l[0].cook, paint: l[0].paint, pr: prog(l[0], o) }); return; }
  if (it.kind === 'plate') { isBurger(l) ? burger(l, m, N.top.y, emit, o) : spread(l, m, N.top.y, .107, emit, o); return; }
  if (it.heat && K.cook) o = { ...o, heat: [it.heat, K.cook] };
  if (it.kind === 'pan') { const mash = l.length === 1 && l[0].cut === 'mashed' && l[0].kind !== 'potato'; if (mash || l[0].cook === 'raw' || o.boil) emit(models.soup.parts[0].geo, 'sauce', m.clone().multiply(mx(0, N.inside.y + .001, 0, 0, [mash ? .108 : .094, .08, mash ? .108 : .094])), mash ? soupColor(l) : lin('#d9a441')); spread(l, m, N.inside.y + .002, .115, emit, o); return; }
  if (it.kind === 'pot') { const D = K.cook, y = N.inside.y + .05 + .023 * Math.min(3, l.length); soup(l, m, .124, y, emit, { ...o, deep: .05, done: l.some(i => i.cook !== 'raw') ? 1 : clamp((it.heat || 0) / D, 0, 1), boil: o.boil && (it.heat || 0) > 2 }); return; }
  /* 碗：煮過的或泥是湯，生的碎料是一碗料 */
  if (isBurger(l)) { spread(l, m, N.fill.y, .066, emit, o); return; } const wet = l.some(i => i.cook !== 'raw' || i.cut === 'mashed') && l.every(i => PILE(i) || i.kind === 'brick'); if (wet) soup(l, m, .083, N.inside.y + .054, emit, { ...o, deep: .045 }); else if (l.length === 1) spread(l, m, PILE(l[0]) ? N.fill.y : N.inside.y + .012, PILE(l[0]) ? .07 : .062, emit, o); else spread(l, m, N.fill.y + .008, .07, emit, o);
}
/** 物品大概多高（丟出去時的轉動中心、手遞的高度） */
export const tall = it => { const D = models[it.kind === 'cement' ? 'cement_scoop' : KINDS[it.kind].type === 'food' ? foodModel(it) : it.kind]; return D ? D.parts.reduce((a, p) => Math.max(a, p.geo.boundingBox.max.y), 0) : .1; };

/* ================= 合批：同一種材質一次畫完 ================= */
/** 給一批模型的零件用。live＝每一格重新排（物品）；不是 live 的用 add() 固定擺放（家具） */
export class Pool {
  /** keys：會用到的模型；max：每種材質最多幾件 */
  constructor(scene, keys, { live = false, max = 160, layer = 0, cast = true, receive = true, name = 'pool' } = {}) {
    this.live = live; this.sets = new Map(); this.max = max; const by = new Map(), put = (k, g) => { if (!by.has(k)) by.set(k, new Set()); by.get(k).add(g); };
    for (const k of keys) { const D = models[k]; if (!D) continue; for (const p of D.parts) { put(p.mat, p.geo); if (live) put('coat', p.geo); } }
    for (const [k, gs] of by) { let v = 0, x = 0; for (const g of gs) { v += g.attributes.position.count; x += g.index.count; } const B = new THREE.BatchedMesh(max, v, x, mats[k]), ids = new Map(); for (const g of gs) ids.set(g, B.addGeometry(g)); B.castShadow = cast && !mats[k].transparent; B.receiveShadow = receive; B.sortObjects = false; B.frustumCulled = false; B.layers.set(layer); B.name = name + ':' + k; B.raycast = () => { }; B.customDepthMaterial = DEPTH; if (mats[k].transparent) B.renderOrder = 2; scene.add(B); this.sets.set(k, { B, ids, n: 0, was: 0, slots: [] }); }
    this.emit = (g, k, m, c) => this.draw(g, k, m, c);
  }
  slot(S) { const i = S.n++; if (i >= S.slots.length) { if (i >= this.max) { S.n--; return null; } const g = S.ids.values().next().value, id = S.B.addInstance(g); S.B.setColorAt(id, WHITE); S.slots.push({ id, g, c: new THREE.Color(1, 1, 1), m: new Float32Array(16), on: true }); } return S.slots[i]; }
  draw(geo, key, m, c) {
    const S = this.sets.get(key), g = S && S.ids.get(geo); if (g === undefined) return; const s = this.slot(S); if (!s) return; const B = S.B; if (!s.on) { B.setVisibleAt(s.id, true); s.on = true; } if (s.g !== g) { B.setGeometryIdAt(s.id, g); s.g = g; } const e = m.elements; let same = true; for (let i = 0; i < 16; i++) if (s.m[i] !== Math.fround(e[i])) { same = false; break; } if (!same) { s.m.set(e); B.setMatrixAt(s.id, m); } c ||= WHITE; if (!s.c.equals(c)) { s.c.copy(c); B.setColorAt(s.id, c); } return s;
  }
  begin() { for (const S of this.sets.values()) S.n = 0; }
  end() { for (const S of this.sets.values()) { for (let i = S.n; i < S.slots.length; i++) { const s = S.slots[i]; if (!s.on) break; s.on = false; S.B.setVisibleAt(s.id, false); } S.B.visible = S.n > 0; } }
  dispose() { for (const S of this.sets.values()) { S.B.removeFromParent(); S.B.dispose(); } this.sets.clear(); }
}
const DEPTH = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
/** 物品會用到的模型 */
export const ITEM_MODELS = ['lettuce', 'tomato', 'potato', 'chicken', 'beef'].flatMap(k => [k + '_whole', k + '_chopped', k + '_mashed']).concat(['patty', 'bun_whole', 'bun_top', 'bun_bottom', 'cheese_slice', 'cement_scoop', 'brick', 'knife', 'board', 'board_half', 'pan', 'pot', 'extinguisher', 'plate', 'bowl', 'hammer', 'drill', 'rammer', 'chainsaw', 'torch', 'paint', 'fence', 'cement_bag', 'soup', 'smear', 'bubble', 'tooth', 'crate_lettuce', 'crate_tomato', 'crate_potato', 'crate_bun', 'plaque', 'plaque_rim', 'mark', 'blob']);

/* ================= 亮邊：先把本體的形狀記進模板緩衝區，再畫撐大一圈的模型，只有形狀外面的部分會出現，所以只有最外圈輪廓 ================= */
export const MASK = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp });
export function hull(color, w, scale = 1) {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, toneMapped: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc }); m.userData.w = { value: w * scale }; m.onBeforeCompile = s => { s.uniforms.hullW = m.userData.w; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float hullW;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize(normal) * hullW;'); }; m.customProgramCacheKey = () => 'hull'; return m;
}
/** 畫的順序：所有不透明的東西 → 形狀 → 亮邊 → 半透明的煙和火 */
export const ORDER = { mask: 40, edge: 41 };
export class Outline {
  constructor(scene) { this.mat = hull(0xffe14d, .008); this.l = []; this.n = 0; this.scene = scene; }
  begin() { this.n = 0; }
  add(geo, m) { let o = this.l[this.n]; if (!o) { o = [MASK, this.mat].map((mat, i) => { const q = new THREE.Mesh(geo, mat); q.matrixAutoUpdate = false; q.frustumCulled = false; q.raycast = () => { }; q.renderOrder = i ? ORDER.edge : ORDER.mask; this.scene.add(q); return q; }); this.l.push(o); } this.n++; for (const q of o) { q.geometry = geo; q.matrix.copy(m); q.matrixWorldNeedsUpdate = true; q.visible = true; } }
  end(k = 1) { for (let i = this.n; i < this.l.length; i++) for (const q of this.l[i]) q.visible = false; this.mat.userData.w.value = .005 + .004 * k; }
}
