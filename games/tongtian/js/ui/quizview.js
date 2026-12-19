// ============================================================
// 1問を出す画面の部品（竹简の小テストと复习で共通）
// ============================================================

import { h, zh, ruby, playButton } from './dom.js';
import { speak } from '../core/audio.js';
import { sfx } from '../core/sound.js';
import { SKILLS } from '../core/srs.js';
import { meaningLabel } from '../core/data.js';
import { checkTyped } from '../systems/rinne.js';

const ASK = {
  meaning: 'この中国語の意味は？',
  writing: 'この意味の中国語は？',
  listening: '聞こえた中国語の意味は？',
  reading: 'この中国語の読み方は？',
  tone: '聞こえた音の声調は？',
  hear: '聞こえた音のピンインは？',
  order: 'この意味になる、正しい語順は？',
  sandhi: '実際に発音するときの声調は？',
  parts: '部品の組み合わせ',
};

// 修行場だけのスキル（間隔反復の SKILLS にはない）
const EXTRA_SKILLS = { sandhi: { name: '変調' }, parts: { name: '部品' } };

// 4択と入力で同じ時計を使う。相性表の閲覧中は速さ補正も残り時間も進めない。
function questionClock(limit, expire, onClock) {
  const bar = limit ? h('div', { class: 'q__timer', role: 'timer', 'aria-label': `制限時間 ${Math.round(limit / 1000)}秒` },
    h('span', { style: `animation-duration:${limit}ms` })) : null;
  let start = performance.now(), used = 0, paused = false, done = false, timer;
  const elapsed = () => used + (paused || done ? 0 : performance.now() - start);
  const schedule = () => {
    if (bar) timer = setTimeout(() => { if (bar.isConnected && !paused && !done) expire(); }, limit - used);
  };
  const clock = {
    bar, elapsed,
    get paused() { return paused; },
    pause() {
      if (paused || done) return;
      used = elapsed();
      paused = true;
      clearTimeout(timer);
      bar?.classList.add('q__timer--stopped');
    },
    resume() {
      if (!paused || done) return;
      paused = false;
      start = performance.now();
      bar?.classList.remove('q__timer--stopped');
      schedule();
    },
    stop() {
      used = elapsed();
      done = true;
      clearTimeout(timer);
      bar?.classList.add('q__timer--stopped');
    },
  };
  schedule();
  onClock?.(clock);
  return clock;
}

/**
 * 1問を描く。
 * @param {object} q quiz.js の makeQuestion の結果
 * @param {object} item 出題した項目（答えのあとに字・読み・意味を見せる）
 * @param {object} opts { showPinyin, acceptAnswer(correct, ms), onAnswer(correct, ms, timedOut), onNext(), nextLabel,
 *                        timeLimit（ミリ秒。戦闘用。過ぎると不正解）, header（問題の上に出す要素）,
 *                        replays（「もう一度聞く」の回数。省略＝何度でも）, slow（ゆっくり聞けるか。省略＝聞ける）,
 *                        ask（問いの文を差しかえる）,
 *                        hint（紙のヒント：{ left: () => 残りの回数, use: () => 使えたら true }。選択肢をひとつ消す）}
 */
