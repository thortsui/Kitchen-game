// 規則：物品、料理、解鎖、互動。全部是純函式，不改狀態、不碰畫面。
// 畫面的按鈕文字和房主的執行都呼叫 look()／interact()，只有這一套判斷；真正改狀態的在 sim.js。
import { KINDS, DISHES, ZONES, BUILD_STEPS, HEAT, TORCH, MOVE, PAINTS, PAINT_TIME, WASH } from './config.js';
import { CELLS, SEATS, layoutOf, stageOf, fenced, fenceSpot, fenceFits, guestAt } from './layout.js';

/* ================= 物品 ================= */
export const kindOf = it => KINDS[it.kind];
export const isFood = it => kindOf(it).type === 'food';
export const isVessel = it => kindOf(it).type === 'vessel';
export const isPan = it => !!kindOf(it).cook;
export const isWare = it => !!kindOf(it).rack;
/** 能放進鍋、盤、碗的：食材、怪材料、可以當材料的工具（磚頭） */
export const isPart = it => isFood(it) || !!kindOf(it).odd;
/** 會被加熱的 */
export const cooks = isFood;
/** 還是整塊、可以處理的 */
export const workable = it => isFood(it) && !!kindOf(it).cut && it.cut === 'whole';
/** 這一格或這樣東西裡所有的料（檯面上的碎料算它自己） */
export const partsOf = it => !it ? [] : isVessel(it) ? it.items || [] : isPart(it) ? [it] : [];
/** 顯示用的名稱，例如「熟雞肉碎」「薯泥」「生肉排」 */
export function nameOf(it) {
  const k = kindOf(it); if (!isFood(it)) return (it.dirty ? '髒' : '') + k.name; const cut = it.cut || 'whole', base = cut === 'mashed' ? k.mash || k.name + '泥' : cut === 'chopped' ? (k.bits || k.name) + '碎' : k.name;
  return (it.cook === 'burnt' ? '焦' : it.cook === 'cooked' && !k.any ? '熟' : it.cook !== 'cooked' && k.meat ? '生' : '') + base;
}
/** 料理的一份組成 → 顯示名稱 */
export const partName = ([kind, cut, cook]) => nameOf({ kind, cut, cook });

/* ================= 解鎖：都看累計營業額，只增不減 ================= */
export const dishOf = id => DISHES.find(d => d.id === id);
const FROM = {}; for (const k in KINDS) { const l = DISHES.filter(d => d.parts.some(p => p[0] === k)).map(d => d.at); FROM[k] = KINDS[k].type === 'food' && l.length ? Math.min(...l) : 0; }
/** 這種食材要多少總額才開放（工具沒有個別門檻，跟著分區出現，見 ZONES） */
export const needOf = kind => FROM[kind];
export const isOpen = (kind, total) => total >= FROM[kind];
/** 已開放的料理，照解鎖順序 */
export const openDishes = total => DISHES.filter(d => total >= d.at).sort((a, b) => a.at - b.at);
/** 所有會解鎖的東西，照總額排：[{what:'dish'|'food'|'zone', id, name, at}] */
export const UNLOCKS = [...DISHES.map(d => ({ what: 'dish', id: d.id, name: d.name, at: d.at })), ...Object.keys(KINDS).filter(k => FROM[k] > 0).map(k => ({ what: 'food', id: k, name: KINDS[k].name, at: FROM[k] })), ...ZONES.map(z => ({ what: 'zone', id: z.id, name: z.name, at: z.at }))].sort((a, b) => a.at - b.at);
/** 畫面的大目標：下一區和進度。全部蓋好回傳 null。k＝0～1，step＝工地外觀第幾段（0～BUILD_STEPS-1） */
export function goalOf(total) { const n = stageOf(total), z = ZONES[n]; if (!z) return null; const from = n ? ZONES[n - 1].at : 0, k = Math.max(0, Math.min(1, (total - from) / (z.at - from))); return { zone: z.id, name: z.name, now: total, at: z.at, k, step: Math.min(BUILD_STEPS - 1, Math.floor(k * BUILD_STEPS)) }; }

