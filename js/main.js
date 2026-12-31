// 進入點：把連線（session）、畫面（view）、操作（input）、介面（ui、hud、sound）接在一起，並負責走路、準心、每一格的順序。
import { createSession } from './session.js';
import { walk } from './layout.js';
import { MOVE, THROW } from './config.js';
import { loadAssets, icon } from './assets.js';
import { View } from './view.js';
import { Input } from './input.js';
import { clamp, damp } from './view_kit.js';
import { initUI } from './ui.js';
import { initHUD, hud } from './hud.js';
import { initSound, sound } from './sound.js';

const S = createSession(), view = new View(document.getElementById('view'), S), cam = { x: 0, z: 1, yaw: 0, pitch: -.28 };
const G = { sens: 1, step: 0, move: 0, dashT: 0, dashWait: 0, dx: 0, dz: 0, charge: 0, charging: false, ref: null, look: null, want: null, holdYaw: 0, holdPitch: 0, turnX: 0, turnY: 0 };
const playing = () => S.phase === 'play' && !!S.self && view.ready, toast = t => { if (t) hud.toast(t); }, screen = () => document.body.dataset.screen;

/* ---------- 三顆鍵 ---------- */
async function act() {
  if (!playing() || S.paused) return; if (view.acting) { G.want = performance.now(); return; } G.want = null; const ref = G.ref, l = S.look(ref); if (l.hold) { if (l.ok) { G.holdYaw = cam.yaw; G.holdPitch = cam.pitch; } const r = await S.press(ref); if (r.no) toast(r.why); else if (!input.held('act')) S.release(); return; }
  if (!l.ok) { toast(l.why); if (l.shake) await S.press(ref); return; } const r = await view.tap(ref, l); if (r.no) toast(r.why);
}
const input = new Input({
  act: down => { if (down) act(); else { G.want = null; S.release(); } },
  throw: (down, ok) => { if (!playing() || S.paused) { G.charging = false; G.charge = 0; return; } if (down) { if (!S.self.held) { toast('手上沒有東西'); return; } if (view.acting) return; S.release(); G.charging = true; G.charge = 0; return; } const p = G.charge; if (G.charging && ok && S.self.held) { S.throw({ yaw: cam.yaw, pitch: cam.pitch, power: p }).then(r => r.no && toast(r.why)); view.threw(); } G.charging = false; G.charge = 0; },
  dash: () => { if (!playing() || S.paused || G.dashWait > 0 || S.self.hold) return; const m = input.read(), l = Math.hypot(m.x, m.y), x = l > .2 ? m.x / l : 0, y = l > .2 ? m.y / l : 1, s = Math.sin(cam.yaw), c = Math.cos(cam.yaw); G.dx = c * x - s * y; G.dz = -s * x - c * y; sound.play('dash'); G.dashT = MOVE.dashTime; G.dashWait = MOVE.dashTime + MOVE.dashWait; },
  look: (dx, dy, mouse) => { const k = (mouse ? .0042 : .0062) * G.sens; G.turnX -= dx * k; G.turnY -= dy * k * .85; },
});

/* ---------- 事件 ---------- */
S.on('event', e => view.event(e)); S.on('fix', ({ x, z }) => { cam.x = x; cam.z = z; }); S.on('pause', () => { input.reset(); G.charging = false; G.charge = 0; view.halt(); }); S.on('end', () => { input.reset(); view.clear(); G.ref = null; }); S.on('sync', () => { view.last.clear(); });
let was = null; function entered() { const p = S.self; Object.assign(cam, { x: p.x, z: p.z, yaw: p.yaw || 0, pitch: -.28 }); view.clear(); G.ref = null; }