export function questionView(q, item, opts) {
  let answered = false;

  // 問題文
  let promptEl;
  if (q.prompt.kind === 'hanzi') {
    promptEl = zh(q.prompt.text, 'q__hanzi');
  } else if (q.prompt.kind === 'meaning') {
    promptEl = h('span', { class: 'q__meaning' }, q.prompt.text);
  } else if (q.prompt.kind === 'sandhi') {
    // 声調の変化：字と書き方（元の声調）を見せて、音も聞ける
    promptEl = h('div', { class: 'q__sandhi' },
      zh(q.prompt.text, 'q__hanzi'),
      h('span', { class: 'q__written', lang: 'zh-Latn' }, `書き方：${q.prompt.pinyin}`),
      h('div', { class: 'q__audio' }, ...audioButtons()));
    queueMicrotask(() => speak(q.speakText));
  } else {
    promptEl = h('div', { class: 'q__audio' }, ...audioButtons());
    // 表示したらすぐに1回鳴らす
    queueMicrotask(() => speak(q.speakText));
  }

  // 音のボタン。replays があれば「もう一度聞く」を回数で区切る（声調ファームの水やり）
  function audioButtons() {
    let left = opts.replays ?? Infinity;
    const note = Number.isFinite(left) ? h('span', { class: 'q__replays' }, `もう一度 あと${left}回`) : null;
    const again = playButton(() => {
      if (!answered && Number.isFinite(left)) {
        left -= 1;
        note.textContent = `もう一度 あと${Math.max(0, left)}回`;
        if (left <= 0) setTimeout(() => { again.disabled = true; }, 0);
      }
      return speak(q.speakText);
    }, 'もう一度聞く', 'play--big');
    return [again, opts.slow !== false && playButton(() => speak(q.speakText, { slow: true }), 'ゆっくり聞く', 'play--slow'), note];
  }

  const feedback = h('div', { class: 'q__feedback', 'aria-live': 'polite' });

  // 制限時間（戦闘）：音の問題は読み上げの分だけ長くする
  const limit = opts.timeLimit && opts.timeLimit + (q.prompt.kind === 'audio' ? 1000 : 0);
  const clock = questionClock(limit, () => answer(-1), opts.onClock);
  const buttons = q.choices.map((c, i) => h('button', {
    class: `choice choice--${c.kind}`,
    lang: c.kind === 'zh' || c.kind === 'sentence' ? 'zh-CN' : (c.kind === 'pinyin' ? 'zh-Latn' : null),
    onclick: () => answer(i),
  },
    h('span', { class: 'choice__label' }, c.label),
    c.sub && h('span', { class: 'choice__sub' }, c.sub),
  ));

  function answer(i) {
    if (answered || clock.paused) return;
    const timedOut = i === -1;
    // 音の問題は、読み上げの時間（約1秒）を引いて速さを測る
    let ms = clock.elapsed();
    if (q.prompt.kind === 'audio') ms = Math.max(0, ms - 1000);
    const correct = i === q.answer;
    if (opts.acceptAnswer?.(correct, ms) === false) return;
    answered = true;
    clock.stop();
    if (hintBtn) hintBtn.disabled = true;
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
    readyToContinue(root, feedback, correct, opts);
  }

  // 紙のヒント：まちがいの選択肢をひとつ消す（戦闘）
  let hintBtn = null;
  if (opts.hint && opts.hint.left() > 0 && q.choices.length > 2) {
    const label = () => `ヒント：選択肢をひとつ消す（紙 あと${opts.hint.left()}回）`;
    hintBtn = h('button', { class: 'btn btn--small q__hint', onclick: () => {
      if (answered || clock.paused) return;
      const wrong = buttons.filter((b, j) => j !== q.answer && !b.disabled);
      if (wrong.length <= 1 || !opts.hint.use()) return;
      const b = wrong[Math.floor(Math.random() * wrong.length)];
      b.disabled = true;
      b.classList.add('choice--removed');
      hintBtn.textContent = label();
      if (opts.hint.left() <= 0 || wrong.length <= 2) hintBtn.disabled = true;
    } }, label());
  }

  const root = h('div', { class: 'q' },
    opts.header,
    clock.bar,
    hintBtn,
    h('p', { class: 'q__ask' }, h('span', { class: 'q__skill' }, (SKILLS[q.skill] ?? EXTRA_SKILLS[q.skill]).name), opts.ask ?? ASK[q.skill]),
    h('div', { class: 'q__prompt' }, promptEl),
    h('div', { class: `q__choices q__choices--${q.choices[0].kind}`, 'data-sfx': 'none' }, buttons),
    feedback,
  );
  return root;
}

