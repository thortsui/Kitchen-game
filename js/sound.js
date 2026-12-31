// 聲音全部用 Web Audio 合成，不下載檔案。一次性的音效聽 session 的事件；煎煮、火、工具的持續聲每 0.1 秒看一次遊戲狀態。
// 不爆音：同一種聲音有最短間隔、同時最多 MAX 個聲音、持續聲每一種只有一條、最後過壓縮器和軟削波（輸出不會超過 0.98）。
import { layoutOf, SEATS } from './layout.js';
import { KINDS } from './config.js';
import { isPan, cooks } from './rules.js';
import { store } from './ico.js';

export const MAX = 26, VOL = { sfx: 1.5, loop: .3, music: .24 };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), hz = m => 440 * 2 ** ((m - 69) / 12);

/* ================= 樂器：c＝聲音裝置、o＝接到哪裡、t＝開始時間 ================= */
let NOISE = new WeakMap(); const noise = c => { let b = NOISE.get(c); if (!b) { b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = b.getChannelData(0); let s = 12345; for (let i = 0; i < d.length; i++) { s = s * 16807 % 2147483647; d[i] = s / 1073741824 - 1; } NOISE.set(c, b); } return b; };
function env(c, o, t, a, d, v) { const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0005, t + a + d); g.connect(o); return g; }
/** 有音高的：type 波形、f0→f1 頻率、d 長度、v 大小 */
function tone(c, o, t, type, f0, f1, d, v, a = .003) { const s = c.createOscillator(); s.type = type; s.frequency.setValueAtTime(f0, t); if (f1 !== f0) s.frequency.exponentialRampToValueAtTime(f1, t + a + d); s.connect(env(c, o, t, a, d, v)); s.start(t); s.stop(t + a + d + .02); }
/** 沙沙聲：濾波過的雜音 */
function hiss(c, o, t, type, f0, f1, d, v, q = 1, a = .003) { const s = c.createBufferSource(), f = c.createBiquadFilter(); s.buffer = noise(c); s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + a + d); s.connect(f).connect(env(c, o, t, a, d, v)); s.start(t, (t * 7.3) % 1.7); s.stop(t + a + d + .02); }
const bell = (c, o, t, m, v = .3, d = .5) => { tone(c, o, t, 'sine', hz(m), hz(m), d, v); tone(c, o, t, 'sine', hz(m) * 2.76, hz(m) * 2.76, d * .35, v * .28); };
const thump = (c, o, t, f = 120, v = .6, d = .16) => { tone(c, o, t, 'sine', f, f * .4, d, v); hiss(c, o, t, 'lowpass', 900, 200, d * .4, v * .5); };
const clink = (c, o, t, f = 2300, v = .18) => { tone(c, o, t, 'sine', f, f * .99, .16, v); tone(c, o, t, 'sine', f * 1.51, f * 1.5, .09, v * .5); hiss(c, o, t, 'highpass', 5000, 6500, .02, v * .6); };
const squish = (c, o, t, v = .5) => { hiss(c, o, t, 'bandpass', 700, 260, .13, v, 1.6); tone(c, o, t, 'sine', 190, 75, .12, v * .7); hiss(c, o, t + .04, 'bandpass', 1500, 600, .12, v * .45, 2); };
const chop = (c, o, t, v = .4) => { hiss(c, o, t, 'bandpass', 2600, 1300, .035, v, 1.2); tone(c, o, t, 'triangle', 300, 150, .06, v * .9); };
const put = (c, o, t, kind) => { const k = KINDS[kind]?.type; if (kind === 'plate' || kind === 'bowl') clink(c, o, t, kind === 'bowl' ? 1750 : 2150); else if (kind === 'pan' || kind === 'pot') { tone(c, o, t, 'triangle', 480, 440, .22, .2); tone(c, o, t, 'sine', 1240, 1220, .14, .1); thump(c, o, t, 150, .3, .08); } else if (k === 'food') { tone(c, o, t, 'sine', 210, 110, .09, .4); hiss(c, o, t, 'lowpass', 1200, 400, .05, .22); } else { tone(c, o, t, 'triangle', 260, 170, .08, .4); hiss(c, o, t, 'bandpass', 1500, 900, .03, .22); } };

