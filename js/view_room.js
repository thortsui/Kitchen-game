// 廚房和用餐區：地板、牆、窗、燈、家具、煙罩、裝飾；工地依進度變完整；防塵布幕；完工動畫。
// 全部照 layout.js 的 furnitureAt()、AREAS 擺，同材質一次畫完，只有內容改變時才重排。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ROOM, AREAS, furnitureAt } from './layout.js';
import { ZONES, DISHES } from './config.js';
import { models, mats, own, ownMat } from './assets.js';
import { Pool, drawModel, mx } from './view_items.js';
import { V, ease, back, clamp, rr } from './view_kit.js';
import { COL } from './fx.js';

const H = Math.PI / 2, WALL = .11;
let ready = false;
function prep() {
  if (ready) return; ready = true; ownMat('plain', new THREE.MeshStandardMaterial({ roughness: .85 })); ownMat('steel', new THREE.MeshStandardMaterial({ roughness: .35, metalness: .6 }));
  const rb = (w, h, d, r = .02) => new RoundedBoxGeometry(w, h, d, 2, r), at = (g, x, y, z) => (g.translate(x, y, z), g);
  /* 地磚：反光收小，免得一塊一塊白斑 */ { const p = models.floor_tile.parts.find(p => p.mat.startsWith('gloss')); if (p) { const m = mats[p.mat].clone(); m.roughness = .62; m.normalScale.set(.35, .35); m.envMapIntensity = .5; ownMat('tile', m); p.mat = 'tile'; } { const p = models.bar.parts.find(p => p.mat.startsWith('gloss')); if (p) { const m = mats[p.mat].clone(); m.roughness = .6; m.normalMap = null; m.envMapIntensity = .6; ownMat('barmetal', m); p.mat = 'barmetal'; } } for (const k in mats) if (/^(gloss|metal)/.test(k) && mats[k].normalMap) mats[k].normalScale.multiplyScalar(.45); }
  /* 布幕：拿掉太細的織紋，免得遠看閃出網點 */ for (const p of models.dust_curtain.parts) if (mats[p.mat].normalMap && !/^wood/.test(p.mat)) { const m = mats[p.mat].clone(); m.normalMap = null; m.map = null; ownMat('drape', m); p.mat = 'drape'; }
  { const g = new THREE.PlaneGeometry(15.6, 9.6); g.rotateX(H); own('ceiling', [[g, 'plain', 0xf3ead8]]); }
  /* 牆板接縫後面的襯條：不然會漏出背景的亮線 */ own('seam_tile', [[at(rb(.06, 2.98, .02, .004), 0, 1.5, .07), 'plain', 0xb9b3a4]]); own('seam_brick', [[at(rb(.06, 2.98, .02, .004), 0, 1.5, .07), 'plain', 0x5a4436]]);
  own('post', [[at(rb(.24, 3, .24, .03), 0, 1.5, 0), 'plain', 0xb98247]]); own('beam', [[rb(15.2, .16, .2), 'plain', 0xc99a5e]]); own('pillar', [[at(rb(.3, 3, .67), 0, 1.5, 0), 'plain', 0xf1ead9], [at(rb(.34, .14, .7), 0, .07, 0), 'plain', 0x3f7f6b], [at(rb(.34, .1, .7), 0, 1.22, 0), 'plain', 0x3f7f6b]]);
  own('duct', [[at(rb(.36, .56, .3), 0, .28, 0), 'steel', 0xc9ced2], [at(rb(.42, .05, .36), 0, .05, 0), 'steel', 0xb58a3c]]); own('hook', [[at(rb(.26, .34, .03), 0, 0, 0), 'plain', 0xd9483b], [at(rb(.05, .03, .1), 0, .1, .05), 'steel', 0xd0d4d8]]);
  { const g = new THREE.CylinderGeometry(.13, .13, .014, 32); g.rotateX(H); own('plaque', [[g, 'plain', 0xfff7e6]]); const k = new THREE.TorusGeometry(.13, .009, 8, 36); own('plaque_rim', [[k, 'plain', 0xe0a63c]]); }
}
/** 告示牌：黃底黑字，程式畫 */
function banner(lines, w, h) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * h / w); const g = c.getContext('2d'), W = c.width, Hh = c.height, b = 74; g.fillStyle = '#ffd23f'; g.fillRect(0, 0, W, Hh); g.save(); g.beginPath(); g.rect(0, 0, W, b); g.rect(0, Hh - b, W, b); g.clip(); g.fillStyle = '#23252b'; for (let x = -Hh; x < W + Hh; x += 120) for (const y of [0, Hh - b]) { g.beginPath(); g.moveTo(x, y + b); g.lineTo(x + 60, y + b); g.lineTo(x + 60 + b, y); g.lineTo(x + b, y); g.fill(); } g.restore();
  g.fillStyle = '#23252b'; g.textAlign = 'center'; g.textBaseline = 'middle'; const n = lines.length, S = (Hh - 2 * b) / n; lines.forEach((t, i) => { g.font = `900 ${S * (i ? .6 : .74)}px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif`; g.fillText(t, W / 2, b + S * (i + .5), W * .9); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, .035, 2, .012), [1, 1, 1, 1, 0, 1].map(k => k ? new THREE.MeshStandardMaterial({ color: 0x2b2d33, roughness: .7 }) : new THREE.MeshStandardMaterial({ map: t, roughness: .7 }))); m.castShadow = false; return m;
}
/** 黑板菜單：這間店自己的料理 */
function menu() { const c = document.createElement('canvas'); c.width = 896; c.height = 760; const g = c.getContext('2d'), F = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif'; g.fillStyle = '#27423a'; g.fillRect(0, 0, 896, 760); g.fillStyle = '#ffd98a'; g.font = '900 78px ' + F; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('今日菜單', 448, 74); g.fillStyle = '#fff3da'; g.fillRect(150, 128, 596, 5); g.font = '700 44px ' + F; DISHES.forEach((d, i) => { const x = i % 2 ? 470 : 44, y = 196 + (i >> 1) * 112; g.textAlign = 'left'; g.fillStyle = '#fff3da'; g.fillText(d.name, x, y, 262); g.textAlign = 'right'; g.fillStyle = '#ffd98a'; g.fillText('$' + d.price, x + 386, y); }); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.19), new THREE.MeshStandardMaterial({ map: t, roughness: .95 })); }
/** 工地裡每一座檯面、爐台的位置 [種類, x, z, yaw]；依 furnitureAt 推算，加第三區不用改 */
const siteOf = zone => { const n = ZONES.findIndex(z => z.id === zone), A = AREAS[zone], old = new Set(furnitureAt(n)); return furnitureAt(n + 1).filter(f => !old.has(f) && (zone !== 'grill' || f.z < -3)).map((f, i) => ({ ...f, i })).filter(f => !(zone === 'grill' && f.x > 6.3)); };

export class Room {
  constructor(scene, fx) {
    prep(); this.scene = scene; this.fx = fx; const shell = ['floor_tile', 'floor_wood', 'site_floor', 'wall_tile', 'wall_tile_window', 'wall_tile_peg', 'wall_brick', 'wall_brick_window', 'wall_brick_menu', 'wall_brick_door', 'ceiling', 'beam', 'post', 'seam_tile', 'seam_brick', 'lamp', 'hood', 'duct', 'hook', 'deco_shelf', 'deco_cupboard', 'pillar'], furn = ['counter', 'stove', 'sink', 'fridge', 'tool_rack', 'trash', 'rack_plate', 'island_mid', 'island_end', 'bar', 'stool', 'counter_frame', 'counter_half', 'stove_frame', 'stove_half', 'dust_curtain', 'dust_cover', 'cone', 'brick_pile'];
    this.splitDoor(); this.cleanText(); this.cleanSides(); this.shell = new Pool(scene, [...shell, 'door_leaf'], { cast: false, name: 'shell', max: 90 }); this.furn = new Pool(scene, furn, { name: 'furn', max: 90 }); this.key = ''; this.anim = null; this.door = 0; this.doorWant = 0;
    this.sign = {}; for (const z of ZONES) { const A = AREAS[z.id], m = this.sign[z.id] = banner(['施工中', z.name], 1.5, .74); if (z.id === 'grill') m.position.set(5.3, 2.02, -ROOM.z + .05); else { m.position.set(ROOM.x - .05, 2.0, .35); m.rotation.y = -H; } m.visible = false; scene.add(m); }
    { const m = menu(); m.position.set(-7.5 + 15 / 8 * 3.5, 1.86, ROOM.z + WALL - .134); m.rotation.y = Math.PI; scene.add(m); }
    this.cover = banner(['下一區準備中', '還不能進去'], 1.5, .74); this.cover.position.set(3.2, 1.55, .42); this.cover.rotation.y = -H; scene.add(this.cover);
  }
  /** 牆的模型借自魚料理店：拿掉窗上和黑板上的字，黑板換成這間店的菜單 */
  /** 牆板左右兩側的面看不到，留著會在接縫露出一排亮點，所以拿掉 */
  cleanSides() { for (const k of ['wall_tile', 'wall_tile_window', 'wall_tile_peg', 'wall_brick', 'wall_brick_window', 'wall_brick_menu', 'wall_brick_door']) for (const p of models[k]?.parts || []) { const P = p.geo.attributes.position, I = p.geo.index.array, l = []; for (let i = 0; i < I.length; i += 3) { const x = [0, 1, 2].map(j => P.getX(I[i + j])); if (!(Math.min(...x) > .985 && Math.max(...x) - Math.min(...x) < .004 || Math.max(...x) < -.985 && Math.max(...x) - Math.min(...x) < .004)) l.push(I[i], I[i + 1], I[i + 2]); } if (l.length < I.length) p.geo.setIndex(l); } }
  cleanText() { const cut = (k, f) => { for (const p of models[k]?.parts || []) { const n = p.mat.split('|')[0], P = p.geo.attributes.position, I = p.geo.index.array, l = []; if (n !== 'paint' && n !== 'gloss') continue; for (let i = 0; i < I.length; i += 3) if (![0, 1, 2].every(j => f(P.getX(I[i + j]), P.getY(I[i + j]), P.getZ(I[i + j])))) l.push(I[i], I[i + 1], I[i + 2]); if (l.length < I.length) p.geo.setIndex(l); } }; cut('wall_brick_window', (x, y, z) => Math.abs(x) < .72 && y > 2.05 && y < 2.32 && z > -.05 && z < -.015); cut('wall_brick_menu', (x, y, z) => Math.abs(x) < .69 && y > 1.27 && y < 2.48 && z > .0045 && z < .03); }
  /** 入口門板獨立出來，客人進出時才會打開 */
  splitDoor() {
    const D = models.wall_brick_door; if (!D || models.door_leaf) return; const leaf = [], x0 = -.47, x1 = .47, y0 = .06, y1 = 2.12; this.hinge = x0;
    for (const p of D.parts) { const g = p.geo, P = g.attributes.position, I = g.index.array, a = [], b = [], n = p.mat.split('|')[0]; if (n === 'brick') continue; for (let i = 0; i < I.length; i += 3) { let inside = true; for (let k = 0; k < 3; k++) { const v = I[i + k], x = P.getX(v), y = P.getY(v), z = P.getZ(v); if (x < x0 || x > x1 || y < y0 || y > y1 || (n === 'paint' && z < -.09)) { inside = false; break; } } (inside ? b : a).push(I[i], I[i + 1], I[i + 2]); } if (!b.length) continue; const q = g.clone(); q.setIndex(b); leaf.push([q, p.mat]); if (a.length) g.setIndex(a); else p.gone = true; }
    D.parts = D.parts.filter(p => !p.gone); own('door_leaf', leaf);
  }
  /** 每格呼叫；stage 階段、step 工地進度 0～3 */
  update(dt, stage, step) {
    if (this.anim && (this.anim.t += dt) > 2.4) { this.anim = null; this.key = ''; } const d0 = this.door; this.door += clamp(this.doorWant - this.door, -dt * 3, dt * 3); const k = `${stage}|${step}`; if (k === this.key && !this.anim && d0 === this.door) return; this.key = k; this.draw(stage, step);
  }
  /** 一區完工：布幕拉下、煙塵散開、新家具一座座長出來 */
  built(stage) { this.anim = { stage, t: 0 }; const A = AREAS[ZONES[stage - 1].id], n = AREAS[ZONES[stage]?.id], fx = this.fx; for (const [B, m] of [[A, 26], ...(n ? [[n, 14]] : [])]) for (let i = 0; i < m; i++) setTimeout(() => fx.dust(V(rr(B.x0, B.x1), rr(.1, .8), rr(B.z0, B.z1)), 2, .35, 1.7), rr(0, 1100)); }
  draw(stage, step) {
    const S = this.shell, F = this.furn; S.begin(); F.begin(); const wall = (k, x, z, yaw, w) => { const m = mx(x, 0, z, yaw, [w / 2, 1, 1]); drawModel(k, m, S.emit); if (k !== 'wall_brick_menu') for (const e of [-1, 1]) drawModel(k.startsWith('wall_brick') ? 'seam_brick' : 'seam_tile', m.clone().multiply(mx(e, 0, 0)), S.emit); }, an = this.anim, busy = ZONES[stage]?.id, prev = an && an.stage === stage ? ZONES[stage - 1].id : null, t = an ? an.t : 9;
    /* 地板：廚房黑白磚、工地泥土、用餐區木板 */
    for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) { const x = -7 + i * 2, z = -4.4 + j * 2, dirt = (busy === 'grill' && i >= 6 && j < 2) || (busy === 'stew' && i >= 6 && j >= 2); drawModel(dirt ? 'site_floor' : 'floor_tile', mx(x, -.09, z), S.emit); } for (let i = 0; i < 8; i++) drawModel('floor_wood', mx(-7 + i * 2, -.0905, 3.6), S.emit);
    /* 牆 */
    const B = 15 / 8, zB = -ROOM.z - WALL, xW = ROOM.x + WALL; ['wall_tile', 'wall_tile', 'wall_tile', 'wall_tile', 'wall_tile_window', 'wall_tile_peg', 'wall_tile', 'wall_tile_window'].forEach((k, i) => wall(k, -7.5 + B * (i + .5), zB, 0, B + .01)); const L = 7.45 / 4; ['wall_tile', 'wall_tile', 'wall_tile_window', 'wall_tile'].forEach((k, i) => { wall(k, -xW, -4.5 + L * (i + .5), H, L + .01); wall(i === 1 ? 'wall_tile_window' : 'wall_tile', xW, -4.5 + L * (i + .5), -H, L + .01); });
    wall('wall_brick', -xW, 3.725, H, 1.56); wall('wall_brick_door', xW, 3.95, -H, 2); ['wall_brick', 'wall_brick_window', 'wall_brick', 'wall_brick_menu', 'wall_brick_window', 'wall_brick', 'wall_brick_window', 'wall_brick'].forEach((k, i) => wall(k, -7.5 + B * (i + .5), -zB - (k === 'wall_brick_menu' ? .12 : 0), Math.PI, B + .01));
    if (models.door_leaf) { const a = ease(this.door) * 1.5, m = mx(xW, 0, 3.95, -H).multiply(mx(this.hinge, 0, 0, a)).multiply(mx(-this.hinge, 0, 0)); drawModel('door_leaf', m, S.emit); }
    for (const x of [-7.5, 7.5]) for (const z of [-4.5, 2.95, 4.5]) drawModel('post', mx(x, 0, z), S.emit);
    drawModel('ceiling', mx(0, ROOM.h, 0), S.emit); for (const z of [-2.6, .9]) drawModel('beam', mx(0, ROOM.h - .07, z), S.emit);
    /* 煙罩、層板、吊櫃、燈 */
    const hood = (x, z, yaw, k = 1) => { if (k <= 0) return; const s = Math.sin(yaw), c = Math.cos(yaw); drawModel('hood', mx(x - s * .07, 1.72, z - c * .07, yaw, k), S.emit); drawModel('duct', mx(x - s * .15, 2.5, z - c * .15, yaw, k), S.emit); }; hood(-2, -4.17, 0); hood(-1, -4.17, 0);
    drawModel('deco_cupboard', mx(0, 1.6, -4.28), S.emit); for (const z of [-1.72, .2]) drawModel('deco_shelf', mx(-7.33, z < 0 ? 1.62 : 1.62, z < 0 ? -2.0 : -.6, H), S.emit); drawModel('hook', mx(-3, 1.86, -4.475), S.emit); for (const [x, z] of [[-2.8, -.8], [-.8, -.8], [-5.6, -2.2], [-5.5, 2.65], [-1.8, 2.65], [1.9, 2.65], [5.5, 2.65], ...(stage > 0 && t > .8 ? [[5.4, -2.6]] : []), ...(stage > 1 && t > .8 ? [[4.9, .8]] : [])]) drawModel('lamp', mx(x, ROOM.h, z), S.emit); drawModel('pillar', mx(3.15, 0, -4.17), S.emit);
    /* 家具：新完工的一座座彈出來 */
    const fresh = new Set(prev ? furnitureAt(stage - 1) : []); let n = 0; for (const f of furnitureAt(stage)) { if (f.model.startsWith('crate_')) continue; let k = 1; if (prev && !fresh.has(f)) k = back((t - .5 - n++ * .11) / .4); if (k > 0) drawModel(f.model, mx(f.x, f.y, f.z, f.yaw, k), F.emit); } drawModel('bar', mx(7, 0, 2.675, 0, [.5, 1, 1]), F.emit); 
    if (stage >= 1) { const k = prev === 'grill' ? back((t - 1) / .4) : 1; hood(4.8, -4.17, 0, k); } if (stage >= 2) hood(7.17, .85, -H, prev === 'stew' ? back((t - 1) / .4) : 1);
    /* 正在蓋的這一區、剛蓋好正在收掉的那一區 */
    if (prev && t < .7) this.site(prev, 3, 1 - ease(t / .6)); if (busy) this.site(busy, step, prev ? back((t - .7) / .5) : 1); for (const z of ZONES) this.sign[z.id].visible = z.id === busy && t > .7;
    /* 還不能進去的下一區：防塵布幕 */
    const cover = stage === 0 ? 1 : an && an.stage === 1 ? 1 - ease(t / .8) : 0; this.cover.visible = cover === 1; if (cover > .02) { const A = AREAS.stew, z0 = -1.35, d = (A.z1 - z0) / 2, w = (A.x1 - A.x0) / 2; for (let i = 0; i < 2; i++) { drawModel('dust_curtain', mx(A.x0 + .05, 0, z0 + d * (i + .5), -H, [d / 2, cover, 1]), F.emit); drawModel('dust_curtain', mx(A.x0 + w * (i + .5), 0, z0 + .05, Math.PI, [w / 2, cover, 1]), F.emit); } }
    S.end(); F.end();
  }
  site(zone, step, k) {
    if (k <= 0) return; const F = this.furn, l = siteOf(zone); l.forEach((f, i) => { const stove = f.model === 'stove', lv = step >= 3 ? (i === 0 ? 3 : 2) : step >= 2 ? 2 : step === 1 ? (i === 0 ? 2 : 1) : 1, m = lv === 3 ? f.model : (stove ? 'stove_' : 'counter_') + (lv === 2 ? 'half' : 'frame'), y = m === 'counter_frame' ? -.02 : 0; drawModel(m, mx(f.x, y, f.z, f.yaw, [1, k, 1]), F.emit); if (lv === 1 && !stove) drawModel('brick_pile', mx(f.x, .07, f.z, f.yaw + .1, .5 * k), F.emit); });
    if (zone === 'grill') { drawModel('cone', mx(7.31, 0, -4.27, .3, .9 * k), F.emit); drawModel('cone', mx(6.42, 0, -4.27, 1, .8 * k), F.emit); } else drawModel('cone', mx(7.3, .92, -.38, .3, .55 * k), F.emit);
  }
}
