// ============================================================
// 効果音と音楽（設計書 4.12）
// ブラウザの中で音を作る仕組み（Web Audio API）で鳴らす。音の素材ファイルは使わない。
// - sfx('hit') のように効果音を鳴らす
// - playBgm('camp') で音楽を流す（同じ曲なら流しっぱなし）。stopBgm() で止める
// - ブラウザは「利用者が一度でも押す」までは音を出させないので、最初の操作で unlock() を呼ぶ
// 曲は五音音階（ド・レ・ミ・ソ・ラ）で作った仮のもの。後で差し替えてよい。
// ============================================================

let ctx = null;
let out = null;    // 全体
let seBus = null;  // 効果音
let bgmBus = null; // 音楽
let vol = { bgm: 0.4, se: 0.6 };

const supported = () => typeof window !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext);

/** 最初の操作のときに呼ぶ（音を出せる状態にする） */
export function unlock() {
  if (!supported()) return;
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    out = ctx.createDynamicsCompressor(); // 大きすぎる音を抑える
    out.connect(ctx.destination);
    seBus = ctx.createGain();
    bgmBus = ctx.createGain();
    seBus.connect(out);
    bgmBus.connect(out);
    applyVolumes();
  }
  if (ctx.state === 'suspended') ctx.resume();
  if (wantedBgm && !bgm) startBgm(wantedBgm);
}

/** 音量（0〜1）を設定から受け取る */
export function setVolumes(sound = {}) {
  vol = { bgm: sound.bgm ?? vol.bgm, se: sound.se ?? vol.se };
  applyVolumes();
  if (vol.bgm <= 0 && bgm) { const w = wantedBgm; stopBgm(); wantedBgm = w; }
  if (vol.bgm > 0 && wantedBgm && !bgm && ctx) startBgm(wantedBgm);
}

function applyVolumes() {
  if (!ctx) return;
  seBus.gain.value = vol.se;
  bgmBus.gain.value = vol.bgm * 0.5; // 音楽は効果音より控えめに
}

// ------------------------------------------------------------
// 音の部品
// ------------------------------------------------------------
const midi = (n) => 440 * 2 ** ((n - 69) / 12);

/** 音名（C4・F#5 など）を MIDI の番号にする */
function noteNum(name) {
  const m = /^([A-G])(#|b)?(\d)$/.exec(name);
  if (!m) return null;
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]];
  return 12 * (Number(m[3]) + 1) + base + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