/** 每種事件的聲音。沒列到的事件就沒有聲音；gap 是同一種聲音的最短間隔（秒） */
export const SFX = {
  take: (c, o, t) => { tone(c, o, t, 'sine', 380, 640, .08, .3); hiss(c, o, t, 'highpass', 3000, 4500, .05, .1); },
  grab: (c, o, t) => { tone(c, o, t, 'sine', 330, 560, .07, .28); hiss(c, o, t, 'bandpass', 2200, 3000, .03, .12); },
  put: (c, o, t, e) => put(c, o, t, e.kind), add: (c, o, t) => { tone(c, o, t, 'sine', 260, 130, .09, .4); hiss(c, o, t, 'lowpass', 1500, 500, .07, .26); },
  pour: (c, o, t) => { for (let i = 0; i < 5; i++) tone(c, o, t + i * .035, 'sine', 300 + i * 45, 190 + i * 30, .07, .2); hiss(c, o, t, 'bandpass', 900, 1700, .2, .2, 1.4); },
  work: (c, o, t, e) => { const f = e.fx; if (f === 'slice') { chop(c, o, t, .5); chop(c, o, t + .07, .4); } else if (f === 'slap') { hiss(c, o, t, 'bandpass', 1800, 700, .05, .6, .8); squish(c, o, t + .015, .55); } else if (f === 'hammer') { thump(c, o, t, 170, .6, .1); clink(c, o, t, 1450, .14); squish(c, o, t + .02, .35); } else if (f === 'brick') { thump(c, o, t, 130, .7, .12); hiss(c, o, t, 'bandpass', 1100, 500, .09, .4, 1); squish(c, o, t + .02, .35); } else if (f === 'ram') { thump(c, o, t, 82, .95, .32); hiss(c, o, t, 'lowpass', 2400, 180, .25, .5); clink(c, o, t + .05, 1300, .1); squish(c, o, t + .03, .4); } else { squish(c, o, t, .4); chop(c, o, t + .03, .3); } },
  snap: (c, o, t) => { hiss(c, o, t, 'bandpass', 1900, 500, .09, .7, .8); tone(c, o, t, 'triangle', 420, 110, .12, .5); chop(c, o, t + .11, .35); chop(c, o, t + .2, .22); },
  dye: (c, o, t) => { squish(c, o, t, .35); tone(c, o, t, 'sine', 420, 220, .16, .2); }, splash: (c, o, t) => { hiss(c, o, t, 'bandpass', 2400, 500, .24, .5, .9); squish(c, o, t + .02, .5); for (let i = 0; i < 3; i++) tone(c, o, t + .12 + i * .06, 'sine', 700 - i * 90, 950 - i * 90, .05, .12); },
  dump: (c, o, t) => { hiss(c, o, t, 'bandpass', 800, 350, .22, .4, 1.2); thump(c, o, t + .06, 110, .35, .1); }, trash: (c, o, t) => { thump(c, o, t + .05, 120, .4, .1); tone(c, o, t, 'triangle', 620, 380, .1, .16); },
  washed: (c, o, t) => { bell(c, o, t, 88, .16, .22); bell(c, o, t + .08, 95, .16, .3); }, steal: (c, o, t) => { hiss(c, o, t, 'bandpass', 700, 2800, .12, .35, 1.4); tone(c, o, t + .07, 'triangle', 520, 780, .1, .24); }, pass: (c, o, t) => { bell(c, o, t, 76, .16, .16); bell(c, o, t + .08, 81, .16, .2); },
  cooked: (c, o, t) => { bell(c, o, t, 84, .3, .6); bell(c, o, t + .13, 88, .3, .7); }, smoke: (c, o, t) => { for (let i = 0; i < 3; i++) { tone(c, o, t + i * .17, 'triangle', 880, 860, .09, .28); tone(c, o, t + i * .17, 'sine', 1320, 1300, .07, .1); } }, burnt: (c, o, t) => { tone(c, o, t, 'triangle', 330, 150, .45, .4); hiss(c, o, t, 'bandpass', 2600, 900, .4, .22, .8); },
  fire: (c, o, t) => { hiss(c, o, t, 'lowpass', 300, 2200, .4, .7, .7, .06); tone(c, o, t, 'sine', 90, 160, .35, .5, .05); for (let i = 0; i < 4; i++) tone(c, o, t + .2 + i * .15, 'square', i % 2 ? 620 : 830, i % 2 ? 620 : 830, .11, .1); }, spread: (c, o, t) => { hiss(c, o, t, 'lowpass', 400, 2000, .3, .5, .7, .05); tone(c, o, t + .1, 'square', 700, 700, .1, .07); }, out: (c, o, t) => { hiss(c, o, t, 'highpass', 4200, 1200, .5, .3, .6); bell(c, o, t + .2, 79, .16, .3); },
  throw: (c, o, t, e) => hiss(c, o, t, 'bandpass', 500, 1500 + 1300 * (e.power || 0), .17, .42, 1.3, .03), catch: (c, o, t) => { hiss(c, o, t, 'bandpass', 1300, 700, .05, .5, .9); tone(c, o, t + .03, 'sine', 520, 700, .08, .22); }, land: (c, o, t, e) => { put(c, o, t, e.kind); if (e.into) bell(c, o, t + .06, 83, .14, .2); },
  thud: (c, o, t) => thump(c, o, t, 140, .45, .1), drop: (c, o, t, e) => put(c, o, t, e.kind), smash: (c, o, t) => { hiss(c, o, t, 'highpass', 3200, 5200, .16, .5, .8); for (let i = 0; i < 6; i++) tone(c, o, t + i * .028, 'sine', 1900 + (i * 733) % 1900, 1800 + (i * 733) % 1900, .11, .11); thump(c, o, t, 200, .3, .06); }, spill: (c, o, t) => { squish(c, o, t, .5); hiss(c, o, t + .05, 'bandpass', 1500, 500, .22, .3); }, gone: (c, o, t) => tone(c, o, t, 'sine', 600, 240, .2, .26),
  back: (c, o, t) => { tone(c, o, t, 'sine', 420, 700, .12, .24); }, restock: (c, o, t) => { bell(c, o, t, 79, .1, .16); clink(c, o, t + .05, 2000, .07); },
  knock: (c, o, t, e) => { if (e.why === 'fire') { hiss(c, o, t, 'bandpass', 1500, 500, .14, .4, .8); tone(c, o, t, 'sine', 600, 260, .13, .26); } else { thump(c, o, t, 150, .6, .12); tone(c, o, t, 'triangle', 480, 190, .14, .24); } }, startle: (c, o, t) => { tone(c, o, t, 'triangle', 480, 960, .1, .26); tone(c, o, t + .1, 'triangle', 900, 620, .16, .22); },
  come: (c, o, t) => { bell(c, o, t, 91, .2, .5); bell(c, o, t + .15, 87, .2, .7); }, sit: (c, o, t) => { tone(c, o, t, 'triangle', 350, 440, .07, .2); tone(c, o, t + .09, 'triangle', 440, 560, .09, .2); }, left: (c, o, t) => { bell(c, o, t, 87, .1, .3); },
  shake: (c, o, t) => { tone(c, o, t, 'triangle', 250, 225, .14, .4); tone(c, o, t + .17, 'triangle', 200, 170, .22, .42); }, serve: (c, o, t) => { clink(c, o, t, 2100, .2); bell(c, o, t + .05, 96, .22, .8); }, pay: (c, o, t) => { [84, 88, 91, 96].forEach((m, i) => bell(c, o, t + .1 + i * .065, m, .2, .35)); hiss(c, o, t + .1, 'highpass', 6000, 8000, .12, .12); },
  react: (c, o, t, e) => { const r = e.list?.[0]?.react; if (r === 'stone') { for (let i = 0; i < 5; i++) hiss(c, o, t + i * .06, 'bandpass', 600 - i * 60, 400, .05, .5, 2); tone(c, o, t, 'triangle', 220, 70, .4, .4); hiss(c, o, t + 3.9, 'highpass', 1800, 3500, .2, .4); thump(c, o, t + 3.9, 160, .4, .12); } else if (r === 'teeth') { chop(c, o, t, .7); [92, 88, 83, 90].forEach((m, i) => tone(c, o, t + .08 + i * .07, 'square', hz(m), hz(m), .04, .09)); } else { tone(c, o, t, 'sine', 300, 900, .28, .26); [79, 84, 88].forEach((m, i) => bell(c, o, t + .2 + i * .05, m, .12, .2)); } },
  unlock: (c, o, t) => [76, 79, 84, 88].forEach((m, i) => { bell(c, o, t + .35 + i * .1, m, .26, .6); tone(c, o, t + .35 + i * .1, 'triangle', hz(m - 12), hz(m - 12), .2, .14); }), built: (c, o, t) => { hiss(c, o, t, 'lowpass', 1800, 250, .7, .5); thump(c, o, t, 90, .7, .3); [[72, 0], [76, .14], [79, .28], [84, .42], [79, .62], [84, .74]].forEach(([m, w]) => { for (const k of [0, 4]) tone(c, o, t + .5 + w, 'triangle', hz(m + k), hz(m + k), .24, .15); bell(c, o, t + .5 + w, m + 12, .16, .4); }); },
  join: (c, o, t) => { bell(c, o, t, 79, .2, .3); bell(c, o, t + .1, 86, .2, .4); }, hold: (c, o, t) => tone(c, o, t, 'sine', 420, 460, .06, .2), holdend: null, move: null, progress: null,
  click: (c, o, t) => { tone(c, o, t, 'sine', 540, 380, .05, .3); hiss(c, o, t, 'bandpass', 2400, 1700, .02, .14); }, dash: (c, o, t) => hiss(c, o, t, 'bandpass', 450, 1700, .2, .36, 1, .03), slice: (c, o, t) => chop(c, o, t, .42), tap: (c, o, t) => { thump(c, o, t, 180, .4, .07); clink(c, o, t, 1500, .06); }, putt: (c, o, t) => { thump(c, o, t, 95, .35, .07); },
};
const LOUD = new Set(['fire', 'pay', 'unlock', 'built', 'smoke', 'burnt', 'cooked', 'click']);   // 這些不管多擠都要聽得到
const GAP = { smoke: .4, cooked: .25, pay: .15, come: .5, sit: .15, hold: .12, drop: .06, putt: .05, slice: .05 };

