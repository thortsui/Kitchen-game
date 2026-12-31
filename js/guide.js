// 第一次玩的教學：帶玩家做出第一份沙拉。nextStep() 是純函式，每次都從現在的遊戲狀態決定下一步，
// 所以不照順序、東西被隊友拿走、燒焦、摔碎都接得下去；看過或略過就記在存檔裡。
import { KINDS } from './config.js';
import { layoutOf } from './layout.js';
import { dishOf, nameOf, isFood, isPan } from './rules.js';
import { el } from './ico.js';

const DISH = 'salad', $ = i => document.getElementById(i), vals = Object.values, NEED = dishOf(DISH).parts, fits = (i, [k, c, h]) => i.kind === k && i.cut === c && i.cook === h;
export const STEPS = ['拿雞肉', '煎熟', '放上菜板', '切碎', '裝盤', '切蔬菜和番茄', '出餐'];
/** 現在該做什麼：{ n 第幾大步 0～6, text, ref 要對準的東西 } */
export function nextStep(state, meId) {
  const me = state.players[meId], held = me.held, L = layoutOf(state).cells, C = state.cells, near = l => { let b = null, d = 1e9; for (const id of l) { const [x, , z] = L[id].pos, e = Math.hypot(x - me.x, z - me.z) + (L[id].zone || L[id].corner ? 4 : 0); if (e < d) { d = e; b = id; } } return b; };
  const ids = f => Object.keys(C).filter(id => L[id] && !C[id].fire && f(C[id].item, L[id], C[id])), at = (f, all) => { const id = near(ids(f)); return id && 'cell:' + id; }, src = k => 'cell:' + near(Object.keys(L).filter(id => L[id].type === 'source' && L[id].kind === k)), floor = f => { const l = vals(state.loose).find(l => !l.v && !l.out && f(l.item)); return l ? 'floor:' + l.item.id : null; };
  const free = at((i, c) => !i && c.type === 'counter'), burner = at((i, c) => !i && c.type === 'stove'), bin = 'cell:trash', step = (n, text, ref) => ({ n, text, ref: ref || null }), full = '檯面都滿了，';
  /** 放下手上的東西；檯面全滿時改成丟掉、洗掉、放回架子，都不行才丟地上 */
  const down = (n, w = '') => { const v = KINDS[held.kind]; if (held.kind === 'fence') return step(n, `${w}找一塊空地放下圍欄`, 'ground'); if (v.type === 'odd') return step(n, `這份沙拉用不到${v.name}，丟進垃圾桶`, bin); if (v.rack && !held.dirty && !held.items.length) return step(n, `${w}把${v.name}放回盤碗架`, 'cell:' + v.rack); if (free) return step(n, `${w}對準空檯面，放下${nameOf(held)}`, free); if (v.type === 'food') return step(n, full + '丟進垃圾桶', bin); if (v.rack) return held.dirty ? step(n, full + '拿去水槽洗', 'cell:sink') : step(n, full + '先倒掉', bin); return step(n, full + '按「丟」先放到地上'); };
  const items = i => i.items || [], plateOk = p => p.kind === 'plate' && !p.dirty && items(p).length > 0 && NEED.filter(n => items(p).some(i => fits(i, n))).length === items(p).length, board = f => at(i => i?.kind === 'board' && f(items(i))), empty = board(l => !l.length);
  /* 火最優先 */
  const fire = near(Object.keys(C).filter(id => C[id].fire)); if (fire) { if (held?.kind === 'extinguisher') return step(1, '對準火，按住「滅火」', 'cell:' + fire); if (held) return step(1, '著火了！按「丟」先放開手上的東西'); return step(1, '著火了！去拿滅火器', at(i => i?.kind === 'extinguisher') || floor(i => i.kind === 'extinguisher')); }
  /* 盤子：手上的優先，再來是檯面上裝得最對的 */
  const plates = ids(i => i && plateOk(i)).sort((a, b) => items(C[b].item).length - items(C[a].item).length), mine = held && (plateOk(held) || (held.kind === 'plate' && !held.dirty && !items(held).length)), plate = mine ? held : plates.length ? C[plates[0]].item : null, has = n => !!plate && items(plate).some(i => fits(i, n)), [veg, tom, hen] = NEED;
  const ready = n => at(i => i && (i.kind === 'board' || isPan(i) ? items(i).length === 1 && fits(items(i)[0], n) : fits(i, n))), raw = ([k, , h]) => i => i.kind === k && i.cut === 'whole' && i.cook === h, onBoard = n => board(l => l.length && raw(n)(l[0])), guest = vals(state.guests).find(g => g.dish === DISH && g.state === 'wait' && !C['bar' + g.seat]?.item) || null;
  const done = !has(hen) ? 0 : 5, big = n => n === hen ? 4 : 5;
  /* ===== 手上有東西 ===== */
  if (held) {
    if (mine) {
      const get = [hen, veg, tom].find(n => !has(n) && ready(n)); if (NEED.every(has)) return guest ? step(6, '沙拉完成！端給點沙拉的客人', 'guest:' + guest.seat) : step(6, '沙拉完成！等點沙拉的客人坐下'); if (get) return step(big(get), `對準${nameOf({ kind: get[0], cut: get[1], cook: get[2] })}，裝進盤子`, ready(get)); return down(has(hen) ? 5 : 4, items(held).length ? '裝好了！' : '');
    }
    if (held.kind === 'plate' || held.kind === 'bowl') return held.dirty ? step(4, '到水槽按住清洗', 'cell:sink') : items(held).length ? step(4, `這${held.kind === 'bowl' ? '碗' : '盤'}不是沙拉，倒掉重來`, bin) : down(done);
    if (isFood(held)) {
      const n = NEED.find(n => n[0] === held.kind), text = nameOf(held); if (!n || held.cook === 'burnt' || held.cut === 'mashed') return n ? step(n === hen ? 0 : 5, `${text}不能做沙拉，丟進垃圾桶`, bin) : step(done, `這份沙拉用不到${text}，丟進垃圾桶`, bin);
      if (has(n) || ready(n) || onBoard(n)) return step(done, `${KINDS[held.kind].name}已經有了，丟進垃圾桶`, bin); if (fits(held, n)) { const p = at(i => i && i.kind === 'plate' && !i.dirty && (plateOk(i) || !items(i).length)); return p ? step(big(n), `把${text}放進盤子`, p) : down(big(n)); }
      if (n === hen && held.cook === 'raw') { const pan = at((i, c) => i?.kind === 'pan' && c.type === 'stove' && !items(i).length) || at(i => i?.kind === 'pan' && !items(i).length) || at(i => i?.kind === 'pot' && !items(i).length); return pan ? step(1, `把雞肉放進${KINDS[C[pan.slice(5)].item.kind].name}煎`, pan) : down(1, '鍋子都有東西，先'); }
      if (n !== hen && held.cook === 'cooked') return step(5, `沙拉要生的${KINDS[held.kind].name}，這個丟掉`, bin); return empty ? step(n === hen ? 2 : 5, `把${text}放到空的菜板上`, empty) : down(n === hen ? 2 : 5, '菜板都滿了，先');
    }
    if (isPan(held)) {
      const l = items(held); if (!l.length) return burner ? step(3, '把鍋子放回爐口', burner) : down(3); if (l.length === 1 && l[0].kind === 'chicken' && l[0].cook === 'cooked' && !has(hen)) { if (l[0].cut === 'whole') return empty ? step(2, '把煎好的雞肉倒在空菜板上', empty) : down(2, '菜板都滿了，先'); if (l[0].cut === 'chopped') { const p = at(i => i && i.kind === 'plate' && !i.dirty && (plateOk(i) || !items(i).length)); return p ? step(4, '把雞肉碎倒進盤子', p) : down(4); } }
      if (l.some(i => i.cook === 'burnt')) return step(0, '焦掉了，倒進垃圾桶', bin); return l.some(i => i.kind === 'chicken' && i.cook === 'raw') ? burner ? step(1, '把鍋子放回爐口繼續煎', burner) : down(1) : step(0, '這鍋用不到，倒進垃圾桶', bin);
    }
    if (held.kind === 'knife') { const n = [hen, veg, tom].find(n => !has(n) && !ready(n) && onBoard(n)); return n ? step(n === hen ? 3 : 5, `對準${nameOf({ kind: n[0], cut: 'whole', cook: n[2] })}，按住「切」`, onBoard(n)) : down(has(hen) || ready(hen) ? done || 4 : 3, '切好了！'); }
    if (held.kind === 'board') { const i = items(held)[0], n = i && NEED.find(n => fits(i, n)), p = n && !has(n) && at(i => i && i.kind === 'plate' && !i.dirty && (plateOk(i) || !items(i).length)); if (p) return step(big(n), `把${nameOf(i)}倒進盤子`, p); const pan = i?.kind === 'chicken' && i.cut === 'chopped' && i.cook === 'raw' && !has(hen) && (at((i, c) => i && isPan(i) && c.type === 'stove' && !items(i).length) || at(i => i && isPan(i) && !items(i).length)); if (pan) return step(1, '把生雞肉碎倒進鍋子煎', pan); return i && i.cut !== 'whole' && (!n || has(n) || ready(n)) ? step(big(n || hen), `這份沙拉用不到${nameOf(i)}，倒進垃圾桶`, bin) : down(i ? big(n || hen) : 2); }
    return down(done, held.kind === 'fence' ? '' : '先');
  }
  /* ===== 空手 ===== */
  if (NEED.every(has)) return step(6, '拿起裝好的沙拉', 'cell:' + plates[0]); const get = n => ready(n);
  if (!free) { const x = at((i, c) => i && c.type === 'counter' && i !== plate && (KINDS[i.kind].rack || ['food', 'odd'].includes(KINDS[i.kind].type)) && !NEED.some(n => !has(n) && fits(i, n))); if (x) return step(done, `${full}先清掉${nameOf(C[x.slice(5)].item)}`, x); const y = burner && at((i, c) => i && c.type === 'counter' && isPan(i) && !items(i).length); if (y) return step(done, `${full}先拿起${nameOf(C[y.slice(5)].item)}，放回爐口`, y); }
  if (!empty && NEED.some(n => !has(n) && !ready(n) && !onBoard(n))) { const keep = NEED.filter(n => !has(n)).map(n => ready(n) || onBoard(n)), x = near(ids(i => i?.kind === 'board').filter(id => !keep.includes('cell:' + id))); if (x) return step(done, `菜板都滿了，先清掉${nameOf(items(C[x].item)[0])}`, 'cell:' + x); const f = floor(i => i.kind === 'board'); if (f) return step(2, '撿起地上的菜板', f); }
  const cook = n => {   // 這一份還沒切好：下一步
    const b = onBoard(n); if (b) { const k = at(i => i?.kind === 'knife') || floor(i => i.kind === 'knife'); return step(n === hen ? 3 : 5, k ? '拿起菜刀' : '刀子都被拿走了，等一下或請隊友幫忙切', k); }
    const w = at(i => i && raw(n)(i)) || floor(raw(n)); if (w) return step(n === hen ? 2 : 5, `拿起${nameOf({ kind: n[0], cut: 'whole', cook: n[2] })}`, w);
    if (n === hen) {
      const mine = f => (i, c) => i && isPan(i) && items(i).length === 1 && items(i)[0].kind === 'chicken' && f(items(i)[0], c), ok = at(mine(i => i.cook === 'cooked' && i.cut !== 'mashed')); if (ok) return step(2, `雞肉熟了！拿起${KINDS[C[ok.slice(5)].item.kind].name}`, ok); const on = at(mine((i, c) => i.cook === 'raw' && c.type === 'stove')); if (on) return step(1, '雞肉在煎了，等圓圈變成綠色勾勾', on); const off = at(mine(i => i.cook === 'raw')); if (off) return step(1, '把鍋子拿回爐口', off);
      const r = at(i => i && i.kind === 'chicken' && i.cook === 'raw') || floor(i => i.kind === 'chicken' && i.cook === 'raw') || board(l => l[0]?.kind === 'chicken' && l[0].cook === 'raw' && l[0].cut !== 'mashed'); if (!at(i => i && isPan(i) && !items(i).length)) { const d = at(i => i && isPan(i) && items(i).some(i => i.cook === 'burnt')) || at(i => i && isPan(i) && items(i).length); if (d) return step(0, '鍋子都用掉了，先拿一個去倒掉', d); const f = floor(isPan); if (f) return step(1, '撿起地上的鍋子', f); } return r ? step(1, '拿起生雞肉去煎', r) : step(0, '到冰箱拿雞肉', src('chicken'));
    }
    return step(5, `到木箱拿${KINDS[n[0]].name}`, src(n[0]));
  };
  /* 菜板不夠用：先把板子上還沒切的切完，再把切好的裝盤，空出菜板 */
  const stuck = !empty && NEED.some(n => !has(n) && !ready(n) && !onBoard(n)); if (stuck) { const n = NEED.find(n => !has(n) && !ready(n) && onBoard(n)); if (n) return cook(n); }
  if (!stuck || !NEED.some(n => !has(n) && ready(n))) {
    if (!has(hen) && !get(hen)) return cook(hen); if (has(hen)) for (const n of [veg, tom]) if (!has(n) && !get(n)) return cook(n);
  }
  return plates.length ? step(has(hen) ? 5 : 4, '拿起盤子來裝', 'cell:' + plates[0]) : step(4, '拿一個乾淨的盤子', C.rack_plate?.stack?.length ? 'cell:rack_plate' : at(i => i?.kind === 'plate' && !i.dirty && !items(i).length) || at(i => i?.kind === 'plate'));
}

