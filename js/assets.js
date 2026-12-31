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

const L = new GLTFLoader(); L.setMeshoptDecoder(MeshoptDecoder); let man = null, wait = null, heard = () => { }; const late = {}, came = [];
/** 背景下載的客人模型，每好一個就通知；已經好的也會補通知 */
export const onLate = f => { heard = f; came.forEach(f); };
async function one(k) {
  const I = man[k], g = await again(() => L.loadAsync(DIR + I.file)); if (I.bones) { const far = I.lod ? await again(() => L.loadAsync(DIR + I.lod)).catch(() => null) : null; models[k] = { info: I, parts: [], nodes: {}, scene: g.scene, far: far && far.scene }; } else models[k] = { info: I, ...bake(g.scene) }; return models[k];
}
/** 下載全部模型。onProgress(0～1)。客人在背景下載，不擋開始 */
export function loadAssets(onProgress = () => { }) {
  return wait ||= (async () => {
    man = await again(async () => { const r = await fetch(DIR + 'manifest.json', { cache: 'no-cache' }); if (!r.ok) throw new Error('manifest ' + r.status); return r.json(); });
    const all = Object.keys(man).filter(k => !SKIP.test(k)), first = all.filter(k => !LATER.test(k)); let n = 0, total = first.reduce((a, k) => a + man[k].bytes, 0); await Promise.all(first.map(async k => { await one(k); n += man[k].bytes; onProgress(n / total); }));
    (async () => { for (const k of all.filter(k => LATER.test(k))) await (late[k] = one(k).then(() => { came.push(k); heard(k); }, e => { console.warn('客人模型下載失敗 ' + k); })); })(); return models;
  })();
}

