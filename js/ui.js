// 首頁、等待室、玩法、設定、暫停、離開。只負責 DOM 和呼叫 session；遊戲中的介面在 hud.js。
// 名字和網路來的字一律用 textContent。
import { okCode, codeFrom } from './session.js';
import { DISHES, KINDS, LIMIT, NET, ROOM_KEYS, SKINS, ZONES } from './config.js';
import { drawQR } from './qr.js';
import { partName } from './rules.js';
import { el, ico, svg, I, SKIN, chef, money, store } from './ico.js';
import { sound } from './sound.js';
import { hud } from './hud.js';

const $ = i => document.getElementById(i), digits = v => v.normalize('NFKC').replace(/\D/g, '').slice(0, 6);
let S, cb = {}, link = null, playing = false, asking = null, copied = 0, toastT = 0, seq = 0;
const screen = n => { document.body.dataset.screen = n; const t = $('tools'); (n === 'play' ? $('top') : $(n).querySelector('.slot')).append(t); };
const on = (id, f) => $(id).addEventListener('click', e => { sound.play('click'); f(e); });
/** 視窗開關：開著時 body[data-veil]=1，鍵盤操作要看這個 */
function show(id, v) { if ($(id).hidden === !v) return; $(id).hidden = !v; document.body.dataset.veil = document.querySelector('.veil:not([hidden])') ? '1' : '0'; if (v) { S.release(); $(id).querySelector('button:not([hidden])')?.focus({ preventScroll: true }); } }
const shown = id => !$(id).hidden;
export function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 2600); }
const err = t => { $('herr').textContent = t || ''; if (t) $('herr').scrollIntoView({ block: 'nearest' }); };
function confirm(title, text, yes, no, f) { $('atitle').textContent = title; $('atext').textContent = ''; $('atext').replaceChildren(...text.map(t => el('p', '', t))); $('ayes').textContent = yes; $('ano').textContent = no; asking = f; show('ask', true); }

/** 進店：顯示等待、處理失敗和取消 */
async function enter(text, f) {
  if (S.mode) return; const n = ++seq; err(''); S.setLook({ name: $('name').value }); document.activeElement?.blur(); $('btext').textContent = text; show('busy', true);
  try { await f(); if (n !== seq) return; route(S.info); if (!S.phase) $('btext').textContent = '正在進店…'; } catch (e) { if (n !== seq) return; show('busy', false); if (e.code !== 'left') { console.info('進店失敗', e.code || e.message); err(e.code ? e.message : '沒有成功，請再試一次'); } }
}
/** 依目前的階段切換畫面 */
function route(i) {
  if (!i.mode || !i.phase || !S.ready) return; show('busy', false); if (i.phase === 'lobby') { if (document.body.dataset.screen !== 'lobby') screen('lobby'); lobby(i); } else { if (!playing) { playing = true; show('help', false); screen('play'); cb.onPlay?.(); hud.guide.begin(); } } if (shown('setup')) setup(i);
}
function home(text) { ++seq; playing = false; for (const v of document.querySelectorAll('.veil')) v.hidden = true; document.body.dataset.veil = '0'; screen('home'); err(text); const c = link; $('hlink').hidden = !c; $('hnew').hidden = !!c; $('lcode').textContent = c || ''; cb.onHome?.(); }
const leave = () => { playing = false; S.leave().catch(() => { }); };
function askLeave() { const i = S.info; confirm('要離開這間廚房嗎？', [i.isHost && i.code && i.players.length > 1 ? '你是房主，離開後房間會結束，朋友也會回到首頁。' : '', '你賺的錢會留著，下次接著玩。'].filter(Boolean), '離開', '繼續玩', leave); }

