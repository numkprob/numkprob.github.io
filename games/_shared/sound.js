// ============================================================
// 効果音の共通部品（ゲームどうしで使い回す）
// ブラウザの中で音を作る仕組み（Web Audio API）で鳴らす。音の素材ファイルは使わない。
// - どんな音を鳴らすかはゲームが決め、createSfx に渡す
// - ブラウザは「利用者が一度でも押す」までは音を出させないので、最初の操作で unlock() を呼ぶ
//
// 使い方：
//   const sfx = createSfx({
//     select: (k) => k.tone({ f: 880, dur: 0.06, type: 'triangle', gain: 0.12 }),
//   });
//   sfx.unlock();          // 最初のクリックのときに
//   sfx.setVolume(0.6);    // 0〜1
//   sfx.play('select');
//
// 通天塔（games/tongtian/js/core/sound.js）の音の部品（tone・noise）をもとにしたもの。
// 音楽（BGM）は通天塔がこれに切り替えるときに足す（Branch Line 設計書 6.1）。
// ============================================================

/** MIDI の番号（60＝ド）を周波数にする */
export const midi = (n) => 440 * 2 ** ((n - 69) / 12);

/**
 * 効果音の鳴らし役を作る。
 * @param {Record<string, (k: {tone: Function, noise: Function, midi: Function}) => void>} defs 音の名前 → 鳴らし方
 * @param {{volume?: number}} [opts]
 */
export function createSfx(defs, { volume = 0.6 } = {}) {
  let ctx = null;
  let bus = null;
  let vol = clamp01(volume);
  let noiseBuf = null;

  const supported = () => typeof window !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext);

  /** 最初の操作のときに呼ぶ（音を出せる状態にする） */
  function unlock() {
    if (!supported()) return;
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const out = ctx.createDynamicsCompressor(); // 大きすぎる音を抑える
      out.connect(ctx.destination);
      bus = ctx.createGain();
      bus.connect(out);
      bus.gain.value = vol;
    }
    if (ctx.state === 'suspended') ctx.resume();
  }

  /** 音量（0〜1） */
  function setVolume(v) {
    vol = clamp01(v);
    if (bus) bus.gain.value = vol;
  }

  /** 1音：波の形・高さ・長さ・音量。to があれば高さを滑らせる */
  function tone({ t = 0, f = 440, to = null, dur = 0.15, type = 'sine', gain = 0.3, attack = 0.005, release = null }) {
    const now = ctx.currentTime + t;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, now);
    if (to) o.frequency.exponentialRampToValueAtTime(to, now + dur);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gain, now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (release ?? dur));
    o.connect(g).connect(bus);
    o.start(now);
    o.stop(now + (release ?? dur) + 0.05);
  }

  /** 雑音（打撃・扉など）。freq で音の明るさを変える */
  function noise({ t = 0, dur = 0.12, gain = 0.3, freq = 1200, q = 0.8, type = 'lowpass', to = null }) {
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const now = ctx.currentTime + t;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const fl = ctx.createBiquadFilter();
    fl.type = type;
    fl.frequency.setValueAtTime(freq, now);
    if (to) fl.frequency.exponentialRampToValueAtTime(to, now + dur);
    fl.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(fl).connect(g).connect(bus);
    src.start(now);
    src.stop(now + dur + 0.05);
  }

  /** 効果音を鳴らす（音が出せない環境や音量0では何もしない） */
  function play(name) {
    const def = defs[name];
    if (!def || !ctx || vol <= 0) return;
    if (ctx.state === 'suspended') ctx.resume();
    try {
      def({ tone, noise, midi });
    } catch (e) {
      console.warn('効果音を鳴らせませんでした', name, e);
    }
  }

  return { unlock, setVolume, play, names: Object.keys(defs) };
}

function clamp01(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}