/* ================= 小圖：用實際模型拍 ================= */
const done = {}, DEV = 192, COLS = 6; let studio = null, line = Promise.resolve(), idle = 0;
const nap = ms => new Promise(k => setTimeout(k, ms));
/** 回傳透明 PNG 的網址。key：料理 id（salad）、食材 kind:cut:cook（tomato:chopped:raw），或任何物品的 kind（plate、hammer） */
export function icon(key) { return done[key] || icons([key])[0]; }
/** 一次拍很多張：全部畫在同一張大圖上，只跟顯示卡讀回一次，畫面才不會每張都頓一下 */
export function icons(keys) { const l = keys.filter(k => !done[k]); if (l.length) { const all = line = line.then(() => shoot(l), () => shoot(l)); for (const k of l) { done[k] = all.then(m => { if (!m[k]) throw new Error('沒有這個小圖 ' + k); return m[k]; }); done[k].catch(() => { }); } } return keys.map(k => done[k]); }
/** 開另一個小畫布。越早開越好：顯示卡忙的時候開會等很久 */
export function openStudio() {
  if (studio) return studio; const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.debug.checkShaderErrors = false; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.15; const s = new THREE.Scene(), d = new THREE.DirectionalLight(0xfff3e4, 2.6), e = new THREE.DirectionalLight(0xdfeaff, .9); d.position.set(-1.5, 3, 2); e.position.set(2, 1, -1); s.add(d, e, new THREE.HemisphereLight(0xffffff, 0xd9cfc4, 1.7)); return studio = { r, s, cam: new THREE.PerspectiveCamera(24, 1, .01, 20) };
}
/** 閒下來就把小畫布收掉；關掉時畫面會頓一下，所以遊戲中不收 */
function rest() { clearTimeout(idle); idle = setTimeout(() => { if (document.body.dataset.screen === 'play') return rest(); if (studio) { studio.r.dispose(); studio.r.forceContextLoss(); studio = null; } }, 4000); }
async function shoot(keys) {
  await loadAssets(); const [{ drawItem, prepItems }, { DISHES, KINDS }] = await Promise.all([import('./view_items.js'), import('./config.js')]); prepItems(); clearTimeout(idle); const { r, s, cam } = openStudio(), out = {}, shots = [], memo = new Map(), food = ([kind, cut, cook]) => ({ id: -1, kind, cut, cook });
  for (const key of keys) {
    const D = DISHES.find(d => d.id === key), [kind, cut = 'whole', cook = 'raw'] = key.split(':'), g = new THREE.Group(); let id = -1; if (!D && !KINDS[kind]) continue;
    const it = D ? { id: id--, kind: D.ware, items: D.parts.map(p => ({ ...food(p), id: id-- })) } : KINDS[kind].type === 'food' ? food([kind, cut, cook]) : { id: id--, kind, ...(KINDS[kind].type === 'vessel' && { items: [] }), ...(kind === 'paint' && { color: 1 }) };
    drawItem(it, new THREE.Matrix4(), (geo, mat, m, c) => { const k = mat + (c ? c.getHexString() + c.r : ''); let q = memo.get(k); if (!q) { q = mats[mat].clone(); if (c) q.color.copy(c); memo.set(k, q); } const o = new THREE.Mesh(geo, q); o.matrixAutoUpdate = false; o.matrix.copy(m); g.add(o); }, { still: true }); g.updateMatrixWorld(true); shots.push({ key, g, D });
  }
  if (!shots.length) return out; const n = shots.length, W = Math.min(n, COLS) * DEV, H = Math.ceil(n / COLS) * DEV, all = new THREE.Group(); for (const o of shots) all.add(o.g); s.add(all); await Promise.race([r.compileAsync(s, cam), nap(5000)]).catch(() => { }); s.remove(all); r.setSize(W, H, false); r.setClearColor(0, 0); r.setScissorTest(true);
  for (const [i, { key, g, D }] of shots.entries()) {
    s.add(g); const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3()), dir = new THREE.Vector3(.42, D ? .92 : .72, 1).normalize(); cam.position.copy(c).addScaledVector(dir, 4); cam.lookAt(c); cam.updateMatrixWorld(true); let m = 0; const v = new THREE.Vector3(), inv = cam.matrixWorldInverse.copy(cam.matrixWorld).invert(); g.traverse(o => { if (!o.isMesh) return; const P = o.geometry.attributes.position; for (let i = 0; i < P.count; i += 3) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv); m = Math.max(m, Math.abs(v.x), Math.abs(v.y)); } }); cam.fov = 2 * Math.atan(m * 1.06 / (4 - m)) * 180 / Math.PI; cam.updateProjectionMatrix();
    const x = i % COLS * DEV, y = Math.floor(i / COLS) * DEV; r.setViewport(x, y, DEV, DEV); r.setScissor(x, y, DEV, DEV); r.render(s, cam); s.remove(g); if (i < n - 1) await nap(12);
  }
  const px = await grab(r.getContext(), W, H); for (const [i, { key }] of shots.entries()) { out[key] = await png(px, W, i % COLS * DEV, Math.floor(i / COLS) * DEV); } for (const q of memo.values()) q.dispose(); rest(); return out;
}
/** 讀回畫好的圖。canvas.toBlob 會讓整個畫面停下來等顯示卡（每張 60～90 毫秒），所以先請顯示卡抄一份，好了再拿 */
async function grab(g, W, H) {
  const n = W * H * 4, b = g.createBuffer(), px = new Uint8Array(n), P = g.PIXEL_PACK_BUFFER; g.bindFramebuffer(g.FRAMEBUFFER, null); g.bindBuffer(P, b); g.bufferData(P, n, g.STREAM_READ); g.readPixels(0, 0, W, H, g.RGBA, g.UNSIGNED_BYTE, 0); g.bindBuffer(P, null); const f = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0); g.flush();
  for (let i = 0; i < 400; i++) { await nap(8); const s = g.clientWaitSync(f, 0, 0); if (s === g.WAIT_FAILED) throw new Error('小圖讀取失敗'); if (s !== g.TIMEOUT_EXPIRED) break; } g.deleteSync(f); g.bindBuffer(P, b); g.getBufferSubData(P, 0, px); g.bindBuffer(P, null); g.deleteBuffer(b); return px;
}
/** 從大圖切一格出來：上下顛倒，邊緣半透明的顏色要除回透明度 */
function png(px, W, X, Y) {
  const c = document.createElement('canvas'); c.width = c.height = DEV; const x = c.getContext('2d', { willReadFrequently: true }), im = x.createImageData(DEV, DEV), o = im.data; for (let y = 0; y < DEV; y++) for (let i = 0, a = ((Y + DEV - 1 - y) * W + X) * 4, d = y * DEV * 4; i < DEV * 4; i += 4) { const k = px[a + i + 3]; if (!k) continue; const q = 255 / k; o[d + i] = px[a + i] * q; o[d + i + 1] = px[a + i + 1] * q; o[d + i + 2] = px[a + i + 2] * q; o[d + i + 3] = k; }
  x.putImageData(im, 0, 0); return new Promise(k => c.toBlob(b => k(b ? URL.createObjectURL(b) : c.toDataURL()), 'image/png'));
}
