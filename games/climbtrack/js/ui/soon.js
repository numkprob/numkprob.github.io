// ============================================================
// 準備中の画面（タイムライン・投稿・グラフは段階1で作る）
// ============================================================

import { h } from './dom.js';
import { wallMark } from './icons.js';

export function soonScreen(app, tab) {
  const isTop = tab.id === 'timeline';
  return h('section', { class: 'screen soon' },
    isTop ? h('div', { class: 'brand' }, wallMark({ size: 44 }), h('p', { class: 'brand__name' }, 'climbtrack')) : null,
    h('h1', { class: 'screen__title', tabindex: '-1' }, tab.title),
    h('div', { class: 'empty' },
      h('p', { class: 'empty__badge' }, `準備中 · 段階${tab.stage}で作ります`),
      h('p', { class: 'empty__text' }, tab.desc),
    ),
    isTop ? h('p', { class: 'lead' },
      '今は骨組みの段階です。記録の保存場所と、書き出し・読み込みは「設定」から確かめられます。') : null,
    isTop ? h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => app.go('settings') }, '設定を開く'),
    ) : null,
  );
}
