// 畫面總管：把 session 的狀態畫出來。只讀狀態和事件，不改狀態。
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { KINDS, HEAT, FIRE, MOVE, TORCH, GUEST } from './config.js';
import { layoutOf, layoutAt, stageOf, guestAt, fenceSpot, SEATS, CELLS, FURNITURE, walk } from './layout.js';
import { flyAt, isOpen, needOf, partsOf, isPan } from './rules.js';
import { models, mats, own } from './assets.js';
import { Pool, Outline, drawItem, drawModel, prepItems, setItemClock, juiceOf, paintColor, foodModel, mx, tall, soupColor, ITEM_MODELS } from './view_items.js';
import { Room } from './view_room.js';
import { GuestView, Person, TEAM, dyeable } from './view_people.js';
import { Actor, tapOf } from './view_actor.js';
import { Hands, FREE, mirror } from './hands.js';
import { gripOf, BEATS, HIT } from './view_moves.js';
import { FX, COL } from './fx.js';
import { V, clamp, damp, ease, back, rr, yawQ, fwd, rgt, UP, X1, Z1, lin } from './view_kit.js';

const Q = THREE.Quaternion, M4 = THREE.Matrix4, H = Math.PI / 2, WHITE = new THREE.Color(1, 1, 1), DARK = new THREE.Color(.02, .02, .03), SUN = V(-3.4, 8, -2.6);
/** 3D 畫面的像素總量：4K 螢幕配內建顯示晶片時，照螢幕畫滿會跑不動。文字和按鈕是網頁元件，不受影響 */
const PIX = { max: 2.8e6, strong: 8.3e6, low: 1.3e6 }, STRONG = /NVIDIA|GeForce|Radeon (RX|Pro)|Arc\(TM\)|Apple/i;
const raw = k => juiceOf({ kind: k });
/** 放在格子上時額外轉的角度：鍋柄朝外、刀柄朝右前 */
const REST = (it, c) => { if (c.type === 'stove' && it.kind === 'pan') return Math.sin(c.yaw) * 0 + (/[13]$|g2|t2/.test(c.id) ? -1.92 : -1.22); return { knife: .25, hammer: .2, chainsaw: c.site ? .1 : 0, drill: 0, extinguisher: H }[it.kind] || 0; };

