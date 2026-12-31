// 每樣東西怎麼握、每個動作怎麼擺。第一人稱的雙手和隊友共用這一份，所以大家看到的動作一樣。
// 握法寫在「物品自己的座標」：at 接觸點、F 手指方向、Y 手背方向（兩手共用同一套算法）。
import * as THREE from 'three';
import { KINDS } from './config.js';
import { models } from './assets.js';
import { V, clamp, ease, fwd, rgt, UP, axesXY, axesXZ, yawQ, X1, Z1 } from './view_kit.js';

const Q = THREE.Quaternion, M4 = THREE.Matrix4, _m = new M4();
/** 手的座標：手指 −Z、手背 +Y。d＝接觸點離手掌面多深、f＝離手腕多遠 */
function hand(at, F, Y, pose, d = .016, f = .075) { const z = V(...F).normalize().negate(), y = V(...Y), x = y.cross(z).normalize(), q = new Q().setFromRotationMatrix(_m.makeBasis(x, z.clone().cross(x), z)); return { p: V(...at).sub(V(0, -d, -f).applyQuaternion(q)), q, pose, at: V(...at) }; }
/** 握住一根柄。at 柄的中心、B 柄往前端的方向、D 朝下（刀刃、敲擊面）的方向、tilt 柄在手掌裡斜多少、r 柄的半徑 */
function fist(at, B, D, tilt, r, pose = 'fist', left = false) { const b = V(...B), d = V(...D), c = Math.cos(tilt), s = Math.sin(tilt), F = b.clone().multiplyScalar(s).addScaledVector(d, c), T = b.clone().multiplyScalar(c).addScaledVector(d, -s), Y = left ? T.clone().cross(F) : F.clone().cross(T); return hand(at, F.toArray(), Y.toArray(), pose, .0145 + r, .072); }

/** 手勢：四指三節彎曲、拇指三節 */
const f4 = (a, b, c, k = 0) => [0, 1, 2, 3].map(i => [a + k * i, b + k * i, c]);
export const POSE = {
  rest: { f: f4(.25, .4, .25, .06), t: [.05, .15, .15] }, open: { f: f4(.08, .14, .08, .02), t: [-.12, .05, .05] }, reach: { f: f4(.2, .28, .16, .03), t: [-.1, .1, .1] },
  fist: { f: f4(1.12, 1.35, .8, .03), t: [.75, .75, .45] }, thick: { f: f4(.75, 1.0, .6, .03), t: [.5, .45, .3] }, trigger: { f: [[.55, .7, .4], [1.0, 1.2, .7], [1.05, 1.25, .72], [1.1, 1.3, .75]], t: [.6, .6, .35] },
  under: { f: f4(.1, .16, .1, .02), t: [-.25, .3, .35] }, palm: { f: f4(.2, .32, .22, .03), t: [.0, .2, .2] }, cup: { f: f4(.42, .5, .36, .03), t: [.25, .3, .2] }, edge: { f: f4(.5, .55, .35, .03), t: [.55, .35, .25] }, ear: { f: f4(.9, 1.1, .7, .03), t: [.6, .5, .3] }, pinch: { f: f4(.62, .7, .4, .06), t: [.62, .5, .3] },
};
const both = (R, mirror = true) => { const L = { p: V(-R.p.x, R.p.y, R.p.z), q: new Q(R.q.x, -R.q.y, -R.q.z, R.q.w), pose: R.pose, at: V(-R.at.x, R.at.y, R.at.z) }; return mirror ? { R, L } : { R }; };
/** 掌心托著：小東西放在右手掌上 */
const onPalm = (w, h = 0) => ({ R: hand([w * .1, h - .002, .012], [-.35, .06, -1], [0, -1, 0], 'palm', .02, .062) });
/** 兩手扶著兩側；w 半寬、y 高度、up 掌心往上翻多少 */
const sides = (w, y, up, pose, z = 0) => both(hand([w, y, z], [-.22, -.1, -1], [1 - up, -up, .12], pose, .017, .066));

