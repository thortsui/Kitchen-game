// 共用工具：讀 GLB 成普通陣列、挑零件、合併、減面、寫出（meshopt＋webp，和冰淇淋店相同）。
import fs from 'fs'; import path from 'path'; import {createRequire} from 'module'; import {pathToFileURL} from 'url';
if (!process.env.MODTOOLS) throw new Error('請用環境變數 MODTOOLS 指向裝好套件的資料夾（見 README.md）');
const req = createRequire(path.resolve(process.env.MODTOOLS) + '/package.json');
export const imp = n => import(pathToFileURL(req.resolve(n)));
export const {NodeIO, Document, Logger} = await imp('@gltf-transform/core');
const {ALL_EXTENSIONS} = await imp('@gltf-transform/extensions');
export const F = await imp('@gltf-transform/functions'), T = await imp('three'), sharp = (await imp('sharp')).default;
const draco = (await imp('draco3dgltf')).default, {MeshoptSimplifier, MeshoptEncoder, MeshoptDecoder} = await imp('meshoptimizer');
await MeshoptSimplifier.ready; await MeshoptEncoder.ready; await MeshoptDecoder.ready; MeshoptSimplifier.useExperimentalFeatures = true;
export const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'draco3d.decoder': await draco.createDecoderModule(), 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder});
export const ROOT = path.resolve(import.meta.dirname, '../..'), LIB = path.resolve(process.env.MODEL_LIB || path.resolve(ROOT, '../3D Model'), 'glb');
export const OUT = process.env.OUT_DIR ? path.resolve(process.env.OUT_DIR) : ROOT + '/assets/models';

