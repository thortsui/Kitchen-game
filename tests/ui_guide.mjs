// 教學的下一步（純邏輯，不用瀏覽器）：從空廚房照著做能做出沙拉；從隨機亂按過的廚房開始，照著做也一定做得完，不會卡住。
// node tests/ui_guide.mjs [種子數]
import { Sim } from '../js/sim.js'; import { nextStep, STEPS } from '../js/guide.js'; import { layoutOf, nearestFree, SEATS } from '../js/layout.js'; import { spots, look } from '../js/rules.js'; import { MOVE, DT, KINDS } from '../js/config.js';
const seeds = +process.argv[2] || 300; let bad = 0; const ok = (v, n) => { if (!v) bad++; if (!v || process.env.V) console.log((v ? '✓ ' : '✗ ') + n); };
const stand = (sim, ref) => { const s = sim.state, p = s.players[1], [t, id] = ref.split(':'); let x, z; if (t === 'cell') [x, z] = layoutOf(s).cells[id].stand; else if (t === 'guest') [x, z] = layoutOf(s).cells['bar' + id].stand; else if (t === 'floor') { x = s.loose[id].x; z = s.loose[id].z + .4; } else return; const q = nearestFree(x, z, MOVE.r, s); p.x = q.x; p.z = q.z; };
const run = (sim, sec) => { for (let i = 0; i < sec / DT; i++) sim.step(DT); return sim.drain(); };
/** 照教學做，直到出餐。回傳 null＝成功，否則回傳卡在哪 */
function follow(sim, limit = 160) {
  const log = [], seen = new Set(); let max = 0; for (let n = 0; n < limit; n++) {
    const s = sim.state, st = nextStep(s, 1); if (!st || !st.text || st.n < 0 || st.n >= STEPS.length) return { why: '沒有下一步', log }; seen.add(st.n); max = Math.max(max, st.n); log.push(`${st.n} ${st.text} ${st.ref}`); const held = s.players[1].held;
    if (/按「丟」/.test(st.text)) { sim.act(1, { a: 'throw', yaw: 0, pitch: 0, power: 0 }); run(sim, 1); continue; }
    if (!st.ref || /等圓圈/.test(st.text)) { if (run(sim, 1).some(e => e.t === 'serve')) return { seen, log, n }; continue; }
    if (st.ref === 'ground') { for (let k = 0; k < 40 && !look(s, 1, 'ground').ok; k++) { const p = s.players[1], q = nearestFree(-5 + k * .37 % 8, k % 2 ? 1.2 : -2.4, MOVE.r, s); Object.assign(p, { x: q.x, z: q.z, yaw: k * .8 }); } }
    stand(sim, st.ref); const l = look(s, 1, st.ref); if (!l.ok) return { why: `「${st.text}」做不到：${l.why}（手上 ${held?.kind}，${st.ref}）`, log }; const r = sim.act(1, { a: 'press', ref: st.ref, v: l.verb }); if (r.no) return { why: r.why, log }; const e = run(sim, l.hold ? Math.min(l.hold === Infinity ? 2.5 : l.hold + .1, 3) : .1); if (e.some(e => e.t === 'serve')) return { seen, log, n }; if (l.hold) sim.act(1, { a: 'stop' });
  } return { why: '太多步還沒完成', log };
}
const make = seed => { const s = new Sim({ seed }); s.addPlayer(1, {}); return s; };
{ const r = follow(make(1)); ok(!r.why, '從空廚房照著做到出餐 ' + (r.why || '')); ok(r.seen?.size === 7, '七個大步驟都走到：' + [...(r.seen || [])]); if (process.env.V) console.log(r.log.join('\n')); }
/* 亂按：隨機站到任何東西前面按互動、亂丟，再開始教學 */
const why = {}; for (let seed = +process.env.FROM || 1; seed <= seeds; seed++) {
  const sim = make(seed); let q = seed * 7919; const rnd = () => (q = q * 16807 % 2147483647) / 2147483647, steps = 10 + Math.floor(rnd() * 120); for (let i = 0; i < steps; i++) { const l = spots(sim.state, 1), t = l[Math.floor(rnd() * l.length)]; if (rnd() < .06) sim.act(1, { a: 'throw', yaw: rnd() * 6, pitch: 0, power: rnd() }); else { stand(sim, t.ref); const k = look(sim.state, 1, t.ref); sim.act(1, { a: 'press', ref: t.ref, v: k.verb || undefined }); if (k.hold) { run(sim, Math.min(2, k.hold)); sim.act(1, { a: 'stop' }); } } run(sim, .1 + rnd() * 1.5); }
  if (sim.state.total) continue; const r = follow(sim); if (r.why) { const k = r.why.slice(0, 40); (why[k] ||= []).push(seed); if (process.env.V || why[k].length === 1) console.log('  種子', seed, r.why, '\n    ' + r.log.slice(-(+process.env.L || 7)).join('\n    '), process.env.DUMP ? '\n' + Object.entries(sim.state.cells).filter(([, c]) => c.item).map(([k, c]) => `${k}:${c.item.kind}[${(c.item.items || []).map(i => i.kind + '/' + i.cut + '/' + i.cook)}]${c.item.dirty ? '髒' : ''}`).join(' ') + '\n地上 ' + Object.values(sim.state.loose).map(l => l.item.kind) : ''); }
} const n = Object.values(why).flat().length; ok(!n, `從 ${seeds} 種亂掉的廚房開始都做得完` + (n ? `：${n} 個卡住` : '')); console.log(bad ? `教學邏輯：失敗 ${bad} 項` : '教學邏輯：全部通過'); process.exit(bad ? 1 : 0);