const PI = Math.PI, B0 = [-1, 0, 0];
/** 每樣東西：pos 拿著時在身體前面哪裡（眼睛是原點、−Z 是前面）、x／y 物品的軸在身體上的方向、s 縮放、grip 兩手 */
const H = {
  _pile: { pos: [.07, -.235, -.45], x: [1, 0, .1], y: [0, 1, 0], grip: onPalm(.08) },
  lettuce: { pos: [.02, -.27, -.5], x: [1, 0, 0], y: [0, 1, .1], grip: sides(.082, .055, .5, 'cup', .015) },
  tomato: { pos: [.09, -.225, -.43], x: [1, 0, .1], y: [0, 1, 0], grip: onPalm(.05) }, potato: { pos: [.09, -.22, -.43], x: [1, 0, .5], y: [0, 1, 0], grip: onPalm(.05) },
  chicken: { pos: [.08, -.22, -.44], x: [.35, 0, 1], y: [0, 1, 0], grip: { R: hand([0, .0, .005], [-1, .03, -.1], [0, -1, 0], 'palm', .018, .062) } }, beef: { pos: [.08, -.22, -.45], x: [.35, 0, 1], y: [0, 1, 0], grip: { R: hand([0, .0, .005], [-1, .03, -.1], [0, -1, 0], 'palm', .018, .062) } },
  patty: { pos: [.08, -.22, -.44], x: [1, 0, 0], y: [0, 1, 0], grip: onPalm(.07) }, bun: { pos: [.08, -.225, -.44], x: [1, 0, 0], y: [0, 1, 0], grip: onPalm(.07) }, cheese: { pos: [.08, -.22, -.44], x: [1, 0, .4], y: [0, 1, 0], grip: onPalm(.07) }, cement: { pos: [.07, -.235, -.45], x: [1, 0, 0], y: [0, 1, 0], grip: onPalm(.08) },
  knife: { pos: [.17, -.27, -.4], from: 'grip', x: [.4, -.3, .8], z: [-.25, -.9, -.2], grip: { R: fist([.125, .0155, .0], B0, [0, 0, 1], .62, .015) } },
  hammer: { pos: [.17, -.28, -.4], from: 'grip', x: [.12, -.8, .5], z: [-.1, -.5, -.85], grip: { R: fist([.13, .0262, .0118], B0, [0, 0, 1], .3, .016) } },
  brick: { pos: [0, -.25, -.46], x: [1, 0, 0], y: [0, 1, .12], grip: sides(.107, .034, .25, 'cup') },
  drill: { pos: [.14, -.27, -.4], from: 'grip', x: [-.16, .1, -1], y: [-.05, 1, .1], grip: { R: fist([-.0933, .13, 0], [0, 1, 0], [1, 0, 0], .12, .019, 'trigger') } },
  torch: { pos: [.14, -.28, -.42], from: 'grip', x: [-.2, -.35, -.9], y: [0, 1, -.35], grip: { R: fist([-.0358, .1, 0], [0, 1, 0], [1, 0, 0], .1, .036, 'thick') } },
  rammer: { pos: [0, -.2, -.44], from: 'mid', s: .5, x: [.1, -.55, .82], y: [0, .82, .55], grip: { R: fist([.2993, .8119, -.0867], [0, 0, 1], [-1, -.1, 0], 0, .016), L: fist([.2993, .8119, .0833], [0, 0, -1], [-1, -.1, 0], 0, .016, 'fist', true) } },
  chainsaw: { pos: [.19, -.34, -.4], from: 'grip', s: .85, x: [-.62, .3, -.75], y: [.05, 1, .1], grip: { R: fist([-.3229, .1628, .0068], [0, 1, 0], [1, 0, 0], .15, .02, 'trigger'), L: fist([-.0759, .2768, .0002], [0, 0, 1], [.9, -.25, 0], 0, .015, 'fist', true) } },
  paint: { pos: [.0, -.36, -.47], x: [1, 0, 0], y: [0, 1, .16], grip: sides(.108, .1, .06, 'cup', .02) },
  extinguisher: { pos: [.15, -.16, -.5], from: 'grip', s: .8, x: [.75, .05, .65], y: [.05, 1, -.1], grip: { R: fist([.045, .497, 0], B0, [0, -.9, .4], .45, .014), L: hand([-.1, .13, .02], [-.35, .2, -.9], [-.2, -.9, .3], 'thick', .03, .07) } },
  fence: { pos: [0, -.3, -.56], from: 'mid', s: .8, x: [-1, 0, 0], y: [0, 1, 0], grip: { L: fist([.295, .6267, .1086], [-1, 0, 0], [0, .2, -1], 0, .018, 'thick', true), R: fist([-.295, .6267, .1086], [1, 0, 0], [0, .2, -1], 0, .018, 'thick') } },
  pan: { pos: [.19, -.25, -.33], from: 'grip', x: [.52, -.02, .85], y: [0, 1, 0], grip: { R: fist([.312, .0685, 0], B0, [0, -1, 0], .55, .015) } },
  pot: { pos: [0, -.35, -.5], x: [1, 0, 0], y: [0, 1, .1], grip: sides(.182, .128, .72, 'under', .045) },
  plate: { pos: [0, -.26, -.5], x: [1, 0, 0], y: [0, 1, .1], grip: sides(.125, .004, .86, 'under', .02) },
  bowl: { pos: [0, -.27, -.47], x: [1, 0, 0], y: [0, 1, .08], grip: sides(.082, .035, .55, 'under', .02) },
  board: { pos: [0, -.27, -.52], x: [1, 0, 0], y: [0, 1, .1], grip: sides(.185, .002, .86, 'under', .02) },
};
/** 沒有列到的東西（之後加的工具）一律用右手掌托著 */
const memo = {};
export function gripOf(it) {
  const pile = it.cut === 'chopped' || it.cut === 'mashed', k = pile ? '_pile' : it.kind; if (memo[k]) return memo[k]; const h = H[k] || H._pile, N = models[it.kind === 'cement' ? 'cement_scoop' : it.kind]?.nodes || {}, s = h.s || 1, anchor = h.from === 'grip' ? h.grip.R.at.clone() : h.from === 'mid' ? h.grip.R.at.clone().add(h.grip.L.at).multiplyScalar(.5) : V();
  const q = h.z ? axesXZ(V(...h.x), V(...h.z)) : axesXY(V(...h.x), V(...h.y)); return memo[k] = { key: k, s, q, anchor, pos: V(...h.pos).sub(anchor.clone().multiplyScalar(s).applyQuaternion(q)), hold: V(...h.pos), R: h.grip.R, L: h.grip.L || null, N };
}
export const GRIPS = H;

