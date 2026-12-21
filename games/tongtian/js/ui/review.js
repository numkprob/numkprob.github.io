// ============================================================
// 复习（今日の復習。設計書 4.2）
// 期限が来た項目から1語1問。期限分を終えたら追加練習。
// ============================================================

import { h, zh } from './dom.js';
import { hasChineseVoice } from '../core/audio.js';
import { meaningLabel } from '../core/data.js';
import { SKILLS } from '../core/srs.js';
import { makeQuestion } from '../systems/quiz.js';
import { AUDIO_SKILLS, createReviewSession, answerReviewSession, isLessonLearned, learnedItems } from '../systems/learning.js';
import { quickReadings } from '../systems/quick.js';
import { unitQueue } from '../systems/archive.js';
import { questionView } from './quizview.js';
import { weakDrill } from './weak-drill.js';
import { archiveRow, focusArchiveRow } from './archive.js';

export function reviewScreen(game, { unitId, units, resumeUnit, quick = false, continueReview = false, resumeReview = false } = {}) {
  if (units) return unitList(game, resumeUnit);
  const s = game.state;
  const audio = hasChineseVoice();
  const unit = game.data.lessonById.get(unitId);
  const backLabel = unitId ? '単元一覧へ' : quick ? '通常復習へ' : '野営地へ';
  const back = () => {
    if (unitId) game.go('review', { units: true, resumeUnit: unitId });
    else if (quick) game.go('review', { resumeReview: true });
    else game.go('base');
  };
  const standalone = quick || !!unitId;
  const previous = s.learning.reviewSession;
  let session = standalone ? null : previous;
  const notice = h('p', { class: 'field__hint', role: 'status', hidden: true });
  const showNotice = message => {
    notice.textContent = message;
    notice.hidden = !message;
  };
  const canShow = q => game.data.items.has(q.itemId) && (audio || !AUDIO_SKILLS.has(q.skill));
  const unfinished = session?.queue.some((q, i) => canShow(q) && !Object.hasOwn(session.answers, i));
  // 未解決の誤答があるセットは、野営地や再読み込みからも結果を開き直せる。
  const hasMistakes = session?.queue.some((q, i) => canShow(q) && session.answers[i] === false);
  if (!standalone && (continueReview || (!resumeReview && !unfinished && !hasMistakes))) {
    const next = createReviewSession(s, Date.now(), { audio, items: game.data.items });
    if (next !== previous) {
      const achievements = { ...s.achievements };
      s.learning.reviewSession = next;
      if (game.save({ retry: true })) session = next;
      else {
        s.learning.reviewSession = previous;
        s.achievements = achievements;
        showNotice('保存できませんでした。空き容量を確認して再試行してください。');
        if (!unfinished) session = null;
      }
    }
  }
  const queue = quick ? quickReadings(s, game.data.items) : unitId ? unitQueue(s, game.data, unitId, audio)
    : (session?.queue ?? []).map((q, position) => ({ ...q, position }))
      .filter(q => canShow(q) || (game.data.items.has(q.itemId) && Object.hasOwn(session.answers, q.position)));
  const root = h('section', { class: 'screen review' });
  const recovered = queue.filter(q => session && Object.hasOwn(session.answers, q.position));
  const results = recovered.map(q => ({ item: game.data.items.get(q.itemId),
    skill: q.skill, correct: session.answers[q.position] }));
  const remaining = standalone ? queue : queue.filter(q => !Object.hasOwn(session.answers, q.position));
  let index = 0;
  const nextSet = () => game.go('review', { continueReview: true });

  const openWeakDrill = () => {
    const original = [...root.childNodes];
    const panel = weakDrill(game, audio, () => {
      root.replaceChildren(...original);
      root.querySelector('[data-weak-drill]').focus();
    });
    root.replaceChildren(panel);
    panel.querySelector('h1').focus();
  };

  const header = () => [
    h('div', { class: 'screen__top' },
      h('button', { class: 'btn btn--ghost btn--small', onclick: back }, '← ' + backLabel)),
    h('h1', { class: 'screen__title', tabindex: '-1' }, zh('复习'), ' ', h('small', {}, quick ? 'ピンインの自主練習'
      : unitId ? '自主練習・' + (unit?.title ?? '') : session?.mode === 'practice' ? '追加練習' : '今日の復習')),
    !standalone && h('details', { class: 'review-practice' },
      h('summary', {}, '自主練習'),
      h('div', { class: 'form__actions' },
        h('button', { class: 'btn btn--small', type: 'button', 'data-weak-drill': true, onclick: openWeakDrill }, '技能別練習'),
        h('button', { class: 'btn btn--small', onclick: () => game.go('review', { units: true }) }, '単元別練習'))),
  ].filter(Boolean);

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
    const learned = learnedItems(s, game.data.items).length > 0;
    root.append(...header(),
      h('div', { class: 'card-panel empty' },
        h('p', { class: 'empty__big' }, learned ? '今は出せる問題がありません' : 'まずは竹简で新しい語を学びましょう。'),
        h('div', { class: 'form__actions' },
          (session || notice.textContent) && h('button', { class: 'btn', onclick: nextSet }, '続ける'),
          h('button', { class: 'btn btn--primary', onclick: () => game.go('learn') }, '竹简へ')),
      ), notice,
    );
    if (!audio) root.append(noAudioNote());
    return root;
  }

  const pool = () => ({ learned: learnedItems(s, game.data.items), all: [...game.data.items.values()] });

  const render = () => {
    root.replaceChildren(...header(), notice, progress(), index < remaining.length ? question() : summary());
    root.querySelector('.q__choices button, .result button')?.focus({ preventScroll: true });
  };

  const completed = () => recovered.length + index;
  const progress = () => h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(queue.length), 'aria-valuenow': String(completed()) },
    h('span', { style: `width:${(completed() / queue.length) * 100}%` }));

  const question = () => {
    const { itemId, skill, position } = remaining[index];
    const item = game.data.items.get(itemId);
    const q = makeQuestion(item, skill, pool());
    return h('div', {},
      h('p', { class: 'learn__step' }, `${completed() + 1} / ${queue.length}`),
      !quick && index === 0 ? noAudioNote() : null,
      questionView(q, item, {
        showPinyin: s.settings.showPinyin,
        acceptAnswer: standalone ? undefined : (correct, ms) => {
          const before = { record: s.srs[itemId][skill], daily: { ...s.learning.daily },
            stats: { ...s.stats }, achievements: { ...s.achievements } };
          if (!answerReviewSession(s, session, position, correct, ms, Date.now())) return false;
          if (game.save({ retry: true })) {
            showNotice('');
            return true;
          }
          s.srs[itemId][skill] = before.record;
          s.learning.daily = before.daily;
          s.stats = before.stats;
          s.achievements = before.achievements;
          delete session.answers[position];
          showNotice('保存できませんでした。同じ問題で再試行してください。');
          return false;
        },
        onAnswer: correct => { results.push({ item, skill, correct }); },
        onNext: () => { index++; render(); },
        nextLabel: index + 1 < remaining.length ? '次へ' : '結果を見る',
      }),
    );
  };

  // 再練習は画面内だけで採点し、元の復習結果や保存を更新しない。
  const startRetry = entries => {
    let retryIndex = 0;
    const retryResults = [];
    const renderRetry = () => {
      const entry = entries[retryIndex];
      const missed = retryResults.filter(result => !result.correct);
      const body = entry
        ? h('div', {},
          h('p', { class: 'learn__step' }, `${retryIndex + 1} / ${entries.length}`),
          questionView(makeQuestion(entry.item, entry.skill, pool()), entry.item, {
            showPinyin: s.settings.showPinyin,
            onAnswer: correct => retryResults.push({ ...entry, correct }),
            onNext: () => { retryIndex++; renderRetry(); },
            nextLabel: retryIndex + 1 < entries.length ? '次へ' : '結果を見る',
          }))
        : h('div', { class: 'card-panel result' },
          h('p', { class: 'result__big' }, `${entries.length - missed.length} / ${entries.length} 正解`),
          missed.length > 0 && h('button', {
            class: 'btn btn--primary', onclick: () => startRetry(missed),
          }, '残った誤答だけ再練習'));
      root.replaceChildren(
        h('div', { class: 'screen__top' },
          h('button', { class: 'btn btn--ghost btn--small', onclick: render }, '← 元の復習結果へ')),
        h('h1', { class: 'screen__title', tabindex: '-1' }, '誤答だけ再練習'),
        h('p', { class: 'field__hint' }, '途中で戻ると元の結果から再練習を始められます。'),
        body,
      );
      root.querySelector('.screen__title')?.focus();
    };
    renderRetry();
  };

  const summary = () => {
    const ok = results.filter((r) => r.correct).length;
    const wrong = results.filter((r) => !r.correct);
    const retryable = wrong.filter(r => audio || !AUDIO_SKILLS.has(r.skill));
    return h('div', { class: 'card-panel result' },
      h('p', { class: 'result__big' }, `${ok} / ${results.length} 正解`),
      h('p', {}, standalone || session?.mode === 'practice' ? '復習予定と習熟度はそのままです。'
        : '期限の来ていた問題は、正誤に応じて次の復習予定を更新しました。'),
      wrong.length > 0 && h('div', {},
        h('p', { class: 'field__label' }, 'もう一度見ておきたい語'),
        h('ul', { class: 'wronglist' }, wrong.map((r) => h('li', {},
          zh(r.item.hanzi), h('span', { lang: 'zh-Latn' }, r.item.pinyin),
          h('span', {}, meaningLabel(r.item)), h('span', { class: 'wronglist__skill' }, SKILLS[r.skill].name)))),
      ),
      h('div', { class: 'form__actions' },
        retryable.length > 0 && h('button', { class: 'btn btn--primary', onclick: () => startRetry(retryable) },
          `今回の誤答だけ再練習（${retryable.length}問）`),
        h('button', { class: 'btn btn--ghost', onclick: back }, backLabel),
        h('button', { class: 'btn btn--primary', onclick: standalone ? () => game.go('review', { unitId, quick }) : nextSet }, standalone ? 'もう一度' : '続ける'),
      ),
    );
  };

  render();
  return root;
}

function unitList(game, resumeUnit) {
  const { state, data } = game;
  const units = data.lessons.filter(l => isLessonLearned(state, l.id));
  let last;
  const list = units.flatMap(unit => {
    const chapter = data.chapters[unit.chapter];
    const heading = chapter && chapter !== last && h('h2', { class: 'archive-chapter' }, chapter.title);
    last = chapter;
    return [heading, archiveRow(zh('练'), unit.title, unit.zhTitle, () => game.go('review', { unitId: unit.id }))];
  });
  const root = h('section', { class: 'screen review unit-practice' },
    h('div', { class: 'screen__top' },
      h('button', { class: 'btn btn--ghost btn--small', onclick: () => game.go('review', { resumeReview: true }) }, '← 通常復習へ')),
    h('h1', { class: 'screen__title', tabindex: '-1' }, '単元別練習'),
    units.length ? h('div', { class: 'archive-list' }, list)
      : h('p', { class: 'field__hint' }, '竹简で学んだ単元がここに並びます。'));
  const position = units.findIndex(l => l.id === resumeUnit);
  if (position >= 0) focusArchiveRow(root.querySelectorAll('.archive-row')[position]);
  return root;
}
