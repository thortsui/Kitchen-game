// 進度存檔：只存自己的累計營業額，料理和廚房分區都由它推算，所以讀回來就是正確的階段。不依賴畫面。
// 錢只會因為「自己出餐」增加：在自己店裡用 earn()，在別人店裡用 credit()（照編號收，重送也不會加兩次）。
import { LIMIT, SKINS } from './config.js';
const KEY = 'kitchenSave', ME = 'kitchenMe', NAME = 'kitchenName', SKIN = 'kitchenSkin', VER = 1, KEEP = 4;
/** 一筆入帳的上限；更大的由房主拆開 */
export const ONE = 1e5;
const store = () => { try { return globalThis.localStorage || null; } catch { return null; } };

/** io 要有 getItem／setItem／removeItem；不給就用 localStorage，不能存取時只記在記憶體裡 */
export function createSave(io = store()) {
  let mem = { cash: 0, tut: false, in: [] }, me = 0; const get = k => { try { return io ? io.getItem(k) : null; } catch { return null; } }, set = (k, v) => { try { v == null ? io.removeItem(k) : io.setItem(k, v); return true; } catch { return false; } };
  const read = () => { let o = null; try { o = JSON.parse(get(KEY)); } catch { } if (!o || o.v !== VER || !Number.isFinite(o.cash) || o.cash < 0 || o.cash > LIMIT.cash) return mem; return mem = { cash: Math.floor(o.cash), tut: o.tut === true, in: Array.isArray(o.in) ? o.in.filter(e => Array.isArray(e) && typeof e[0] === 'string' && Number.isInteger(e[1]) && e[1] > 0).slice(-KEEP) : [] }; };
  const write = o => { mem = o; return set(KEY, JSON.stringify({ v: VER, ...o })); };
  const S = {
    /** { cash 累計營業額, tut 看過教學 } */
    load() { const { cash, tut } = read(); return { cash, tut }; },
    earn(v) { const o = read(); if (Number.isInteger(v) && v > 0) write({ ...o, cash: Math.min(LIMIT.cash, o.cash + v) }); return mem.cash; },
    /** 在這個房間（room 是房間的隨機代碼）已經收到第幾筆 */
    got(room) { return read().in.find(e => e[0] === room)?.[1] || 0; },
    /** l＝[[編號, 金額]…]：收過的跳過、不合理的不收；金額和編號寫在同一次存檔。回傳 {cash, v 這次加多少, n 收到第幾筆} */
    credit(room, l) { const o = read(); let n = S.got(room), v = 0; const n0 = n; for (const e of Array.isArray(l) ? l : []) { if (!Array.isArray(e) || !Number.isInteger(e[0]) || e[0] <= n || e[0] > 1e9) continue; n = e[0]; if (Number.isInteger(e[1]) && e[1] > 0 && e[1] <= ONE) v += e[1]; } if (n > n0) write({ ...o, cash: Math.min(LIMIT.cash, o.cash + v), in: [...o.in.filter(e => e[0] !== room), [room, n]].slice(-KEEP) }); return { cash: mem.cash, v, n }; },
    taught() { write({ ...read(), tut: true }); },
    wipe() { mem = { cash: 0, tut: false, in: [] }; set(KEY, null); },
    /** 這支手機的隨機代號：只用來避免同一個人被算兩次，不含任何個人資料 */
    phone() { if (me) return me; me = +get(ME); if (!Number.isInteger(me) || me < 1 || me > 4294967295) { me = 1 + Math.floor(Math.random() * 4294967294); set(ME, String(me)); } return me; },
    name: () => get(NAME) || '', setName: v => set(NAME, v || null),
    skin() { const v = get(SKIN), n = v === null ? NaN : +v; return Number.isInteger(n) && n >= 0 && n < SKINS ? n : null; }, setSkin: v => set(SKIN, v == null ? null : String(v)),
  }; return S;
}
