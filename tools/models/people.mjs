// 人物：直接複製冰淇淋店已處理好的客人和店員（含遠景版、表情貼圖），另外做 chef＝店員拿掉船形帽、頭上掛主廚帽。
import fs from 'fs'; import path from 'path';
import {io, F, T, OUT, ROOT, load, box, move, xf, merge, simplify, count, pack, save, Logger} from './lib.mjs';
const ICE = path.resolve(process.env.ICE_DIR || path.resolve(ROOT, '../Ice cream game'), 'assets/models');
export async function people() {
  const man = JSON.parse(fs.readFileSync(ICE + '/manifest.json')), out = {}, copy = f => { fs.copyFileSync(`${ICE}/${f}`, `${OUT}/${f}`); return fs.statSync(`${OUT}/${f}`).size; };
  for (const [k, e] of Object.entries(man)) if (/^(cust_\d+|staff)$/.test(k)) out[k] = {...e, own: false, from: 'Ice cream game/assets/models', bytes: copy(e.file), lodBytes: copy(e.lod), ...(e.faces ? {facesBytes: Object.values(e.faces).reduce((a, f) => a + copy(f), 0)} : {})};
  const s = await load('armor/armor_chef').catch(() => null); if (!s) throw new Error('找不到 armor_chef');
  // 主廚帽：假人頭上的帽子，縮放後坐在店員頭上
  const hat = s.geos.filter(g => g.mat === 'cloth' && g.lo[1] > 1.7), sizes = {};
  for (const [src, key, tris] of [['staff', 'chef', 1500], ['staff_lod', 'chef_lod', 260]]) {
    const d = await io.read(`${ICE}/${src}.glb`), r = d.getRoot(); d.setLogger(new Logger(Logger.Verbosity.ERROR)); r.listExtensionsUsed().filter(e => /meshopt|quantization/i.test(e.extensionName)).forEach(e => e.dispose()); await d.transform(F.dequantize());
    const head = r.listNodes().find(n => n.getName() === 'head'), hw = new T.Matrix4().fromArray(head.getWorldMatrix()), node = r.listNodes().find(n => n.getMesh()), skin = node.getSkin(), ib = skin.getInverseBindMatrices(), J = skin.listJoints(), hi = J.indexOf(head), M = hw.clone().multiply(new T.Matrix4().fromArray(ib.getElement(hi, []))), v = new T.Vector3();
    // 量頭和舊帽子，刪掉舊帽子（材質 tint、跟著 head 骨頭）
    const old = new T.Box3(), skull = new T.Box3(); for (const p of node.getMesh().listPrimitives()) { const P = p.getAttribute('POSITION'), j = p.getAttribute('JOINTS_0'), w = p.getAttribute('WEIGHTS_0'), on = i => { const a = j.getElement(i, []), b = w.getElement(i, []); return a.some((x, k) => x === hi && b[k] > .5); }, n = p.getMaterial().getName(), I = p.getIndices().getArray();
      for (let i = 0; i < P.getCount(); i++) if (on(i)) { v.fromArray(P.getElement(i, [])).applyMatrix4(M); if (n === 'tint') old.expandByPoint(v); else skull.expandByPoint(v); }
      if (n === 'tint') { const o = []; for (let i = 0; i < I.length; i += 3) if (!(on(I[i]) && on(I[i + 1]) && on(I[i + 2]))) o.push(I[i], I[i + 1], I[i + 2]); p.setIndices(d.createAccessor().setType('SCALAR').setArray(new Uint32Array(o)).setBuffer(r.listBuffers()[0])); F.compactPrimitive(p); } 
      // 圍裙和舊帽子正面的冰淇淋徽章：很小的獨立零件，拿掉
      const X = p.getIndices().getArray(), u = Int32Array.from({length: P.getCount()}, (_, i) => i), root = x => { while (u[x] !== x) x = u[x] = u[u[x]]; return x; }, at = new Map(), bb = {}; for (let i = 0; i < u.length; i++) { const k = P.getElement(i, []).map(q => q.toFixed(4)).join(); at.has(k) ? u[root(i)] = root(at.get(k)) : at.set(k, i); } for (let i = 0; i < X.length; i += 3) { u[root(X[i])] = root(X[i + 1]); u[root(X[i + 2])] = root(X[i + 1]); }
      for (const i of X) { const b = bb[root(i)] ??= new T.Box3(); const q = w.getElement(i, []), b1 = j.getElement(i, [])[q.indexOf(Math.max(...q))]; b.expandByPoint(v.fromArray(P.getElement(i, [])).applyMatrix4(new T.Matrix4().fromArray(J[b1].getWorldMatrix()).multiply(new T.Matrix4().fromArray(ib.getElement(b1, []))))); } const badge = b => b.min.z > .135 && b.min.y > .75 && b.max.y < .87 && b.min.x > -.035 && b.max.x < .035 || b.min.z > .17 && b.min.y > 1.33 && b.max.y < 1.45 && b.min.x > -.05 && b.max.x < .05, // 後半是帽子正面那顆； 用蒙皮後的世界座標判斷
        K = []; for (let i = 0; i < X.length; i += 3) if (!badge(bb[root(X[i])])) K.push(X[i], X[i + 1], X[i + 2]);
      if (K.length < X.length) { console.log('  拿掉徽章', n, (X.length - K.length) / 3, '面'); p.setIndices(d.createAccessor().setType('SCALAR').setArray(new Uint32Array(K)).setBuffer(r.listBuffers()[0])); F.compactPrimitive(p); }
      if (n === 'tint') { // 徽章烘在圍裙上的黑影也抹掉（只改胸前朝外的點）
        const P2 = p.getAttribute('POSITION'), J2 = p.getAttribute('JOINTS_0'), W2 = p.getAttribute('WEIGHTS_0'), N2 = p.getAttribute('NORMAL'), C2 = p.getAttribute('COLOR_0'); let c = 0, top = 0; for (let i = 0; i < C2.getCount(); i++) top = Math.max(top, C2.getElement(i, [])[0]);
        for (let i = 0; i < P2.getCount(); i++) { const q = W2.getElement(i, []), b1 = J2.getElement(i, [])[q.indexOf(Math.max(...q))]; v.fromArray(P2.getElement(i, [])).applyMatrix4(new T.Matrix4().fromArray(J[b1].getWorldMatrix()).multiply(new T.Matrix4().fromArray(ib.getElement(b1, [])))); if (v.z < .12 || v.y < .73 || v.y > .9 || Math.abs(v.x) > .06 || N2.getElement(i, [])[2] < .5) continue; const e = C2.getElement(i, []); e[0] = e[1] = e[2] = top; C2.setElement(i, e); c++; } console.log('  抹掉徽章影子', c, '點'); } }
    const f = v => v.toArray().map(x => +x.toFixed(3)).join(','); console.log('  舊帽', f(old.min), f(old.max), '頭', f(skull.min), f(skull.max));
    const b = box(hat), c = old.getCenter(new T.Vector3()), k = (old.max.x - old.min.x) / .24 * Number(process.env.HAT || 1), base = old.min.y; // 帽圈寬約 .24
    let L = move(hat, new T.Matrix4().makeTranslation(-(b.lo[0] + b.hi[0]) / 2, -b.lo[1], -(b.lo[2] + b.hi[2]) / 2)); L = move(L, xf({t: [c.x, base, c.z], s: k})); L = move(L, hw.clone().invert()); L = simplify(merge(L), tris);
    const g = L[0], acc = (t, a) => d.createAccessor().setType(t).setArray(a).setBuffer(r.listBuffers()[0]), mat = d.createMaterial('hat').setRoughnessFactor(.9).setMetallicFactor(0);
    head.addChild(d.createNode('hat').setMesh(d.createMesh('hat').addPrimitive(d.createPrimitive().setMaterial(mat).setIndices(acc('SCALAR', g.idx)).setAttribute('POSITION', acc('VEC3', g.pos)).setAttribute('NORMAL', acc('VEC3', g.nor)).setAttribute('COLOR_0', acc('VEC3', g.col)))));
    await pack(d, 512); const bytes = await save(key, d), t = r.listMeshes().flatMap(m => m.listPrimitives()).reduce((a, p) => a + p.getIndices().getCount() / 3, 0); sizes[key] = [bytes, t, b, k, base]; console.log(key.padEnd(18), (bytes / 1024 | 0) + 'KB', t + '面');
  }
  const S = out.staff, h = sizes.chef; out.chef = {...S, file: 'chef.glb', lod: 'chef_lod.glb', label: '廚師（隊友）', source: [S.source, 'armor/armor_chef'], from: 'staff.glb＋主廚帽', tris: h[1], bytes: h[0], lodTris: sizes.chef_lod[1], lodBytes: sizes.chef_lod[0], size: [S.size[0], +(h[4] + (h[2].hi[1] - h[2].lo[1]) * h[3]).toFixed(3), S.size[2]], nodes: [...S.nodes, 'hat'], note: '店員換上主廚帽，圍裙和帽子的冰淇淋徽章都已拿掉。圍裙是材質 tint（白底），設 color 換玩家顏色；帽子是掛在 head 骨頭下的節點 hat（材質 hat），可隱藏或換色。表情圖共用 staff 的。骨架、hand_L／hand_R 和 staff 相同。'};
  return out;
}