/* ================= 出餐判定：唯一的判斷點 ================= */
const key = (kind, cut, cook) => `${kind}|${cut}|${KINDS[kind].any && cook !== 'burnt' ? 'raw' : cook}`;
/** 盤子裡的東西合不合這道料理。怪材料和油漆不影響判定，只決定客人的反應。
 *  回傳 {ok, ware 餐具對不對, missing[名稱], extra[名稱], reacts[{react,kind,time,color?}]} */
export function judge(dish, plate) {
  const items = (plate.items || []), left = new Map(), missing = [], extra = []; for (const p of dish.parts) { const k = key(...p); left.set(k, (left.get(k) || 0) + 1); }
  for (const it of items) { if (kindOf(it).odd) continue; const k = key(it.kind, it.cut, it.cook), n = left.get(k) || 0; if (n) left.set(k, n - 1); else extra.push(nameOf(it)); }
  for (const p of dish.parts) { const k = key(...p), n = left.get(k); if (n) { missing.push(partName(p)); left.set(k, n - 1); } }
  const ware = plate.kind === dish.ware; return { ok: ware && !plate.dirty && !missing.length && !extra.length, ware, missing, extra, reacts: reactsOf(items) };
}
/** 吃下去的反應：每種怪材料一個、每種油漆顏色一個 */
export function reactsOf(items) {
  const o = [], seen = new Set(); for (const it of items) { const d = kindOf(it).odd; if (d && !seen.has(it.kind)) { seen.add(it.kind); o.push({ react: d.react, kind: it.kind, time: d.time }); } if (it.paint != null && !seen.has('p' + it.paint)) { seen.add('p' + it.paint); o.push({ react: 'dye', kind: 'paint', time: PAINT_TIME, color: it.paint }); } } return o;
}
const tally = l => { const m = new Map(); for (const n of l) m.set(n, (m.get(n) || 0) + 1); return [...m].map(([n, c]) => c > 1 ? `${n}×${c}` : n).join('、'); };
const whyNot = (d, j) => !j.ware ? `要用${KINDS[d.ware].name}裝` : [j.missing.length && '缺 ' + tally(j.missing), j.extra.length && '多 ' + tally(j.extra)].filter(Boolean).join('；');

/* ================= 對準的東西 ================= */
/** ref：'cell:b1'、'guest:座位'、'player:編號'、'floor:物品編號'、'ground'（手上圍欄要放的地面）。
 *  回傳描述：{type, cell?, item?, stack?, fire?, guest?, held?, safe?, spot?, dist, blocked}；不存在回傳 null */
export function targetOf(state, ref, me) {
  if (typeof ref !== 'string') return null; const p = state.players[me], [type, id] = ref.split(':'), far = (x, z) => p ? Math.hypot(p.x - x, p.z - z) : 0, own = (o, k) => k !== undefined && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null;
  if (type === 'ground') { if (!p) return null; const spot = fenceSpot(p); return { type, spot, fits: fenceFits(spot, state), dist: 0 }; }
  if (type === 'cell' || type === 'guest') {
    const L = layoutOf(state).cells, cell = type === 'cell' ? own(L, id) : own(SEATS, id) && CELLS[SEATS[id].cell]; if (!cell || (type === 'guest' && !own(state.guests, id))) return null; const c = state.cells[cell.id] || {}, [x, , z] = cell.pos;
    return { type: 'cell', cell, item: c.item || null, stack: c.stack || null, fire: c.fire || null, guest: cell.type === 'bar' ? own(state.guests, String(cell.seat)) : null, dist: far(x, z), blocked: !!cell.site && !!p && fenced(p.x, p.z, x, z, state) };
  }
  if (type === 'player') { const q = own(state.players, id); return !q || +id === +me ? null : { type, id: q.id, held: q.held, safe: state.time < (q.safe || 0), dist: far(q.x, q.z) }; }
  if (type === 'floor') { const l = own(state.loose, id); return !l || l.v || l.out ? null : { type, item: l.item, dist: far(l.x, l.z) }; } return null;
}

