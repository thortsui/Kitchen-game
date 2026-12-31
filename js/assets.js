// 模型：下載、整理成可以合批的零件、料理和食材的小圖 icon(key)。
// 模型庫的顏色都在頂點裡，同名材質參數相同，所以全部共用一份材質；整間廚房只要十幾次繪製。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/** key → { info manifest 的資料, parts:[{geo, mat 材質代號}], nodes:{名稱: Vector3}, scene, far（只有人物） } */
export const models = {};
/** 共用材質：代號 → 材質 */
export const mats = {};
const DIR = new URL('../assets/models/', import.meta.url).href, SKIP = /^(staff|bar_corner|counter_corner|counter_drawers|fridge_open|crate|floor_quarry|wall_tile_corner|wall_tile_door|wheelbarrow|site_sign|deco_end|staff_lod)$/, LATER = /^cust_/;
const again = async f => { for (let i = 0; ; i++) try { return await f(); } catch (e) { if (i >= 3) throw e; await new Promise(r => setTimeout(r, [400, 1200, 3000][i])); } };

/** 材質代號：同名、同粗糙度、同貼圖種類就是同一份 */
const matKey = m => [m.name, m.roughness.toFixed(2), m.metalness.toFixed(2), m.map ? 't' : '', m.normalMap ? 'n' : '', m.transparent ? 'a' : '', m.emissive && m.emissive.getHex() ? 'e' : ''].join('|');
function share(m) {
  if (m.name === 'food') m.roughness = Math.max(m.roughness, .52); // 太亮的話斜看會被環境光洗白
  const k = matKey(m); if (mats[k]) return k; if (m.name === 'paint_color') m.color.set(0xffffff);
  for (const t of [m.map, m.normalMap]) if (t) t.anisotropy = 2; m.vertexColors = true; m.userData.key = k; if (m.transparent) { m.depthWrite = false; m.side = THREE.FrontSide; } mats[k] = m; return k;
}
/** 壓縮過的頂點還原成一般數字，並套上節點的位移縮放；同材質的合在一起 */
function bake(scene) {
  scene.updateMatrixWorld(true); const by = new Map(), nodes = {}, p = new THREE.Vector3(), nm = new THREE.Matrix3();
  scene.traverse(o => {
    if (!o.isMesh) { if (o.name) nodes[o.name] = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld); return; } const k = share(o.material), g = o.geometry, n = g.attributes.position.count, e = by.get(k) || { pos: [], nor: [], uv: [], col: [], idx: [] }, base = e.pos.length / 3, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, C = g.attributes.color; nm.getNormalMatrix(o.matrixWorld);
    for (let i = 0; i < n; i++) { p.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); e.pos.push(p.x, p.y, p.z); p.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); e.nor.push(p.x, p.y, p.z); U ? e.uv.push(U.getX(i), U.getY(i)) : e.uv.push(0, 0); C ? e.col.push(C.getX(i), C.getY(i), C.getZ(i)) : e.col.push(1, 1, 1); }
    if (g.index) for (let i = 0; i < g.index.count; i++) e.idx.push(base + g.index.getX(i)); else for (let i = 0; i < n; i++) e.idx.push(base + i); by.set(k, e);
  });
  return { parts: [...by].map(([mat, e]) => ({ mat, geo: geoOf(e) })), nodes };
}
function geoOf(e) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(e.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(e.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(e.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(e.col, 3)); g.setIndex(e.idx); g.computeBoundingSphere(); g.computeBoundingBox(); return g; }
/** 程式做的零件：把任意幾何補齊欄位，登記成一個模型 */
export function own(key, list, nodes = {}) {
  models[key] = { info: {}, own: true, nodes, parts: list.map(([geo, mat, color]) => { const g = geo.index ? geo : geo.clone(), n = g.attributes.position.count, c = new THREE.Color(color ?? 0xffffff), col = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3); if (!g.index) g.setIndex([...Array(n).keys()]); const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute([...g.attributes.position.array], 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute([...g.attributes.normal.array], 3)); o.setAttribute('uv', g.attributes.uv ? new THREE.Float32BufferAttribute([...g.attributes.uv.array], 2) : new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2)); o.setAttribute('color', g.attributes.color ? new THREE.Float32BufferAttribute([...g.attributes.color.array], 3) : new THREE.BufferAttribute(col, 3)); o.setIndex([...g.index.array]); o.computeBoundingSphere(); o.computeBoundingBox(); return { mat, geo: o }; }) }; return models[key];
}
/** 自己的材質 */
export function ownMat(key, m) { m.name ||= key; m.vertexColors = true; m.userData.key = key; return mats[key] = m; }

