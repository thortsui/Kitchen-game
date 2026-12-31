// 特效：蒸氣、煙、火、噴濺、碎片、火花、滅火粉末、衝擊波。全部是程式算的純色或平滑漸層，不用任何貼圖。
// Soft 是半透明的（依遠近排序、一次畫完）；Bits 是不透明的小塊（汁液、碎屑、瓷片、火花）。
import * as THREE from 'three';
import { V, clamp, rr, lin, UP } from './view_kit.js';

const MAX = 420, VS = `attribute vec4 A, B, C; attribute vec3 D; varying vec2 vU; varying vec4 vC; varying vec3 vD; varying float vK;
void main() { vU = uv * 2. - 1.; vC = C; vD = D; vK = B.w; vec4 m = viewMatrix * vec4(A.xyz, 1.); vec3 d = (viewMatrix * vec4(B.xyz, 0.)).xyz; float L = length(d.xy); vec2 a = L > 1e-4 ? d.xy / L : vec2(0., 1.); float h = dot(B.xyz, B.xyz) > 1e-8 ? max(L * .5, A.w) : A.w; m.xy += a * vU.y * h + vec2(a.y, -a.x) * vU.x * A.w; m.z += d.z * .5 * vU.y; if (vK < .5) m.z += min(A.w * .8, max(0., -m.z - .3) * .5); gl_Position = projectionMatrix * m; }`,
  FS = `varying vec2 vU; varying vec4 vC; varying vec3 vD; varying float vK;
void main() { vec3 c = vC.rgb; float a;
  if (vK < .5) { float r = length(vU); a = 1. - smoothstep(.12, 1., r); a = a * a * (3. - 2. * a); c = mix(vC.rgb, vD, smoothstep(.75, .0, length(vU - vec2(-.18, .25)))); }
  else if (vK < 1.5) { float y = vU.y, t = y < -.4 ? sqrt(max(0., 1. - pow((y + .4) / .6, 2.))) : pow(max(0., 1. - (y + .4) / 1.4), .8) * (1. + .12 * sin((y + .4) * 3.)); float q = abs(vU.x) / max(t * .92, .001); a = (1. - smoothstep(.72, 1., q)) * smoothstep(1., .82, y); c = mix(vD, vC.rgb, smoothstep(.12, .78, q * .75 + max(0., y + .35) * .62)); }
  else { float r = length(vU); a = smoothstep(.62, .84, r) * (1. - smoothstep(.86, 1., r)); }
  a *= vC.a; if (a < .004) discard; gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}`;