export class View {
  constructor(canvas, S) {
    this.S = S; this.canvas = canvas; const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' }); r.debug.checkShaderErrors = false; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.12; r.info.autoReset = false;
    const s = this.scene = new THREE.Scene(); s.background = new THREE.Color(0xbfe0ee); this.cam = new THREE.PerspectiveCamera(62, 1, .04, 40); this.cam.rotation.order = 'YXZ'; { const g = r.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'); this.budget = x && STRONG.test(g.getParameter(x.UNMASKED_RENDERER_WEBGL)) ? PIX.strong : PIX.max; } this.fine = 1; this.warm = []; this.keep = []; this.met = new Set(); this.t = 0; this.last = new Map(); this.from = new Map(); this.mates = new Map(); this.guests = new Map(); this.ghosts = []; this.pours = []; this.kick = V(); this.push = V(); this.stats = {}; this.size(); addEventListener('resize', () => this.size());
  }
  /** 模型下載好之後才呼叫 */
  async init() {
    const { scene: s, r } = this, pm = new THREE.PMREMGenerator(r); s.environment = pm.fromScene(new RoomEnvironment(), .04).texture; s.environmentIntensity = .5; pm.dispose(); prepItems(); { const g = new THREE.TorusGeometry(.13, .008, 8, 40); g.rotateX(H); own('mark', [[g, 'flat', 0xffffff]]); }
    const hemi = this.hemi = new THREE.HemisphereLight(0xffffff, 0xe2d3bf, 1.05), sun = this.sun = new THREE.DirectionalLight(0xfff0dc, 1.7); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 16 }); sun.shadow.bias = -.0008; sun.shadow.normalBias = .02; sun.shadow.intensity = .72; for (const l of [hemi, sun]) l.layers.enable(1); s.add(hemi, sun, sun.target);
    this.fx = new FX(s); this.room = new Room(s, this.fx); this.live = new Pool(s, ITEM_MODELS, { live: true, name: 'live', max: 200 }); this.hold = new Pool(s, ITEM_MODELS.filter(k => !/^crate_|^plaque|cement_bag/.test(k)), { live: true, name: 'hold', max: 24, cast: false }); this.edge = new Outline(s); this.white = new THREE.Color(0xffffff);
    this.hands = new Hands(s, models.bowl.parts[0] && mats[models.bowl.parts[0].mat].normalMap); this.me = new Actor(); this.free = { R: null, L: null }; await this.prepare(); this.ready = true;
  }
  /* 顯示卡第一次畫到某種材質才編譯程式、上傳貼圖，那一格會停 0.1～0.5 秒。所以載入時先把所有東西畫在一個小角落，進場後就不會頓 */
  async prepare() {
    const { scene: s, r, cam: c, fx } = this, P = V(0, 1.5, -1), M = mx(0, 1.5, -1, 0, .001); c.position.set(0, 1.5, 0); c.rotation.set(0, 0, 0); c.updateMatrixWorld(true); this.light({}, false); this.room.update(0, stageOf(this.S.saves.load().cash), 3);
    for (const p of [this.room.shell, this.room.furn, this.live, this.hold]) for (const [k, S] of p.sets) { if (!S.n) p.draw(S.ids.keys().next().value, k, M, null); S.B.visible = true; } this.edge.begin(); this.edge.add(models.blob.parts[0].geo, M);
    for (const b of fx.parts) b.add({ p: P.clone(), v: V(), r: .001, g: 0, c: WHITE }); fx.soft.add(0, 1.5, -1, .001, WHITE, WHITE, 1); fx.update(0, c);
    const chef = new Person(s, 'chef', TEAM[0]), tag = new THREE.Mesh(new THREE.PlaneGeometry(.001, .001), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(document.createElement('canvas')), transparent: true, toneMapped: false })); tag.position.copy(P); s.add(tag); this.keep.push(chef, tag); // 留著不釋放，程式才不會跟著最後一個客人被刪掉
    /* 客人還沒下載，先照他們的材質組合（有沒有底圖、頂點顏色是三個還是四個數字）做替身，把程式編譯好 */
    const old = chef.near.find(o => o.isSkinnedMesh && o.material.normalMap), n = old.geometry.attributes.position.count; for (const size of [3, 4]) for (const map of [old.material.map, null]) { const g = old.geometry.clone(), m = old.material.clone(); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * size).fill(1), size)); m.map = map; const o = new THREE.SkinnedMesh(g, dyeable(m)); o.bind(old.skeleton, old.bindMatrix); o.frustumCulled = false; o.receiveShadow = true; chef.body.add(o); }
    const hid = []; s.traverse(o => { if (o.isMesh && (!o.visible || o.frustumCulled)) { hid.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; } }); await this.compile(s); r.shadowMap.needsUpdate = true; r.setViewport(0, 0, 4, 4); r.render(s, c); r.shadowMap.needsUpdate = true; r.render(s, c);
    for (const [o, v, f] of hid) { o.visible = v; o.frustumCulled = f; } s.remove(chef.g, tag); fx.clear(); fx.update(0, c); this.live.begin(); this.live.end(); this.hold.begin(); this.hold.end(); this.edge.begin(); this.edge.end(); this.room.key = ''; this.size();
  }
  /** 一次送出全部要編譯的程式，讓顯示卡驅動同時處理；太久就不等了，照樣能玩 */
  compile(o) { return Promise.race([this.r.compileAsync(o, this.cam, this.scene), new Promise(k => setTimeout(k, 6000))]).catch(() => { }); }
  /** 客人的模型是開始之後才在背景下載：下載好就分幾格上傳貼圖、畫一次，不要等他走進門才做 */
  guest(key) {
    let p; const L = 5, warm = { push: f => this.warm.push(() => { try { f(); } catch (e) { console.warn('客人預先準備失敗 ' + key, e); this.met.add(key); } }) }; warm.push(() => { p = new Person(this.scene, key); p.g.visible = false; this.keep.push(p); this.compile(p.g).then(() => { for (const t of new Set(p.own.flatMap(m => [m.map, m.normalMap]))) if (t) warm.push(() => this.r.initTexture(t)); warm.push(() => {
      const { r, scene: s, cam: c } = this, bg = s.background, on = []; p.g.visible = true; p.g.traverse(o => { if (o.isMesh) { on.push([o, o.visible]); o.visible = true; o.layers.set(L); } }); for (const l of [this.hemi, this.sun]) l.layers.enable(L); c.layers.set(L); s.background = null; r.shadowMap.needsUpdate = true; r.setViewport(0, 0, 4, 4); r.render(s, c); r.shadowMap.needsUpdate = true; s.background = bg; c.layers.set(0); r.setViewport(0, 0, this.w, this.h); for (const [o, v] of on) o.visible = v; this.scene.remove(p.g); this.met.add(key); }); }); });
  }
  /** 3D 畫面降一點解析度（k 是倍率）。已經到底就回傳 false */
  soften(k) { const was = this.ratio; this.fine = Math.max(this.low / this.top, this.fine * k); this.size(); return this.ratio < was - .001; }
  size() { const c = this.canvas, w = innerWidth, h = innerHeight; this.top = Math.min(2, devicePixelRatio || 1, Math.sqrt(this.budget / (w * h))); this.low = Math.min(this.top, clamp(Math.sqrt(PIX.low / (w * h)), .4, 1)); this.ratio = Math.max(this.low, this.top * this.fine); this.w = w; this.h = h; this.cam.aspect = w / h; this.fov = w < h ? 76 : 62; this.cam.fov = this.fov; this.cam.updateProjectionMatrix(); const r = this.r, d = r.getDrawingBufferSize(this.dim ||= new THREE.Vector2()); if (d.x !== Math.floor(w * this.ratio) || d.y !== Math.floor(h * this.ratio) || r.getPixelRatio() !== this.ratio) r.setDrawingBufferSize(w, h, this.ratio); else r.setViewport(0, 0, w, h); }

  /* ================= 位置 ================= */
  /** ref 指到的點：動作要碰到的地方（世界座標） */
  point(ref, how = '') {
    const st = this.S.state, [k, id] = ref.split(':'); if (k === 'cell') {
      const c = layoutOf(st).cells[id]; if (!c) return null; const q = st.cells[id], p = V(...c.pos), it = q?.item; if (c.type === 'sink') return how === 'wash' ? p.add(models.sink.nodes.water_out.clone().setY(.08)) : p.add(V(0, .12, 0)); if (c.type === 'trash') return p.add(V(0, .12, 0)); if (c.type === 'rack') { const n = q.stack.length; return this.rackAt(c, Math.max(0, how === 'put' ? n : n - 1)).p.add(V(0, .06, .02)); } if (c.type === 'source') return c.on === 'fridge' ? p.setZ(c.pos[2] + .4).add(V(0, .0, 0)) : p.add(V(0, .14, 0)); if (!it) return p; if (how === 'grab') { const h = KINDS[it.kind].type === 'vessel' ? .05 : tall(it) * .6; return p.add(V(0, h, 0)); }
      if (it.kind === 'board') { const f = it.items[0]; return p.add(V(0, .028 + (f && how !== 'add' ? tall(f) * (how === 'work' ? .8 : .7) : 0), 0)); } return p.add(V(0, { bowl: how === 'work' ? .075 : .085, pot: .19, pan: .05, plate: .03 }[it.kind] || tall(it) * .8, 0));
    }
    if (k === 'guest') { const s = SEATS[id]; return how === 'serve' ? V(s.x, 1.08, 2.85) : V(s.x, 1.28, 3.3); } if (k === 'player') { const m = this.mates.get(+id); return m ? (how === 'grab' && m.a.held ? m.a.held.p.clone() : V(m.x, 1.12, m.z).addScaledVector(fwd(this.me.yaw), -.12)) : null; } if (k === 'floor') { const l = st.loose[id]; return l ? V(l.x, l.item.kind === 'fence' ? .62 : .06, l.z) : null; } if (k === 'ground') { const f = fenceSpot(this.S.self); return V(f.x, 0, f.z); } return null;
  }
  rackAt(c, i) { if (c.kind === 'plate') { const n = models.rack_plate.nodes['plate_' + (Math.min(5, i) + 1)]; return { p: V(2.34 + n.x, .9 + n.y + .144, c.pos[2]), q: new Q().setFromAxisAngle(Z1, H - .12) }; } return { p: V(c.pos[0], .9 + i * .034, c.pos[2]), q: new Q() }; }
  /** 物品換地方時，從原本的位置滑過去。回傳要畫的矩陣 */
  settle(it, where, p, q, s = 1, dur = .16, arc = 0) {
    let o = this.last.get(it.id); if (!o) { o = { where, k: 1, p: p.clone(), q: q.clone(), s, f: null, born: this.t }; this.last.set(it.id, o); if (this.t > 1 && where[0] !== 'l') o.grow = 0; } else if (o.where !== where) { o.f = { p: o.p.clone(), q: o.q.clone(), s: o.s }; o.k = 0; o.dur = dur; o.arc = arc; o.where = where; } o.seen = this.t;
    if (o.k < 1) { o.k = Math.min(1, o.k + this.dt / o.dur); const e = ease(o.k); o.p.copy(o.f.p).lerp(p, e); o.p.y += Math.sin(o.k * Math.PI) * o.arc; o.q.copy(o.f.q).slerp(q, e); o.s = o.f.s + (s - o.f.s) * e; } else { o.p.copy(p); o.q.copy(q); o.s = s; } let g = 1; if (o.grow !== undefined) { o.grow = Math.min(1, o.grow + this.dt / .25); g = back(o.grow); if (o.grow >= 1) delete o.grow; } const k = o.s * g; return new M4().compose(o.p, o.q, V(k, k, k));
  }
  /** 小東西從一處飛到另一處（倒、裝、丟垃圾桶） */
  ghost(it, a, b, dur, arc = .1, end = 1, wait = 0) { this.ghosts.push({ it: { ...it }, a: a.clone(), b: b.clone(), dur, arc, end, t: -wait, q: new Q().random(), r: rr(-4, 4) }); }

  /* ================= 事件 → 特效 ================= */
  event(e) {
    if (!this.ready || !this.S.state) return; const { fx } = this, st = this.S.state, at = (r, h) => this.point(r, h) || V(0, 1, 0), mine = e.p === this.S.me, cellTop = id => { const p = V(...CELLS[id].pos); return p.add(V(0, .06, 0)); }, m = this.mates.get(e.p); if (m) m.event(e, this);
    switch (e.t) {
      case 'take': this.from.set(e.p, { p: at(e.ref), q: new Q(), s: 1 }); break;
      case 'work': for (const d of e.done) { const p = cellTop(d.cell), c = raw(d.kinds[0]); if (e.fx === 'ram' || e.fx === 'slap') { fx.splash(p, c, e.fx === 'ram' ? 20 : 15, e.fx === 'ram' ? 1.35 : 1.05); fx.ring(p, e.fx === 'ram' ? .3 : .2, WHITE, .6); } else if (e.cut === 'mashed') { fx.splash(p, c, 14, .9); fx.ring(p, .16, WHITE, .5); } else fx.crumbs(p, c, 9, .8); } if (e.fx === 'ram') { fx.shake = Math.max(fx.shake, mine ? 1 : .4); fx.dust(cellTop(e.ref.slice(5)), 9, .3, .9); } else if (mine && e.cut === 'mashed') fx.shake = Math.max(fx.shake, .35); break;
      case 'snap': { const c = CELLS[e.cell], p = V(...c.pos), q = yawQ(c.yaw), r = V(1, 0, 0).applyQuaternion(q); for (const s of [-1, 1]) this.ghosts.push({ half: s, p: p.clone(), v: r.clone().multiplyScalar(-s * 1.5).add(V(0, 2.4, 0)).add(V(Math.sin(c.yaw), 0, Math.cos(c.yaw)).multiplyScalar(.7)), q: q.clone(), w: V(rr(-3, 3), rr(-2, 2), s * 7), t: 0, dur: 1.15 }); fx.crumbs(p.add(V(0, .05, 0)), COL.wood, 18, 1.1); break; }
      case 'add': case 'land': if (e.into || e.verb === 'trash') { const p = cellTop(e.ref.slice(5)); if (e.into === 'pot') fx.splash(p.add(V(0, .06, 0)), lin('#e8dcae'), 7, .7); else if (e.into) fx.crumbs(p, raw(e.kind), 3, .4); } break;
      case 'dye': { const p = at(e.ref); fx.splash(p.add(V(0, .03, 0)), paintColor[e.color], 16, .8); break; }
      case 'splash': { const p = e.ref === 'player:' + this.S.me ? this.me.world(V(0, -.2, -.45)) : at(e.ref); const c = paintColor[e.color]; fx.splash(p, c, 34, 1.25, 0); for (let i = 0; i < 5; i++) fx.puff(p.clone().add(V(rr(-.15, .15), rr(-.15, .15), rr(-.1, .1))), { v: V(rr(-.4, .4), rr(0, .4), rr(-.4, .4)), s: .07, grow: .5, c, a: .75, life: .35 }); break; }
      case 'washed': { const p = at(e.ref, 'wash'); fx.sparks(p, 7, null, .5); for (let i = 0; i < 6; i++) fx.puff(p.clone().add(V(rr(-.1, .1), rr(-.02, .1), rr(-.08, .08))), { s: .02, grow: .06, c: WHITE, a: .8, life: .5, v: V(rr(-.1, .1), .3, rr(-.1, .1)) }); break; }
      case 'dump': case 'trash': if (e.from || e.kind) { const p = at(e.ref), l = e.kinds || [e.kind]; for (const k of l) fx.crumbs(p, raw(k), 5, .5); } break;
      case 'cooked': for (let i = 0; i < 5; i++) fx.puff(cellTop(e.cell).add(V(rr(-.08, .08), .05, rr(-.08, .08))), { v: V(rr(-.1, .1), .5, rr(-.1, .1)), s: .05, grow: .18, a: .6, life: .8 }); break;
      case 'burnt': for (let i = 0; i < 6; i++) fx.puff(cellTop(e.cell).add(V(rr(-.08, .08), .05, rr(-.08, .08))), { v: V(rr(-.15, .15), .6, rr(-.15, .15)), s: .06, grow: .25, c: COL.dark, d: COL.smoke, a: .65, life: 1 }); break;
      case 'fire': case 'spread': fx.sparks(cellTop(e.cell), 12, null, 1); fx.ring(cellTop(e.cell), .3, COL.fireI, .7); break;
      case 'out': for (let i = 0; i < 10; i++) fx.puff(cellTop(e.cell).add(V(rr(-.2, .2), rr(0, .2), rr(-.2, .2))), { v: V(rr(-.4, .4), rr(.2, .7), rr(-.4, .4)), s: .08, grow: .3, c: COL.powder, d: WHITE, a: .7, life: .8 }); break;
      case 'thud': fx.crumbs(V(e.x, e.y, e.z), COL.dust2, 4, .5, 0); break;
      case 'drop': fx.dust(V(e.x, .03, e.z), 4, .06, .45); break;
      case 'smash': { const p = V(e.x, e.y, e.z); fx.shards(p, e.kind === 'plate' ? 15 : 12); fx.ring(p.clone().setY(p.y + .05), .22, WHITE, .5); for (const k of e.kinds) fx.crumbs(p, raw(k), 7, .9, 0); break; }
      case 'spill': for (const k of e.kinds) fx.splash(V(e.x, e.y + .05, e.z), raw(k), 12, .9, 0); break;
      case 'gone': fx.puff(V(e.x, e.y + .1, e.z), { s: .08, grow: .3, c: COL.dust2, a: .5, life: .5 }); break;
      case 'knock': if (mine) { this.push.x += e.x * e.d; this.push.z += e.z * e.d; fx.shake = Math.max(fx.shake, .5); } else m?.jolt(); break;
      case 'startle': this.guests.get(e.seat)?.startle(); break;
      case 'shake': this.guests.get(e.seat)?.shake(); break;
      case 'serve': fx.sparks(at('guest:' + e.seat, 'serve').add(V(0, .1, 0)), 8, null, .6); break;
      case 'pay': { const p = at('guest:' + e.seat, 'serve').add(V(0, .3, 0)); for (let i = 0; i < 9; i++) fx.chunk.add({ p: p.clone(), v: V(rr(-.8, .8), rr(1.4, 2.6), rr(-1, 0)), r: .018, sy: .35, c: COL.spark, floor: 0, life: .9 }); break; }
      case 'built': this.room.built(e.stage); fx.shake = .8; this.last.clear(); break;
      case 'restock': case 'back': { const p = at(e.ref); if (p) for (let i = 0; i < 4; i++) fx.puff(p.clone().add(V(rr(-.08, .08), .04, rr(-.08, .08))), { s: .05, grow: .15, c: WHITE, a: .55, life: .4 }); break; }
    }
  }
  /** 倒的時候：料一樣一樣滑過去 */
  flow(items, from, to, n = 1) { items.forEach((i, k) => { this.ghost(i, from.clone().add(V(rr(-.02, .02), 0, rr(-.02, .02))), to.clone().add(V(rr(-.02, .02), .01, rr(-.02, .02))), .2, .05, .7, k * .05); }); }

  /** 倒出來的一道湯或漆 */
  stream(a, b, c) { this.pours.push({ a: a.clone().setY(Math.max(a.y, b.y + .12)), b: b.clone(), c, t: 0, dur: .3 }); }
  /* ================= 每一格 ================= */
  /** P：{x, z, yaw, pitch, bob, ref 準心指到的, look, charge, play} */
  frame(dt, P) {
    if (!this.ready) return; const S = this.S, st = S.state, { fx, live, hold, edge } = this, t0 = performance.now(); this.dt = dt; this.t += dt; setItemClock(this.t); const play = P.play && st && S.self, stage = st ? st.stage : stageOf(S.saves.load().cash), goal = S.info.goal; this.room.doorWant = 0; if (st) for (const g of Object.values(st.guests)) if ((g.state === 'in' && g.t < 1.1) || (g.state === 'out' && Math.hypot(guestAt(g).x - 7.1, guestAt(g).z - 4.05) < 1.6)) this.room.doorWant = 1; this.room.update(dt, stage, goal ? goal.step : 3);
    /* 鏡頭 */
    const c = this.cam; if (play) { const sh = fx.shake * fx.shake * .035; c.position.set(P.x + rr(-sh, sh), MOVE.eye + P.bob + rr(-sh, sh), P.z + rr(-sh, sh)); c.rotation.set(P.pitch, P.yaw, rr(-sh, sh) * .4); const f = this.fov + (P.dash ? 7 : 0); c.fov = damp(c.fov, f, 12, dt); } else { const a = this.t * .06; c.position.set(-1.6 + Math.sin(a) * 2.2, 1.95, 1.55); c.rotation.set(-.2, Math.sin(a * .8) * .35, 0); c.fov = this.fov; } c.updateProjectionMatrix(); c.updateMatrixWorld(true); this.eye = c.position;
    live.begin(); hold.begin(); edge.begin(); const eB = (g, k, m, col) => { live.draw(g, k, m, col); if (this.hot) edge.add(g, m); }; this.hot = false; const hotOk = P.look?.ok; edge.mat.color.set(hotOk ? 0xffdf3a : 0xffffff);
    if (st) { this.cells(st, P, eB); this.looseOnes(st, P, eB); this.people(st, P, dt, eB); if (play) this.mine(st, P, dt); else { this.hands.g.visible = false; } this.flying(dt); }
    live.end(); hold.end(); edge.end((Math.sin(this.t * 6) + 1) / 2); if (!play || !this.washing) fx.water.visible = !!this.washing; fx.update(dt, c); this.light(P, play); const over = play && !this.handBusy; this.hands.layer(over ? 1 : 0); for (const q of hold.sets.values()) q.B.layers.set(over ? 1 : 0);
    const r = this.r; r.info.reset(); this.warm.shift()?.(); this.odd = !this.odd; if (this.odd) r.shadowMap.needsUpdate = true; c.layers.set(0); r.autoClear = true; r.render(this.scene, c); if (over) { r.autoClear = false; r.clearDepth(); c.layers.set(1); const bg = this.scene.background; this.scene.background = null; r.render(this.scene, c); this.scene.background = bg; c.layers.set(0); }
    this.cost = damp(this.cost || 0, performance.now() - t0, 3, dt); for (const [k, o] of this.last) if (this.t - (o.seen || 0) > 4) this.last.delete(k);
  }
  light(P, play) { const T = this.sun.target.position, c = this.cam; const f = fwd(c.rotation.y); T.set(clamp(c.position.x + f.x * 2.2, -5, 5), 0, clamp(c.position.z + f.z * 2.2, -3, 3)); T.x = Math.round(T.x * 4) / 4; T.z = Math.round(T.z * 4) / 4; this.sun.position.copy(T).add(SUN); this.sun.target.updateMatrixWorld(); }

  /* ---------- 格子上的東西 ---------- */
  cells(st, P, emit) {
    const L = layoutOf(st).cells, { fx } = this; this.washing = null; for (const id in L) {
      const c = L[id], q = st.cells[id], hot = P.ref === 'cell:' + id; this.hot = hot; if (c.type === 'source') { this.source(c, st, emit); this.hot = false; continue; }
      if (c.type === 'sink' && hot) this.furn('sink', emit); if (c.type === 'trash' && hot) this.furn('trash', emit); if (!q) { this.hot = false; continue; }
      if (q.stack) { q.stack.forEach((it, i) => { const a = this.rackAt(c, i); this.hot = hot && i === q.stack.length - 1; const m = this.settle(it, 'c' + id + i, a.p.clone().add(V(0, c.kind === 'plate' ? 0 : 0, 0)), a.q, 1); drawItem(it, m, emit); }); this.hot = false; continue; }
      if (this.room.anim && this.room.anim.t < 1 && c.pos[0] > 3.5 && c.type === 'stove') continue; const it = q.item, eat = c.type === 'bar' && st.guests[c.seat]?.state === 'eat' ? clamp(st.guests[c.seat].t / Math.max(GUEST.eat, st.guests[c.seat].last || GUEST.eat) * 1.08, 0, 1) : 0; const y = c.pos[1] + (c.site && id === 'site_cement' ? -.11 : 0) + (id === 'site_rammer' ? -.1 : 0);
      if (it) { const on = c.type === 'stove' && it.items?.length && !q.fire, burn = it.items?.some(i => i.cook === 'burnt'), p = V(c.pos[0], y, c.pos[2]), r = yawQ(c.yaw + REST(it, c)); if (it.kind === 'extinguisher' && c.id === 'hook') { p.y = 1.33; p.z = -4.36; } const m = this.settle(it, 'c' + id, p, r, it.kind === 'rammer' ? (id === 'site_rammer' || c.type === 'home' ? .85 : .62) : 1); drawItem(it, m, emit, { boil: on && !burn, eat }); if (on) this.cookFx(it, c, burn); else if (it.items?.some(i => i.cook === 'cooked') && (c.type === 'counter' || (c.type === 'bar' && eat < .6))) fx.vapor(p.x, p.y + .06, p.z, .45, c.pos[0]); if (it.kind !== 'pot' && !on) for (const i of partsOf(it)) if (i.heat > TORCH.cook) fx.vapor(p.x, p.y + .05, p.z, clamp((i.heat - TORCH.cook) / TORCH.burn, 0, 1), 2, true, .03); }
      if (q.fire) fx.fire(c.pos[0], c.pos[1] + (it && it.kind === 'pot' ? .1 : .0), c.pos[2], clamp(q.fire.hp / FIRE.out, .12, 1), c.pos[0] * 3.1); if (hot && !it && c.type !== 'home' && P.look?.ok) drawModel('mark', mx(c.pos[0], c.pos[1] + .012, c.pos[2], 0, 1 + Math.sin(this.t * 6) * .05), (g, k, m) => this.live.draw(g, k, m, MARK)); this.hot = false;
    }
  }
  furn(k, emit) { const f = FURNITURE.find(f => f.model === k); for (const p of models[k].parts) if (!mats[p.mat].transparent) this.edge.add(p.geo, mx(f.x, f.y, f.z, f.yaw)); }
  /** 還沒解鎖的食材：剪影旁邊掛一張小牌，畫鎖頭和「目前／需要」 */
  lockTag(c, total, open) {
    const need = needOf(c.kind); let t = (this.tags ||= new Map()).get(c.id); if (open) { if (t) t.m.visible = false; return; }
    if (!t) { const k = document.createElement('canvas'); k.width = 288; k.height = 208; const x = new THREE.CanvasTexture(k); x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 4; const m = new THREE.Mesh(new THREE.PlaneGeometry(...(c.on === 'crate' ? [.27, .195] : [.216, .156])), new THREE.MeshBasicMaterial({ map: x, transparent: true, toneMapped: false })), b = c.on === 'crate' ? models['crate_' + c.kind].parts.reduce((a, p) => Math.max(a, p.geo.boundingBox.max.z), 0) : 0; m.applyMatrix4(c.on === 'crate' ? mx(c.pos[0], .9, c.pos[2], c.yaw).multiply(mx(0, .11, b + .012)) : mx(c.pos[0], c.pos[1] - .035, -3.7)); this.scene.add(m); t = { k, x, m, now: -1 }; this.tags.set(c.id, t); }
    t.m.visible = true; if (t.now === total) return; t.now = total; const g = t.k.getContext('2d'); g.clearRect(0, 0, 288, 208); g.lineJoin = g.lineCap = 'round'; const shackle = () => { g.beginPath(); g.moveTo(118, 66); g.lineTo(118, 44); g.arc(144, 44, 26, Math.PI, 0); g.lineTo(170, 66); g.stroke(); }, box = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
    g.strokeStyle = '#5b3a24'; g.lineWidth = 24; shackle(); g.strokeStyle = '#fffaf0'; g.lineWidth = 12; shackle(); g.lineWidth = 6; g.strokeStyle = '#5b3a24'; g.fillStyle = '#ffc93c'; box(98, 60, 92, 66, 14); g.fill(); g.stroke(); g.fillStyle = '#5b3a24'; g.beginPath(); g.arc(144, 86, 9, 0, 7); g.fill(); box(140, 88, 8, 22, 4); g.fill();
    g.fillStyle = '#fffaf0'; box(4, 134, 280, 70, 32); g.fill(); g.stroke(); g.fillStyle = '#5b3a24'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 48px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif'; g.fillText(`$${total}/${need}`, 144, 171, 256); t.x.needsUpdate = true;
  }
  source(c, st, emit) {
    const open = isOpen(c.kind, st.total); if (c.on === 'crate' || c.on === 'fridge') this.lockTag(c, st.total, open); if (c.on === 'crate') { const m = mx(c.pos[0], .9, c.pos[2], c.yaw); for (const p of models['crate_' + c.kind].parts) { const wood = p.mat.startsWith('wood'); emit(p.geo, open || wood ? p.mat : 'coat', m, open || wood ? null : DARK); } }
    else if (c.on === 'fridge') { const x = c.pos[0], y = c.pos[1], z = -3.8, b = mx(x, y, z); drawModel('plaque', b, emit); drawModel('plaque_rim', b, emit); const it = { kind: c.kind, cut: 'whole', cook: 'raw' }, q = { chicken: 1.15, beef: 1.05, patty: 1.1, cheese: 1.1 }[c.kind] || 1; drawModel(foodModel(it), b.clone().multiply(mx(0, 0, .012, 0, q, H, 0)), emit, { lock: !open }); }
    else if (c.kind === 'cement') drawModel('cement_bag', mx(c.pos[0], c.site ? 0 : c.pos[1], c.pos[2] - (c.site ? .02 : 0), c.yaw + H, c.site ? .8 : .72), emit); else drawModel(foodModel({ kind: c.kind }), mx(...c.pos, c.yaw), emit);
  }
  cookFx(it, c, burn) { const D = KINDS[it.kind].cook, h = it.heat || 0, x = c.pos[0], z = c.pos[2], y = c.pos[1] + (it.kind === 'pot' ? .16 : .05), { fx } = this, sm = D + HEAT.burn - HEAT.smoke; fx.burner(x, c.pos[1] - .012, z, x); if (burn) fx.vapor(x, y, z, 1.3, x, true, .07); else if (h > sm) fx.vapor(x, y, z, .35 + .75 * (h - sm) / HEAT.smoke, x, true, .06); else if (h > 1.5) fx.vapor(x, y, z, Math.min(1, h / D) * .9 + (h > D ? .3 : 0), x); }
  /* ---------- 地上和空中 ---------- */
  looseOnes(st, P, emit) {
    for (const id in st.loose) { const l = st.loose[id], it = l.item, p = flyAt(l, st.time); this.hot = P.ref === 'floor:' + id; const pos = V(p.x, p.y, p.z), q = yawQ(l.yaw || 0), s = it.kind === 'rammer' ? .7 : 1; if (l.v && it.kind !== 'fence') { const d = Math.max(0, st.time - l.t0), h = tall(it) / 2, ax = V(l.v[2], 0, -l.v[0]).normalize(), ware = KINDS[it.kind].rack || it.kind === 'pan' || it.kind === 'pot'; const r = new Q().setFromAxisAngle(ware ? UP : ax, d * (ware ? 9 : 8)); if (ware) r.premultiply(new Q().setFromAxisAngle(ax, Math.sin(d * 5) * .35)); q.premultiply(r); pos.y += h; pos.sub(V(0, h, 0).applyQuaternion(q)); pos.y = Math.max(pos.y, .02); } drawItem(it, this.settle(it, 'l' + (l.v ? 'v' + l.t0 : ''), pos, q, s, .1), emit); this.hot = false; }
    if (P.ref === 'ground' && this.S.self?.held?.kind === 'fence') { const f = fenceSpot(this.S.self), m = mx(f.x, 0, f.z, f.yaw); for (const p of models.fence.parts) this.edge.add(p.geo, m); }
  }
  flying(dt) {
    this.pours = this.pours.filter(o => (o.t += dt) < o.dur); for (const o of this.pours) { const k = o.t / o.dur, head = Math.min(1, k * 2.2), tail = Math.max(0, k * 1.7 - .7), at = u => o.a.clone().lerp(o.b, u ** .6).setY(o.a.y + (o.b.y - o.a.y) * u * u); for (let i = 0; i < 9; i++) { const u0 = tail + (head - tail) * i / 9, u1 = tail + (head - tail) * (i + 1) / 9; if (u1 - u0 < .004) break; const p = at(u0), d = at(u1).sub(p), l = d.length(); this.live.draw(models.blob.parts[0].geo, 'sauce', new M4().compose(p.addScaledVector(d, .5), new Q().setFromUnitVectors(UP, d.normalize()), V(.016 - u0 * .005, l * .75, .016 - u0 * .005)), o.c); } if (k > .3 && Math.random() < dt * 60) this.fx.splash(o.b, o.c, 1, .4); }
    this.hot = false; this.ghosts = this.ghosts.filter(g => (g.t += dt) < g.dur); for (const g of this.ghosts) { if (g.t < 0) { drawItem(g.it, new M4().compose(g.a, g.q, V(.7, .7, .7)), this.live.emit); continue; }
      if (g.half) { g.v.y -= 9.8 * dt; g.p.addScaledVector(g.v, dt); if (g.p.y < .02) { g.p.y = .02; g.v.multiplyScalar(.4).y *= -.4; g.w.multiplyScalar(.4); } const w = g.w.length() * dt; if (w > 1e-4) g.q.premultiply(new Q().setFromAxisAngle(g.w.clone().normalize(), w)); const s = Math.min(1, (g.dur - g.t) / .25), m = new M4().compose(g.p, g.q, V(s * g.half, s, s)); for (const p of models.board_half.parts) this.live.draw(p.geo, p.mat, m, null); continue; }
      const k = g.t / g.dur, e = ease(k), p = g.a.clone().lerp(g.b, e); p.y += Math.sin(k * Math.PI) * g.arc; const s = .8 + (g.end - .8) * e; drawItem(g.it, new M4().compose(p, g.q.clone().premultiply(new Q().setFromAxisAngle(UP, g.r * k)), V(s, s, s)), this.live.emit); }
  }
  /* ---------- 隊友、客人 ---------- */
  people(st, P, dt, emit) {
    const seen = new Set(); for (const k in st.guests) { const g = st.guests[k]; if (!this.met.has('cust_0' + (g.look + 1))) continue; let v = this.guests.get(g.seat); if (v && v.id !== g.id) { v.dispose(); v = null; } if (!v) this.guests.set(g.seat, v = new GuestView(this.scene, g)); seen.add(g.seat); v.update(dt, g, guestAt(g), this.t, this.fx, (key, m) => drawModel(key, m, this.live.emit), this.eye); v.p.outline(P.ref === 'guest:' + g.seat && g.state === 'wait'); } for (const [k, v] of this.guests) if (!seen.has(k)) { v.dispose(); this.guests.delete(k); }
    const on = new Set(); for (const m of this.S.mates()) { let v = this.mates.get(m.id); if (!v) this.mates.set(m.id, v = new MateView(this, m)); on.add(m.id); v.update(dt, m, st, P, emit); } for (const [k, v] of this.mates) if (!on.has(k)) { v.dispose(); this.mates.delete(k); }
  }
  /** 按住的動作：補上目標點 */
  holdOf(p) { const h = p.hold; if (!h) return null; const T = this.point(h.ref, h.verb); return T && { ...h, T }; }
  /** 每一下切、敲碰到時的碎屑，還有噴火、滅火、鑽、鋸、洗的特效 */
  toolFx(a, h, dt, who) {
    const it = a.held?.it, { fx } = this; if (!h || !it) { who.beat = 0; return; } const T = h.T, u = h.need ? clamp(h.t / h.need, 0, 1) : 0, st = this.S.state, food = partsOf(st.cells[h.ref.slice(5)]?.item)[0], c = food ? juiceOf(food) : WHITE;
    if (h.verb === 'work') { const n = BEATS[it.kind]; if (n) { const b = Math.min(n - 1, Math.floor(u * n + 1 - HIT)); if (b > (who.beat || 0)) { it.kind === 'knife' ? fx.crumbs(T.clone(), c, 4, .5) : (fx.splash(T.clone(), c, 7, .7), fx.ring(T, .11, WHITE, .4)); if (a === this.me) fx.shake = Math.max(fx.shake, it.kind === 'knife' ? .12 : .3); } who.beat = b; } else { who.acc = (who.acc || 0) + dt * 45; while (who.acc > 1) { who.acc--; fx.crumbs(T.clone(), Math.random() < .6 ? c : COL.wood, 1, .9); if (it.kind === 'chainsaw' || Math.random() < .3) fx.sparks(T.clone().add(V(0, .02, 0)), 1, null, .8); } if (a === this.me) fx.shake = Math.max(fx.shake, .22); } }
    else if (h.verb === 'torch' && a.held.extra?.nozzle && a.w > .7) { const e = a.held.extra; fx.jet(a.node('nozzle') || e.nozzle, e.dir, .2, 0); if (Math.random() < dt * 14) fx.sparks(T, 1, e.dir, .4); } else if (h.verb === 'spray' && a.w > .6) { const n = a.node('nozzle'); if (n) fx.spray(n, V(...CELLS[h.ref.slice(5)].pos).add(V(0, .15, 0)), dt); }
    else if (h.verb === 'wash') { const top = .9 + models.sink.nodes.water_out.y - .9, w = fx.water, x = 1, z = -4.17 + models.sink.nodes.water_out.z, bot = T.y + .02; this.washing = true; w.visible = true; w.scale.set(1 + .06 * Math.sin(this.t * 40), Math.max(.02, top - bot), 1); w.position.set(x, (top + bot) / 2, z); if (Math.random() < dt * 40) fx.splash(V(x + rr(-.03, .03), bot, z), COL.water, 1, .45, .7); if (Math.random() < dt * 16) fx.puff(V(x + rr(-.09, .09), bot + rr(-.01, .05), z + rr(-.05, .08)), { v: V(0, .06, 0), s: .018, grow: .03, c: WHITE, a: .85, life: .5 }); }
  }

  /* ================= 自己的手 ================= */
  mine(st, P, dt) {
    const me = this.me, self = this.S.self, H2 = this.hands, it = self.held, c = this.cam, narrow = clamp((this.w / this.h - .45) / .8, 0, 1); me.frame(c.position.x, c.position.y, c.position.z, P.yaw); this.swayX = damp(this.swayX || 0, clamp((P.yaw - (this.py ?? P.yaw)) * .8, -.05, .05), 10, dt); this.py = P.yaw;
    const hold = this.holdOf(self), pit = clamp(P.pitch, -1.1, .9), rp = new Q().setFromAxisAngle(X1, pit * .62), tilt = new Q().setFromAxisAngle(X1, pit * .22), ch = P.charge, bob = V(Math.sin(P.step) * .008 * P.move, Math.abs(Math.cos(P.step)) * .012 * P.move, 0), big = it && gripOf(it).L, wide = it && ['board', 'fence', 'plate'].includes(it.kind);
    const restP = G => { const a = G.hold.clone(); a.x *= .62 + .5 * narrow; if (big) a.z -= (1 - narrow) * (wide ? .14 : .07); a.y += .02 * (1 - narrow); a.y += ch * .1; a.z += ch * .16; const o = a.applyQuaternion(rp).add(bob); o.x += this.swayX; o.sub(G.anchor.clone().multiplyScalar(G.s).applyQuaternion(tilt.clone().multiply(G.q))); return o; }, restQ = G => tilt.clone().multiply(new Q().setFromAxisAngle(X1, ch * .35)).multiply(G.q);
    const from = it && me.id !== it.id ? this.takeFrom(it, self.id) : null, h = me.update(dt, this.t, it, hold, restP, restQ, from); if (h) { this.last.set(it.id, { where: 'h', k: 1, p: h.p.clone(), q: h.q.clone(), s: h.s, seen: this.t }); const hot = this.hold.emit; drawItem(it, me.matrix(), hot); if (it.kind === 'torch' && !hold) { const n = me.node('nozzle'); } }
    this.toolFx(me, hold, dt, this.mineFx ||= {}); this.actTick(me, P);
    /* 兩隻手：有握點就黏在物品上；沒有就伸過去、扶著、或垂在旁邊 */
    const A = me.act, B = p => me.body(p), inv = q => me.yq.clone().invert().multiply(q); H2.g.position.copy(c.position); H2.g.quaternion.copy(me.yq); H2.g.visible = true; let busy = !!(h && (h.busy || me.w > .02)) || !!A;
    for (const side of ['R', 'L']) { const s = side === 'R' ? 1 : -1, g = h && me.hand(side), arm = H2[side]; let to = null; if (!g) { const f = FREE.idle; to = { p: V(f.p.x * s * (.72 + .33 * narrow), f.p.y + (it ? -.16 : .035), f.p.z).applyQuaternion(rp).add(V(bob.x, bob.y * (s > 0 ? 1 : -1), 0)), q: s > 0 ? f.q : mirror(f.q), pose: f.pose };
        if (A && !it && (side === 'R' || A.both)) { const k = A.fired ? 1 - ease((A.t - A.dur) / .12) : ease(A.t / A.dur), T = B(A.T), sh = arm.shoulder, d = T.clone().sub(sh), l = d.length(); if (l > .66) T.copy(sh).addScaledVector(d, .66 / l); const q = s > 0 ? FREE.reach : mirror(FREE.reach); T.add(V(A.both ? s * .13 : .02 * s, .035, .085)); to = { p: to.p.lerp(T, k), q: to.q.clone().slerp(q, k), pose: A.fired ? 'fist' : 'reach', k: 40 }; }
        else if (hold && hold.verb === 'work' && ['knife', 'drill', 'hammer'].includes(it?.kind) && side === 'L') { const p = B(hold.T.clone().addScaledVector(rgt(P.yaw), -.13).addScaledVector(fwd(P.yaw), -.05).add(V(0, .02, 0))); to = { p: p.add(V(0, .02, .05)), q: mirror(FREE.reach), pose: 'reach', k: 22 }; } }
      else if (A && A.name === 'give') to = null; arm.update(dt, g ? { p: B(g.p), q: inv(g.q), pose: g.pose } : null, to || { p: g ? B(g.p) : V(), q: g ? inv(g.q) : new Q(), pose: g?.pose }, to?.k || 14); }
    this.handBusy = busy; H2.dye(self.paint ? paintColor[self.paint.c] : null, dt); H2.setTeam(TEAM[(self.skin ?? 0) % 6]);
  }
  takeFrom(it, id) { const a = this.from.get(id); this.from.delete(id); if (a) return a; const l = this.last.get(it.id); return l ? { p: l.p, q: l.q, s: l.s } : null; }
  /** 動作碰到的那一刻才真的送出去 */
  actTick(me, P) { const A = me.act; if (!A || A.fired || A.t < A.dur) return; A.fired = true; A.fire?.(); }
  /** 一下就好的動作。回傳 Promise（結果） */
  tap(ref, look) {
    const self = this.S.self, it = self.held, T0 = tapOf(look.verb, it), how = { grab: 'grab', food: 'grab', pick: 'grab', steal: 'grab', work: 'work', put: 'put', add: 'add', serve: 'serve' }[look.verb] || '', T = this.point(ref, how); if (!T0 || !T) return this.S.press(ref);
    if (look.verb === 'add') T.y += .02; if (look.verb === 'trash') T.y += .02; const both = !it && ref.startsWith('cell') && (() => { const q = this.S.state.cells[ref.slice(5)], x = q && (q.stack ? q.stack[q.stack.length - 1] : q.item); return x && look.verb === 'grab' && !!gripOf(x).L; })();
    return new Promise(ok => { const items = [...(it?.items || [])].map(i => ({ ...i })), cell = ref.startsWith('cell') && this.S.state.cells[ref.slice(5)], theirs = cell && cell.item ? (KINDS[cell.item.kind].type === 'vessel' ? cell.item.items : [cell.item]).map(i => ({ ...i })) : []; this.me.start(T0[0], T, T0[1], T0[2], { both, fire: async () => { const v = this.S.look(ref); if (!v.ok || v.verb !== look.verb) { ok({ no: 'changed', why: v.why || '東西剛剛被動過了' }); return; } const h = this.me.held, at = h ? h.p.clone() : null, r = await this.S.press(ref); if (!r.no && at) { const lip = at.clone().addScaledVector(fwd(this.me.yaw), .08); if (look.verb === 'pour' && it.kind === 'pot') this.stream(at.clone().add(V(0, .05, 0)).lerp(T, .3), T, soupColor(items)); if (look.verb === 'pour' || look.verb === 'dump') this.flow(it.kind === 'pot' ? items.filter(i => i.cut !== 'mashed') : items, lip, T.clone().add(V(0, look.verb === 'dump' ? -.12 : 0, 0))); if (look.verb === 'scoop') this.flow(theirs.filter(i => i.cut !== 'mashed'), T, at.clone().add(V(0, .04, 0))); if (look.verb === 'trash') this.ghost(it, at, V(1.75, .3, -4.17), .25, 0, .5); if (look.verb === 'dye') { this.stream(at.clone().lerp(T, .35), T, paintColor[it.color ?? 0]); } } ok(r); } }); });
  }
  /** 正在做還沒碰到的動作：這時候先不收新的 */
  get acting() { const a = this.me?.act; return !!a && !a.fired; }
  halt() { if (this.me) this.me.act = null; }
  /** 剛丟出去：右手往前送 */
  threw() { const a = this.me.start('grab', this.me.world(V(.08, -.12, -.62)), .01, .16); a.t = .01; a.fired = true; a.both = true; }
  /** 給介面用：世界座標 → 畫面上的 CSS 像素 */
  project = (x, y, z) => { const v = V(x, y, z), d = v.distanceTo(this.cam.position), w = v.clone().applyMatrix4(this.cam.matrixWorldInverse); v.project(this.cam); return { x: (v.x + 1) / 2 * this.w, y: (1 - v.y) / 2 * this.h, visible: w.z < -.05 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15, dist: d }; };
  clear() { this.last.clear(); this.from.clear(); this.ghosts = []; for (const v of this.mates.values()) v.dispose(); for (const v of this.guests.values()) v.dispose(); this.mates.clear(); this.guests.clear(); this.fx?.clear(); if (this.me) { this.me.act = null; this.me.id = 0; } if (this.room) { this.room.anim = null; this.room.key = ''; } }
}
const MARK = lin('#ffe14d').multiplyScalar(1.3);

