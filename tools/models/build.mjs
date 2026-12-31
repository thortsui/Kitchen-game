// 產生 assets/models/ 的全部模型和 manifest.json。用法：MODTOOLS=<套件資料夾> node tools/models/build.mjs [key…]（不給 key 就全部重做）
import fs from 'fs'; import path from 'path';
import {T, OUT, load, box, move, xf, merge, simplify, weldPos, compact, count, write, lin, sharp} from './lib.mjs';
import {chunk, noise, boxUV, soften} from './handmade.mjs';
import {R} from './recipes.mjs'; import {people} from './people.mjs';
const mf = OUT + '/manifest.json', only = process.argv.slice(2), man = only.length && fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf)) : {};
const matrix = (m = {}) => { const M = xf(m); if (m.basis) M.multiply(new T.Matrix4().makeBasis(...m.basis.map(b => new T.Vector3(...b)))); return M; };
/** 做出還沒減面的零件；m 之後把原點移到底部中心（pivot 可指定原檔的 x、z） */
async function make(key) {
  const o = R[key], mats = {}, src = []; let L = [];
  if (o.gen) L = o.gen(); for (const p of o.parts || []) { const s = await load(p.src); src.push(p.src); let a = s.geos.filter(g => !p.keep || p.keep(g)).map(g => ({...g, from: g.mat, mat: p.mat ? p.mat(g) : g.mat}));
    if (!a.length) throw new Error(key + '：沒有留下任何零件'); for (const g of a) mats[g.mat] ??= s.mats[g.from];
    if (p.white) { const t = a.filter(g => g.mat === p.white), mx = t.reduce((m, g) => g.col.reduce((x, y) => Math.max(x, y), m), 0); a = a.map(g => g.mat !== p.white ? g : {...g, col: g.col.map((v, i, c) => Math.min(1, .45 + .55 * Math.max(c[i - i % 3], c[i - i % 3 + 1], c[i - i % 3 + 2]) / mx))}); }
    if (p.tone) { const c = lin(p.tone); a = a.map(g => ({...g, col: g.col.map((v, i, q) => { const j = i - i % 3, l = q[j] * .2126 + q[j + 1] * .7152 + q[j + 2] * .0722; return c[i % 3] * (.55 + .45 * Math.min(1, l * 2.2)); })})); } // 還沒上色：只留明暗
    if (p.proxy) a = a.map(g => { if (!p.proxy(g)) return g; const t = [0, 0, 0]; for (let i = 0; i < g.col.length; i++) t[i % 3] += g.col[i] / (g.col.length / 3); return move([chunk({w: g.hi[0] - g.lo[0], h: g.hi[1] - g.lo[1], d: g.hi[2] - g.lo[2], n: 5, seg: 2, wob: 0, mat: g.mat, paint: () => t})], xf({t: g.lo.map((v, k) => (v + g.hi[k]) / 2)}))[0]; }); // 太細碎、減不動的小零件換成簡單圓角塊
    if (p.clean) a = a.map(g => { const h = p.clean(g); if (!h) return g; const c = lin(h); return {...g, col: g.col.map((v, i) => { const k = i - i % 3; return c[i % 3] * (.93 + .1 * noise(g.pos[k] * 40, g.pos[k + 1] * 40, g.pos[k + 2] * 40)); })}; }); // 蓋掉原本疊在下面時烘上去的髒影子
    if (p.m) a = move(a, matrix(p.m)); L.push(...a); }
  for (const [k, f] of Object.entries(o.tex || {})) { mats[k] = (await load(f)).mats[k]; if (!mats[k]) throw new Error(f + ' 沒有材質 ' + k); src.push(f); }
  if (o.post) L = o.post(L);
  for (const [k, v] of Object.entries(o.mats || {})) mats[k] = {...mats[k], ...v};
  const M = matrix(o.m); L = move(L, M); const b = box(L), c = o.pivot ? new T.Vector3(o.pivot[0], 0, o.pivot[1]).applyMatrix4(M) : new T.Vector3((b.lo[0] + b.hi[0]) / 2, 0, (b.lo[2] + b.hi[2]) / 2), C = new T.Matrix4().makeTranslation(-c.x, -(o.hang ? b.hi[1] : b.lo[1]), -c.z);
  const nodes = {}; for (const [n, t] of Object.entries(o.nodes || {})) nodes[n] = new T.Vector3(...t).applyMatrix4(M).applyMatrix4(C).toArray().map(x => +x.toFixed(4));
  return {L: merge(move(L, C)), mats, nodes, src: [...new Set(src)]};
}
/** 熟、焦的建議乘色：目標色 ÷ 目前平均色（線性），直接 material.color.setRGB(...) */
async function tints(L, mats, [cooked, burnt], lean) { const out = {cooked: {}, burnt: {}}; for (const g of L) { if (g.mat === 'leaf' || g.mat === 'seed' || g.mat === 'stem') continue; const a = [0, 0, 0]; let m = 0; for (let i = 0; i < g.col.length; i += 3) { if (lean && g.mat === 'food' && g.col[i + 1] > g.col[i] * .38) continue; m++; for (let k = 0; k < 3; k++) a[k] += g.col[i + k]; } for (let k = 0; k < 3; k++) a[k] /= m || 1; // lean：只看瘦肉的顏色，不算油花
  if (g.uv && mats[g.mat].map) { const s = await sharp(mats[g.mat].map).removeAlpha().raw().toBuffer(), t = [0, 0, 0]; for (let i = 0; i < s.length; i++) { const v = s[i] / 255; t[i % 3] += (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4) / (s.length / 3); } for (let k = 0; k < 3; k++) a[k] *= t[k]; }
  const f = (h, q = 1) => lin(h).map((v, k) => +Math.min(3, v / a[k] * q).toFixed(3)); out.cooked[g.mat] = f(cooked, g.mat === 'fat' ? 2.2 : 1); out.burnt[g.mat] = f(burnt); } return out; }