/* ================= 動作：回傳物品該在哪（世界座標 p、角度 q）。T＝目標點、yaw＝玩家面向、s＝物品縮放 ================= */
const node = (it, n, d = V()) => models[it.kind].nodes[n] || d;
/** 讓物品上的某一點 n 對到世界的 at */
const pin = (n, at, q, s) => at.clone().sub(n.clone().multiplyScalar(s).applyQuaternion(q));
/** 繞著 c 點轉 a（軸 ax） */
const spin = (P, c, ax, a) => { const r = new Q().setFromAxisAngle(ax, a); P.p.sub(c).applyQuaternion(r).add(c); P.q.premultiply(r); return P; };
/** 一下一下的動作：c 0～1；前面慢慢抬、後面快速落下，c＝HIT 時碰到，之後停一下。回傳抬高多少 0～1 */
export const HIT = .84, chop = c => c < .5 ? Math.sin(c / .5 * PI / 2) : c < HIT ? 1 - Math.pow((c - .5) / (HIT - .5), 2) : 0;
export const BEATS = { knife: 4, hammer: 2, brick: 2 };

/** 按住型的工具。u＝進度 0～1，t＝秒 */
export function workPose(it, T, yaw, u, t, s) {
  const f = fwd(yaw), r = rgt(yaw), n = BEATS[it.kind] || 1, c = u >= 1 ? 1 : (u * n) % 1, up = chop(c), at = T.clone();
  switch (it.kind) {
    case 'knife': { const q = axesXZ(f.clone().multiplyScalar(-.9).addScaledVector(r, .38).addScaledVector(UP, .16), UP.clone().negate()), k = Math.min(3, Math.floor(u * 4)); at.addScaledVector(r, .045 - k * .03); at.y += .004; const P = { p: pin(node(it, 'edge'), at, q, s), q }; return spin(P, node(it, 'grip').clone().multiplyScalar(s).applyQuaternion(q).add(P.p), r, up * .42).p.addScaledVector(UP, up * .05), P; }
    case 'hammer': { const q = axesXZ(f.clone().multiplyScalar(-.86).addScaledVector(r, .3).addScaledVector(UP, .2), UP.clone().negate()), P = { p: pin(node(it, 'head'), at, q, s), q }, g = node(it, 'grip').clone().multiplyScalar(s).applyQuaternion(q).add(P.p); spin(P, g, r, up * 1.05); P.p.addScaledVector(UP, up * .07); return P; }
    case 'brick': { const q = yawQ(yaw); return { p: at.clone().addScaledVector(UP, up * .19), q: q.multiply(new Q().setFromAxisAngle(X1, up * .3)) }; }
    case 'drill': { const q = axesXY(UP.clone().negate().addScaledVector(f, .28).addScaledVector(r, -.1), f), b = ease(Math.min(1, u * 3)) * .035; at.y += .045 - b; at.addScaledVector(r, Math.sin(t * 9) * .02).addScaledVector(f, Math.cos(t * 7) * .012); at.x += Math.sin(t * 190) * .0018; return { p: pin(node(it, 'tip'), at, q, s), q }; }
    case 'chainsaw': { const q = axesXY(f.clone().addScaledVector(UP, -.2 + u * .1), UP), k = ease(u); at.y += .11 - k * .15; at.x += Math.sin(t * 170) * .0022; at.y += Math.cos(t * 150) * .0016; return { p: pin(V(.16, .07, -.012), at, q, s), q }; }
    default: return { p: at.clone().addScaledVector(UP, .05 + up * .15), q: yawQ(yaw) };
  }
}
/** 噴火槍：噴嘴對著食物，從玩家這側上方斜斜往下 */
export function torchPose(it, T, yaw, t, s) { const f = fwd(yaw), r = rgt(yaw), a = -.72, d = f.clone().multiplyScalar(Math.cos(a)).addScaledVector(UP, Math.sin(a)), nz = T.clone().addScaledVector(d, -.21).addScaledVector(r, Math.sin(t * 2.4) * .025 + .03), e = a - .576, x = f.clone().multiplyScalar(Math.cos(e)).addScaledVector(UP, Math.sin(e)), y = f.clone().multiplyScalar(-Math.sin(e)).addScaledVector(UP, Math.cos(e)), q = axesXY(x, y); return { p: pin(node(it, 'nozzle'), nz, q, s), q, nozzle: nz, dir: d }; }
/** 滅火器：抬高、噴嘴朝火 */
export function sprayPose(it, eye, T, yaw, t, s) { const f = fwd(yaw), r = rgt(yaw), q = axesXY(f.clone().multiplyScalar(-1).addScaledVector(r, .22).addScaledVector(UP, .02), UP), g = eye.clone().addScaledVector(f, .42).addScaledVector(r, .15 + Math.sin(t * 3) * .012); g.y -= .2; return { p: pin(node(it, 'grip'), g, q, s), q }; }
/** 洗：在水龍頭下轉著洗 */
export function washPose(it, water, yaw, t) { const f = fwd(yaw), r = rgt(yaw), a = Math.sin(t * 8) * .02, q = yawQ(yaw).multiply(new Q().setFromEuler(new THREE.Euler(.62 + Math.sin(t * 6) * .1, 0, Math.cos(t * 8) * .1))), p = water.clone().addScaledVector(r, a).addScaledVector(f, -.03 + Math.cos(t * 8) * .012); return { p, q }; }