/* ================= 等待室 ================= */
const row = (p, i, money_) => { const li = el('li', [p.me && 'me', !p.on && 'off'].filter(Boolean).join(' ')); li.append(chef(p.skin), el('span', 'nm', p.name)); if (money_) li.append(el('span', 'money', money(p.cash))); if (p.me) li.append(el('em', 'you', '你')); if (p.host && !money_) li.append(el('em', '', '房主')); if (!p.on) li.append(el('em', 'gone', '斷線')); if (i.isHost && !p.me) { const b = el('button', '', '請離'); b.type = 'button'; b.setAttribute('aria-label', '請離 ' + p.name); b.addEventListener('click', () => { sound.play('click'); S.kick(p.id); }); li.append(b); } return li; };
function lobby(i) {
  if ($('rcode').textContent !== i.code) { $('rcode').textContent = i.code; drawQR($('qr'), i.link, { size: 720, dark: '#3a2417' }); } $('pn').textContent = `${i.players.filter(p => p.on).length}／${LIMIT.players}`; $('plist').replaceChildren(...i.players.map(p => row(p, i)));
  const g = i.goal; $('ptip').textContent = `大家賺過的錢加起來 ${money(i.total)}，${g ? `到 ${money(g.at)} 就蓋好${g.name}` : '廚房已經全部蓋好'}。${i.isHost ? '可以先開始，朋友隨時能加入。' : ''}`; const b = $('bstart'); b.disabled = !i.isHost; b.textContent = i.isHost ? '開始遊戲' : '等房主開始';
  const me = i.players.find(p => p.me)?.skin; for (const e of $('lskin').children) { e.classList.toggle('on', +e.dataset.i === me); e.setAttribute('aria-pressed', +e.dataset.i === me); }
}
async function copy(b) { const t = S.info.link; let ok = false; try { await navigator.clipboard.writeText(t); ok = true; } catch { const a = el('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.append(a); a.select(); try { ok = document.execCommand('copy'); } catch { } a.remove(); } if (!ok) return toast('複製失敗，請直接告訴朋友房號'); b.textContent = '已複製！'; clearTimeout(copied); copied = setTimeout(() => { for (const i of ['bcopy', 'icopy']) $(i).textContent = '複製連結'; }, 2000); }

/* ================= 設定、邀請 ================= */
function setup(i) {
  const c = i.code; $('icode').hidden = !c; $('binvite').hidden = !!c; $('itext').textContent = c ? `掃 QR Code 或輸入房號就能加入，最多 ${LIMIT.players} 人，遊戲不會中斷。` : '現在是單人模式。開放後朋友可以直接進來一起做菜，遊戲不會中斷。'; if (c && $('inum').textContent !== c) { $('inum').textContent = c; drawQR($('iqr'), i.link, { size: 480, dark: '#3a2417' }); }
  $('crew').hidden = i.players.length < 2; $('clist').replaceChildren(...i.players.map(p => row(p, i, true))); $('bmusic').textContent = sound.music ? '音樂：開' : '音樂：關'; $('bmusic').setAttribute('aria-pressed', sound.music);
}
async function invite() { const b = $('binvite'); b.disabled = true; b.textContent = '開放中…'; try { await S.invite(); } catch (e) { toast(e.code ? e.message : '沒有成功，請再試一次'); } b.disabled = false; b.textContent = '開放朋友加入'; if (shown('setup')) setup(S.info); }
/* 只有遊戲中才有的單次提醒：房主離開、暫停 */
function pause(v, left = 0) { show('pause', v); clearInterval(pause.t); if (!v) return; show('ask', false); const end = performance.now() + left, f = () => { $('pleft').textContent = Math.max(0, Math.ceil((end - performance.now()) / 1000)); }; f(); pause.t = setInterval(f, 250); if (S.isHost) { $('ptitle').textContent = '遊戲暫停中'; $('ptext').textContent = '你剛才離開畫面，回來就會繼續。'; } else { $('ptitle').textContent = '等房主回來'; $('ptext').textContent = '房主暫時離開或斷線，遊戲先暫停。時間到還沒回來，房間就會結束，你賺的錢會留著。'; } }

/* ================= 玩法 ================= */
function help() {
  const b = $('hbody'), touch = document.body.dataset.touch !== '0', sec = (t, ...c) => { const s = el('section'); s.append(el('h3', '', t), ...c); return s; }, p = t => el('p', '', t), dl = l => { const d = el('dl', 'keys'); for (const [a, c] of l) d.append(el('dt', '', a), el('dd', '', c)); return d; }, total = Math.max(S.state?.total || 0, S.saves.load().cash);
  const menu = el('ul', 'menu'); for (const d of [...DISHES].sort((a, b) => a.at - b.at)) { const ok = total >= d.at, li = el('li', ok ? '' : 'lock'), t = el('div'), n = new Map(); for (const q of d.parts) n.set(partName(q), (n.get(partName(q)) || 0) + 1); t.append(el('b', '', `${d.name}　${money(d.price)}`), el('span', '', `${KINDS[d.ware].name}：` + [...n].map(([a, c]) => c > 1 ? `${a}×${c}` : a).join('＋')), ...(ok ? [] : [el('span', '', `全店賺到 ${money(d.at)} 解鎖`)])); li.append(ico(d.id), t); menu.append(li); }
  b.replaceChildren(
    sec('怎麼玩', p('客人頭上會顯示想吃的料理，下面是組成。照著做好、裝進對的餐具，端給他就收錢。客人會一直等，不用急。')),
    sec('操作', dl(touch ? [['左手', '推搖桿走路'], ['滑畫面', '轉視角'], ['大按鈕', '互動，字會變成現在能做的事；切、洗、滅火要按住'], ['丟', '按住蓄力，放開丟出去'], ['衝刺', '往前衝一小段']] : [['W A S D', '走路'], ['按住滑鼠拖曳', '轉視角'], ['E 或空白鍵', '互動，切、洗、滅火要按住'], ['F', '按住蓄力，放開丟出去'], ['Shift', '衝刺']])),
    sec('手上拿什麼，就能做什麼', dl([['菜刀', '對著菜板上的食材按住，切成碎'], ['第二塊菜板', '往菜板上的食材一拍，變成泥'], ['菜板、鍋子', '把裡面的料倒進鍋子、盤子或碗'], ['盤子、碗', '把菜板或鍋子裡的料裝起來'], ['空手', '一次拿一樣；也能把隊友手上的東西搶過來']])),
    sec('火候', p('鍋子放在爐口上會自動加熱。圓圈變綠色勾勾就是熟了，變紅閃爍代表快焦了，要趕快拿離爐口。焦掉還不管就會著火：拿牆上的滅火器，對著火按住。')),
    sec('盤子', p('髒盤拿到水槽按住清洗。嫌麻煩也可以直接摔碎，架子上會自動補新的。')),
    sec('把廚房蓋起來', p(`全店一起賺到 ${money(ZONES[0].at)} 蓋好${ZONES[0].name}，${money(ZONES[1].at)} 蓋好${ZONES[1].name}。圍欄可以搬走，工地裡的錘子、電鑽、水泥都能拿來做菜，客人吃到怪東西會有反應，錢照付。`)),
    sec('料理', menu));
  b.scrollTop = 0; show('help', true); b.scrollTop = 0;
}

/* ================= 開始 ================= */
export function initUI(session, { onPlay, onHome, setSens } = {}) {
  S = session; cb = { onPlay, onHome }; document.body.dataset.touch = matchMedia('(pointer:coarse)').matches || !matchMedia('(any-pointer:fine)').matches ? '1' : '0'; addEventListener('touchstart', () => { if (document.body.dataset.touch !== '1') document.body.dataset.touch = '1'; }, { passive: true, once: true });
  $('title').textContent = document.title; $('title').style.setProperty('--n', [...document.title].length); $('name').value = S.name || ''; link = codeFrom();
  const mute = () => { $('bmute').replaceChildren(svg(sound.muted ? I.off : I.on)); $('bmute').setAttribute('aria-label', sound.muted ? '打開聲音' : '靜音'); }; mute(); $('bmute').addEventListener('click', () => { sound.setMuted(!sound.muted); mute(); sound.play('click'); });
  $('bfull').append(svg(I.full)); $('bset').append(svg(I.gear)); $('bquit').append(svg(I.exit)); $('bfull').hidden = !document.fullscreenEnabled; on('bfull', () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => globalThis.screen.orientation?.lock?.('landscape')).catch(() => { }); });
  const agree = f => { if (store.get('kitchenMatchOk') === '1') return f(); confirm('自由配對前先看一下', ['你會和不認識的人一起玩。別人看不到你取的名字，只會看到「玩家2」這種代號。', '大家的裝置會直接互連，懂技術的人可能看得到你的網路位址（IP）。不放心就用「開房間」只和朋友玩。'], '同意並配對', '取消', () => { store.set('kitchenMatchOk', '1'); f(); }); };
  on('bmatch', () => { if (!S.mode) agree(() => enter('正在找廚房…', () => S.match())); }); on('bhost', () => enter('正在開房間…', () => S.host())); on('bsolo', () => enter('準備開店…', () => S.solo()));
  const join = () => { const c = digits($('code').value); if (!okCode(c)) return err('房號是 6 位數字，請再看一次'); enter('正在找房間…', () => S.join(c)); }; on('bjoin', join); const fix = e => { if (!e.isComposing) { const v = digits(e.target.value); if (v !== e.target.value) e.target.value = v; err(''); } }; $('code').addEventListener('input', fix); $('code').addEventListener('compositionend', fix); $('code').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); join(); } });
  $('hform').addEventListener('submit', e => { e.preventDefault(); if (link && !$('hlink').hidden) { sound.play('click'); enter('正在找房間…', () => S.join(link)); } else document.activeElement?.blur(); }); on('bother', () => { link = null; const u = new URL(location.href); u.searchParams.delete('room'); history.replaceState(null, '', u); $('hlink').hidden = true; $('hnew').hidden = false; err(''); });
  on('bcancel', () => { ++seq; show('busy', false); S.leave().catch(() => { }); }); for (let i = 0; i < SKINS; i++) { const b = el('button'); b.type = 'button'; b.dataset.i = i; b.setAttribute('aria-label', SKIN[i].name + '圍裙'); b.append(chef(i)); b.addEventListener('click', () => { sound.play('click'); S.setLook({ skin: i }); }); $('lskin').append(b); }
  on('bcopy', () => copy($('bcopy'))); on('icopy', () => copy($('icopy'))); on('bstart', () => S.start()); on('bexit', askLeave); on('bquit', askLeave); on('bguide', help); on('bhelp', help); on('pleave', leave); on('ano', () => show('ask', false)); on('ayes', () => { show('ask', false); const f = asking; asking = null; f?.(); });
  on('bset', () => { setup(S.info); show('setup', true); }); on('binvite', invite); on('bmusic', () => { sound.setMusic(!sound.music); setup(S.info); }); on('bteach', () => { show('setup', false); hud.guide.stop(); hud.guide.begin(true); }); for (const v of ['help', 'setup']) { $(v).querySelector('.close').addEventListener('click', () => { sound.play('click'); show(v, false); }); $(v).addEventListener('pointerdown', e => { if (e.target === $(v)) show(v, false); }); }
  addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (shown('ask')) show('ask', false); else if (shown('help')) show('help', false); else if (shown('setup')) show('setup', false); else if (document.body.dataset.screen === 'play' && !shown('pause') && !shown('busy')) { setup(S.info); show('setup', true); } });
  const r = $('sens'), sens = v => { v = Number.isFinite(v) && v >= .4 && v <= 2.4 ? v : 1; r.value = v; $('sensv').textContent = v.toFixed(1); setSens?.(v); return v; }; sens(parseFloat(store.get('kitchenSens'))); r.addEventListener('input', () => store.set('kitchenSens', String(sens(+r.value))));
  S.on('room', route).on('ready', () => route(S.info)).on('pause', ({ left }) => pause(true, left)).on('resume', () => pause(false)).on('end', ({ why, text }) => { pause(false); home(why === 'left' ? '' : text); }); let sig = true; S.on('signal', v => { if (v === sig) return; sig = v; if (playing || S.phase === 'lobby') (playing ? t => hud.toast(t) : toast)(v ? '連線服務恢復了，朋友可以加入' : '連線服務暫時不通，新朋友先進不來'); });
  home(''); /* 房主不小心重新整理：60 秒內自動接回同一間 */ try { const o = JSON.parse(sessionStorage.getItem(ROOM_KEYS.room)); if (o && !link && Date.now() - o.at < NET.grace - 5000) enter('正在接回剛才的廚房…', () => S.host({ resume: true })); } catch { }
  return { home, toast };
}
