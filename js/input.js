// 操作：左搖桿、滑畫面轉視角、衝刺／互動／丟三顆鍵，電腦鍵鼠。
// 手機偶爾會漏送「放開」。這裡每次按下都用 e.touches（真的還在螢幕上的手指）核對舊手指在不在，不在就歸零讓新手指接手；手指按著不動不會被誤放。
const $ = id => document.getElementById(id), lim = (v, a, b) => Math.min(b, Math.max(a, v));

/** 記住每根手指（指標編號 → 觸控編號）。lost(指標編號, 是不是正常放開) */
function watchFingers(lost) {
  const held = new Map(); let fresh = [], retry = []; const gone = (p, now) => { if (held.delete(p)) lost(p, now); }, has = (l, t) => [...l].some(q => q.identifier === t), away = e => [...held].filter(([, t]) => t === null ? !e.touches.length : !has(e.touches, t)).map(([p]) => p);
  addEventListener('pointerdown', e => { if (!e.isTrusted) return; lost(e.pointerId, false); if (e.pointerType !== 'mouse') { held.set(e.pointerId, null); fresh.push(e); } }, true);
  addEventListener('touchstart', e => {
    for (const p of away(e)) gone(p, false); for (const t of e.changedTouches) { for (const [p, i] of [...held]) if (i === t.identifier) gone(p, false); let k = -1, m = 40; fresh.forEach((q, i) => { const d = Math.hypot(q.clientX - t.clientX, q.clientY - t.clientY); if (d < m) { m = d; k = i; } }); if (k >= 0) held.set(fresh.splice(k, 1)[0].pointerId, t.identifier); }
    const l = retry; retry = []; for (const f of l) f(); retry = []; if (e.touches.length === e.changedTouches.length) fresh = [];
  }, { capture: true, passive: true });
  for (const n of ['touchend', 'touchcancel']) addEventListener(n, e => { const l = away(e), now = n === 'touchend'; if (l.length) setTimeout(() => l.forEach(p => gone(p, now)), 60); }, { capture: true, passive: true });
  return (e, f) => { if (e.isTrusted && e.pointerType !== 'mouse') retry.push(f); };
}

