// ============================================================
// 复习（今日の復習。設計書 4.2）
// 期限が来たスキルから弱点・期限順に最大20問選び、出題順を毎回変える
// ============================================================

import { h, zh, formatTime } from './dom.js';
import { hasChineseVoice } from '../core/audio.js';
import { nextDue, SKILLS } from '../core/srs.js';
import { makeQuestion } from '../systems/quiz.js';
import { orderReview, reviewQueue, answerReview, learnedItems, today, REVIEW_DAILY_CAP, withoutAudioSkills } from '../systems/learning.js';
import { quickReadings } from '../systems/quick.js';
import { unitQueue } from '../systems/archive.js';
import { questionView } from './quizview.js';

export function reviewScreen(game, { unitId, quick = false } = {}) {
  const s = game.state;
  const audio = hasChineseVoice();
  const unit = game.data.lessonById.get(unitId);
  const back = () => unitId ? game.go('archive', { tab: 'units', resume: unitId }) : game.go('base');
  const queue = quick ? quickReadings(s, game.data.items) : unitId ? unitQueue(s, game.data, unitId, audio) : orderReview(reviewQueue(s, Date.now(), { audio }));
  const root = h('section', { class: 'screen review' });
  const results = [];
  let index = 0;

  const header = () => [
    h('div', { class: 'screen__top' },
      h('button', { class: 'btn btn--ghost btn--small', onclick: back }, unitId ? '← 単元一覧へ' : '← 野営地へ')),
    h('h1', { class: 'screen__title', tabindex: '-1' }, zh('复习'), ' ', h('small', {}, quick ? 'ピンインの自主練習' : unitId ? '自主練習・' + (unit?.title ?? '') : '今日の復習')),
  ];

  const noAudioNote = () => !audio && h('p', { class: 'notice' },
    '中国語の音声がないため、聞き取り・声調の問題は出していません（Edge などで開くと出ます）。');

  // 何もないとき
  if (queue.length === 0) {
    if (quick) {
      root.append(...header(), h('p', {}, '竹简で語を学ぶと、ここで読みを練習できます。'));
      return root;
    }
    if (unitId) {
      root.append(...header(), h('p', { class: 'notice' }, 'この単元には今出せる問題がありません。'));
      return root;
    }
    const daily = today(s, Date.now());
    const capped = daily.reviewed >= REVIEW_DAILY_CAP;
    const nd = nextDue(audio ? s.srs : withoutAudioSkills(s.srs));
    root.append(...header(),
      h('div', { class: 'card-panel empty' },
        h('p', { class: 'empty__big' }, capped ? '今日の復習はここまで' : '今は復習はありません'),
        h('p', {}, capped
          ? `1日の上限（${REVIEW_DAILY_CAP}問）に届きました。残りは明日に回します。休んでも罰はありません。`
          : nd ? `次の復習は ${formatTime(nd)} ごろです。` : 'まずは竹简で新しい語を学びましょう。'),
        h('div', { class: 'form__actions' },
          h('button', { class: 'btn btn--primary', onclick: () => game.go('learn') }, '竹简へ')),
      ),
      noAudioNote(),
    );
    return root;
  }

  const pool = () => ({ learned: learnedItems(s, game.data.items), all: [...game.data.items.values()] });

  const render = () => {
    root.replaceChildren(...header(), progress(), index < queue.length ? question() : summary());
    root.querySelector('.q__choices button, .result button')?.focus({ preventScroll: true });
  };

  const progress = () => h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(queue.length), 'aria-valuenow': String(index) },
    h('span', { style: `width:${(index / queue.length) * 100}%` }));

  const question = () => {
    const { itemId, skill } = queue[index];
    const item = game.data.items.get(itemId);
    const q = makeQuestion(item, skill, pool());
    return h('div', {},
      h('p', { class: 'learn__step' }, `${index + 1} / ${queue.length}`),
      !quick && index === 0 ? noAudioNote() : null,
      questionView(q, item, {
        showPinyin: s.settings.showPinyin,
        onAnswer: (correct, ms) => {
          if (quick || unitId) {
            results.push({ item, skill, correct });
            return;
          }
          const r = answerReview(s, itemId, skill, correct, ms, Date.now());
          results.push({ item, skill, correct, ...r });
          game.save();
        },
        onNext: () => { index++; render(); },
        nextLabel: index + 1 < queue.length ? '次へ' : '結果を見る',
      }),
    );
  };

  const summary = () => {
    const ok = results.filter((r) => r.correct).length;
    const wrong = results.filter((r) => !r.correct);
    return h('div', { class: 'card-panel result' },
      h('p', { class: 'result__big' }, `${ok} / ${results.length} 正解`),
      h('p', {}, quick || unitId ? '自主練習のため、復習予定と学習記録は変わりません。' : '正解した語は、次に出るまでの間隔が延びます。間違えた語は少し後にもう一度出ます。'),
      wrong.length > 0 && h('div', {},
        h('p', { class: 'field__label' }, 'もう一度見ておきたい語'),
        h('ul', { class: 'wronglist' }, wrong.map((r) => h('li', {},
          zh(r.item.hanzi), h('span', { lang: 'zh-Latn' }, r.item.pinyin),
          h('span', {}, r.item.meaning[0]), h('span', { class: 'wronglist__skill' }, SKILLS[r.skill].name)))),
      ),
      h('div', { class: 'form__actions' },
        h('button', { class: 'btn btn--ghost', onclick: back }, unitId ? '単元一覧へ' : '野営地へ'),
        h('button', { class: 'btn btn--primary', onclick: () => game.go('review', { unitId, quick }) }, quick || unitId ? 'もう一度' : '続けて復習'),
      ),
    );
  };

  render();
  return root;
}