/** 減面。rewrap：先把貼圖接縫併起來再減，之後重新攤貼圖，薄葉子才不會破洞 */
const thin = (L, n, rewrap) => rewrap ? simplify(L.map(g => weldPos(g)), n).map(g => boxUV(g)) : simplify(L, n);
/** 紅肉上偏白的三角形改成材質 fat，熟、焦才能和瘦肉分開套色 */
const splitFat = L => merge(L.flatMap(g => { if (g.mat !== 'food') return [{...g, uv: null}]; const A = [], B = []; for (let i = 0; i < g.idx.length; i += 3) { let r = 0, y = 0; for (let k = 0; k < 3; k++) { r += g.col[g.idx[i + k] * 3]; y += g.col[g.idx[i + k] * 3 + 1]; } (y > r * .36 ? B : A).push(g.idx[i], g.idx[i + 1], g.idx[i + 2]); } return [[A, 'food'], [B, 'fat']].filter(([a]) => a.length).map(([a, mat]) => compact({...g, mat, uv: null, idx: Uint32Array.from(a)})); }));
const done = {}; let fail = 0;
for (const [key, o] of Object.entries(R)) {
  if (only.length && !only.includes(key)) continue;
  let r; if (o.crate) { const c = await make('crate'), f = await make(o.crate), small = thin(f.L, o.each, o.rewrap); r = {...c, mats: {...c.mats, ...f.mats}, src: [...c.src, ...f.src]}; r.L = merge([...c.L, ...o.at.flatMap(([x, y, z, a]) => move(small, xf({t: [x, y, z], r: [0, a, 0], s: o.scale || 1})))]); } else r = await make(key);
  let L = thin(r.L, o.tris, o.rewrap && !o.crate); if (o.post === soften) { L = splitFat(L); r.mats.fat = {...r.mats.food, map: undefined, normal: undefined, rough: .6}; } const n = count(L), b = box(L), bytes = await write(key, L, r.mats, r.nodes), own = !!o.gen;
  if (n > (o.hand ? 3000 : 8000)) { fail++; console.log('  ⚠ 超過面數上限'); }
  done[key] = {file: key + '.glb', source: own ? ['tools/models/handmade.mjs', ...r.src.map(s => s + '（只用貼圖）')] : r.src.length > 1 ? r.src : r.src[0], own, label: o.label, size: b.hi.map((h, i) => +(h - b.lo[i]).toFixed(3)), rotY: 0, tris: n, bytes, materials: L.map(g => g.mat), ...(Object.keys(r.nodes).length ? {nodes: r.nodes} : {}), ...(o.extra || {}), ...(o.cook ? {tint: await tints(L, r.mats, o.cook, o.post === soften)} : {}), note: o.note || ''};
  console.log(key.padEnd(18), String(bytes / 1024 | 0).padStart(4) + 'KB', String(n).padStart(5) + '面', done[key].size.join('×'), L.map(g => g.mat).join());
}
if (!only.length || only.includes('people')) Object.assign(done, await people());
Object.assign(man, done); const sorted = Object.fromEntries([...Object.keys(R), ...Object.keys(man).filter(k => !R[k])].filter(k => man[k]).map(k => [k, man[k]]));
fs.writeFileSync(mf, JSON.stringify(sorted, null, 1) + '\n');
const total = fs.readdirSync(OUT).reduce((a, f) => a + fs.statSync(path.join(OUT, f)).size, 0); console.log(Object.keys(sorted).length + ' 件，合計', (total / 1048576).toFixed(2), 'MB', fail ? `，${fail} 件超標` : '');