/**
 * ピンインを打って答える1問（輪回の「ピンイン入力」。設計書 4.2 の「入力」）。
 * 字を見せ、読みを ni3 hao3 のように打つ。opts は questionView と同じ（showPinyin・hint・replays は使わない）。
 */
export function typedQuestionView(item, opts) {
  let answered = false;
  const input = h('input', {
    class: 'q__type', type: 'text', lang: 'zh-Latn', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
    placeholder: '例：ni3 hao3', 'aria-label': 'ピンインを数字の声調つきで打つ',
  });
  const feedback = h('div', { class: 'q__feedback', 'aria-live': 'polite' });
  const clock = questionClock(opts.timeLimit, () => answer(true), opts.onClock);
  const submit = h('button', { class: 'btn btn--primary', type: 'submit' }, '答える');
  function answer(timedOut = false) {
    if (answered || clock.paused) return;
    answered = true;
    clock.stop();
    const ms = clock.elapsed();
    const correct = !timedOut && checkTyped(input.value, item.pinyinNum);
    input.disabled = true;
    submit.disabled = true;
    sfx(correct ? 'correct' : timedOut ? 'timeout' : 'wrong');
    opts.onAnswer?.(correct, ms, timedOut);
    feedback.replaceChildren(
      h('p', { class: correct ? 'q__result q__result--ok' : 'q__result q__result--ng' },
        correct ? '○ 正解！' : timedOut ? '× 時間切れ。正しい読みはこちら' : `× 惜しい（${input.value || '空'}）。正しい読みはこちら`),
      opts.extra?.(correct) ?? '',
      h('div', { class: 'q__answer' },
        ruby(item.hanzi, item.pinyin, true, 'q__answer-zh'),
        playButton(() => speak(item.hanzi)),
        h('span', { class: 'q__answer-py', lang: 'zh-Latn' }, item.pinyinNum),
        h('span', { class: 'q__answer-ja' }, meaningLabel(item))),
      h('button', { class: 'btn btn--primary q__next', onclick: () => opts.onNext?.() }, opts.nextLabel ?? '次へ'),
    );
    speak(item.hanzi);
    readyToContinue(root, feedback, correct, opts);
  }
  const form = h('form', { class: 'q__typeform', onsubmit: (e) => { e.preventDefault(); answer(); } }, input, submit);
  const root = h('div', { class: 'q' },
    opts.header,
    clock.bar,
    h('p', { class: 'q__ask' }, h('span', { class: 'q__skill' }, '入力'), 'この中国語の読みを打とう（声調は数字。軽声は数字なしでよい）'),
    h('div', { class: 'q__prompt' }, zh(item.hanzi, 'q__hanzi')),
    form,
    feedback,
  );
  queueMicrotask(() => input.focus());
  return root;
}

function readyToContinue(root, feedback, correct, opts) {
  const choices = root.querySelector('.q__choices, .q__typeform');
  if (!correct) choices.before(feedback);
  const next = feedback.querySelector('.q__next');
  next.focus({ preventScroll: true });
  feedback.scrollIntoView({ block: 'nearest' });
  if (!opts.tapAnywhere) return;
  choices.style.pointerEvents = 'none';
  // 解答のクリックが伝わり終わってから受け付ける。音声・設定ボタンは独立。
  const controller = new AbortController();
  next.addEventListener('click', () => controller.abort(), { capture: true, once: true });
  queueMicrotask(() => {
    if (!next.isConnected) return;
    const observer = new MutationObserver(() => {
      if (!next.isConnected) controller.abort();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    controller.signal.addEventListener('abort', () => observer.disconnect(), { once: true });
    document.addEventListener('click', e => {
      if (!next.isConnected || e.target.closest('button, a, input, dialog, select, label, summary')) return;
      next.click();
    }, { signal: controller.signal });
  });
}