const L = new GLTFLoader(); L.setMeshoptDecoder(MeshoptDecoder); let man = null, wait = null; const late = {};
async function one(k) {
  const I = man[k], g = await again(() => L.loadAsync(DIR + I.file)); if (I.bones) { const far = I.lod ? await again(() => L.loadAsync(DIR + I.lod)).catch(() => null) : null; models[k] = { info: I, parts: [], nodes: {}, scene: g.scene, far: far && far.scene }; } else models[k] = { info: I, ...bake(g.scene) }; return models[k];
}
/** 下載全部模型。onProgress(0～1)。客人在背景下載，不擋開始 */
export function loadAssets(onProgress = () => { }) {
  return wait ||= (async () => {
    man = await again(async () => { const r = await fetch(DIR + 'manifest.json', { cache: 'no-cache' }); if (!r.ok) throw new Error('manifest ' + r.status); return r.json(); });
    const all = Object.keys(man).filter(k => !SKIP.test(k)), first = all.filter(k => !LATER.test(k)); let n = 0, total = first.reduce((a, k) => a + man[k].bytes, 0); await Promise.all(first.map(async k => { await one(k); n += man[k].bytes; onProgress(n / total); }));
    (async () => { for (const k of all.filter(k => LATER.test(k))) await (late[k] = one(k).catch(e => { console.warn('客人模型下載失敗 ' + k); })); })(); return models;
  })();
}

/* ================= 小圖：用實際模型拍 ================= */
const done = {}, DEV = 192; let studio = null, line = Promise.resolve(), idle = 0;
/** 回傳透明 PNG 的網址。key：料理 id（salad）、食材 kind:cut:cook（tomato:chopped:raw），或任何物品的 kind（plate、hammer） */
export function icon(key) { return done[key] ||= (line = line.then(() => shoot(key), () => shoot(key))); }
async function shoot(key) {
  await loadAssets(); const [{ drawItem, prepItems }, { DISHES, KINDS }] = await Promise.all([import('./view_items.js'), import('./config.js')]); prepItems(); clearTimeout(idle);
  if (!studio) { const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setSize(DEV, DEV, false); r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.15; const s = new THREE.Scene(), d = new THREE.DirectionalLight(0xfff3e4, 2.6), e = new THREE.DirectionalLight(0xdfeaff, .9); d.position.set(-1.5, 3, 2); e.position.set(2, 1, -1); s.add(d, e, new THREE.HemisphereLight(0xffffff, 0xd9cfc4, 1.7)); studio = { r, s, cam: new THREE.PerspectiveCamera(24, 1, .01, 20) }; }
  const { r, s, cam } = studio, g = new THREE.Group(), D = DISHES.find(d => d.id === key); let id = -1; const food = ([kind, cut, cook]) => ({ id: id--, kind, cut, cook }), [kind, cut = 'whole', cook = 'raw'] = key.split(':'); if (!D && !KINDS[kind]) throw new Error('沒有這個小圖 ' + key);
  const it = D ? { id: id--, kind: D.ware, items: D.parts.map(food) } : KINDS[kind].type === 'food' ? food([kind, cut, cook]) : { id: id--, kind, ...(KINDS[kind].type === 'vessel' && { items: [] }), ...(kind === 'paint' && { color: 1 }) };
  const own = []; drawItem(it, new THREE.Matrix4(), (geo, mat, m, c) => { const q = mats[mat].clone(); if (c) q.color.copy(c); own.push(q); const o = new THREE.Mesh(geo, q); o.matrixAutoUpdate = false; o.matrix.copy(m); g.add(o); }, { still: true }); s.add(g); g.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3()), dir = new THREE.Vector3(.42, D ? .92 : .72, 1).normalize(); cam.position.copy(c).addScaledVector(dir, 4); cam.lookAt(c); cam.updateMatrixWorld(true); let m = 0; const v = new THREE.Vector3(), inv = cam.matrixWorldInverse.copy(cam.matrixWorld).invert(); g.traverse(o => { if (!o.isMesh) return; const P = o.geometry.attributes.position; for (let i = 0; i < P.count; i += 3) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv); m = Math.max(m, Math.abs(v.x), Math.abs(v.y)); } }); cam.fov = 2 * Math.atan(m * 1.06 / (4 - m)) * 180 / Math.PI; cam.updateProjectionMatrix();
  r.setClearColor(0, 0); r.render(s, cam); const url = await new Promise(ok => r.domElement.toBlob(b => ok(b ? URL.createObjectURL(b) : r.domElement.toDataURL()), 'image/png')); s.remove(g); own.forEach(q => q.dispose()); idle = setTimeout(() => { if (studio) { studio.r.dispose(); studio.r.forceContextLoss(); studio = null; } }, 6000); return url;
}