/** 一下就好的動作。k 0～1 是前半（到碰到、倒出去那一刻＝1），b 0～1 是收回來。回傳相對目標的姿勢 */
export function onePose(name, it, T, yaw, k, s) {
  const f = fwd(yaw), r = rgt(yaw), e = ease(k), body = yawQ(yaw), at = T.clone();
  switch (name) {
    case 'slap': { const up = k < .55 ? ease(k / .55) : 1 - Math.pow((k - .55) / .45, 2.4); at.y += .012 + up * .24; return { p: at.addScaledVector(f, -.04 * up), q: body.multiply(new Q().setFromAxisAngle(X1, up * .55)) }; }
    case 'ram': { // 機身往前倒、縮小一點，把手才不會頂到臉
      const up = k < .6 ? ease(k / .6) : 1 - Math.pow((k - .6) / .4, 2.4), z = s * .7, q = axesXY(f.clone().multiplyScalar(-.96).addScaledVector(UP, .28), UP.clone().multiplyScalar(.96).addScaledVector(f, .28)); at.y += up * .11; return { p: pin(node(it, 'foot'), at, q, z), q, s: z }; }
    case 'pour': { // 倒：先到上方，再傾斜
      const g = ease(Math.min(1, k * 1.7)), a = ease((k - .45) / .55); if (it.kind === 'pan') { const h = f.clone().multiplyScalar(-.85).addScaledVector(r, .52), q = axesXY(h, UP), ax = h.clone().normalize(), P = { p: at.addScaledVector(UP, .19).addScaledVector(r, .1).addScaledVector(f, .02), q }; P.q.premultiply(new Q().setFromAxisAngle(ax, a * 1.25)); return P; }
      const R = it.kind === 'pot' ? .13 : it.kind === 'board' ? .1 : .09; const d = r.clone().multiplyScalar(.8).addScaledVector(f, .6), ax = UP.clone().cross(d).normalize(); at.addScaledVector(UP, .16 + (it.kind === 'pot' ? .05 : 0) - .02 * g).addScaledVector(d, -R - .04); return { p: at, q: body.premultiply(new Q().setFromAxisAngle(ax, a * (it.kind === 'pot' ? 1.3 : 1.0))) }; }
    case 'scoop': at.addScaledVector(UP, .1 + (1 - e) * .08).addScaledVector(f, -.13).addScaledVector(r, .02); return { p: at, q: body.multiply(new Q().setFromAxisAngle(X1, -.35 * e)) };
    case 'dye': { const g = ease(Math.min(1, k * 1.6)), a = ease((k - .4) / .6); const d = r.clone().multiplyScalar(.8).addScaledVector(f, .6), ax = UP.clone().cross(d).normalize(); at.addScaledVector(UP, .16).addScaledVector(d, -.21 + .02 * g); return { p: at, q: body.premultiply(new Q().setFromAxisAngle(ax, a * 1.15)) }; }
    case 'fling': { const w = k < .5 ? ease(k / .5) : 1 - ease((k - .5) / .5) * 2.6; at.addScaledVector(f, -.55 - w * .12).addScaledVector(UP, -.06 + w * .02); return { p: at, q: body.multiply(new Q().setFromAxisAngle(X1, w * .42)) }; }
    case 'dump': { const a = ease((k - .4) / .6); if (it.kind === 'pan') return onePose('pour', it, T, yaw, k, s); at.addScaledVector(UP, .22).addScaledVector(f, -.14); return { p: at, q: body.multiply(new Q().setFromAxisAngle(X1, -a * 1.25)) }; }
    case 'give': at.addScaledVector(f, -.3).addScaledVector(UP, -.02); return { p: at, q: null };
    default: { // 放下、放進去：先到正上方一點，再往下放
      const h = (1 - ease((k - .4) / .6)) * .1; at.y += h + .004; return { p: at, q: null }; }
  }
}
