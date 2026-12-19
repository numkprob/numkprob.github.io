import { showRewards } from './rewards.js';
// ============================================================
// 殷墟の市場の店番（設計書 5.7 D）
// 晓阳の屋台を手伝う。客の注文を聞いて、品物と数を当てる。1回の店番は8人。
// ============================================================

import { h, zh, toast } from './dom.js';
import { hasChineseVoice } from '../core/audio.js';
import { sfx } from '../core/sound.js';
import { faceIcon } from './portraits.js';
import { questionView } from './quizview.js';
import { SESSION, COINS_PER, STREAK_MAX, canPlay, makeOrder, answerOrder, finishSession, marketOf } from '../systems/market.js';

export function marketScreen(game, { guided = false, showIntro = false, returnTo = 'training' } = {}) {
  const s = game.state;
  const data = game.data;
  const audio = hasChineseVoice();
  const root = h('section', { class: 'screen market' });
  let index = -1; // -1：始める前
  let streak = 0;
  let best = 0;
  let earned = 0;
  let served = 0;
  let order = null;
  let last = null;

  const showEarnings = () => {
    if (earned > 0) showRewards(data, [{ id: 'coins', amount: earned }]);
  };
  const header = () => [
    h('div', { class: 'screen__top' },
      h('button', { class: 'btn btn--ghost btn--small', onclick: () => { if (index < SESSION) showEarnings(); game.go(returnTo); } }, returnTo === 'training' ? '← 修行場へ' : '← 冒険へ戻る')),
    h('h1', { class: 'screen__title', tabindex: '-1' }, zh('小摊'), ' ', h('small', {}, '市場の店番')),
  ];

  const intro = () => {
    const can = canPlay(s, data);
    const m = marketOf(s);
    return h('div', { class: 'card-panel market__intro' },
      guided && h('div', { class: 'farm__host' },
        faceIcon('xiaoyang', { face: 'smile', cls: 'avatar--small' }),
        h('p', {}, audio ? 'お客さんの注文を聞いて、品物と数を当ててね。' : 'お客さんの注文を読んで、品物と数を当ててね。')),
      h('div', { class: 'form__actions form__actions--start' },
        can.ok
          ? h('button', { class: 'btn btn--primary', onclick: () => { index = 0; next(); } }, '店番を始める')
          : h('div', {}, h('p', { class: 'trial__lock' }, can.reason),
            h('button', { class: 'btn', onclick: () => game.go('learn') }, '竹简で学ぶ'))),
      h('details', {}, h('summary', {}, '店番の案内'),
        h('p', { class: 'farm__note' }, `1回の店番は${SESSION}人。1人 ${COINS_PER}铜钱、続けて当てると1人ごとに +1（+${STREAK_MAX}まで）。これまで：店番 ${m.played}回・売った ${m.served}人・最高 ${m.best}人連続。`)));
  };

  const next = () => {
    order = makeOrder(s, data);
    draw();
  };

  const orderView = () => {
    const q = {
      itemId: order.good.word,
      skill: audio ? 'listening' : 'meaning',
      prompt: audio ? { kind: 'audio', text: order.zh } : { kind: 'hanzi', text: order.zh },
      choices: order.choices,
      answer: order.answer,
      speakText: order.zh,
      reveal: { hanzi: order.zh, pinyin: order.pinyin, ja: `${order.ja}ください` },
    };
    return [
      h('div', { class: 'trial-run__bar' },
        h('strong', {}, `${index + 1}人目 / ${SESSION}人`),
        h('span', {}, `お駄賃 ${earned}铜钱・${streak}人連続`)),
      h('div', { class: 'progress' }, h('span', { style: `width:${(index / SESSION) * 100}%` })),
      questionView(q, order.good.item, {
        ask: 'お客さんの注文は？（品物と数）',
        onAnswer: (correct, ms) => {
          last = answerOrder(s, order, { correct, ms, audio, streak, now: Date.now() });
          streak = last.streak;
          best = Math.max(best, streak);
          earned += last.coins;
          if (correct) served++;
          game.save();
          if (correct) sfx('coin');
        },
        extra: (correct) => h('p', { class: 'q__note' }, correct
          ? `売れた！ 铜钱 +${last.coins}${streak > 1 ? `（${streak}人連続）` : ''}`
          : '客「不对，不对！」……注文とちがったみたい。'),
        nextLabel: index + 1 < SESSION ? '次のお客さん' : '店じまい',
        onNext: () => {
          index++;
          if (index >= SESSION) { finishSession(s, best); game.save(); draw(); showEarnings(); return; }
          next();
        },
      }),
    ];
  };

  const result = () => h('div', { class: 'card-panel trial-run__result' },
    faceIcon('xiaoyang', { face: served >= SESSION - 1 ? 'laugh' : 'smile', cls: 'avatar--small' }),
    h('p', { class: 'empty__big' }, '店じまい！'),
    h('p', {}, `${SESSION}人中 ${served}人に正しく売った。お駄賃 ${earned}铜钱（最高 ${best}人連続）。`),
    h('p', {}, served === SESSION ? '谢谢你！ 完璧だったよ！' : 'また手伝ってね〜。'),
    h('div', { class: 'form__actions' },
      h('button', { class: 'btn', onclick: () => { if (index < SESSION) showEarnings(); game.go('training'); } }, '修行場へ'),
      h('button', { class: 'btn btn--primary', onclick: () => { index = 0; streak = 0; best = 0; earned = 0; served = 0; next(); toast('また店番を始めた。'); } }, 'もう一度')));

  const draw = () => {
    const body = index < 0 ? [intro()] : index >= SESSION ? [result()] : orderView();
    root.replaceChildren(...header(), ...body);
    root.querySelector('.q__choices button, .trial-run__result .btn--primary')?.focus({ preventScroll: true });
  };
  if (guided && !showIntro && canPlay(s, data).ok) { index = 0; next(); }
  else draw();
  return root;
}
