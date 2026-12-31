// 第一人稱的雙手：距離場做的手、骨架手指、兩節手臂。移植自冰淇淋店 hands.js，改成「手直接黏在物品的握點上」，所以不會和東西分開。
import * as THREE from 'three';
import { meshSDF, smin, capsule, box, V, clamp, damp, ease, Spring } from './view_kit.js';
import { POSE } from './view_moves.js';

// 右手的骨架尺寸（公尺）。手指朝 -Z、掌心朝 -Y、拇指在 -X；左手把 X 反過來
const FING = [{ p: [-.031, .001, -.083], fan: .13, l: [.036, .024, .02], r: [.0104, .0097, .0088] }, { p: [-.0105, .003, -.088], fan: .03, l: [.040, .027, .021], r: [.0106, .0099, .009] }, { p: [.0105, .002, -.085], fan: -.06, l: [.037, .025, .021], r: [.0102, .0095, .0087] }, { p: [.0305, -.001, -.076], fan: -.17, l: [.029, .019, .018], r: [.0092, .0086, .008] }];
const TH = { p: [-.026, -.006, -.022], d: [-.62, -.22, -.75], to: [.75, -.62, -.1], l: [.040, .031, .025], r: [.0145, .0122, .0106] }, L1 = .3, L2 = .27, X = V(1, 0, 0), TQ = new THREE.Quaternion(), MX = new THREE.Matrix4(), FAN = [1, -1].map(s => FING.map(F => new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), F.fan * s)));
function build(side, skin) {
  const m = p => [p[0] * side, p[1], p[2]], bones = [], segs = [], root = new THREE.Bone(); bones.push(root); segs.push({ palm: true });
  const fingers = FING.map((F, fi) => { const dir = V(-Math.sin(F.fan) * side, 0, -Math.cos(F.fan)), q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), F.fan * side), chain = []; let par = root, pos = V(...m(F.p)); F.l.forEach((l, i) => { const b = new THREE.Bone(); if (i) b.position.set(0, 0, -F.l[i - 1]); else { b.position.copy(pos); b.quaternion.copy(q); } par.add(b); par = b; bones.push(b); chain.push(b); const e = pos.clone().addScaledVector(dir, l); segs.push({ f: fi, a: pos.toArray(), b: e.toArray(), ra: F.r[i], rb: F.r[i + 1] || F.r[i] * .9 }); pos = e; }); return chain; });
  const td = V(...m(TH.d)).normalize(), tq = new THREE.Quaternion().setFromUnitVectors(V(0, 0, -1), td), axis = td.clone().cross(V(...m(TH.to))).normalize().applyQuaternion(tq.clone().invert()), thumb = []; { let par = root, pos = V(...m(TH.p)); TH.l.forEach((l, i) => { const b = new THREE.Bone(); if (i) b.position.set(0, 0, -TH.l[i - 1]); else { b.position.copy(pos); b.quaternion.copy(tq); } b.userData.q0 = b.quaternion.clone(); par.add(b); par = b; bones.push(b); thumb.push(b); const e = pos.clone().addScaledVector(td, l); segs.push({ f: 4, a: pos.toArray(), b: e.toArray(), ra: TH.r[i], rb: TH.r[i + 1] || TH.r[i] * .88 }); pos = e; }); }
  const palm = (x, y, z) => { let d = box(x, y, z, [0, 0, -.046], [.041, .0145, .043], .0135); d = smin(d, capsule(x, y, z, m([.028, -.004, -.02]), m([.03, -.005, -.055]), .0145, .013), .012); d = smin(d, capsule(x, y, z, m([-.018, -.006, -.02]), m([-.032, -.008, -.045]), .0155, .012), .014); return smin(d, capsule(x, y, z, [0, 0, -.01], [0, 0, .05], .024, .023), .02); };
  const fd = segs.slice(1), by = [0, 1, 2, 3, 4].map(k => fd.filter(s => s.f === k)), sdf = (x, y, z) => { let F = 1; for (const l of by) { let d = 1; for (const s of l) d = smin(d, capsule(x, y, z, s.a, s.b, s.ra, s.rb), .004); F = Math.min(F, d); } return smin(palm(x, y, z), F, .011); };
  const g = meshSDF(sdf, side > 0 ? [-.106, -.05, -.196] : [-.07, -.05, -.196], side > 0 ? [.07, .032, .076] : [.106, .032, .076], .0042), P = g.attributes.position, si = [], sw = [];
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); let best = 0, bd = 1; for (const s of fd) { const d = capsule(x, y, z, s.a, s.b, s.ra, s.rb); if (d < bd) { bd = d; best = s.f; } } const w = [[0, 1 / Math.pow(Math.max(palm(x, y, z), 0) + .003, 3)]]; segs.forEach((s, k) => { if (s.f === best) w.push([k, 1 / Math.pow(Math.max(capsule(x, y, z, s.a, s.b, s.ra, s.rb), 0) + .003, 3)]); }); w.sort((a, b) => b[1] - a[1]); const t = w.slice(0, 4), sum = t.reduce((a, b) => a + b[1], 0); for (let k = 0; k < 4; k++) { si.push(t[k] ? t[k][0] : 0); sw.push(t[k] ? t[k][1] / sum : 0); } }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); const mesh = new THREE.SkinnedMesh(g, skin); root.updateMatrixWorld(true); mesh.bindMode = THREE.DetachedBindMode; mesh.bind(new THREE.Skeleton(bones), new THREE.Matrix4()); mesh.frustumCulled = false; return { mesh, root, fingers, thumb, axis };
}
class Arm {
  constructor(side, group, skin, cloth, cuff) {
    this.side = side; this.h = build(side, skin); this.grip = new THREE.Group(); this.grip.add(this.h.mesh); group.add(this.grip); const up = meshSDF((x, y, z) => capsule(x, y, z, [0, 0, 0], [0, 0, -L1], .062, .052), [-.075, -.075, -L1 - .07], [.075, .075, .075], .015), fo = meshSDF((x, y, z) => capsule(x, y, z, [0, 0, 0], [0, 0, -L2 + .045], .053, .038) + Math.sin(z * 90) * .0014, [-.066, -.066, -L2 - .02], [.066, .066, .066], .011), cu = meshSDF((x, y, z) => { const r = Math.hypot(x, y); return Math.max(Math.hypot(Math.max(Math.abs(r - .036) - .004, 0), Math.max(Math.abs(z + L2 - .038) - .018, 0)) - .006, -1); }, [-.055, -.055, -L2 + .005], [.055, .055, -L2 + .07], .005);
    this.up = new THREE.Mesh(up, cloth); this.fo = new THREE.Mesh(fo, cloth); this.cu = new THREE.Mesh(cu, cuff); this.fo.add(this.cu); group.add(this.up, this.fo); for (const o of [this.up, this.fo, this.cu]) o.frustumCulled = false; this.shoulder = V(side * .21, -.27, .06); this.p = V(side * .2, -.45, -.3); this.q = new THREE.Quaternion(); this.free = new Spring(); this.w = 0; this.cur = { f: POSE.rest.f.map(a => [...a]), t: [...POSE.rest.t] };
  }
  /** lock：{p,q,pose} 黏在物品上（身體座標）；沒有就用 to 自由移動 */
  update(dt, lock, to, k = 14) {
    const target = lock || to; this.free.to(to.p, to.q, k, dt); this.w = clamp(this.w + (lock ? dt / .13 : -dt / .16), 0, 1); if (lock) { this.lp = lock.p; this.lq = lock.q; if (this.w >= 1) { this.free.p.copy(lock.p); this.free.q.copy(lock.q); this.free.v.set(0, 0, 0); } }
    const e = ease(this.w); this.p.copy(this.free.p); this.q.copy(this.free.q); if (lock && e > 0) { this.p.lerp(this.lp, e); this.q.slerp(this.lq, e); }
    this.grip.position.copy(this.p); this.grip.quaternion.copy(this.q); const w = V(0, 0, .035).applyQuaternion(this.q).add(this.p), s = this.shoulder.clone(), d = w.clone().sub(s), len = d.length(), max = (L1 + L2) * .985; if (len > max) s.addScaledVector(d.normalize(), len - max); d.copy(w).sub(s); const L = Math.max(d.length(), .06); d.normalize(); const a = (L1 * L1 - L2 * L2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, L1 * L1 - a * a)), pole = V(this.side * .8, -.75, .3); pole.addScaledVector(d, -pole.dot(d)).normalize(); const hz = V(0, 0, 1).applyQuaternion(this.q); hz.addScaledVector(d, -hz.dot(d)); pole.addScaledVector(hz, .8).normalize();
    const el = s.clone().addScaledVector(d, a).addScaledVector(pole, h), aim = (o, p, q, u) => { o.position.copy(p); const z = p.clone().sub(q).normalize(), x = u.clone().cross(z).normalize(); o.quaternion.setFromRotationMatrix(MX.makeBasis(x, z.clone().cross(x), z)); }; aim(this.up, this.shoulder, el, pole); this.up.scale.z = Math.max(1, this.shoulder.distanceTo(el) / L1); aim(this.fo, el, w, pole); this.bend = V(0, 0, -1).applyQuaternion(this.q).angleTo(w.clone().sub(el).normalize());
    const c = this.cur, H = this.h, P = POSE[target.pose] || POSE.rest, E = 1 - Math.exp(-22 * dt); for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { c.f[i][j] += (P.f[i][j] - c.f[i][j]) * E; const b = H.fingers[i][j]; b.quaternion.setFromAxisAngle(X, -c.f[i][j]); if (!j) b.quaternion.premultiply(FAN[this.side > 0 ? 0 : 1][i]); } for (let j = 0; j < 3; j++) { c.t[j] += (P.t[j] - c.t[j]) * E; H.thumb[j].quaternion.copy(H.thumb[j].userData.q0).multiply(TQ.setFromAxisAngle(H.axis, c.t[j])); } H.root.updateMatrixWorld(true);
  }
}
const euler = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
/** 空手時的位置（右手；左手鏡像） */
export const FREE = { idle: { p: V(.23, -.4, -.38), q: euler(.1, .25, -1.1), pose: 'rest' }, reach: euler(-.35, .1, -.55), down: euler(-.75, .12, -.15), open: euler(-.1, .2, -1.2) };
export const mirror = q => new THREE.Quaternion(q.x, -q.y, -q.z, q.w);
export class Hands {
  constructor(scene, normalMap) {
    this.g = new THREE.Group(); scene.add(this.g); const o = { roughness: .78, ...(normalMap && { normalMap, normalScale: new THREE.Vector2(.35, .35) }) }; this.skin = new THREE.MeshStandardMaterial({ color: 0xf0bd98, ...o }); this.cloth = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, ...o }); this.cuff = new THREE.MeshStandardMaterial({ color: 0x4f9d7c, ...o }); this.R = new Arm(1, this.g, this.skin, this.cloth, this.cuff); this.L = new Arm(-1, this.g, this.skin, this.cloth, this.cuff); this.base = [this.skin, this.cloth, this.cuff].map(m => m.color.clone());
  }
  /** 被潑漆：整隻手和袖子變成那個顏色 */
  dye(c, dt) { [this.skin, this.cloth, this.cuff].forEach((m, i) => m.color.lerp(c || this.base[i], 1 - Math.exp(-(c ? 20 : 5) * dt))); }
  setTeam(hex) { this.base[2].set(hex); }
  layer(n) { this.g.traverse(o => o.layers.set(n)); }
}
