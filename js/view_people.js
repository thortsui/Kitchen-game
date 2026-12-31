// 人物：隊友（主廚）和客人。骨架動作全部用程式算；手的位置用反向運動，照 view_moves.js 的握法。
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { KINDS, GUEST } from './config.js';
import { SEATS } from './layout.js';
import { models } from './assets.js';
import { V, clamp, damp, ease, back, UP, fwd, rgt, yawQ, lin } from './view_kit.js';
import { hull, MASK, ORDER, paintColor, mx } from './view_items.js';

/** 六位玩家的顏色：圍裙、名牌都用同一個 */
export const TEAM = ['#4f9d7c', '#d9694f', '#4a86c5', '#d9a032', '#8d66b5', '#d678a0'];
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), e1 = new THREE.Euler(), wp = o => V().setFromMatrixPosition(o.matrixWorld), STONE = lin('#8f9294'), DEEP = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
function turn(b, q) { b.parent.getWorldQuaternion(q1); q2.copy(q1).invert(); b.quaternion.premultiply(q1).premultiply(q).premultiply(q2); b.updateWorldMatrix(false, true); }
/** 兩節骨頭的反向運動：c 到 t，手肘／膝蓋朝 pole */
function ik(a, b, c, t, pole) { const A = wp(a), B = wp(b), C = wp(c), l1 = A.distanceTo(B), l2 = B.distanceTo(C), d = t.clone().sub(A), L = clamp(d.length(), Math.abs(l1 - l2) + .01, (l1 + l2) * .995); d.normalize(); const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(), E = A.clone().addScaledVector(d, x).addScaledVector(p, h); turn(a, q3.setFromUnitVectors(B.sub(A).normalize(), E.sub(A).normalize())); const B2 = wp(b), C2 = wp(c); turn(b, q3.setFromUnitVectors(C2.sub(B2).normalize(), A.addScaledVector(d, L).sub(B2).normalize())); }