export class Guide {
  constructor(S, hud) { this.S = S; this.hud = hud; this.on = false; this.tried = false; this.t = 0; this.arrow = null; $('tskip').addEventListener('click', () => this.finish(false)); }
  /** 進店時呼叫：沒看過、而且還在第一間廚房才教 */
  begin(force = false) { const S = this.S; if (this.on || !S.self || (!force && (S.saves.load().tut || S.state.total >= 30))) return false; this.on = true; this.t = 0; this.from = { x: S.self.x, z: S.self.z, yaw: S.self.yaw }; this.moved = force; this.is = ''; $('teach').hidden = false; return true; }
  stop() { this.on = false; $('teach').hidden = true; this.arrow?.remove(); this.arrow = null; this.hud.edge('way', null); this.hud.boxAt = 0; }
  finish(done) { if (!this.on) return; this.stop(); this.S.saves.taught(); this.hud.note(done ? '第一份沙拉完成！接下來看客人點什麼就做什麼' : '教學已略過，設定裡可以再看一次', done ? 'gold' : '', 'guide', null, 5); }
  event(e) { if (this.on && e.t === 'serve' && e.p === this.S.me) this.finish(true); }
  frame({ project, dt }) {
    if (!this.on) return; const { S } = this, me = S.self; if (!me) return; this.t -= dt; if (!this.moved && (Math.hypot(me.x - this.from.x, me.z - this.from.z) > .7 || me.held)) this.moved = true;
    if (this.t <= 0 || !this.step) { this.t = .15; this.step = this.moved ? nextStep(S.state, S.me) : { n: 0, text: document.body.dataset.touch === '0' ? '按 W、A、S、D 走路，按住滑鼠拖曳轉視角' : '左手拇指推搖桿走路，滑畫面轉視角', ref: null }; const s = this.step, sig = s.n + s.text; if (sig !== this.is) { this.is = sig; $('tnum').textContent = this.moved ? `第一份沙拉 ${s.n + 1}／${STEPS.length}　${STEPS[s.n]}` : '第一份沙拉'; $('ttext').textContent = s.text; this.hud.boxAt = 0; } }
    const p = this.spot(this.step.ref), q = p && project(...p), see = q && q.visible && q.x > 14 && q.x < innerWidth - 14 && q.y > 40 && q.y < innerHeight - 10; if (see) { this.arrow ||= $('marks').appendChild(el('div', 'arrow')); this.arrow.style.transform = `translate(${q.x.toFixed(1)}px,${(q.y - 4 + Math.sin(performance.now() / 160) * 4).toFixed(1)}px)`; } else { this.arrow?.remove(); this.arrow = null; } this.hud.edge('way', p && !see ? this.hud.side(p[0], p[2]) : null, 'way', '在這邊');
  }
  spot(ref) { if (!ref) return null; const s = this.S.state, [t, id] = ref.split(':'); if (t === 'cell') { const c = layoutOf(s).cells[id]; return c && [c.pos[0], c.pos[1] + .3, c.pos[2]]; } if (t === 'floor') { const l = s.loose[id]; return l && [l.x, .35, l.z]; } if (t === 'guest') { const c = layoutOf(s).cells['bar' + id]; return c && [c.pos[0], c.pos[1] + .25, c.pos[2]]; } return null; }
}