class Soft {
  constructor(scene) {
    const g = this.g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv); this.a = {}; for (const [k, n] of [['A', 4], ['B', 4], ['C', 4], ['D', 3]]) { const b = this.a[k] = new THREE.InstancedBufferAttribute(new Float32Array(MAX * n), n); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); } g.instanceCount = 0;
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, toneMapped: false })); this.m.frustumCulled = false; this.m.renderOrder = 6; this.m.raycast = () => { }; scene.add(this.m); this.l = []; this.n = 0;
  }
  /** kind：0 柔邊的球、1 火舌（dir 是火舌的方向和長度）、2 圓環。c 外圈顏色、d 內圈顏色 */
  add(x, y, z, size, c, d, a, kind = 0, dx = 0, dy = 0, dz = 0) { if (a <= .004 || size <= 0 || this.n >= MAX) return; const o = this.l[this.n] ||= {}; this.n++; o.x = x; o.y = y; o.z = z; o.s = size; o.c = c; o.d = d || c; o.a = a; o.k = kind; o.dx = dx; o.dy = dy; o.dz = dz; }
  flush(cam) {
    const l = this.l.slice(0, this.n), e = cam.matrixWorld.elements, px = e[12], py = e[13], pz = e[14], fx = -e[8], fy = -e[9], fz = -e[10], { A, B, C, D } = this.a; for (const o of l) o.w = (o.x - px) * fx + (o.y - py) * fy + (o.z - pz) * fz - (o.k === 1 ? .02 : 0); l.sort((a, b) => b.w - a.w);
    l.forEach((o, i) => { A.setXYZW(i, o.x, o.y, o.z, o.s); B.setXYZW(i, o.dx, o.dy, o.dz, o.k); const near = clamp((o.w - .12) / .22, 0, 1); C.setXYZW(i, o.c.r, o.c.g, o.c.b, o.a * near); D.setXYZ(i, o.d.r, o.d.g, o.d.b); }); for (const k in this.a) { this.a[k].clearUpdateRanges(); this.a[k].addUpdateRange(0, this.n * this.a[k].itemSize); this.a[k].needsUpdate = true; } this.g.instanceCount = this.n; this.m.visible = this.n > 0; this.n = 0;
  }
}
/** 不透明的小塊，自己算重力和彈跳，最後縮小消失 */
class Bits {
  constructor(scene, geo, mat, max) { this.I = new THREE.InstancedMesh(geo, mat, max); this.I.setColorAt(0, new THREE.Color(1, 1, 1)); this.I.frustumCulled = false; this.I.castShadow = false; this.I.receiveShadow = false; this.I.raycast = () => { }; this.I.count = 0; this.I.visible = false; scene.add(this.I); this.l = []; this.max = max; }
  add(o) { if (this.l.length >= this.max) this.l.shift(); this.l.push({ t: 0, life: 1, g: 9.8, floor: 0, bounce: .3, spin: V(rr(-9, 9), rr(-9, 9), rr(-9, 9)), q: new THREE.Quaternion().random(), sx: 1, sy: 1, sz: 1, ...o }); }
  step(dt) {
    const m = Bits.m, q = Bits.q, s = Bits.s; this.l = this.l.filter(o => (o.t += dt) < o.life); this.l.forEach((o, i) => {
      if (!o.rest) { o.v.y -= o.g * dt; o.p.addScaledVector(o.v, dt); const w = o.spin.length() * dt; if (w > 1e-5) o.q.premultiply(q.setFromAxisAngle(s.copy(o.spin).normalize(), w)); if (o.p.y < o.floor + o.r * .6 && o.v.y < 0) { o.p.y = o.floor + o.r * .6; o.v.y *= -o.bounce; o.v.x *= .55; o.v.z *= .55; o.spin.multiplyScalar(.45); if (o.v.y < .35) { o.rest = true; if (o.splat) { o.sy = .22; o.sx = o.sz = 1.7; o.q.identity(); o.p.y = o.floor + o.r * .12; } } } }
      if (o.along && !o.rest) o.q.setFromUnitVectors(UP, s.copy(o.v).normalize()); const k = Math.min(1, (o.life - o.t) / Math.min(.35, o.life * .5)), r = o.r * k; m.compose(o.p, o.q, s.set(r * o.sx, r * o.sy, r * o.sz)); this.I.setMatrixAt(i, m); this.I.setColorAt(i, o.c);
    }); this.I.count = this.l.length; this.I.visible = this.l.length > 0; if (this.l.length) { this.I.instanceMatrix.needsUpdate = true; this.I.instanceColor.needsUpdate = true; }
  }
}
Bits.m = new THREE.Matrix4(); Bits.q = new THREE.Quaternion(); Bits.s = V();
const C = { steam: lin('#f4f8fb'), steam2: lin('#ffffff'), smoke: lin('#4b4a52'), smoke2: lin('#7a7982'), dark: lin('#2c2a30'), fireO: lin('#ff5a12'), fireI: lin('#ffd84a'), blue: lin('#2f7bff'), blueI: lin('#bfe8ff'), powder: lin('#e9eef2'), white: lin('#ffffff'), dust: lin('#cbb994'), dust2: lin('#eadfc6'), spark: lin('#ffc22e'), sparkW: lin('#fff3c4'), china: lin('#f4f6f8'), blueRim: lin('#4a90d9'), stone: lin('#8f9294'), wood: lin('#d8a765'), water: lin('#a9dcf2') };
export class FX {
  constructor(scene) {
    this.scene = scene; this.soft = new Soft(scene); const std = r => new THREE.MeshStandardMaterial({ roughness: r }), shard = new THREE.CylinderGeometry(1, 1, .16, 3, 1), box = new THREE.IcosahedronGeometry(1, 0);
    this.drop = new Bits(scene, new THREE.SphereGeometry(1, 10, 8), std(.25), 160); this.chunk = new Bits(scene, box, std(.7), 160); this.shard = new Bits(scene, shard, std(.3), 90); this.spark = new Bits(scene, new THREE.CapsuleGeometry(.35, 3, 3, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), 110); this.parts = [this.drop, this.chunk, this.shard, this.spark]; this.puffs = []; this.t = 0; this.shake = 0;
    this.water = new THREE.Mesh(new THREE.CylinderGeometry(.013, .017, 1, 14, 1, true), new THREE.MeshStandardMaterial({ color: '#bfe6f7', roughness: .08, transparent: true, opacity: .62, depthWrite: false })); this.water.visible = false; scene.add(this.water);
  }
  puff(p, o = {}) { if (this.puffs.length > 220) this.puffs.shift(); this.puffs.push({ p: p.clone(), v: o.v || V(0, .3, 0), s: o.s ?? .08, grow: o.grow ?? .25, c: o.c || C.steam, d: o.d || o.c || C.steam2, a: o.a ?? .5, life: o.life ?? 1, drag: o.drag ?? 1.5, t: 0 }); }
  ring(p, r, c = C.white, a = .7) { this.puffs.push({ flat: 1, p: p.clone(), v: V(), s: r * .2, grow: r * 3, c, d: c, a, life: .32, drag: 0, t: 0 }); }
  /** 汁液噴濺：不透明的小水珠，落在檯面上變扁再消失 */
  splash(p, c, n = 12, k = 1, floor = p.y - .02) { for (let i = 0; i < n; i++) { const a = rr(0, 6.28), s = rr(.4, 1.5) * k; this.drop.add({ p: p.clone(), v: V(Math.cos(a) * s, rr(.7, 2.2) * k, Math.sin(a) * s), r: rr(.005, .013) * (.7 + k * .4), c, floor: Math.hypot(Math.cos(a) * s, Math.sin(a) * s) > .95 * k ? 0 : floor, splat: true, life: rr(.7, 1.15), bounce: 0 }); } }
  crumbs(p, c, n = 8, k = 1, floor = p.y - .02) { for (let i = 0; i < n; i++) { const a = rr(0, 6.28), s = rr(.3, 1.2) * k; this.chunk.add({ p: p.clone(), v: V(Math.cos(a) * s, rr(.8, 2) * k, Math.sin(a) * s), r: rr(.006, .013), c, floor, life: rr(.5, .95) }); } }
  sparks(p, n = 8, dir = null, k = 1) { for (let i = 0; i < n; i++) { const v = V(rr(-1, 1), rr(.2, 1.6), rr(-1, 1)).multiplyScalar(1.6 * k); if (dir) v.addScaledVector(dir, 1.6 * k); this.spark.add({ p: p.clone(), v, r: rr(.0025, .0045), c: i % 3 ? C.spark : C.sparkW, along: true, life: rr(.18, .42), g: 7, floor: -1 }); } }
  shards(p, n = 13, rim = true) { for (let i = 0; i < n; i++) { const a = rr(0, 6.28), s = rr(.5, 2); this.shard.add({ p: p.clone().add(V(0, .03, 0)), v: V(Math.cos(a) * s, rr(1, 2.8), Math.sin(a) * s), r: rr(.018, .042), sx: rr(.6, 1), sz: rr(.7, 1.2), c: rim && i % 4 === 0 ? C.blueRim : C.china, floor: 0, life: rr(1.2, 1.9), bounce: .35 }); } }
  stones(p, n = 26) { for (let i = 0; i < n; i++) { const a = rr(0, 6.28), s = rr(.4, 1.7); this.chunk.add({ p: p.clone().add(V(rr(-.16, .16), rr(-.5, .5), rr(-.12, .12))), v: V(Math.cos(a) * s, rr(.5, 2.4), Math.sin(a) * s), r: rr(.014, .042), c: C.stone, floor: 0, life: rr(.9, 1.6) }); } }
  dust(p, n = 8, r = .3, k = 1, c = C.dust) { for (let i = 0; i < n; i++) { const a = rr(0, 6.28), d = Math.sqrt(Math.random()) * r; this.puff(p.clone().add(V(Math.cos(a) * d, rr(0, .15), Math.sin(a) * d)), { v: V(Math.cos(a) * rr(.2, .9) * k, rr(.15, .7) * k, Math.sin(a) * rr(.2, .9) * k), s: rr(.08, .16) * k, grow: rr(.25, .5) * k, c, d: C.dust2, a: rr(.4, .65), life: rr(.6, 1.2) * (.7 + k * .4) }); } }
  /* ---------- 一直都在的：每格依狀態重畫，斷線重連也不會漏 ---------- */
  /** 蒸氣或煙。k 濃度 0～1.5 */
  vapor(x, y, z, k, seed, smoke = false, r = .05) { const n = smoke ? 9 : 9, sp = smoke ? .5 : .42; for (let i = 0; i < n; i++) { const f = (this.t * sp + i / n + seed * .37) % 1, a = seed * 2.1 + i * 2.4 + this.t * .3; this.soft.add(x + Math.cos(a) * r * (1 + f) + Math.sin(f * 5 + i) * .02, y + f * (smoke ? .62 : .34) + .01, z + Math.sin(a) * r * (1 + f), (smoke ? .055 : .045) + f * (smoke ? .15 : .11), smoke ? C.smoke : C.steam, smoke ? C.smoke2 : C.steam2, Math.sin(f * Math.PI) * (smoke ? .5 : .26) * k); } }
  /** 一格的火；k 還剩多少 0～1 */
  fire(x, y, z, k, seed) { const t = this.t; for (let i = 0; i < 9; i++) { const f = (t * (1.5 + i % 3 * .28) + i * .31 + seed) % 1, a = i * 2.4 + seed, d = i < 3 ? .05 : .15 + i % 2 * .04, h = (i < 3 ? .5 : .32) * (.35 + .65 * k) * (.65 + .35 * Math.sin(f * Math.PI)), w = h * .34, sway = Math.sin(t * 7 + i * 1.7) * .05; this.soft.add(x + Math.cos(a) * d * (.5 + .5 * k), y + h * .42 + f * .05, z + Math.sin(a) * d * (.5 + .5 * k), w, C.fireO, C.fireI, .96 * clamp(k * 1.5, 0, 1), 1, sway, h, 0); } for (let i = 0; i < 4; i++) { const f = (t * .55 + i / 4 + seed) % 1; this.soft.add(x + Math.sin(i * 3 + t) * .08, y + .42 * k + f * .7, z + Math.cos(i * 5) * .06, .07 + f * .16, C.dark, C.smoke, Math.sin(f * Math.PI) * .42 * k); } }
  /** 爐口的小藍火 */
  burner(x, y, z, seed) { for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283 + .2, h = .034 + .006 * Math.sin(this.t * 17 + i * 2 + seed); this.soft.add(x + Math.cos(a) * .088, y + h * .4, z + Math.sin(a) * .088, .011, C.blue, C.blueI, .9, 1, Math.cos(a) * .012, h, Math.sin(a) * .012); } }
  /** 噴火槍的火柱 */
  jet(p, d, len, hot) { const f = 1 + .08 * Math.sin(this.t * 60), L = len * f, q = (k, w, c, i, a) => { const h = L * k; this.soft.add(p.x + d.x * h * .5, p.y + d.y * h * .5, p.z + d.z * h * .5, w, c, i, a, 1, d.x * h, d.y * h, d.z * h); }; q(1.25, .05, C.fireO, C.fireI, .85); q(.72, .026, C.blue, C.blueI, .95); if (hot) this.vapor(p.x + d.x * len, p.y + d.y * len, p.z + d.z * len, hot, 3, true, .03); }
  /** 滅火器噴出去的粉末 */
  spray(p, to, dt) { this.sp = (this.sp || 0) + dt * 60; while (this.sp >= 1) { this.sp--; const v = to.clone().sub(p).multiplyScalar(2.6).add(V(rr(-.35, .35), rr(-.2, .4), rr(-.35, .35))); this.puff(p, { v, s: .025, grow: .42, c: C.powder, d: C.white, a: .6, life: rr(.4, .62), drag: 1.2 }); } }
  update(dt, cam) {
    this.t += dt; this.shake = Math.max(0, this.shake - dt * 3.2); for (const b of this.parts) b.step(dt); this.puffs = this.puffs.filter(o => (o.t += dt) < o.life); for (const o of this.puffs) { o.v.multiplyScalar(Math.exp(-o.drag * dt)); o.p.addScaledVector(o.v, dt); o.s += o.grow * dt; const k = o.t / o.life, a = o.a * Math.min(1, k * 8) * (1 - k * k); this.soft.add(o.p.x, o.p.y, o.p.z, o.s, o.c, o.d, o.flat ? o.a * (1 - k) : a, o.flat ? 2 : 0); } this.soft.flush(cam);
  }
  clear() { this.puffs = []; for (const b of this.parts) b.l = []; }
}
export const COL = C;