/* ================= 互動表 ================= */
const no = (why, label = '互動', more) => ({ ok: false, verb: null, label, why, ...more });
const yes = (verb, label, more) => ({ ok: true, verb, label, ...more });
const name = it => nameOf(it), room = c => kindOf(c).max - (c.items || []).length, burnt = c => isPan(c) && (c.items || []).some(i => i.cook === 'burnt');
const lockOf = (kind, total) => isOpen(kind, total) ? null : { now: total, need: needOf(kind) };
const locked = (kind, lock) => no(`${KINDS[kind].name}還沒解鎖（${lock.now}／${lock.need}）`, '未解鎖', { lock });
/** 手上的東西 held（空手是 null）對 T（targetOf 的結果）會發生什麼。
 *  ctx：{ total 解鎖總額, reach 搆得到的距離, thrown 是飛過來的，不是手拿的 }
 *  回傳 {ok, verb 內部動作, label 按鈕文字, why? 不行的原因, hold? 要按住幾秒（Infinity＝一直按）, tool? 用到的工具表, lock?} */
export function interact(held, T, ctx = {}) {
  if (!T) return no('沒有對準東西'); const total = ctx.total || 0; if (T.dist > (ctx.reach ?? MOVE.reach)) return no('太遠了，走近一點');
  if (T.type === 'ground') return !held || held.kind !== 'fence' ? no('沒有對準東西') : T.fits ? yes('fence', '放下') : no('這裡放不下圍欄', '放下');
  if (T.type === 'floor') return held ? no('手上已經有東西', '拿起') : yes('pick', '拿起');
  if (T.type === 'player') {
    if (held && kindOf(held).tool?.paint) return yes('splash', kindOf(held).tool.verb2, { tool: kindOf(held).tool });
    if (held && T.held) return no('兩個人手上都有東西', '遞給他'); if (held) return yes('pass', '遞給他'); if (!T.held) return no('他手上沒有東西', '搶過來'); return T.safe ? no('他剛剛才被搶過，等一下', '搶過來') : yes('steal', '搶過來');
  }
  const { cell, item } = T;
  if (T.fire) return held && held.kind === 'extinguisher' && !ctx.thrown ? yes('spray', '滅火', { hold: Infinity }) : no('著火了！用滅火器', '著火了');
  if (T.blocked && !ctx.thrown) return no('被圍欄擋住了，先搬開');
  switch (cell.type) {
    case 'source': { const lock = lockOf(cell.kind, total); if (lock) return locked(cell.kind, lock); return held ? no('手上已經有東西', '拿起') : yes('take', '拿起'); }
    case 'rack': if (!held) return T.stack && T.stack.length ? yes('grab', '拿起') : no(`${KINDS[cell.kind].name}都拿走了`, '拿起'); return held.kind !== cell.kind ? no(`這裡只放${KINDS[cell.kind].name}`, '放回去') : held.dirty ? no('先洗乾淨', '放回去') : held.items?.length ? no('先清空', '放回去') : yes('put', '放回去');
    case 'home': if (!held) { if (!item) return no(`${KINDS[cell.kind].name}被拿走了`, '拿起'); return yes('grab', '拿起'); } return held.kind === cell.kind && !item ? yes('put', '放回去') : no(`這裡只放${KINDS[cell.kind].name}`, '放下');
    case 'sink': if (!held) return no('拿髒盤子來洗', '清洗'); if (held.dirty) return ctx.thrown ? no('') : yes('wash', '清洗', { hold: WASH }); if (isVessel(held) && held.items?.length) return yes('dump', '倒掉'); return no(isVessel(held) ? '已經很乾淨了' : '這個不用洗', '清洗');
    case 'trash': if (!held) return no('手上沒有東西', '丟掉'); if (isPart(held) && kindOf(held).type !== 'tool') return yes('trash', '丟掉'); if (isVessel(held) && held.items?.length) return yes('dump', '倒掉'); return no(isVessel(held) ? '裡面沒有東西' : '工具不能丟掉', '丟掉');
    case 'bar': return bar(held, T);
    default: return surface(held, T, ctx);
  }
}
function bar(held, { item, guest: g }) {
  if (held && kindOf(held).tool?.paint && g) return yes('splash', kindOf(held).tool.verb2, { tool: kindOf(held).tool });
  if (g && g.state === 'eat') return no('客人正在吃', '出餐'); if (!held) return item ? yes('grab', '拿起') : no('這裡沒有東西', g ? '出餐' : '拿起');
  if (!isWare(held)) return no('這裡是客人的位子', '放下'); if (!g || g.state !== 'wait') return no('還沒有客人', '出餐'); if (held.dirty) return no('髒的餐具不能出餐', '出餐'); if (!held.items?.length) return no('裡面沒有東西', '出餐');
  const d = dishOf(g.dish), j = judge(d, held); if (!j.ok) return no(whyNot(d, j), '出餐', { shake: true, judge: j }); return item ? no('先把前面的髒餐具收走', '出餐') : yes('serve', '出餐', { judge: j });
}
function surface(held, { cell, item }, ctx) {
  if (!held) { if (!item) return no('這裡沒有東西', '拿起'); if (item.kind === 'board' && item.items?.length && item.items[0].cut === 'whole') return yes('food', '拿起'); return yes('grab', '拿起'); }
  if (held.kind === 'fence') return no('圍欄要放在地上', '放下');
  if (!item) return cell.type === 'stove' && !isPan(held) ? no('爐口只能放鍋子', '放下') : yes('put', '放下');
  const box = isVessel(item), tool = ctx.thrown ? null : kindOf(held).tool, inside = partsOf(item);
  /* 工具：照資料表 */
  if (tool) {
    if (tool.heat) return inside.some(cooks) ? yes('torch', tool.verb, { hold: Infinity, tool }) : no('沒有可以烤的東西', tool.verb);
    if (tool.paint) return inside.length ? yes('dye', tool.verb, { tool }) : no('沒有東西可以上漆', tool.verb);
    if (!held.items?.length && tool.targets.includes(item.kind) && inside.some(workable)) return yes('work', tool.verb, { tool, ...(tool.time > 0 && { hold: tool.time }) });
  }
  /* 手上是料 */
  if (isPart(held)) {
    if (item.kind === 'board') { if (tool && inside.length) return no(cantWork(inside, tool), tool.verb); return !isFood(held) ? no(`${name(held)}不能放在菜板上`, '放上去') : inside.length ? no('菜板上已經有東西', '放上去') : yes('add', '放上去'); }
    if (!box) return no(tool ? '要放在菜板或碗裡' : '這裡已經有東西了', tool ? tool.verb : '放下'); const w = full(item, 1); return w ? no(w, '放進去') : yes('add', '放進去');
  }
  /* 手上是裝東西的 */
  if (isVessel(held)) {
    const mine = held.items || [];
    if (held.kind === 'board') {
      if (mine.length) { if (!box || item.kind === 'board') return no('要倒進鍋子、盤子或碗', '倒進去'); if (mine[0].cut === 'whole') return no('先切碎或拍扁', '倒進去'); const w = full(item, mine.length); return w ? no(w, '倒進去') : yes('pour', '倒進去'); }
      return no(item.kind === 'board' && inside.length ? cantWork(inside, kindOf(held).tool) : '這裡已經有東西了', item.kind === 'board' ? '拍扁' : '放下');
    }
    if (held.dirty) return no('先洗乾淨', '裝起來'); if (!box) return !inside.length ? no('這裡已經有東西了', '放下') : (w => w ? no(w, '裝起來') : yes('scoop', '裝起來'))(full(held, 1));
    if (isPan(held)) {
      if (!mine.length) return no(item.kind === 'board' && inside.length ? '拿菜板過來倒進鍋子' : '鍋子裡沒有東西', '倒進去'); if (isPan(item)) return no('要倒進盤子或碗', '倒進去');
      if (item.kind === 'board') return inside.length ? no('菜板上已經有東西', '倒進去') : mine.length > 1 || !isFood(mine[0]) || mine[0].cut === 'mashed' ? no('菜板只能放一塊固體', '倒進去') : yes('pour', '倒進去'); const w = full(item, mine.length); return w ? no(w, '倒進去') : yes('pour', '倒進去');
    }
    if (isWare(item)) return no('這裡已經有東西了', '放下'); if (!inside.length) return no('裡面沒有東西可以裝', '裝起來'); const w = full(held, inside.length); return w ? no(w, '裝起來') : yes('scoop', '裝起來');
  }
  if (tool) return no(box && inside.length && tool.targets.includes(item.kind) ? cantWork(inside, tool) : inside.length ? `要放在${tool.targets.map(k => KINDS[k].name).join('或')}裡` : '這裡沒有東西可以處理', tool.verb); return no('這裡已經有東西了', '放下');
}
const full = (c, n) => c.dirty ? '先洗乾淨' : burnt(c) ? '焦掉了，先倒掉' : room(c) < n ? `${name(c)}裝不下了` : '';
const cantWork = (l, tool) => { const f = l.find(i => isFood(i)); return !f ? '這個弄不碎' : f.cut !== 'whole' ? '已經處理好了' : `${KINDS[f.kind].name}不能${tool.verb}`; };
/** 看一眼：對準 ref 時按鈕要顯示什麼。畫面和房主都用這個 */
export const look = (state, me, ref, reach = MOVE.reach) => { const p = state.players[me]; return p ? interact(p.held, targetOf(state, ref, me), { total: state.total, reach }) : no('還沒進店'); };

