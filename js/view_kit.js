// 畫面共用的小工具：數學、距離場建模（手、手臂）、彈簧。不碰遊戲狀態。
import * as THREE from 'three';
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const back = t => { t = clamp(t, 0, 1) - 1; return 1 + 2.4 * t * t * t + 1.4 * t * t; };          // 稍微超過再回來
export const rr = (a, b) => a + (b - a) * Math.random();
export const UP = V(0, 1, 0), X1 = V(1, 0, 0), Z1 = V(0, 0, 1);
export const lin = hex => new THREE.Color(hex);
/** 前方和右方（yaw 是玩家的角度） */
export const fwd = (yaw, o = V()) => o.set(-Math.sin(yaw), 0, -Math.cos(yaw));
export const rgt = (yaw, o = V()) => o.set(Math.cos(yaw), 0, -Math.sin(yaw));
const M = new THREE.Matrix4();
/** 由物件的 X 軸和大致的 Y 軸方向做出角度 */
export function axesXY(x, y, q = new THREE.Quaternion()) { x = x.clone().normalize(); const z = x.clone().cross(y).normalize(); return q.setFromRotationMatrix(M.makeBasis(x, z.clone().cross(x), z)); }
export function axesXZ(x, z, q = new THREE.Quaternion()) { x = x.clone().normalize(); const y = z.clone().cross(x).normalize(); return q.setFromRotationMatrix(M.makeBasis(x, y, x.clone().cross(y))); }
export const yawQ = (a, q = new THREE.Quaternion()) => q.setFromAxisAngle(UP, a);
/** 位置加角度的彈簧（臨界阻尼），不會甩過頭 */
export class Spring {
  constructor() { this.p = V(); this.v = V(); this.q = new THREE.Quaternion(); this.on = false; }
  to(p, q, k, dt) { if (!this.on) { this.p.copy(p); this.q.copy(q); this.v.set(0, 0, 0); this.on = true; return; } const x = this.p.clone().sub(p), t = x.clone().multiplyScalar(k).add(this.v).multiplyScalar(dt), e = Math.exp(-k * dt); this.v.addScaledVector(t, -k).multiplyScalar(e); this.p.copy(x.add(t).multiplyScalar(e).add(p)); this.q.slerp(q, 1 - Math.exp(-k * .8 * dt)); }
}

/* ---------- 距離場：用數學式描述形狀，再轉成平滑的黏土模型（移植自冰淇淋店 sdf.js） ---------- */
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
export function capsule(x, y, z, a, b, ra, rb = ra) { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2], t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz))); return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - ra - (rb - ra) * t; }
export function box(x, y, z, c, h, r) { const qx = Math.abs(x - c[0]) - h[0] + r, qy = Math.abs(y - c[1]) - h[1] + r, qz = Math.abs(z - c[2]) - h[2] + r; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r; }
export function meshSDF(f, min, max, s) {
  const nx = Math.ceil((max[0] - min[0]) / s) + 1, ny = Math.ceil((max[1] - min[1]) / s) + 1, nz = Math.ceil((max[2] - min[2]) / s) + 1, v = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1), at = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[at(i, j, k)] = f(min[0] + i * s, min[1] + j * s, min[2] + k * s);
  const pos = [], idx = [], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], c = new Float64Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let neg = 0; for (let n = 0; n < 8; n++) { c[n] = v[at(i + (n & 1), j + (n >> 1 & 1), k + (n >> 2))]; if (c[n] < 0) neg++; } if (!neg || neg === 8) continue; let x = 0, y = 0, z = 0, n = 0;
    for (const [a, b] of E) if (c[a] < 0 !== c[b] < 0) { const t = c[a] / (c[a] - c[b]); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++; }
    id[at(i, j, k)] = pos.length / 3; pos.push(min[0] + (i + x / n) * s, min[1] + (j + y / n) * s, min[2] + (k + z / n) * s);
  }
  const quad = (a, b, c, d, flip) => flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d);
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const a = v[at(i, j, k)] < 0;
    if (a !== v[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !a); if (a !== v[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !a); if (a !== v[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !a); }
  const N = [], uv = [], e = s * .6; for (let i = 0; i < pos.length; i += 3) { const x = pos[i], y = pos[i + 1], z = pos[i + 2], a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), d = f(x, y, z + e) - f(x, y, z - e), l = Math.hypot(a, b, d) || 1; N.push(a / l, b / l, d / l); uv.push((x + z * .7) * 5, (y + z * .7) * 5); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