/* ================= 持續聲：回傳 {out, stop, mod(強度)} ================= */
const LOOP = {
  sizzle: c => loopNoise(c, [['highpass', 3400, .7, .34], ['bandpass', 1500, 1, .1]], 17, .45), boil: c => { const L = loopNoise(c, [['lowpass', 420, 2.5, .55], ['bandpass', 950, 3, .12]], 7, .6); return L; }, fire: c => loopNoise(c, [['lowpass', 650, .8, .75], ['bandpass', 2300, 1.2, .16]], 9, .6),
  torch: c => loopNoise(c, [['bandpass', 1100, .6, .55], ['highpass', 4500, .7, .18]], 31, .12), spray: c => loopNoise(c, [['highpass', 1900, .6, .5], ['bandpass', 700, .8, .2]], 23, .1), wash: c => loopNoise(c, [['bandpass', 1900, .8, .3], ['bandpass', 650, 2, .3]], 5, .55),
  drill: c => motor(c, 128, 'sawtooth', 1700, .34, 26), saw: c => motor(c, 92, 'sawtooth', 2300, .42, 38), sawidle: c => motor(c, 38, 'sawtooth', 700, .22, 12), ram: c => motor(c, 27, 'square', 420, .26, 9),
};
function loopNoise(c, bands, wob, depth) { const out = c.createGain(), s = c.createBufferSource(), l = c.createOscillator(), lg = c.createGain(), m = c.createGain(); s.buffer = noise(c); s.loop = true; m.gain.value = 1 - depth / 2; l.type = 'triangle'; l.frequency.value = wob; lg.gain.value = depth / 2; l.connect(lg).connect(m.gain); for (const [t, f, q, v] of bands) { const b = c.createBiquadFilter(), g = c.createGain(); b.type = t; b.frequency.value = f; b.Q.value = q; g.gain.value = v; s.connect(b).connect(g).connect(m); } m.connect(out); s.start(); l.start(); return { out, stop: t => { s.stop(t); l.stop(t); } }; }
function motor(c, f, type, cut, v, wob) { const out = c.createGain(), b = c.createBiquadFilter(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain(), os = [1, 2.02, .5].map((k, i) => { const o = c.createOscillator(), og = c.createGain(); o.type = type; o.frequency.value = f * k; og.gain.value = [1, .45, .6][i]; o.connect(og).connect(b); o.start(); return o; }), n = c.createBufferSource(), ng = c.createGain(); n.buffer = noise(c); n.loop = true; ng.gain.value = .35; n.connect(ng).connect(b); n.start(); b.type = 'lowpass'; b.frequency.value = cut; b.Q.value = 1.5; g.gain.value = v; l.frequency.value = wob; lg.gain.value = v * .4; l.connect(lg).connect(g.gain); l.start(); b.connect(g).connect(out); return { out, stop: t => [...os, n, l].forEach(o => o.stop(t)) }; }

/* ================= 播放 ================= */
class Sound {
  constructor() { this.muted = store.get('kitchenMute') === '1'; this.music = store.get('kitchenMusic') !== '0'; this.last = {}; this.live = 0; this.loops = {}; this.want = {}; this.ear = null; this.log = null; }
  init(S) {
    if (this.S) return this; this.S = S; const go = () => this.wake(); for (const t of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(t, go, { capture: true, passive: true }); document.addEventListener('visibilitychange', () => { if (!this.c) return; document.hidden ? this.c.suspend().catch(() => { }) : this.c.resume().catch(() => { }); });
    S.on('event', e => { this.play(e.t, e, this.where(e)); }); S.on('end', () => this.hush()); S.on('pause', () => this.hush()); setInterval(() => this.scan(), 100); return this;
  }
  /** 第一次碰畫面之後才能有聲音 */
  wake() { if (!this.c) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; try { this.wire(new C({ latencyHint: 'interactive' })); } catch { return; } this.band(); } if (this.c.state !== 'running' && !document.hidden) this.c.resume().catch(() => { }); this.tune(); }
  wire(c) {
    this.c = c; const m = this.master = c.createGain(), k = c.createDynamicsCompressor(), w = c.createWaveShaper(), a = new Float32Array(4097); for (let i = 0; i < 4097; i++) { const x = (i / 2048 - 1), s = Math.abs(x) * 2; a[i] = Math.sign(x) * (s < .6 ? s : .6 + .38 * Math.tanh((s - .6) / .38)); } w.curve = a; k.threshold.value = -16; k.knee.value = 12; k.ratio.value = 8; k.attack.value = .002; k.release.value = .16; const half = c.createGain(); half.gain.value = .5; m.gain.value = this.muted ? 0 : 1; m.connect(k).connect(half).connect(w).connect(c.destination);
    this.sfx = c.createGain(); this.sfx.gain.value = VOL.sfx; this.sfx.connect(m); this.bed = c.createGain(); this.bed.gain.value = VOL.loop; this.bed.connect(m); this.tunes = c.createGain(); this.tunes.gain.value = 1; this.tunes.connect(m);
  }
  /** 背景音樂在 js/music.js（createMusic）；檔案還沒有或壞掉時就只有音效 */
  async band() { if (this.asked) return; this.asked = true; try { const { createMusic } = await import('./music.js'); this.player = createMusic(this.c, this.tunes); this.player.setVolume(VOL.music); this.tune(); } catch (e) { this.player = null; console.info('沒有背景音樂：' + (e?.message || e)); } }
  tune() { const p = this.player; if (!p || this.playing === this.music) return; this.playing = this.music; try { if (!this.music) p.stop(); else Promise.resolve(p.start()).then(ok => { if (ok === false && this.playing) this.playing = undefined; /* 沒載到：下次碰畫面再試 */ }, () => { this.playing = undefined; }); } catch (e) { console.info('背景音樂出錯：' + (e?.message || e)); } }
  setMuted(b) { this.muted = !!b; store.set('kitchenMute', b ? '1' : '0'); if (this.master) this.master.gain.setTargetAtTime(b ? 0 : 1, this.c.currentTime, .02); }
  setMusic(b) { this.music = !!b; store.set('kitchenMusic', b ? '1' : '0'); this.tune(); }
  /** 耳朵的位置；3D 每格給，沒給就用玩家的位置 */
  listener(x, z, yaw) { this.ear = { x, z, yaw, t: performance.now() }; }
  hear(p) { if (!p) return { v: 1, pan: 0 }; const e = this.ear && performance.now() - this.ear.t < 500 ? this.ear : this.S?.self; if (!e) return { v: 1, pan: 0 }; const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz); return { v: 1 / (1 + (d / 3.2) ** 2), pan: d < .3 ? 0 : clamp((dx * Math.cos(e.yaw) - dz * Math.sin(e.yaw)) / d, -1, 1) * .7 * Math.min(1, d / 2) }; }
  /** 事件發生在哪裡 */
  where(e) { const s = this.S.state; if (!s) return null; if (Number.isFinite(e.x) && Number.isFinite(e.z) && e.t !== 'knock') return e; if (e.seat != null) return SEATS[e.seat]; const id = e.cell || (e.ref?.startsWith('cell:') && e.ref.slice(5)), c = id && layoutOf(s).cells[id]; if (c) return { x: c.pos[0], z: c.pos[2] }; const p = s.players[e.p]; return p && e.p !== this.S.me ? { x: p.x, z: p.z } : null; }
  /** 放一個音效；t 是事件種類，也可以是 click、dash */
  play(t, e = {}, pos = null) {
    const f = SFX[t]; if (!f || !this.c || this.muted) return false; if (this.c.state !== 'running' && !this.c.startRendering) return false; const now = this.c.currentTime, k = t + (t === 'work' ? e.fx : ''); if (now - (this.last[k] ?? -9) < (GAP[t] ?? .03) || (this.live >= MAX && !LOUD.has(t)) || this.live >= MAX * 1.5) return false; this.last[k] = now;
    const h = this.hear(LOUD.has(t) ? null : pos), g = this.c.createGain(), q = this.c.createStereoPanner ? this.c.createStereoPanner() : null; g.gain.value = Math.max(.12, h.v); if (q) { q.pan.value = h.pan; g.connect(q).connect(this.sfx); } else g.connect(this.sfx); this.live++; const bye = () => { this.live--; g.disconnect(); q?.disconnect(); }; if (this.S) setTimeout(bye, t === 'react' ? 4600 : t === 'built' ? 2200 : 1100); f(this.c, g, now + .003, e); this.log?.push(t); return true;
  }
  /** 持續聲：id 是「種類」或「種類:代號」，種類見 LOOP；同一種只有一條，音量看最近的幾個來源 */
  loop(id, on, pos = null, v = 1) { on ? this.want[id] = { pos, v } : delete this.want[id]; }
  mix() {
    if (!this.c) return; const now = this.c.currentTime, sum = {}; for (const id in this.want) { const k = id.split(':')[0], w = this.want[id], h = this.hear(w.pos), a = h.v * w.v; if (!LOOP[k]) continue; const s = sum[k] ||= { v: 0, pan: 0 }; s.v += a; s.pan += h.pan * a; }
    for (const k in sum) { const L = this.loops[k] ||= (() => { const n = LOOP[k](this.c), g = this.c.createGain(), q = this.c.createStereoPanner?.(); g.gain.value = 0; n.out.connect(g); q ? g.connect(q).connect(this.bed) : g.connect(this.bed); return { ...n, g, q }; })(), s = sum[k]; L.g.gain.setTargetAtTime(Math.min(1, s.v), now, .06); L.q?.pan.setTargetAtTime(s.pan / s.v, now, .08); L.off = 0; }
    for (const k in this.loops) if (!sum[k]) { const L = this.loops[k]; if (!L.off) { L.off = now + .5; L.g.gain.setTargetAtTime(0, now, .05); } else if (now > L.off) { L.stop(now); L.g.disconnect(); delete this.loops[k]; } }
  }
  hush() { this.want = {}; this.mix(); }
  /** 看狀態決定哪些持續聲要響 */
  scan() {
    const { S } = this, s = S?.state; if (!this.c || !S) return; for (const id in this.want) if (this.want[id].auto) delete this.want[id]; const add = (id, x, z, v = 1) => { this.want[id] = { pos: { x, z }, v, auto: 1 }; };
    if (s && S.phase === 'play' && !S.paused && !this.muted) {
      const L = layoutOf(s).cells; for (const id in s.cells) { const c = s.cells[id], q = L[id]; if (!q) continue; const [x, , z] = q.pos; if (c.fire) add('fire:' + id, x, z, .5 + .5 * Math.min(1, c.fire.hp / 1.5)); else if (q.type === 'stove' && c.item && isPan(c.item) && c.item.items.some(cooks)) add((c.item.kind === 'pot' ? 'boil:' : 'sizzle:') + id, x, z, c.item.kind === 'pot' ? .8 : .7); }
      for (const p of Object.values(s.players)) { if (!p.on) continue; const h = p.hold, k = p.held?.kind, id = p.id; if (h) { const w = h.verb; if (w === 'spray') add('spray:' + id, p.x, p.z); else if (w === 'torch') add('torch:' + id, p.x, p.z); else if (w === 'wash') add('wash:' + id, p.x, p.z); else if (k === 'drill') add('drill:' + id, p.x, p.z); else if (k === 'chainsaw') add('saw:' + id, p.x, p.z); else { const n = Math.floor(h.t / (k === 'knife' ? .16 : .27)); if ((this.beats ||= {})[id] !== n) { this.beats[id] = n; this.play(k === 'knife' ? 'slice' : 'tap', {}, p.id === S.me ? null : p); } } } else { if (this.beats) delete this.beats[id]; if (k === 'chainsaw') add('sawidle:' + id, p.x, p.z, .55); else if (k === 'rammer') add('ram:' + id, p.x, p.z, .6); } }
    } this.mix();
  }
}
export const sound = new Sound();
export const initSound = S => sound.init(S);
/** 測試用：把一段聲音離線算出來。f(音源) 裡可以呼叫 s.play()、s.loop()、s.mix() */
export async function renderTest(sec, f, sr = 44100) { const s = new Sound(); s.muted = false; s.wire(new OfflineAudioContext(2, Math.ceil(sec * sr), sr)); await f(s); return s.c.startRendering(); }