/* ---------- 每一格 ---------- */
let last = 0, slow = 0; const frames = [];
function tick(now) {
  requestAnimationFrame(tick); const dt = Math.min(.1, Math.max(0, (now - last) / 1000)); frames.push(now - last); if (frames.length > 120) frames.shift(); last = now; if (window.__game.hold) return; S.update(dt); step(dt); sharp(dt);
}
/** 手機跟不上時自動降低解析度，順了也不升回去（避免一直切換） */
function sharp(dt) { if (document.hidden || dt > .09 || !view.ready || screen() !== 'play') return; slow = clamp(slow + (dt > 1 / 45 ? dt : -dt * 1.5), 0, 2.5); if (slow >= 2 && view.ratio > 1) { view.ratio = Math.max(1, view.ratio - .3); slow = 0; view.size(); } }
function step(dt) {
  const play = playing() && screen() === 'play'; if (play && was !== S.room) { was = S.room; entered(); } if (!S.room) was = null; input.enable(play && !S.paused && document.body.dataset.veil !== '1'); const me = S.self; let b = null;
  if (play) {
    const f = 1 - Math.exp(-32 * dt), tx = G.turnX * f, ty = G.turnY * f; G.turnX -= tx; G.turnY -= ty; cam.yaw += tx; cam.pitch = clamp(cam.pitch + ty, -1.35, 1.2); const m = input.read(), s = Math.sin(cam.yaw), c = Math.cos(cam.yaw); let vx = 0, vz = 0; G.dashWait = Math.max(0, G.dashWait - dt);
    if (!me.hold && !S.paused) { if (G.dashT > 0) { const t = Math.min(dt, G.dashT); G.dashT -= dt; vx = G.dx * MOVE.dash * t; vz = G.dz * MOVE.dash * t; } else { vx = (c * m.x - s * m.y) * MOVE.walk * dt; vz = (-s * m.x - c * m.y) * MOVE.walk * dt; } } else G.dashT = 0;
    const x0 = cam.x, z0 = cam.z; if (vx || vz) walk(cam, vx, vz, S.state); const p = view.push, l = Math.hypot(p.x, p.z); if (l > 1e-3) { const k = 1 - Math.exp(-13 * dt); walk(cam, p.x * k, p.z * k, S.state); p.multiplyScalar(1 - k); } const d = Math.hypot(cam.x - x0, cam.z - z0), v = dt ? d / dt : 0; G.move = damp(G.move, clamp(v / 2.4, 0, 1), 10, dt); G.step += d * 4.4;
    if (G.charging) { if (!me.held) { G.charging = false; G.charge = 0; } else G.charge = Math.min(1, G.charge + dt / THROW.power); }
    S.pose({ x: cam.x, z: cam.z, yaw: cam.yaw, pitch: cam.pitch, charge: G.charge, dash: G.dashT > 0 });
    /* 準心：按住工作時稍微晃到旁邊不會中斷，真的轉開才停手 */
    const turned = Math.abs(cam.yaw - G.holdYaw) + Math.abs(cam.pitch - G.holdPitch), now = me.hold && turned < .5 ? me.hold.ref : view.acting ? G.ref : S.aim(); if (now !== G.ref) { if (me.hold) S.release(); G.ref = now; } b = G.look = S.look(G.ref);
    if (G.want && !view.acting) { if (performance.now() - G.want < 450) act(); else G.want = null; } else if (input.held('act') && !me.hold && b.ok && b.verb === 'spray' && !S.holding) act();
  } else { G.charge = 0; G.charging = false; }
  view.frame(dt, { ...cam, play, ref: play && !S.paused ? G.ref : null, look: b, charge: G.charge, dash: G.dashT > 0, move: G.move, step: G.step, bob: play ? Math.abs(Math.sin(G.step)) * .022 * G.move : 0 });
  if (play) { hud.frame({ look: b, charge: G.charge, dashK: clamp(G.dashWait / (MOVE.dashTime + MOVE.dashWait), 0, 1), project: view.project, dt }); sound.listener(cam.x, cam.z, cam.yaw); }
}
/* ---------- 開始 ---------- */
let ok, bad; const ready = new Promise((a, b) => { ok = a; bad = b; });
window.__game = { S, cam, G, view, input, ready, hold: false, icon, step: dt => { S.update(dt); step(dt); }, info() { const f = frames.slice(-90), av = f.reduce((a, b) => a + b, 0) / (f.length || 1), i = view.r.info.render; return { fps: Math.round(1000 / av), drawCalls: i.calls, triangles: i.triangles, cost: +(view.cost || 0).toFixed(2), ratio: view.ratio }; } };
initSound(S); initHUD(S); const bar = document.getElementById('load'), load = k => { document.body.style.setProperty('--load', k.toFixed(3)); dispatchEvent(new CustomEvent('kitchen-load', { detail: k })); if (bar) bar.hidden = k >= 1; };
initUI(S, { onPlay: () => { }, onHome: () => { }, setSens: v => { G.sens = v; } }); requestAnimationFrame(t => { last = t; tick(t); });
loadAssets(k => load(Math.min(.97, k))).then(() => new Promise(r => setTimeout(r, 0))).then(async () => { view.init(); view.frame(0, { ...cam, play: false }); load(1); document.body.classList.add('ready'); ok(); }, e => { console.error(e); document.body.classList.add('failed'); dispatchEvent(new CustomEvent('kitchen-fail')); bad(e); });
