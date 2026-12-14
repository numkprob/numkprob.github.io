// ============================================================
// 章を選ぶ（設計書 3章・4.1）
// 段階3では 0〜5章が遊べる。6章から先は工事中。
// ============================================================

import { h, confirmDialog } from './dom.js';
import { chiefBox } from './chief.js';
import { enterScene } from './chapter.js';
import { CHAPTERS } from '../core/catalog.js';
import { DATA } from '../core/data.js';
import { chapterRecord, chapterStatus } from '../systems/progress.js';

const STATUS = {
  new: { text: 'まだ', cls: 'badge--wip' },
  playing: { text: '途中', cls: '' },
  cleared: { text: 'クリア', cls: 'badge--ok' },
  plaque: { text: 'クリア・銘板', cls: 'badge--ok' },
};

export function chaptersScreen(game, { focus = null } = {}) {
  const st = game.state;

  function card(c) {
    const ch = DATA.chapters[c.id];
    if (!ch) {
      return h('li', { class: 'chap-card is-soon' },
        h('span', { class: 'chap-card__no' }, c.no),
        h('div', { class: 'chap-card__text' },
          h('h2', { class: 'chap-card__name' }, c.no === '終' ? '終章' : `${c.no}章`, `「${c.name}」`, h('span', { class: 'badge badge--wip' }, '工事中')),
          h('p', { class: 'chap-card__lead' }, c.learn)));
    }
    const status = chapterStatus(st, c.id);
    const rec = st.chapters[c.id];
    const scene = rec ? Math.min(rec.scene ?? 0, ch.scenes.length - 1) : 0;
    const actions = [];
    if (status === 'new') {
      actions.push(h('button', { type: 'button', class: 'btn btn--primary btn--small', onclick: () => enterScene(game, c.id, 0) }, 'はじめる'));
    } else {
      actions.push(h('button', {
        type: 'button', class: 'btn btn--primary btn--small',
        onclick: () => (chapterRecord(st, c.id).play || ch.scenes[scene].kind === 'real' ? game.go('chapter', { id: c.id }) : enterScene(game, c.id, scene)),
      }, '続きから'));
      actions.push(h('button', {
        type: 'button', class: 'btn btn--ghost btn--small',
        onclick: async () => {
          const ok = await confirmDialog({
            title: `${ch.no}章を最初からやり直しますか？`,
            body: 'この章の途中の様子が消えて、最初の場面に戻ります。クリアの記録・銘板・用語カード・運用ルール帳は消えません。',
            ok: '最初から',
          });
          if (!ok) return;
          const r = chapterRecord(st, c.id);
          r.scene = 0;
          r.play = null;
          enterScene(game, c.id, 0);
        },
      }, '最初から'));
    }
    if (rec?.cleared) {
      actions.push(h('button', {
        type: 'button', class: 'btn btn--ghost btn--small',
        onclick: () => enterScene(game, c.id, ch.scenes.length - 1),
      }, rec.real?.passed ? '実地ミッション（合格）' : '実地ミッション'));
    }
    return h('li', { class: `chap-card is-${status}${focus === c.id ? ' is-focus' : ''}`, id: `chap-${c.id}` },
      h('span', { class: 'chap-card__no' }, c.no),
      h('div', { class: 'chap-card__text' },
        h('h2', { class: 'chap-card__name' }, `${c.no}章「${ch.name}」`,
          h('span', { class: `badge ${STATUS[status].cls}` }, STATUS[status].text)),
        h('p', { class: 'chap-card__lead' }, ch.lead),
        status === 'playing' ? h('p', { class: 'chap-card__progress' }, `場面 ${scene + 1} / ${ch.scenes.length}「${ch.scenes[scene].title}」`) : null,
        h('div', { class: 'chap-card__actions' }, actions)));
  }

  const firstTime = !Object.values(st.chapters).some((r) => r.scene > 0 || r.cleared);
  const el = h('section', { class: 'screen chapters' },
    h('div', { class: 'screen__top' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => game.go('hq') }, '← 指令室へ'),
    ),
    h('div', {},
      h('p', { class: 'hq__kicker' }, 'Branch Line ／ Lines'),
      h('h1', { class: 'screen__title', tabindex: '-1' }, '章を選ぶ'),
    ),
    chiefBox(firstTime
      ? 'どの章からでも始められるが、初めてなら0章「入社」から順に進めるといい。各章の最後は、自分の PC で同じことをやる実地ミッションだ。'
      : '続きからでも、気になる章のやり直しでもいい。実地ミッションは、章をクリアしたあとならいつでも挑める。'),
    h('ol', { class: 'chap-list' }, CHAPTERS.map(card)),
  );
  if (focus) requestAnimationFrame(() => el.querySelector(`#chap-${focus}`)?.scrollIntoView({ block: 'center' }));
  return el;
}