/** 貼圖的中間亮度：臉部貼圖就是膚色的亮度 */
const mid = new Map();
function midOf(t) { if (!t?.image) return .8; if (!mid.has(t)) { const c = document.createElement('canvas'); c.width = c.height = 24; const g = c.getContext('2d', { willReadFrequently: true }); let v = .5; try { g.drawImage(t.image, 0, 0, 24, 24); const d = g.getImageData(0, 0, 24, 24).data, l = []; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { const f = q => Math.pow(d[i + q] / 255, 2.2); l.push(f(0) * .3 + f(1) * .59 + f(2) * .11); } l.sort((a, b) => a - b); if (l.length) v = l[l.length >> 1]; } catch { } mid.set(t, Math.max(.02, v)); } return mid.get(t); }
/** 讓材質可以整個染成一個顏色：原本的顏色只留明暗（相對中間亮度），所以不管膚色深淺都會蓋過去，五官還看得到 */
export function dyeable(m) {
  const u = m.userData.dye = { k: { value: 0 }, c: { value: new THREE.Color() }, mid: { value: m.map ? midOf(m.map) : .5 }, on: { value: m.map && /skin|face/.test(m.name) ? 1 : 0 } };
  m.onBeforeCompile = h => { h.uniforms.dyeK = u.k; h.uniforms.dyeC = u.c; h.uniforms.dyeMid = u.mid; h.uniforms.dyeFace = u.on; h.fragmentShader = h.fragmentShader.replace('#include <common>', '#include <common>\nuniform float dyeK, dyeMid, dyeFace; uniform vec3 dyeC;').replace('#include <color_fragment>', `
    #include <color_fragment>
    if (dyeK > 0.) { float l = 1.; if (dyeFace > .5) { l = clamp(dot(sampledDiffuseColor.rgb, vec3(.3, .59, .11)) / dyeMid, .12, 2.2); l = l > 1. ? 1. + (l - 1.) * .35 : l; } diffuseColor.rgb = mix(diffuseColor.rgb, dyeC * l, dyeK); }`.replace('sampledDiffuseColor', m.map ? 'sampledDiffuseColor' : 'diffuseColor')); }; m.customProgramCacheKey = () => 'dye' + !!m.map; return m;
}
export class Person {
  constructor(scene, key, team = null) {
    const D = models[key]; this.scene = scene; this.key = key; this.g = new THREE.Group(); this.body = clone(D.scene); this.g.add(this.body); scene.add(this.g); this.B = {}; this.near = []; this.far = []; this.isFar = null; this.speed = 0; this.ph = Math.random() * 6; this.sitK = 0; this.tone = null; this.h = D.info.size[1]; if (key === 'chef') this.h = 1.52;
    this.body.traverse(o => { if (o.isBone) this.B[o.name.replace(/\./g, '')] = o; if (o.isMesh) this.near.push(o); });
    if (D.far) D.far.traverse(o => { if (!o.isMesh) return; if (!o.isSkinnedMesh) return; const bones = o.skeleton.bones.map(b => this.B[b.name.replace(/\./g, '')]); if (bones.some(b => !b)) return; const m = new THREE.SkinnedMesh(o.geometry, o.material); m.bind(new THREE.Skeleton(bones, o.skeleton.boneInverses), o.bindMatrix); this.body.add(m); this.far.push(m); });
    this.own = []; for (const s of [...this.near, ...this.far]) { s.material = dyeable(s.material.clone()); if (team && /tint/.test(s.material.name)) s.material.color.set(team); s.material.userData.base = s.material.color.clone(); s.material.userData.vc = s.material.vertexColors; this.own.push(s.material); s.frustumCulled = false; s.receiveShadow = true; s.castShadow = this.near.includes(s); s.customDepthMaterial = DEEP; }
    /* 亮邊：同一副骨架（帽子是掛在頭上的普通模型），先記形狀、再畫外圈 */ this.edge = []; for (const s of this.near) for (const mat of [MASK, hull(0xffe14d, .011, 1 / this.unit(s))]) { const e = s.isSkinnedMesh ? new THREE.SkinnedMesh(s.geometry, mat) : new THREE.Mesh(s.geometry, mat); if (s.isSkinnedMesh) { e.bind(s.skeleton, s.bindMatrix); this.body.add(e); } else s.add(e); e.renderOrder = mat === MASK ? ORDER.mask : ORDER.edge; e.frustumCulled = false; e.visible = false; this.edge.push(e); }
    this.g.updateMatrixWorld(true); this.rest = new Map(); for (const b of Object.values(this.B)) this.rest.set(b, [b.position.clone(), b.quaternion.clone()]); const y = n => wp(this.B[n]).y; this.dim = { foot: y('footL'), hips: y('hips'), chest: y('chest'), fx: Math.abs(wp(this.B.upperLegL).x - wp(this.B.upperLegR).x) / 2 }; this.lod(9);
  }
  /** 蒙皮後 1 公尺等於頂點座標多少（壓縮過的模型座標會縮放） */
  unit(s) { if (!s.isSkinnedMesh) { this.body.updateMatrixWorld(true); return Math.max(.001, s.getWorldScale(V()).x); } const i = 0, P = s.geometry.attributes.position, a = V().fromBufferAttribute(P, 0), b = a.clone().add(V(.1, 0, 0)), f = v => { const w = s.geometry.attributes.skinIndex.getX(i), m = new THREE.Matrix4().multiplyMatrices(s.skeleton.bones[w].matrixWorld, s.skeleton.boneInverses[w]); return v.clone().applyMatrix4(s.bindMatrix).applyMatrix4(m); }; this.body.updateMatrixWorld(true); return Math.max(.001, f(a).distanceTo(f(b)) / .1); }
  lod(d) { const far = this.far.length > 0 && d > 3.6 - (this.isFar ? .5 : 0); if (far === this.isFar) return; this.isFar = far; for (const s of this.near) s.visible = !far || !s.isSkinnedMesh; /* 帽子只有一份，遠近都用 */ for (const s of this.far) { s.visible = far; s.castShadow = far; } }
  outline(v) { for (const e of this.edge) e.visible = v; }
  /** 全身的顏色：null 原樣、{c 顏色, k 0～1} 染成一個顏色。臉的五官留著 */
dye(c, k = 1) {
    const id = c ? c.getHex() + '|' + k.toFixed(2) : ''; if (id === this.tone) return; this.tone = id;
    for (const m of this.own) { const u = m.userData.dye; u.k.value = c ? k : 0; if (c) u.c.value.copy(c); }
  }
  ghost(v) { if (v === this.off) return; this.off = v; for (const m of this.own) { m.transparent = v; m.opacity = v ? .4 : 1; m.needsUpdate = true; } }
  reset() { for (const [b, [p, q]] of this.rest) { b.position.copy(p); b.quaternion.copy(q); } }
  rot(b, x, y = 0, z = 0) { b.quaternion.premultiply(q1.setFromEuler(e1.set(x, y, z))); }
  bone(n) { return wp(this.B[n]); }
  /** 站、走、坐的下半身。sit 0～1；hop 離地 */
  legs(dt, x, z, yaw, sit, hop = 0) {
    const g = this.g, first = !this.seen; if (!first && dt > 0) this.speed = damp(this.speed, Math.min(3.4, Math.hypot(x - g.position.x, z - g.position.z) / dt), 9, dt); this.seen = true; g.position.set(x, hop, z); g.rotation.y = yaw; this.ph += this.speed * dt * 5.4 * (1.5 / this.h); this.reset(); const mv = clamp(this.speed / .9, 0, 1) * (1 - sit), B = this.B, D = this.dim; this.mv = mv; B.hips.position.y += Math.abs(Math.sin(this.ph)) * .022 * mv - .02 * mv; if (sit > 0) { const up = .8 + D.hips * .06 - D.hips; g.position.y += up * sit; g.position.z += 0; } this.rot(B.spine, .06 * mv); g.updateMatrixWorld(true);
    const L = (a, b, c) => g.localToWorld(V(a, b, c)), f = V(0, 0, 1).applyQuaternion(g.quaternion); this.f = f; this.L = L; for (const [k, s, o] of [['L', 1, 0], ['R', -1, Math.PI]]) { const a = this.ph + o, st = .3 * mv * Math.min(1.5, .6 + this.speed * .4), p = L(s * D.fx * 1.05, D.foot + Math.max(0, Math.sin(a)) * .1 * mv, -Math.cos(a) * st * .62); if (sit > 0) { const q = L(s * (D.fx * 1.05 + .02), 0, .21); q.y = Math.max(.34, .8 - D.hips * .62); p.lerp(q, sit); } ik(B['upperLeg' + k], B['lowerLeg' + k], B['foot' + k], p, f); }
  }
  arm(k, p, out = .5) { const s = k === 'L' ? 1 : -1, B = this.B, pole = this.f.clone().negate().add(V(s * out, -.8, 0).applyQuaternion(this.g.quaternion)); ik(B['upperArm' + k], B['lowerArm' + k], B['hand' + k], p, pole); }
  /** 走路時自然擺手 */
  swing(k) { const s = k === 'L' ? 1 : -1, a = this.ph + (k === 'L' ? Math.PI : 0), D = this.dim, r = this.h / 1.5; this.arm(k, this.L(s * (D.fx + .145 * r), D.hips - .02 * r + .03 * this.mv, .05 - Math.cos(a) * .2 * this.mv), .7); }
  dispose() { this.scene.remove(this.g); for (const m of this.own) m.dispose(); for (const e of this.edge) if (e.material !== MASK) e.material.dispose(); for (const s of [...this.near, ...this.far]) s.skeleton?.dispose(); }
}