/* ================= 瞄準 ================= */
/** 每個可以對準的東西現在的位置：[{ref, x, y, z}] */
export function spots(state, me) {
  const o = [], L = layoutOf(state).cells; for (const id in L) { const c = L[id]; if (c.type === 'bar' && !state.guests[c.seat] && !state.cells[id]?.item) continue; o.push({ ref: 'cell:' + id, x: c.pos[0], y: c.pos[1] + .08, z: c.pos[2] }); }
  for (const s in state.guests) { const g = state.guests[s]; if (g.state === 'wait' || g.state === 'eat') { const p = guestAt(g); o.push({ ref: 'guest:' + s, x: p.x, y: 1.35, z: p.z }); } }
  for (const k in state.players) { const q = state.players[k]; if (+k !== +me && q.on) o.push({ ref: 'player:' + k, x: q.x, y: 1.25, z: q.z }); } for (const k in state.loose) { const l = state.loose[k]; if (!l.v && !l.out) o.push({ ref: 'floor:' + k, x: l.x, y: l.item.kind === 'fence' ? .6 : .1, z: l.z }); } return o;
}
/** 準心指到什麼：在搆得到的東西裡挑和視線夾角最小的。沒有就回傳 null；手上是圍欄時回傳 'ground' */
export function aim(state, me, { yaw, pitch }, cone = .42) {
  const p = state.players[me]; if (!p) return null; const c = Math.cos(pitch), d = [-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c]; let best = null, min = cone;
  for (const s of spots(state, me)) { const x = s.x - p.x, y = s.y - MOVE.eye, z = s.z - p.z, flat = s.ref.startsWith('guest') ? 0 : Math.hypot(x, z); if (flat > MOVE.reach) continue; if (s.ref.startsWith('guest') && Math.hypot(x, CELLS['bar' + s.ref.slice(6)].pos[2] - p.z) > MOVE.reach) continue; const a = Math.acos(Math.max(-1, Math.min(1, (x * d[0] + y * d[1] + z * d[2]) / (Math.hypot(x, y, z) || 1)))); if (a < min) { min = a; best = s.ref; } }
  return p.held?.kind === 'fence' && !best?.startsWith('player') ? 'ground' : best;
}

/* ================= 給 sim 用的小計算 ================= */
/** 加料之後鍋子的加熱秒數往回拉 */
export function heatAfter(pan, had, added) {
  const D = kindOf(pan).cook, all = pan.items.filter(cooks); if (!all.length) return 0; if (all.some(i => i.cook === 'burnt')) return D + HEAT.burn; if (!had) return all.every(i => i.cook === 'cooked') ? D : 0; return Math.min(pan.heat || 0, D) * had / (had + added);
}
/** 噴火槍燒到第幾秒了：沒燒過就看現在的熟度 */
export const torchHeat = it => Math.max(it.heat || 0, it.cook === 'burnt' ? TORCH.cook + TORCH.burn : it.cook === 'cooked' ? TORCH.cook : 0);
export const paintOf = i => PAINTS[i] || PAINTS[0];
/** 飛行中的位置（t 是遊戲時間）；停著的就是它的位置 */
export const flyAt = (l, t, g = 9.8) => { if (!l.v) return { x: l.x, y: l.y, z: l.z }; const d = Math.max(0, t - l.t0); return { x: l.x + l.v[0] * d, y: l.y + l.v[1] * d - g / 2 * d * d, z: l.z + l.v[2] * d }; };
