// ============================================================
// 1問を出す画面の部品（竹简の小テストと复习で共通）
// ============================================================

import { h, zh, ruby, playButton } from './dom.js';
import { speak } from '../core/audio.js';
import { SKILLS } from '../core/srs.js';
import { meaningLabel } from '../core/data.js';

const ASK = {
  meaning: 'この中国語の意味は？',
  writing: 'この意味の中国語は？',
  listening: '聞こえた中国語の意味は？',
  reading: 'この中国語の読み方は？',
  tone: '聞こえた音の声調は？',
};

/**
 * 1問を描く。
 * @param {object} q quiz.js の makeQuestion の結果
 * @param {object} item 出題した項目（答えのあとに字・読み・意味を見せる）
 * @param {object} opts { showPinyin, onAnswer(correct, ms), onNext(), nextLabel }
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
  const buttons = q.choices.map((c, i) => h('button', {
    class: `choice choice--${c.kind}`,
    lang: c.kind === 'zh' ? 'zh-CN' : (c.kind === 'pinyin' ? 'zh-Latn' : null),
    onclick: () => answer(i),
  },
    h('span', { class: 'choice__label' }, c.label),
    c.sub && h('span', { class: 'choice__sub' }, c.sub),
  ));

  function answer(i) {
    if (answered) return;
    answered = true;
    // 音の問題は、読み上げの時間（約1秒）を引いて速さを測る
    let ms = performance.now() - startedAt;
    if (q.prompt.kind === 'audio') ms = Math.max(0, ms - 1000);
    const correct = i === q.answer;
    buttons.forEach((b, j) => {
      b.disabled = true;
      if (j === q.answer) b.classList.add('choice--correct');
      else if (j === i) b.classList.add('choice--wrong');
    });
    opts.onAnswer?.(correct, ms);

    // 答え合わせ：字・読み・意味と音
    feedback.replaceChildren(
      h('p', { class: correct ? 'q__result q__result--ok' : 'q__result q__result--ng' },
        correct ? '○ 正解！' : '× 惜しい。正しい答えはこちら'),
      h('div', { class: 'q__answer' },
        ruby(item.hanzi, item.pinyin, true, 'q__answer-zh'),
        playButton(() => speak(item.hanzi)),
        h('span', { class: 'q__answer-ja' }, meaningLabel(item)),
      ),
      h('button', { class: 'btn btn--primary q__next', onclick: () => opts.onNext?.() }, opts.nextLabel ?? '次へ'),
    );
    if (q.prompt.kind !== 'audio') speak(item.hanzi);
    feedback.querySelector('.q__next').focus();
  }

  return h('div', { class: 'q' },
    h('p', { class: 'q__ask' }, h('span', { class: 'q__skill' }, SKILLS[q.skill].name), ASK[q.skill]),
    h('div', { class: 'q__prompt' }, promptEl),
    h('div', { class: `q__choices q__choices--${q.choices[0].kind}` }, buttons),
    feedback,
  );
}
