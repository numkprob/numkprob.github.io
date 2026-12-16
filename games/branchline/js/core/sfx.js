// ============================================================
// Branch Line の効果音（鳴らし方は共通部品 games/_shared/sound.js）
// 駅の発車ベルや案内チャイムのような、短くて耳に残りにくい音にする。
// ============================================================

import { createSfx } from '../../../_shared/sound.js';

export const sfx = createSfx({
  // ボタンを押した
  select: (k) => k.tone({ f: 1046, to: 1175, dur: 0.05, type: 'triangle', gain: 0.1 }),
  // 戻る
  back: (k) => k.tone({ f: 784, to: 659, dur: 0.07, type: 'triangle', gain: 0.09 }),
  // 画面を開いた（案内チャイムの2音）
  open: (k) => {
    k.tone({ f: k.midi(76), dur: 0.18, type: 'sine', gain: 0.16, release: 0.35 });
    k.tone({ t: 0.14, f: k.midi(72), dur: 0.22, type: 'sine', gain: 0.14, release: 0.5 });
  },
  // 保存した・うまくいった
  ok: (k) => {
    k.tone({ f: k.midi(79), dur: 0.08, type: 'triangle', gain: 0.14 });
    k.tone({ t: 0.08, f: k.midi(84), dur: 0.18, type: 'triangle', gain: 0.14 });
  },
  // できなかった
  error: (k) => {
    k.tone({ f: 330, to: 220, dur: 0.22, type: 'square', gain: 0.05 });
    k.noise({ dur: 0.08, gain: 0.08, freq: 900 });
  },
  // 受章のチャイム
  award: (k) => {
    [79, 84, 88, 91].forEach((n, i) => k.tone({
      t: 0.44 + i * 0.13, f: k.midi(n), dur: 0.22, type: 'sine', gain: 0.13, release: 0.45,
    }));
  },
  // 出発（タイトル → 指令室）
  depart: (k) => {
    [72, 76, 79, 84].forEach((n, i) => k.tone({ t: i * 0.09, f: k.midi(n), dur: 0.16, type: 'triangle', gain: 0.12, release: 0.3 }));
    k.noise({ t: 0.05, dur: 0.5, gain: 0.05, freq: 500, to: 2000, type: 'bandpass' });
  },
});
