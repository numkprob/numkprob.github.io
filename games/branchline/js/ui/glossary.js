// ============================================================
// 用語カード（設計書 3章）：期限の来たカードを4択で復習する
// 章をクリアすると、その章の用語が加わる。記録は state.glossary（形は systems/glossary.js）。
// ============================================================

import { h, formatDateTime } from './dom.js';
import { chiefBox } from './chief.js';
import { DATA } from '../core/data.js';
import { sfx } from '../core/sfx.js';
import { makeQuestion, skillsOf, SKILLS } from '../systems/glossary.js';
import {
  buildQueue, review, practice, countDue, nextDue, isMastered, speedOf,
} from '../../../_shared/srs.js';

const SESSION = 12; // 1回に出す最大の枚数

export function glossaryScreen(game) {
  const gl = game.state.glossary;
  const terms = DATA.glossary.terms;
  const owned = terms.filter((t) => gl[t.id]);
  const body = h('div', { class: 'gl__body' });

  function overview() {
    const now = Date.now();
    const due = countDue(gl, now);
    const total = owned.reduce((n, t) => n + skillsOf(t).length, 0);
    const mastered = owned.reduce((n, t) => n + skillsOf(t).filter((s) => isMastered(gl[t.id]?.[s])).length, 0);
    const nd = nextDue(gl);
    body.replaceChildren(
      h('dl', { class: 'staff gl__stats' },
        h('div', {}, h('dt', {}, '用語'), h('dd', {}, `${owned.length} 語`)),
        h('div', {}, h('dt', {}, 'カード'), h('dd', {}, `${total} 枚`)),
        h('div', {}, h('dt', {}, '今日の復習'), h('dd', {}, `${due} 枚`)),
        h('div', {}, h('dt', {}, '習熟'), h('dd', {}, `${mastered} 枚`)),
      ),
      total === 0
        ? h('p', { class: 'notice' }, 'まだカードがありません。章をクリアすると、その章の用語が加わります。')
        : h('div', { class: 'gl__start' },
          due
            ? h('button', { type: 'button', class: 'btn btn--primary', onclick: () => session(false) }, `復習をはじめる（${Math.min(due, SESSION)} 枚）`)
            : h('p', { class: 'gl__next' }, `今日の復習は済みました。次は ${formatDateTime(nd)} ごろ。`),
          h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => session(true) }, '期限の前でも練習する')),
      termList(),
    );
  }

  function termList() {
    const byCh = {};
    for (const t of terms) (byCh[t.ch] ??= []).push(t);
    return h('div', { class: 'gl__list' }, Object.entries(byCh).map(([ch, list]) => {
      const chData = DATA.chapters[ch];
      const open = list.some((t) => gl[t.id]);
      return h('section', { class: 'group' },
        h('h2', { class: 'group__title' }, `${chData.no}章「${chData.name}」`, open ? null : h('span', { class: 'badge badge--wip' }, `${chData.no}章をクリアすると加わる`)),
        open ? h('dl', { class: 'gl__terms' }, list.map((t) => [
          h('dt', {}, t.term, skillsOf(t).every((s) => isMastered(gl[t.id]?.[s])) ? h('span', { class: 'badge badge--ok' }, '習熟') : null),
          h('dd', {}, t.meaning, h('br'), h('span', { class: 'gl__rail' }, `この会社では「${t.rail}」`), t.cmd ? [' ', h('code', {}, t.cmd)] : null),
        ])) : h('p', { class: 'field__hint' }, list.map((t) => t.term).join('・')));
    }));
  }

  /** 復習の1回（early：期限の前でも出す練習） */
  function session(early) {
    const now = Date.now();
    let queue;
    if (early) {
      const all = [];
      for (const t of owned) for (const s of skillsOf(t)) all.push({ itemId: t.id, skill: s, rec: gl[t.id][s] });
      all.sort(() => Math.random() - 0.5);
      queue = all.slice(0, SESSION);
    } else {
      queue = buildQueue(gl, now, SESSION);
    }
    let k = 0;
    let right = 0;
    const ask = () => {
      if (k >= queue.length) return finish();
      const item = queue[k];
      const term = terms.find((t) => t.id === item.itemId);
      if (!term) { k++; return ask(); }
      const q = makeQuestion(term, item.skill, terms);
      const started = performance.now();
      const why = h('p', { class: 'quiz__why', 'aria-live': 'polite' });
      const nextBtn = h('button', { type: 'button', class: 'btn btn--primary', hidden: true, onclick: () => { k++; ask(); } }, k + 1 < queue.length ? '次へ' : '結果を見る');
      const buttons = q.choices.map((c, j) => h('button', {
        type: 'button', class: `quiz__choice${item.skill === 'command' ? ' mono' : ''}`,
        onclick: () => {
          const ms = performance.now() - started;
          const correct = j === q.answer;
          if (correct) right++;
          const update = early ? practice : review;
          gl[term.id][item.skill] = update(gl[term.id][item.skill], { correct, ms, now: Date.now() });
          game.save();
          sfx.play(correct ? 'ok' : 'error');
          buttons.forEach((b, i) => {
            b.disabled = true;
            if (i === q.answer) b.classList.add('is-right');
            if (i === j && !correct) b.classList.add('is-wrong');
          });
          why.className = `quiz__why ${correct ? 'is-right' : 'is-wrong'}`;
          why.replaceChildren(h('strong', {}, correct ? (speedOf(ms) === 'fast' ? '正解。速い。' : '正解。') : 'ちがう。'), ' ', q.explain);
          nextBtn.hidden = false;
          nextBtn.focus();
        },
      }, c));
      body.replaceChildren(
        h('section', { class: 'group gl__card' },
          h('p', { class: 'gl__count' }, `${k + 1} / ${queue.length}・${SKILLS[item.skill].name}`),
          h('p', { class: `gl__prompt${item.skill === 'command' ? '' : ' is-term'}` }, q.prompt),
          h('p', { class: 'gl__ask' }, q.ask),
          h('div', { class: 'quiz__choices' }, buttons),
          why,
          h('div', { class: 'field__actions' }, nextBtn,
            h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: overview }, 'やめる')),
        ),
      );
      buttons[0]?.focus();
      return null;
    };
    const finish = () => {
      body.replaceChildren(
        chiefBox(queue.length ? `${queue.length} 枚中 ${right} 枚正解。${right === queue.length ? '完璧だ。' : '間違えたカードは、少し早めにまた出てくる。'}` : '今は出すカードがない。'),
        h('div', { class: 'field__actions' },
          h('button', { type: 'button', class: 'btn btn--primary', onclick: overview }, '用語カードの一覧へ'),
          h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => game.go('hq') }, '指令室へ')),
      );
    };
    ask();
  }

  overview();
  return h('section', { class: 'screen glossary' },
    h('div', { class: 'screen__top' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => game.go('hq') }, '← 指令室へ'),
    ),
    h('div', {},
      h('p', { class: 'hq__kicker' }, 'Branch Line ／ Glossary'),
      h('h1', { class: 'screen__title', tabindex: '-1' }, '用語カード'),
    ),
    chiefBox(DATA.glossary.intro),
    body,
  );
}