/** 1音：波の形・高さ・長さ・音量。to があれば高さを滑らせる */
function tone(bus, { t = 0, f = 440, to = null, dur = 0.15, type = 'sine', gain = 0.3, attack = 0.005, release = null }) {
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

let noiseBuf = null;
/** 雑音（打撃・扉など）。filter の周波数で音の明るさを変える */
function noise(bus, { t = 0, dur = 0.12, gain = 0.3, freq = 1200, q = 0.8, type = 'lowpass', to = null }) {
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

// ------------------------------------------------------------
// 効果音
// ------------------------------------------------------------
const SE = {
  select: (b) => tone(b, { f: 880, to: 990, dur: 0.06, type: 'triangle', gain: 0.12 }),
  page: (b) => tone(b, { f: 620, dur: 0.05, type: 'sine', gain: 0.08 }),
  correct: (b) => {
    tone(b, { f: midi(84), dur: 0.12, type: 'triangle', gain: 0.22 });
    tone(b, { t: 0.09, f: midi(91), dur: 0.25, type: 'triangle', gain: 0.22 });
  },
  wrong: (b) => {
    tone(b, { f: 260, to: 170, dur: 0.28, type: 'square', gain: 0.07 });
    tone(b, { f: 262, to: 175, dur: 0.28, type: 'sawtooth', gain: 0.04 });
  },
  hit: (b) => {
    noise(b, { dur: 0.14, gain: 0.5, freq: 2400, to: 300 });
    tone(b, { f: 150, to: 60, dur: 0.14, type: 'sine', gain: 0.5 });
  },
  crit: (b) => {
    SE.hit(b);
    tone(b, { t: 0.05, f: midi(96), dur: 0.3, type: 'triangle', gain: 0.2 });
    tone(b, { t: 0.1, f: midi(103), dur: 0.35, type: 'sine', gain: 0.15 });
  },
  hurt: (b) => {
    noise(b, { dur: 0.22, gain: 0.45, freq: 900, to: 120 });
    tone(b, { f: 200, to: 70, dur: 0.25, type: 'triangle', gain: 0.35 });
  },
  guard: (b) => {
    tone(b, { f: 1250, dur: 0.25, type: 'triangle', gain: 0.18 });
    tone(b, { f: 1875, dur: 0.18, type: 'sine', gain: 0.1 });
    noise(b, { dur: 0.06, gain: 0.2, freq: 5000, type: 'highpass' });
  },
  heal: (b) => [72, 76, 79, 84].forEach((n, i) => tone(b, { t: i * 0.07, f: midi(n), dur: 0.3, type: 'sine', gain: 0.16 })),
  buff: (b) => {
    tone(b, { f: 330, to: 990, dur: 0.35, type: 'triangle', gain: 0.14 });
    tone(b, { t: 0.2, f: midi(88), dur: 0.3, type: 'sine', gain: 0.12 });
  },
  combo: (b) => [79, 84, 88, 91].forEach((n, i) => tone(b, { t: i * 0.05, f: midi(n), dur: 0.25, type: 'square', gain: 0.06 })),
  win: (b) => {
    [72, 74, 76, 79, 84].forEach((n, i) => tone(b, { t: i * 0.09, f: midi(n), dur: 0.22, type: 'triangle', gain: 0.18 }));
    tone(b, { t: 0.5, f: midi(84), dur: 0.8, type: 'triangle', gain: 0.18, release: 0.9 });
    tone(b, { t: 0.5, f: midi(76), dur: 0.8, type: 'sine', gain: 0.12, release: 0.9 });
  },
  lose: (b) => [69, 67, 64, 62].forEach((n, i) => tone(b, { t: i * 0.22, f: midi(n), dur: 0.4, type: 'triangle', gain: 0.16 })),
  encounter: (b) => {
    noise(b, { dur: 0.3, gain: 0.25, freq: 400, to: 3000, type: 'bandpass', q: 2 });
    tone(b, { f: midi(57), dur: 0.12, type: 'square', gain: 0.08 });
    tone(b, { t: 0.1, f: midi(63), dur: 0.25, type: 'square', gain: 0.08 });
  },
  bump: (b) => tone(b, { f: 110, to: 70, dur: 0.08, type: 'sine', gain: 0.25 }),
  step: (b) => noise(b, { dur: 0.04, gain: 0.05, freq: 700 }),
  chest: (b) => {
    noise(b, { dur: 0.1, gain: 0.2, freq: 800 });
    [84, 88, 91, 96].forEach((n, i) => tone(b, { t: 0.1 + i * 0.06, f: midi(n), dur: 0.25, type: 'sine', gain: 0.14 }));
  },
  coin: (b) => {
    tone(b, { f: midi(93), dur: 0.06, type: 'square', gain: 0.06 });
    tone(b, { t: 0.06, f: midi(100), dur: 0.2, type: 'square', gain: 0.06 });
  },
  door: (b) => {
    noise(b, { dur: 0.9, gain: 0.3, freq: 300, to: 80 });
    tone(b, { f: 90, to: 55, dur: 0.9, type: 'sine', gain: 0.3 });
    [76, 79, 84].forEach((n, i) => tone(b, { t: 0.7 + i * 0.12, f: midi(n), dur: 0.5, type: 'triangle', gain: 0.12 }));
  },
  fire: (b) => noise(b, { dur: 0.5, gain: 0.08, freq: 1500, type: 'bandpass', q: 0.5 }),
  timeout: (b) => {
    tone(b, { f: 1000, dur: 0.05, type: 'square', gain: 0.06 });
    tone(b, { t: 0.15, f: 800, dur: 0.08, type: 'square', gain: 0.06 });
  },
};

/** 効果音を鳴らす（名前は SE の一覧） */
export function sfx(name) {
  if (!ctx || ctx.state !== 'running' || vol.se <= 0) return;
  try { SE[name]?.(seBus); } catch { /* 音が出なくてもゲームは続ける */ }
}

export const SFX_NAMES = Object.keys(SE);

// ------------------------------------------------------------
// 音楽（16分音符ごとに音を並べた、くり返しの曲）
// 各パートは「音名かドット（休み）」を空白で区切った列。長さはそろえなくてよい（くり返す）
// ------------------------------------------------------------
const TRACKS = {
  // 野営地：ゆったりした箏（こと）のような音と、やわらかい和音
  camp: {
    bpm: 76,
    parts: [
      { inst: 'pluck', gain: 0.16, notes:
        'E5 . . . G5 . A5 . G5 . E5 . D5 . . . E5 . . . D5 . C5 . A4 . . . . . . . '
        + 'C5 . . . D5 . E5 . G5 . E5 . D5 . . . C5 . D5 . E5 . D5 . C5 . . . . . . .' },
      { inst: 'pad', gain: 0.07, len: 16, notes:
        'C4 . . . . . . . . . . . . . . . A3 . . . . . . . . . . . . . . . '
        + 'F3 . . . . . . . . . . . . . . . G3 . . . . . . . . . . . . . . .' },
      { inst: 'bass', gain: 0.12, notes:
        'C3 . . . . . . . G2 . . . . . . . A2 . . . . . . . E2 . . . . . . . '
        + 'F2 . . . . . . . C3 . . . . . . . G2 . . . . . . . G2 . . . . . . .' },
    ],
  },
  // 探索：暗く、すこし不思議な感じ（ラの音階）
  explore: {
    bpm: 88,
    parts: [
      { inst: 'pluck', gain: 0.13, notes:
        'A4 . . . . . C5 . . . E5 . . . . . D5 . . . C5 . . . A4 . . . . . . . '
        + 'G4 . . . A4 . . . C5 . . . D5 . E5 . . . . . D5 . . . C5 . . . . . . .' },
      { inst: 'pad', gain: 0.06, len: 32, notes: 'A2 . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . '
        + 'F2 . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . ' },
      { inst: 'wood', gain: 0.05, notes: 'x . . . . . . . . . x . . . . . x . . . . . . . . . . . . . . .' },
    ],
  },
  // 戦闘：速い低音と太鼓
  battle: {
    bpm: 132,
    parts: [
      { inst: 'bass', gain: 0.16, notes: 'A2 . A2 . A3 . A2 . G2 . G2 . G3 . G2 . F2 . F2 . F3 . F2 . G2 . G2 . G3 . E3 .' },
      { inst: 'drum', gain: 0.22, notes: 'x . . . x . . x x . . . x . x . x . . . x . . x x . x . x . x x' },
      { inst: 'wood', gain: 0.05, notes: '. . x . . . x . . . x . . . x .' },
      { inst: 'pluck', gain: 0.12, notes:
        'A4 . C5 . E5 . . . D5 . C5 . A4 . . . G4 . A4 . C5 . . . D5 . E5 . G5 . E5 . '
        + 'A5 . . . G5 . E5 . D5 . . . C5 . D5 . E5 . . . D5 . C5 . A4 . . . . . . .' },
    ],
  },
  // 場面：静かな和音と、ときどきの一音
  scene: {
    bpm: 66,
    parts: [
      { inst: 'pad', gain: 0.07, len: 32, notes: 'D4 . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . '
        + 'C4 . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . ' },
      { inst: 'pad', gain: 0.05, len: 32, notes: 'A3 . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . '
        + 'G3 . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . ' },
      { inst: 'pluck', gain: 0.1, notes: 'A5 . . . . . . . . . . . . . . . E5 . . . . . . . . . . . . . . . '
        + 'G5 . . . . . . . D5 . . . . . . . E5 . . . . . . . . . . . . . . .' },
    ],
  },
};

// 楽器：t は鳴らす時刻（AudioContext の時計）、len は音の長さ（秒）
const INST = {
  pluck: (t, n, g) => {
    // 箏のように、はじいてすぐ減っていく音（2つの波を少しずらして重ねる）
    for (const [type, mul, det] of [['triangle', 1, 0], ['sine', 2, 3]]) {
      const o = ctx.createOscillator();
      const a = ctx.createGain();
      o.type = type;
      o.frequency.value = midi(n) * mul;
      o.detune.value = det;
      a.gain.setValueAtTime(0.0001, t);
      a.gain.exponentialRampToValueAtTime(g / mul, t + 0.004);
      a.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
      o.connect(a).connect(bgmBus);
      o.start(t);
      o.stop(t + 1.2);
    }
  },
  pad: (t, n, g, len) => {
    for (const det of [-6, 6]) {
      const o = ctx.createOscillator();
      const a = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = midi(n);
      o.detune.value = det;
      a.gain.setValueAtTime(0.0001, t);
      a.gain.linearRampToValueAtTime(g, t + len * 0.3);
      a.gain.linearRampToValueAtTime(0.0001, t + len);
      o.connect(a).connect(bgmBus);
      o.start(t);
      o.stop(t + len + 0.05);
    }
  },
  bass: (t, n, g) => {
    const o = ctx.createOscillator();
    const a = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = midi(n);
    a.gain.setValueAtTime(0.0001, t);
    a.gain.exponentialRampToValueAtTime(g, t + 0.01);
    a.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    o.connect(a).connect(bgmBus);
    o.start(t);
    o.stop(t + 0.5);
  },
  drum: (t, _n, g) => {
    // 中国の太鼓（堂鼓）のような低い音
    const o = ctx.createOscillator();
    const a = ctx.createGain();
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.18);
    a.gain.setValueAtTime(g, t);
    a.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.connect(a).connect(bgmBus);
    o.start(t);
    o.stop(t + 0.3);
  },
  wood: (t, _n, g) => {
    // 木魚（拍子木）のような短い音
    const o = ctx.createOscillator();
    const a = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = 1100;
    a.gain.setValueAtTime(g, t);
    a.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    o.connect(a).connect(bgmBus);
    o.start(t);
    o.stop(t + 0.08);
  },
};

let bgm = null;        // 流している曲 { name, timer, step, next }
let wantedBgm = null;  // 流したい曲（音が出せるようになったら流す）

function parse(track) {
  return track.parts.map((p) => ({
    ...p,
    seq: p.notes.trim().split(/\s+/).map((x) => (x === '.' ? null : x === 'x' ? 0 : noteNum(x))),
  }));
}

function startBgm(name) {
  const track = TRACKS[name];
  if (!track || !ctx || vol.bgm <= 0) return;
  const parts = parse(track);
  const stepSec = 60 / track.bpm / 4;
  const state = { name, step: 0, next: ctx.currentTime + 0.1, timer: null };
  // 少し先までの音を予約しておく（タイマーが遅れても音がずれないように）
  state.timer = setInterval(() => {
    if (!ctx) return;
    while (state.next < ctx.currentTime + 0.2) {
      for (const p of parts) {
        const n = p.seq[state.step % p.seq.length];
        if (n === null || n === undefined) continue;
        INST[p.inst](state.next, n, p.gain, (p.len ?? 4) * stepSec);
      }
      state.step++;
      state.next += stepSec;
    }
  }, 40);
  bgm = state;
}

/** 曲を流す（同じ曲を流していれば何もしない） */
export function playBgm(name) {
  wantedBgm = name;
  if (bgm?.name === name) return;
  if (bgm) { clearInterval(bgm.timer); bgm = null; }
  if (ctx && ctx.state === 'running') startBgm(name);
}

/** 曲を止める */
export function stopBgm() {
  wantedBgm = null;
  if (bgm) { clearInterval(bgm.timer); bgm = null; }
}

export const BGM_NAMES = Object.keys(TRACKS);
