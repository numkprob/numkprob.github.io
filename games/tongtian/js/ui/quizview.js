// ============================================================
// 1問を出す画面の部品（竹简の小テストと复习で共通）
// ============================================================

import { h, zh, ruby, playButton } from './dom.js';
import { speak } from '../core/audio.js';
import { sfx } from '../core/sound.js';
import { SKILLS } from '../core/srs.js';
import { meaningLabel } from '../core/data.js';

const ASK = {
  meaning: 'この中国語の意味は？',
  writing: 'この意味の中国語は？',
  listening: '聞こえた中国語の意味は？',
  reading: 'この中国語の読み方は？',
  tone: '聞こえた音の声調は？',
  hear: '聞こえた音のピンインは？',
  order: 'この意味になる、正しい語順は？',
};

/**
 * 1問を描く。
 * @param {object} q quiz.js の makeQuestion の結果
 * @param {object} item 出題した項目（答えのあとに字・読み・意味を見せる）
 * @param {object} opts { showPinyin, onAnswer(correct, ms, timedOut), onNext(), nextLabel,
 *                        timeLimit（ミリ秒。戦闘用。過ぎると不正解）, header（問題の上に出す要素）}
 */
export function questionView(q, item, opts) {
  const startedAt = performance.now();
  let answered = false;

  // 問題文
  let promptEl;
  if (q.prompt.kind === 'hanzi') {
    promptEl = zh(q.prompt.text, 'q__hanzi');
  } else if (q.prompt.kind === 'meaning') {
    promptEl = h('span', { class: 'q__meaning' }, q.prompt.text);
  } else {
    promptEl = h('div', { class: 'q__audio' },
      playButton(() => speak(q.speakText), 'もう一度聞く', 'play--big'),
      playButton(() => speak(q.speakText, { slow: true }), 'ゆっくり聞く', 'play--slow'),
    );
    // 表示したらすぐに1回鳴らす
    queueMicrotask(() => speak(q.speakText));
  }

  const feedback = h('div', { class: 'q__feedback', 'aria-live': 'polite' });

  // 制限時間（戦闘）：音の問題は読み上げの分だけ長くする
  let timer = null;
  let timerBar = null;
  if (opts.timeLimit) {
    const limit = opts.timeLimit + (q.prompt.kind === 'audio' ? 1000 : 0);
    timerBar = h('div', { class: 'q__timer', role: 'timer', 'aria-label': `制限時間 ${Math.round(limit / 1000)}秒` },
      h('span', { style: `animation-duration:${limit}ms` }));
    timer = setTimeout(() => { if (root.isConnected) answer(-1); }, limit);
  }
  const buttons = q.choices.map((c, i) => h('button', {
    class: `choice choice--${c.kind}`,
    lang: c.kind === 'zh' || c.kind === 'sentence' ? 'zh-CN' : (c.kind === 'pinyin' ? 'zh-Latn' : null),
    onclick: () => answer(i),
  },
    h('span', { class: 'choice__label' }, c.label),
    c.sub && h('span', { class: 'choice__sub' }, c.sub),
  ));

  function answer(i) {
    if (answered) return;
    answered = true;
    clearTimeout(timer);
    timerBar?.classList.add('q__timer--stopped');
    const timedOut = i === -1;
    // 音の問題は、読み上げの時間（約1秒）を引いて速さを測る
    let ms = performance.now() - startedAt;
    if (q.prompt.kind === 'audio') ms = Math.max(0, ms - 1000);
    const correct = i === q.answer;
    buttons.forEach((b, j) => {
      b.disabled = true;
      if (j === q.answer) b.classList.add('choice--correct');
      else if (j === i) b.classList.add('choice--wrong');
    });
    sfx(correct ? 'correct' : timedOut ? 'timeout' : 'wrong');
    opts.onAnswer?.(correct, ms, timedOut);

    // 答え合わせ：字・読み・意味と音（文法は練習文そのもの）
    const shown = q.reveal ?? { hanzi: item.hanzi, pinyin: item.pinyin, ja: meaningLabel(item) };
    feedback.replaceChildren(
      h('p', { class: correct ? 'q__result q__result--ok' : 'q__result q__result--ng' },
        correct ? '○ 正解！' : timedOut ? '× 時間切れ。正しい答えはこちら' : '× 惜しい。正しい答えはこちら'),
      opts.extra?.(correct) ?? '',
      h('div', { class: 'q__answer' },
        q.reveal ? zh(shown.hanzi, 'q__answer-zh') : ruby(shown.hanzi, shown.pinyin, true, 'q__answer-zh'),
        playButton(() => speak(shown.hanzi)),
        q.reveal && shown.pinyin && h('span', { class: 'q__answer-py', lang: 'zh-Latn' }, shown.pinyin),
        h('span', { class: 'q__answer-ja' }, shown.ja),
      ),
      h('button', { class: 'btn btn--primary q__next', onclick: () => opts.onNext?.() }, opts.nextLabel ?? '次へ'),
    );
    if (q.prompt.kind !== 'audio') speak(shown.hanzi);
    feedback.querySelector('.q__next').focus();
  }

  const root = h('div', { class: 'q' },
    opts.header,
    timerBar,
    h('p', { class: 'q__ask' }, h('span', { class: 'q__skill' }, SKILLS[q.skill].name), ASK[q.skill]),
    h('div', { class: 'q__prompt' }, promptEl),
    h('div', { class: `q__choices q__choices--${q.choices[0].kind}`, 'data-sfx': 'none' }, buttons),
    feedback,
  );
  return root;
}
