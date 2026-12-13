// ============================================================
// 準備中の画面（指令室のメニューのうち、まだ開業していないもの）
// ============================================================

import { h } from './dom.js';
import { shapeIcon } from './icons.js';
import { MENU } from '../core/catalog.js';

export function soonScreen(game, { id } = {}) {
  const item = MENU.find((m) => m.id === id) ?? MENU[0];

  return h('section', { class: `screen soon soon--${item.color}` },
    h('div', { class: 'screen__top' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => game.go('hq') }, '← 指令室へ'),
    ),
    h('div', { class: 'soon__head' },
      h('span', { class: 'soon__icon' }, shapeIcon(item.shape)),
      h('div', {},
        h('p', { class: 'soon__en' }, item.en),
        h('h1', { class: 'screen__title', tabindex: '-1' }, item.name),
      ),
    ),
    h('p', { class: 'soon__desc' }, item.desc),

    h('div', { class: 'soon__notice' },
      h('p', { class: 'soon__status' }, h('span', { class: 'badge badge--wip' }, '準備中'), ` 段階${item.stage}で開業予定`),
      h('p', {}, '線路を工事しています。できあがると、ここで次のことができるようになります。'),
      h('ul', { class: 'soon__plans' }, item.plans.map((t) => h('li', {}, t))),
    ),
  );
}