export class Input {
  /** on：{ act(按下?), throw(按下?, 要不要丟), dash(), look(dx, dy) } */
  constructor(on) {
    this.on = on; this.live = false; this.x = this.y = 0; this.keys = new Set(); this.role = {}; const stick = $('stick'), knob = $('knob'), view = $('view'), B = { act: $('btnAct'), throw: $('btnThrow'), dash: $('btnDash') }; this.B = B; this.knob = knob; this.stick = stick;
    const again = this.again = watchFingers((p, ok) => { for (const k in this.role) if (this.role[k]?.id === p) this.end(k, ok); });
    /* 位子被佔住時先記著，核對後發現舊手指早就不在，就把這次按下補做一次 */
    const take = (k, e, start) => { if (!this.live || e.button > 0) return; if (this.role[k]) { again(e, () => take(k, e, start)); return; } e.preventDefault(); this.role[k] = { id: e.pointerId, x: e.clientX, y: e.clientY, mouse: e.pointerType === 'mouse' }; try { e.target.setPointerCapture?.(e.pointerId); } catch { } start?.(this.role[k]); };
    stick.addEventListener('pointerdown', e => { e.stopPropagation(); take('stick', e, () => { stick.classList.add('hold'); this.push(e.clientX, e.clientY); }); });
    /* 搖桿外圍一點也算搖桿，拇指不用很準；其他地方是轉視角 */
    view.addEventListener('pointerdown', e => { const r = stick.getBoundingClientRect(), m = 34; if (e.pointerType !== 'mouse' && r.width && !this.role.stick && e.clientX < r.right + m && e.clientX > r.left - m && e.clientY > r.top - m && e.clientY < r.bottom + m) take('stick', e, () => { stick.classList.add('hold'); this.push(e.clientX, e.clientY); }); else take('look', e); });
    for (const k in B) B[k].addEventListener('pointerdown', e => { e.stopPropagation(); take(k, e, () => { B[k].classList.add('down'); k === 'dash' ? on.dash() : on[k](true); }); });
    addEventListener('pointermove', e => { for (const k of ['stick', 'look']) { const r = this.role[k]; if (!r || r.id !== e.pointerId) continue; if (r.mouse && !e.buttons) { this.end(k, false); continue; } if (k === 'stick') this.push(e.clientX, e.clientY); else { const dx = e.clientX - r.x, dy = e.clientY - r.y; r.x = e.clientX; r.y = e.clientY; if (this.live && (dx || dy)) on.look(dx, dy, r.mouse); } } });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) addEventListener(n, e => { for (const k in this.role) if (this.role[k]?.id === e.pointerId) this.end(k, n === 'pointerup'); });
    const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || ''), K = { KeyE: 'act', Space: 'act', KeyF: 'throw', ShiftLeft: 'dash', ShiftRight: 'dash' };
    addEventListener('keydown', e => { if (!this.live || typing() || e.ctrlKey || e.metaKey || e.altKey) return; if (/^(Key[WASD]|Arrow)/.test(e.code)) { this.keys.add(e.code); e.preventDefault(); } const k = K[e.code]; if (!k) return; e.preventDefault(); if (e.repeat || this.role[k]) return; this.role[k] = { id: e.code, key: true }; B[k].classList.add('down'); k === 'dash' ? on.dash() : on[k](true); });
    addEventListener('keyup', e => { this.keys.delete(e.code); const k = K[e.code]; if (k && this.role[k]?.id === e.code) this.end(k, true); });
    const off = () => this.reset(); addEventListener('blur', off); addEventListener('pagehide', off); document.addEventListener('visibilitychange', () => { if (document.hidden) off(); });
    for (const n of ['gesturestart', 'gesturechange', 'contextmenu', 'dragstart', 'selectstart']) document.addEventListener(n, e => { if (this.live && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName || '')) e.preventDefault(); }, { passive: false }); document.addEventListener('touchmove', e => { if (this.live && e.cancelable && !e.target.closest?.('[data-scroll]')) e.preventDefault(); }, { passive: false });
  }
  /** 搖桿推到哪：推到底盤半徑的八成就是全速 */
  push(x, y) { const r = this.stick.getBoundingClientRect(), R = Math.max(24, r.width / 2), dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height / 2), l = Math.hypot(dx, dy), k = l > R * .8 ? R * .8 / l : 1; this.knob.style.transform = `translate(${dx * k}px,${dy * k}px)`; const m = Math.min(1, l / (R * .8)), d = m < .14 ? 0 : m; this.x = l ? dx / l * d : 0; this.y = l ? dy / l * d : 0; }
  end(k, ok) { const r = this.role[k]; if (!r) return; this.role[k] = null; if (k === 'stick') { this.x = this.y = 0; this.knob.style.transform = ''; this.stick.classList.remove('hold'); } else if (k !== 'look') { this.B[k].classList.remove('down'); if (k === 'act') this.on.act(false); if (k === 'throw') this.on.throw(false, ok); } }
  /** 全部放開：失焦、切到背景、暫停、換畫面 */
  reset() { this.keys.clear(); for (const k in this.role) this.end(k, false); this.x = this.y = 0; }
  enable(v) { if (this.live === v) return; if (!v) this.reset(); this.live = v; }
  /** 移動方向：x 右、y 前，長度 0～1 */
  read() { const K = this.keys; if (K.size) { const x = (K.has('KeyD') || K.has('ArrowRight') ? 1 : 0) - (K.has('KeyA') || K.has('ArrowLeft') ? 1 : 0), y = (K.has('KeyW') || K.has('ArrowUp') ? 1 : 0) - (K.has('KeyS') || K.has('ArrowDown') ? 1 : 0), l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; } return { x: this.x, y: -this.y }; }
  held(k) { return !!this.role[k]; }
}