/* ================= 隊友 ================= */
class MateView {
  constructor(view, m) { this.v = view; this.id = m.id; this.skin = m.skin; this.p = new Person(view.scene, 'chef', TEAM[(m.skin ?? 0) % 6]); this.a = new Actor(); this.x = m.x; this.z = m.z; this.hurt = 0; }
  jolt() { this.hurt = 1; }
  /** 別人的動作：事件到的時候已經做完了，所以從碰到前一點開始播 */
  event(e, view) { const verb = { take: 'take', grab: 'grab', put: 'put', add: 'add', pour: 'pour', work: 'work', dye: 'dye', splash: 'splash', dump: 'dump', trash: 'trash', steal: 'steal', pass: 'pass', serve: 'serve' }[e.t]; if (e.t === 'take') { } if (!verb || !e.ref) return; const st = view.S.state, held = st.players[this.id]?.held, T0 = tapOf(verb, held), T = view.point(e.ref, verb === 'work' ? 'work' : verb === 'serve' ? 'serve' : 'grab'); if (!T0 || !T || (verb === 'work' && KINDS[e.tool].tool.time > 0)) return; const A = this.a.start(T0[0], T, T0[1], Math.max(.12, T0[2])); A.t = verb === 'work' ? T0[1] * .55 : T0[1] * .6; A.fired = true; this.reach = { T, t: .3 }; }
  update(dt, m, st, P, emit) {
    const { p, a, v } = this; if (m.skin !== this.skin) { this.skin = m.skin; for (const q of p.own) if (/tint/.test(q.name)) { q.userData.base.set(TEAM[m.skin % 6]); q.color.copy(q.userData.base); } } this.x = m.x; this.z = m.z; this.hurt = damp(this.hurt, 0, 4, dt); p.legs(dt, m.x, m.z, m.yaw + Math.PI, 0); const B = p.B; p.rot(B.spine, clamp(-m.pitch, -.2, 1) * .2 - this.hurt * .35 + (m.charge || 0) * -.15); p.rot(B.head, clamp(-m.pitch, -.6, .8) * .45 - this.hurt * .3); p.g.updateMatrixWorld(true);
    const it = m.held, hold = v.holdOf(m), f = fwd(m.yaw), r = rgt(m.yaw); a.frame(m.x, 1.6, m.z, m.yaw); const from = it && a.id !== it.id ? v.takeFrom(it, m.id) : null, ch = m.charge || 0, restP = G => { const o = V(G.hold.x * .9, G.hold.y * .7 - .4 + ch * .25, Math.min(-.3, G.hold.z * .8) + ch * .1); if (/fence/.test(G.key)) o.y += .1; return o.sub(G.anchor.clone().multiplyScalar(G.s).applyQuaternion(G.q)); };
    const h = a.update(dt, v.t, it, hold, restP, G => G.q, from), hot = P.ref === 'player:' + m.id; p.outline(hot); if (h) { v.last.set(it.id, { where: 'h', k: 1, p: h.p.clone(), q: h.q.clone(), s: h.s, seen: v.t }); v.hot = hot; drawItem(it, a.matrix(), emit); v.hot = false; } v.toolFx(a, hold, dt, this);
    if (this.reach && (this.reach.t -= dt) <= 0) this.reach = null; for (const k of ['R', 'L']) { const g = h && a.hand(k); if (g) { const w = g.at.clone().lerp(g.p, .55); p.arm(k, w); } else if (this.reach && k === 'R') p.arm(k, this.reach.T.clone(), .6); else p.swing(k); }
    const pc = m.paint ? paintColor[m.paint.c] : null; p.dye(pc); p.ghost(!m.on); p.lod(v.eye.distanceTo(p.g.position));
  }
  dispose() { this.p.dispose(); }
}