// 一塊幾何 = {mat:材質名, pos, nor, col, uv|null, idx}；材質 = {名稱: {color, rough, metal, alpha, map, normal, scale}}
const cache = new Map();
/** 讀素材庫的 GLB：骨架烘成靜態，每個零件各自一塊 */
export async function load(src) {
  if (cache.has(src)) return cache.get(src);
  const d = await io.read(`${LIB}/${src}.glb`), mats = {}, geos = [], v = new T.Vector3(), r = new T.Vector3();
  const world = n => new T.Matrix4().fromArray(n.getWorldMatrix());
  const nameOf = new Map(); // 同名材質（例如兩種 ink）加編號，才不會互相蓋掉
  for (const m of d.getRoot().listMaterials()) { let n = m.getName(), k = 2; while (mats[n]) n = m.getName() + '_' + k++; nameOf.set(m, n); mats[n] = {color: m.getBaseColorFactor().slice(0, 3), alpha: m.getAlphaMode() === 'BLEND' ? m.getBaseColorFactor()[3] : 1, rough: m.getRoughnessFactor(), metal: m.getMetallicFactor(), emis: m.getEmissiveFactor(), map: m.getBaseColorTexture()?.getImage(), normal: m.getNormalTexture()?.getImage(), scale: m.getNormalScale()}; }
  for (const n of d.getRoot().listNodes()) {
    const mesh = n.getMesh(); if (!mesh) continue; const s = n.getSkin(), W = world(n); let J, names;
    if (s) { const ib = s.getInverseBindMatrices(); names = s.listJoints().map(j => j.getName()); J = s.listJoints().map((j, i) => world(j).multiply(new T.Matrix4().fromArray(ib.getElement(i, [])))); }
    for (const p of mesh.listPrimitives()) {
      const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), C = p.getAttribute('COLOR_0'), U = p.getAttribute('TEXCOORD_0'), j = p.getAttribute('JOINTS_0'), w = p.getAttribute('WEIGHTS_0'), c = P.getCount();
      const g = {mat: nameOf.get(p.getMaterial()), pos: new Float32Array(c * 3), nor: new Float32Array(c * 3), col: new Float32Array(c * 3).fill(1), uv: U ? new Float32Array(c * 2) : null, idx: new Uint32Array(p.getIndices().getArray()), bone: new Array(c)};
      for (let i = 0; i < c; i++) {
        let M = W; if (s) { const a = j.getElement(i, []), b = w.getElement(i, []); let k = 0; for (let q = 1; q < 4; q++) if (b[q] > b[k]) k = q; M = J[a[k]]; g.bone[i] = names[a[k]]; }
        v.fromArray(P.getElement(i, [])).applyMatrix4(M).toArray(g.pos, i * 3); r.fromArray(N.getElement(i, [])).transformDirection(M).toArray(g.nor, i * 3);
        if (C) g.col.set(C.getElement(i, []).slice(0, 3), i * 3); if (U) g.uv.set(U.getElement(i, []), i * 2);
      }
      geos.push(...split(g));
    }
  }
  const o = {mats, geos}; cache.set(src, o); return o;
}
/** 依相同位置的點相連，切成零件；附上 lo／hi／tris 供篩選 */
function split(g) {
  const n = g.pos.length / 3, u = Int32Array.from({length: n}, (_, i) => i), f = x => { while (u[x] !== x) x = u[x] = u[u[x]]; return x; }, M = new Map();
  for (let i = 0; i < n; i++) { const k = [0, 1, 2].map(a => Math.round(g.pos[i * 3 + a] * 5e3)).join(); M.has(k) ? u[f(i)] = f(M.get(k)) : M.set(k, i); }
  for (let i = 0; i < g.idx.length; i += 3) { u[f(g.idx[i])] = f(g.idx[i + 1]); u[f(g.idx[i + 2])] = f(g.idx[i + 1]); }
  const by = new Map(); for (let i = 0; i < g.idx.length; i += 3) { const k = f(g.idx[i]); if (!by.has(k)) by.set(k, []); by.get(k).push(g.idx[i], g.idx[i + 1], g.idx[i + 2]); }
  return [...by.values()].map(idx => { const o = compact({...g, idx: Uint32Array.from(idx)}); o.bone = g.bone[idx[0]]; Object.assign(o, box([o]), {tris: idx.length / 3}); return o; });
}
export function compact(g) {
  const M = new Map(), src = [], idx = new Uint32Array(g.idx.length); for (let i = 0; i < idx.length; i++) { let k = M.get(g.idx[i]); if (k === undefined) { M.set(g.idx[i], k = src.length); src.push(g.idx[i]); } idx[i] = k; }
  const pick = (a, w) => { if (!a) return null; const o = new Float32Array(src.length * w); src.forEach((s, i) => { for (let k = 0; k < w; k++) o[i * w + k] = a[s * w + k]; }); return o; };
  return {...g, pos: pick(g.pos, 3), nor: pick(g.nor, 3), col: pick(g.col, 3), uv: pick(g.uv, 2), idx};
}
export function box(L) { const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9]; for (const g of L) for (let i = 0; i < g.pos.length; i++) { const k = i % 3; lo[k] = Math.min(lo[k], g.pos[i]); hi[k] = Math.max(hi[k], g.pos[i]); } return {lo, hi}; }
export function move(L, M) {
  const v = new T.Vector3(), N = new T.Matrix3().getNormalMatrix(M);
  return L.map(g => { const o = {...g, pos: g.pos.slice(), nor: g.nor.slice()}; for (let i = 0; i < g.pos.length; i += 3) { v.fromArray(g.pos, i).applyMatrix4(M).toArray(o.pos, i); v.fromArray(g.nor, i).applyMatrix3(N).normalize().toArray(o.nor, i); } return o; });
}
/** 位置 t、角度 r（度，YXZ）、縮放 s（數字或三軸） */
export const xf = ({t = [0, 0, 0], r = [0, 0, 0], s = 1} = {}) => new T.Matrix4().compose(new T.Vector3(...t), new T.Quaternion().setFromEuler(new T.Euler(...r.map(x => x * Math.PI / 180), 'YXZ')), Array.isArray(s) ? new T.Vector3(...s) : new T.Vector3(s, s, s));
export function merge(L) {
  const by = new Map(); for (const g of L) { if (!by.has(g.mat)) by.set(g.mat, []); by.get(g.mat).push(g); }
  return [...by].map(([mat, a]) => { const n = a.reduce((s, g) => s + g.pos.length / 3, 0), uv = a.some(g => g.uv), o = {mat, pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), col: new Float32Array(n * 3), uv: uv ? new Float32Array(n * 2) : null, idx: new Uint32Array(a.reduce((s, g) => s + g.idx.length, 0))}; let b = 0, q = 0;
    for (const g of a) { o.pos.set(g.pos, b * 3); o.nor.set(g.nor, b * 3); o.col.set(g.col, b * 3); if (g.uv) o.uv.set(g.uv, b * 2); g.idx.forEach((x, i) => o.idx[q + i] = x + b); b += g.pos.length / 3; q += g.idx.length; } return o; });
}
/** 同位置、法線相近的點併成一個（丟掉貼圖座標） */
export function weldPos(g) { const n = g.pos.length / 3, by = new Map(), to = new Uint32Array(n), N = g.nor.slice(), C = g.col.slice(), c = new Float32Array(n).fill(1);
  for (let i = 0; i < n; i++) { const k = [0, 1, 2].map(a => Math.round(g.pos[i * 3 + a] * 2e4)).join(), L = by.get(k) || []; by.set(k, L); const j = L.find(j => g.nor[i * 3] * g.nor[j * 3] + g.nor[i * 3 + 1] * g.nor[j * 3 + 1] + g.nor[i * 3 + 2] * g.nor[j * 3 + 2] > .3); if (j === undefined) { L.push(i); to[i] = i; continue; } to[i] = j; c[j]++; for (let a = 0; a < 3; a++) { N[j * 3 + a] += g.nor[i * 3 + a]; C[j * 3 + a] += g.col[i * 3 + a]; } }
  for (let i = 0; i < n; i++) { const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1; for (let a = 0; a < 3; a++) { N[i * 3 + a] /= l; C[i * 3 + a] /= c[i]; } }
  return compact({...g, nor: N, col: C, uv: null, idx: g.idx.map(i => to[i])}); }