/* ================= 客人 ================= */
export class GuestView {
  constructor(scene, g) { this.p = new Person(scene, 'cust_0' + (g.look + 1)); this.id = g.id; this.look = g.look; this.sit = 0; this.head = V(); this.mouth = V(); this.no = 0; this.scare = 0; this.y0 = null; this.stone = 0; }
  shake() { this.no = 1.3; } startle() { this.scare = .9; }
  /** at：guestAt() 的結果；fx：特效；draw：畫小東西（牙齒） */
  update(dt, g, at, t, fx, draw, eye) {
    const p = this.p, seat = SEATS[g.seat], sitting = g.state === 'wait' || g.state === 'eat', T = g.react && g.state === 'eat' ? g.t - GUEST.bite : -1, R = k => g.react?.find(r => r.react === k), st = R('stone'), te = R('teeth'), dy = R('dye'), hard = st && T >= 0 && T < st.time; let x = at.x, z = at.z, yaw = at.yaw;
    if (g.state === 'in') { const late = Math.max(0, 1 - g.t / 1.3); x += .95 * late * late; } if (g.state === 'out') { const left = Math.hypot(at.x - 7.1, at.z - 4.05); if (left < .7) x += (.7 - left) * 1.3; } this.yaw = this.yaw === undefined ? yaw : this.yaw + Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)) * (1 - Math.exp(-9 * dt));
    if (hard && this.froze === undefined) this.froze = t; if (!hard) this.froze = undefined; const live = hard ? 0 : dt; this.sit = clamp(this.sit + (sitting ? dt : -dt) / .38, 0, 1); this.no = Math.max(0, this.no - live); this.scare = Math.max(0, this.scare - live); if (g.state === 'in' && at.done) this.sit = Math.max(this.sit, 0);
    const s = ease(this.sit), hop = Math.sin(this.sit * Math.PI) * .12 * (this.sit < 1 ? 1 : 0) + Math.sin(clamp(this.scare / .9, 0, 1) * Math.PI) * .1; if (hard) { if (!this.kept) this.kept = 1; } else this.kept = 0;
    const tt = hard ? this.froze : t; p.legs(live, x, z + .06 * s, this.yaw, s, hop); const B = p.B, eat = g.state === 'eat', ek = eat ? (Math.sin(g.t * 5.2 - 1.4) + 1) / 2 : 0, chew = eat ? Math.sin((hard ? GUEST.bite : g.t) * 15) * .03 : 0, k = p.h / 1.5;
    p.rot(B.spine, eat ? .1 + ek * .06 : sitting ? Math.sin(tt * 1.3 + this.id) * .015 + .03 : 0); p.rot(B.head, (eat ? .1 + chew : sitting ? Math.sin(tt * .9 + this.id) * .03 : 0) - (this.scare > 0 ? .25 : 0), this.no > 0 ? Math.sin(this.no * 15) * .5 * Math.min(1, this.no * 2) : sitting && !eat ? Math.sin(tt * .5 + this.id * 2) * .22 : 0); p.g.updateMatrixWorld(true);
    if (this.scare > 0 && !hard) for (const [q, a] of [['L', 1], ['R', -1]]) p.arm(q, p.L(a * .3 * k, p.dim.chest + .3 * k, .12), .9); else if (eat) { const top = 1.12, plate = V(seat.x + .06, top + .05, 2.98), m = p.bone('head').add(p.L(0, 0, 0).sub(p.g.position).setY(0)); const mouth = p.bone('head').addScaledVector(p.f, .15 * k).add(V(0, .03 * k, 0)); p.arm('R', plate.lerp(mouth, ease(hard ? .2 : ek)), .8); p.arm('L', V(seat.x + .22 * k, top + .03, 3.12), .7); } else if (s > .5) { p.arm('L', V(seat.x + .17 * k, 1.13, 3.08), .8); p.arm('R', V(seat.x - .17 * k, 1.13, 3.08), .8); } else { p.swing('L'); p.swing('R'); }
    /* 染色、石像 */
    const pc = g.paint ? paintColor[g.paint.c] : dy && T >= 0 && T < dy.time ? paintColor[dy.color] : null; if (st && T >= 0) { if (T < st.time) { this.stone = 1; const q = ease(T / .5); p.dye(STONE, q); } else { if (this.stone) { this.stone = 0; fx.stones(V(x, 1.1, z), 34); fx.dust(V(x, .9, z), 9, .25, .9, lin('#b5b7b8')); } p.dye(pc); } } else p.dye(pc); if (hard && T > st.time - .8) { p.g.position.x += Math.sin(t * 70) * .006; p.g.updateMatrixWorld(true); }
    p.head = p.bone('head'); this.head.copy(p.head); this.head.y += .2 * k; const mouth = p.head.clone().addScaledVector(p.f, .165 * k).add(V(0, .035 * k, 0)); this.mouth.copy(mouth);
    /* 牙齒：往前飛出去、停一下、再飛回嘴裡 */
    if (te && T >= 0 && T < te.time) { const u = T / te.time, r = rgt(this.yaw + Math.PI); if (T < .08 && !this.bit) { this.bit = 1; fx.crumbs(mouth, lin('#a84a34'), 9, .6, 1.1); } for (const a of [-1, 1]) { const out = u < .3 ? ease(u / .3) : u < .72 ? 1 : 1 - ease((u - .72) / .28), up = Math.sin(clamp(u / .3, 0, 1) * Math.PI) * .22, w = mouth.clone().addScaledVector(p.f, out * .42).addScaledVector(r, a * (.012 + out * .1)); w.y += up - out * .06 + (u > .3 && u < .72 ? Math.sin(t * 5 + a) * .015 : 0); draw('tooth', mx(w.x, w.y, w.z, this.yaw + out * t * 5 * a, .012 + .016 * out, out * t * 4)); } } else this.bit = 0;
    p.lod(eye.distanceTo(p.g.position)); this.hard = hard;
  }
  dispose() { this.p.dispose(); }
}
