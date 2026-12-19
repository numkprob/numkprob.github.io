// ============================================================
// 修行場の試練（設計書 4.6・4.9・5.7）
// 正解率の小テスト。声調ファームと漢字錬成工房で共通の画面。
// adapter：その修行場の試練の部品
//   { trials, status(state, data, id), questions(state, data, id, pool, opts), record(state, item, answer),
//     finish(state, id, correctCount, now), host（説明する仲間）, rewardText(reward), size?(data, id) }
// ============================================================

import { h, toast } from './dom.js';
import { hasChineseVoice } from '../core/audio.js';
import { sfx } from '../core/sound.js';
import { faceIcon } from './portraits.js';
import { questionView } from './quizview.js';
import { learnedItems } from '../systems/learning.js';
import { trainingArt } from './trainingArt.js';

export function trialCard(id, trial, status, index, start) {
  const { ok, passed, reason } = status;
  const showLock = () => {
    const dialog = h('dialog', { class: 'dialog trial-lock', 'aria-labelledby': 'trial-lock-title' },
      h('h2', { id: 'trial-lock-title' }, trial.name),
      h('p', { class: 'dialog__msg' }, reason),
      h('div', { class: 'dialog__actions' },
        h('button', { class: 'btn', autofocus: true, onclick: () => dialog.close() }, '閉じる')));
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    document.body.append(dialog);
    dialog.showModal();
  };
  return h('li', {},
    h('button', {
      class: 'trial-fort' + (ok ? '' : ' is-locked'),
      'data-trial': id,
      'aria-haspopup': !ok ? 'dialog' : null,
      onclick: ok ? start : showLock,
    },
    h('span', { class: 'trial-fort__picture trial-fort__picture--' + index }, trainingArt('fort')),
    h('strong', {}, trial.name.split(/(?=の試練$)/).map(part => h('span', {}, part))),
    !ok ? h('small', {}, '🔒 解放条件') : passed ? h('small', { class: 'trial-fort__passed' }, '✓ 合格') : null));
}

/**
 * run がなければ試練の一覧（受けるボタンで onStart(id)）。run があれば、その試練を1問ずつ出す（終わったら onDone）。
 */
export function trialPanel(game, { adapter, run = null, onStart, onReward, onDone }) {
  const s = game.state;
  const data = game.data;
  if (!run) {
    return h('section', { class: 'trials' },
      h('h2', { class: 'farm__h2' }, '試練'),
      h('ul', { class: 'trial-forts' }, Object.entries(adapter.trials).map(([id, t], index) =>
        trialCard(id, t, adapter.status(s, data, id), index, () => onStart(id)))));
  }

  // 試練の本番
  const t = adapter.trials[run];
  const audio = hasChineseVoice();
  const pool = { learned: learnedItems(s, data.items), all: [...data.items.values()] };
  const qs = adapter.questions(s, data, run, pool, { audio });
  // 問題数と合格の数（全字の試練のように、データで決まる試練もある）
  const size = adapter.size?.(data, run) ?? { count: t.count, pass: t.pass };
  const wrap = h('div', { class: 'trial-run' });
  let index = 0;
  let correct = 0;

  const draw = () => {
    if (index >= qs.length) return wrap.replaceChildren(result());
    const { item, q } = qs[index];
    const allow = size.count - size.pass - (index - correct);
    wrap.replaceChildren(
      h('div', { class: 'trial-run__bar' },
        h('strong', {}, t.name),
        h('span', {}, `${index + 1} / ${qs.length}問・正解 ${correct}・${allow >= 0 ? `あと${allow}問まではまちがえてよい` : '今回は届かない（最後まで練習できる）'}`)),
      index === 0 && h('details', {}, h('summary', {}, '試練の内容'),
        h('p', {}, t.desc), h('p', {}, '初回の褒美　' + adapter.rewardText(t.reward))),
      h('div', { class: 'progress' }, h('span', { style: `width:${(index / qs.length) * 100}%` })),
      questionView(q, item, {
        onAnswer: (ok, ms) => {
          if (ok) correct++;
          adapter.record(s, item, { correct: ok, ms, skill: q.skill, now: Date.now() });
          game.save();
        },
        nextLabel: index + 1 < qs.length ? '次へ' : '結果を見る',
        onNext: () => { index++; draw(); wrap.querySelector('.q__choices button, .trial-run__done')?.focus({ preventScroll: true }); },
      }),
    );
  };

  const result = () => {
    const r = adapter.finish(s, run, correct, Date.now());
    game.save();
    if (r.first) onReward?.(r.reward);
    sfx(r.passed ? 'win' : 'lose');
    if (r.first) toast(`${t.name}を越えた！ ${adapter.rewardText(r.reward)}`);
    return h('div', { class: 'card-panel trial-run__result' },
      faceIcon(adapter.host, { face: r.passed ? 'laugh' : 'troubled', cls: 'avatar--small' }),
      h('p', { class: 'empty__big' }, r.passed ? `${t.name}、合格！` : 'あと少し。'),
      h('p', {}, `${qs.length}問中 ${correct}問正解（合格は ${size.pass}問）。`),
      r.first && h('p', {}, `手に入れた：${adapter.rewardText(r.reward)}`),
      !r.passed && h('p', {}, '何度でも受けられる。畑や工房で練習してから、また来よう。'),
      h('div', { class: 'form__actions' },
        h('button', { class: 'btn btn--primary trial-run__done', onclick: onDone }, '戻る')));
  };

  draw();
  return wrap;
}