export const count = L => L.reduce((a, g) => a + g.idx.length / 3, 0);
/** 減到總面數 target 以下；法線和頂點色一起算誤差 */
export function simplify(L, target) {
  const all = count(L); if (all <= target) return L; let k = target / all, out;
  const run = r => L.map(g => { const n = g.pos.length / 3, at = new Float32Array(n * 6); for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) { at[i * 6 + a] = g.nor[i * 3 + a]; at[i * 6 + 3 + a] = g.col[i * 3 + a]; }
    return MeshoptSimplifier.simplifyWithAttributes(g.idx, g.pos, 3, at, 6, [.3, .3, .3, .6, .6, .6], null, Math.max(3, Math.floor(g.idx.length * r / 3) * 3), 1, [])[0]; });
  for (let i = 0; i < 8; i++) { out = run(k); const s = out.reduce((a, x) => a + x.length / 3, 0); if (s <= target) break; k *= target / s * .97; }
  return L.map((g, i) => compact({...g, idx: out[i]})).filter(g => g.idx.length);
}
export const lin = h => new T.Color(h).toArray();
/** 寫出 GLB，nodes = {名稱:[x,y,z]} 是空節點 */
export async function write(key, L, mats, nodes = {}, tex = 256) {
  const d = new Document(); d.setLogger(new Logger(Logger.Verbosity.ERROR)); const b = d.createBuffer(), sc = d.createScene(), me = d.createMesh(key), acc = (t, a) => d.createAccessor().setType(t).setArray(a).setBuffer(b);
  for (const g of L) {
    const m = mats[g.mat] || {}, M = d.createMaterial(g.mat).setBaseColorFactor([...(m.color || [1, 1, 1]), m.alpha ?? 1]).setRoughnessFactor(m.rough ?? .7).setMetallicFactor(m.metal ?? 0); if (m.emis) M.setEmissiveFactor(m.emis);
    if ((m.alpha ?? 1) < 1) M.setAlphaMode('BLEND'); const T2 = (n, i) => d.createTexture(n).setImage(i).setMimeType(i[0] === 0x89 ? 'image/png' : i[0] === 0xff ? 'image/jpeg' : 'image/webp');
    if (g.uv && m.map) M.setBaseColorTexture(T2(g.mat, m.map)); if (g.uv && m.normal) M.setNormalTexture(T2(g.mat + '_n', m.normal)).setNormalScale(m.scale ?? 1);
    const p = d.createPrimitive().setMaterial(M).setIndices(acc('SCALAR', g.idx)).setAttribute('POSITION', acc('VEC3', g.pos)).setAttribute('NORMAL', acc('VEC3', g.nor)).setAttribute('COLOR_0', acc('VEC3', g.col.map(x => Math.min(1, Math.max(0, x)))));
    if (g.uv && (m.map || m.normal)) p.setAttribute('TEXCOORD_0', acc('VEC2', g.uv)); me.addPrimitive(p);
  }
  sc.addChild(d.createNode(key).setMesh(me)); for (const [n, t] of Object.entries(nodes)) sc.addChild(d.createNode(n).setTranslation(t));
  await pack(d, tex); return save(key, d);
}
export const pack = (d, tex = 256) => d.transform(F.dedup({keepUniqueNames: true}), F.prune({keepLeaves: true}), F.weld(), F.textureCompress({encoder: sharp, targetFormat: 'webp', quality: 80, resize: [tex, tex]}), F.meshopt({encoder: MeshoptEncoder, level: 'medium', quantizeTexcoord: 12}));
export async function save(key, d) { fs.mkdirSync(OUT, {recursive: true}); const buf = await io.writeBinary(d); fs.writeFileSync(`${OUT}/${key}.glb`, buf); return buf.length; }
