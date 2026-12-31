// 拿東西的人（自己和隊友共用）：物品跟著手、動作前後的銜接、一下就好的動作時間表。
import * as THREE from 'three';
import { V, ease, clamp, Spring, yawQ, fwd, rgt, UP } from './view_kit.js';
import { gripOf, workPose, torchPose, sprayPose, washPose, onePose } from './view_moves.js';
import { models } from './assets.js';

/** 一下就好的動作：[姿勢, 幾秒後碰到（這時才真的送出）, 之後停多久] */
export const TAP = { take: ['grab', .15, 0], grab: ['grab', .15, 0], food: ['grab', .15, 0], pick: ['grab', .15, 0], steal: ['grab', .16, 0], put: ['put', .17, 0], add: ['put', .18, 0], fence: ['put', .16, 0], trash: ['put', .17, 0], pour: ['pour', .34, .3], scoop: ['scoop', .24, .16], work: ['slap', .26, .12], dye: ['dye', .3, .25], splash: ['fling', .3, .1], dump: ['dump', .3, .3], pass: ['give', .2, 0], serve: ['put', .22, 0] };
export const tapOf = (verb, held) => { const t = TAP[verb]; if (!t) return null; return verb === 'work' && held?.kind === 'rammer' ? ['ram', .38, .2] : verb === 'work' && held?.kind !== 'board' ? ['slap', .26, .12] : t; };

const Q = THREE.Quaternion, qi = new Q(), m4 = new THREE.Matrix4();
export class Actor {
  /** hold(G)：平常拿著時的位置（身體座標） */
  constructor() { this.o = V(); this.yaw = 0; this.yq = new Q(); this.sp = new Spring(); this.id = 0; this.item = null; this.P = null; this.w = 0; this.actP = null; this.act = null; this.sc = 1; this.p = V(); this.q = new Q(); this.held = null; }
  body(p, o = V()) { return o.copy(p).sub(this.o).applyQuaternion(qi.copy(this.yq).invert()); }
  world(p, o = V()) { return o.copy(p).applyQuaternion(this.yq).add(this.o); }
  frame(x, y, z, yaw) { this.o.set(x, y, z); this.yaw = yaw; yawQ(yaw, this.yq); }
  /** 開始一個動作。T 目標點（世界）；name、dur、tail 見 TAP */
  start(name, T, dur, tail, more = {}) { this.act = { name, T: T.clone(), dur, tail, t: 0, fired: false, ...more }; return this.act; }
  /** it 手上的東西（可以是 null）、hold 按住中的動作（含目標 T）、from 它原本的位置（剛拿到時） */
  update(dt, t, it, hold, restP, restQ, from) {
    const A = this.act; let pose = null, extra = null; if (A) { A.t += dt; if (A.fired && A.t > A.dur + A.tail) this.act = null; }
    if (!it) { this.held = null; this.id = 0; this.w = 0; this.actP = null; this.sp.on = false; return null; } const G = gripOf(it), s = G.s;
    if (this.id !== it.id) { this.id = it.id; this.sp.on = false; if (from) { this.sp.to(this.body(from.p), qi.copy(this.yq).invert().multiply(from.q).clone(), 1, 0); this.sc = from.s ?? 1; } else this.sc = s; this.w = 0; this.actP = null; }
    this.sc += ((this.actS || s) - this.sc) * (1 - Math.exp(-16 * dt)); this.sp.to(restP(G), restQ(G), this.act ? 26 : 20, dt); const p = this.world(this.sp.p), q = this.yq.clone().multiply(this.sp.q);
    if (hold && hold.T) { const u = hold.need ? clamp(hold.t / hold.need, 0, 1) : 0; if (hold.verb === 'work') pose = workPose(it, hold.T, this.yaw, u, t, s); else if (hold.verb === 'torch') pose = extra = torchPose(it, hold.T, this.yaw, t, s); else if (hold.verb === 'spray') pose = extra = sprayPose(it, this.o, hold.T, this.yaw, t, s); else if (hold.verb === 'wash') pose = washPose(it, hold.T, this.yaw, t); }
    else if (this.act && this.act.name !== 'grab') { const a = this.act; pose = onePose(a.name, it, a.T, this.yaw, clamp(a.t / a.dur, 0, 1), s); if (pose && !pose.q) pose.q = G.anchor.lengthSq() ? this.yq.clone().multiply(G.q) : this.yq.clone(); }
    this.actS = pose?.s; if (pose) { this.w = Math.min(1, this.w + dt / .1); this.actP = { p: pose.p.clone(), q: pose.q.clone() }; } else this.w = Math.max(0, this.w - dt / .2); if (this.actP && this.w > 0) { const e = ease(this.w); p.lerp(this.actP.p, e); q.slerp(this.actP.q, e); }
    this.p.copy(p); this.q.copy(q); this.held = { it, G, p, q, s: this.sc, extra, busy: !!pose }; return this.held;
  }
  /** 物品上的一個節點現在在世界的哪裡 */
  node(name) { const h = this.held, n = h && models[h.it.kind]?.nodes[name]; return n ? n.clone().multiplyScalar(h.s).applyQuaternion(h.q).add(h.p) : null; }
  matrix(o = new THREE.Matrix4()) { const h = this.held; return o.compose(h.p, h.q, V(h.s, h.s, h.s)); }
  /** 一隻手的位置和角度（世界） */
  hand(side) { const h = this.held, g = h && h.G[side]; if (!g) return null; return { p: g.p.clone().applyQuaternion(h.q).add(g.at.clone().multiplyScalar(h.s - 1).applyQuaternion(h.q)).add(h.p), q: h.q.clone().multiply(g.q), at: g.at.clone().multiplyScalar(h.s).applyQuaternion(h.q).add(h.p), pose: g.pose }; }
}
