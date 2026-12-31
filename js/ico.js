// 料理和食材的小圖：3D 端 assets.js 的 icon(key) 用實際模型拍；還沒好或失敗時顯示一個同色的圓點，字照樣看得到。
import { KINDS } from './config.js';
const COLOR = { lettuce: '#7db84a', tomato: '#d9402f', potato: '#d3a45a', chicken: '#eebfa0', patty: '#8a4a30', beef: '#a83a34', bun: '#dd9a44', cheese: '#f4c53a', cement: '#a7a7a2' }, got = new Map();
let lib = null; const load = key => { if (!got.has(key)) got.set(key, (lib ||= import('./assets.js')).then(m => m.icon(key)).catch(() => { got.delete(key); return null; })); return got.get(key); };
export const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
/** key：料理 id，或 `kind:cut:cook` */
export function ico(key) { const e = el('span', 'ic'), c = COLOR[key.split(':')[0]]; if (c) e.style.setProperty('--c', c); load(key).then(u => { if (typeof u !== 'string' || !u) return; const i = new Image(); i.alt = ''; i.onload = () => { e.replaceChildren(i); e.classList.add('got'); }; i.src = u; }); return e; }
/** 料理的一份組成 → 圖示代號 */
export const partKey = ([kind, cut, cook]) => `${kind}:${cut}:${KINDS[kind].any ? 'raw' : cook}`;
/** 線條圖示。只放寫死的字串 */
export const svg = (d, w = 2.2) => { const e = document.createElement('template'); e.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`; return e.content.firstChild; };
export const I = {
  on: '<path d="M4 9v6h4l5 4V5L8 9zM17 9a4 4 0 0 1 0 6M19.5 6.5a8 8 0 0 1 0 11"/>', off: '<path d="M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6"/>', full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', exit: '<path d="M10 4H5v16h5M14 8l5 4-5 4M19 12H9"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2"/>', heat: '<path d="M7 20c-2-3 2-4 0-7s1-4 1-6M13 20c-2-3 2-4 0-7s1-4 1-6M19 20c-2-3 2-4 0-7s1-4 1-6"/>', ok: '<path d="M5 13l4.5 4.5L19 7"/>', fire: '<path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 1-5 1-8z"/>', bad: '<path d="M6 6l12 12M18 6L6 18"/>',
};
/** 圍裙顏色（造型 0～5），和 3D 的廚師一致 */
export const SKIN = [{ name: '綠色', hex: '#4f9d7c' }, { name: '橘紅色', hex: '#d9694f' }, { name: '藍色', hex: '#4a86c5' }, { name: '黃色', hex: '#d9a032' }, { name: '紫色', hex: '#8d66b5' }, { name: '粉紅色', hex: '#d678a0' }];   // 要和 view_people.js 的 TEAM 一樣（tests/ui_flow.mjs 會核對）
export const chef = i => { const c = (SKIN[i] || SKIN[0]).hex, e = document.createElement('template'); e.innerHTML = `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M12 15C5 13 8 4 14 6c2-5 10-5 12 0 6-2 9 7 2 9z" fill="#fff" stroke="#8a705c" stroke-width="1.6"/><circle cx="20" cy="19" r="7" fill="#f2c9a4"/><path d="M12 14h16v3H12z" fill="#fff" stroke="#8a705c" stroke-width="1.4"/><circle cx="17.4" cy="20" r="1.1" fill="#3a2417"/><circle cx="22.6" cy="20" r="1.1" fill="#3a2417"/><path d="M7 38c0-8 5-11 13-11s13 3 13 11z" fill="#f7f1e6" stroke="#8a705c" stroke-width="1.4"/><path d="M13 38v-7l3-3h8l3 3v7z" fill="${c}" stroke="#6d5140" stroke-width="1.4"/></svg>`; return e.content.firstChild; };
/** 金額：太大就用萬、億，畫面才放得下 */
export const money = v => '$' + (v < 1e5 ? Math.floor(v) : v < 1e8 ? Math.floor(v / 1e3) / 10 + '萬' : Math.floor(v / 1e7) / 10 + '億');
export const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { } } };
