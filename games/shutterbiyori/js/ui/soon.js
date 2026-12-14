// ============================================================
// 準備中の画面（まだ作っていないメニューを開いたとき）
// ============================================================

import { h } from './dom.js';
import { MENU } from '../core/catalog.js';

export function soonScreen(app, { id } = {}) {
  const m = MENU.find((x) => x.id === id);
  return h('section', { class: 'screen soon' },
    h('div', { class: 'screen__top' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => app.go('top') }, '← トップへ'),
    ),
    h('p', { class: 'kicker' }, m?.en ?? ''),
    h('h1', { class: 'screen__title', tabindex: '-1' }, m?.title ?? '準備中'),
    h('p', { class: 'notice' },
      m ? `この画面は段階${m.stage}で作ります。` : 'この画面はまだありません。',
      h('br'),
      m?.desc ?? ''),
  );
}
