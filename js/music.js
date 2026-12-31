// 背景音樂：長笛合奏，由 tools/music/make_bgm.py 產生。檔案前後各多 0.5 秒，只循環中間那段，接縫聽不出來。
const FILE = new URL('../assets/music/bgm.mp3', import.meta.url), PAD = .5, LOOP = 24 * 16 * 60 / 95.5 / 4;
export function createMusic(ctx, out = ctx.destination) {
  const gain = ctx.createGain(); gain.gain.value = 0; gain.connect(out);
  let vol = .5, on = false, src = null, buf = null, timer = 0;
  const fade = (v, s) => { const t = ctx.currentTime; gain.gain.cancelScheduledValues(t); gain.gain.setTargetAtTime(v, t, s); };
  const load = () => buf ??= fetch(FILE).then(r => { if (!r.ok) throw Error('music ' + r.status); return r.arrayBuffer(); }).then(b => ctx.decodeAudioData(b)).catch(e => { buf = null; throw e; });
  return {
    async start() {
      on = true; clearTimeout(timer);
      let b; try { b = await load(); } catch { return false; }          // 沒有音樂也要能玩
      if (!on) return false;
      if (!src) { src = ctx.createBufferSource(); src.buffer = b; src.loop = true; src.loopStart = PAD; src.loopEnd = PAD + LOOP; src.connect(gain); src.start(0, PAD); }
      fade(vol, .4); return true;
    },
    stop() { on = false; fade(0, .15); clearTimeout(timer); timer = setTimeout(() => { if (!on && src) { src.stop(); src.disconnect(); src = null; } }, 900); },
    setVolume(v) { vol = Math.max(0, Math.min(1, v)); if (on) fade(vol, .1); },
  };
}
