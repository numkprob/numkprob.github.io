// ============================================================
// 機能の解説の一覧と、解説1枚の画面（設計書 3.3）
// 出典（公式の説明書のページ）と確かめた日付を必ず出す。
// ============================================================

import { h } from './dom.js';
import { data } from '../core/data.js';

/** 解説の一覧：group ごとに並べる */
export function featuresScreen(app) {
  const groups = [...new Set(data.features.map((f) => f.group))];
  return h('section', { class: 'screen features' },
    h('div', { class: 'screen__top' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => app.go('top') }, '← トップへ')),
    h('p', { class: 'kicker' }, 'Camera'),
    h('h1', { class: 'screen__title', tabindex: '-1' }, '機能の解説'),
    h('p', { class: 'lead' }, 'Z fc とキットレンズ（NIKKOR Z DX 16-50mm f/3.5-6.3 VR）の使い方。操作は Nikon 公式の説明書で確かめています。'),
    groups.map((g) => h('section', { class: 'tlist' },
      h('h2', { class: 'tlist__title' }, g),
      h('ul', { class: 'tlist__items' },
        data.features.filter((f) => f.group === g).map((f) => h('li', {},
          h('button', { type: 'button', class: 'titem', onclick: () => app.go('feature', { id: f.id }) },
            h('span', { class: 'titem__main' },
              h('span', { class: 'titem__title' }, f.title),
              h('span', { class: 'titem__meta' }, f.summary)))))),
    )),
  );
}

/** 解説1枚 */
export function featureScreen(app, { id } = {}) {
  const f = data.featureById.get(id);
  const back = h('div', { class: 'screen__top' },
    h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => app.go('features') }, '← 解説の一覧'));
  if (!f) {
    return h('section', { class: 'screen' }, back,
      h('h1', { class: 'screen__title', tabindex: '-1' }, '解説が見つかりません'));
  }
  // この機能を使うお題
  const themes = data.themes.filter((t) => t.feature === f.id || t.related.includes(f.id));

  return h('section', { class: 'screen feature' },
    back,
    h('p', { class: 'kicker' }, f.group),
    h('h1', { class: 'screen__title', tabindex: '-1' }, f.title),
    h('p', { class: 'lead lead--strong' }, f.summary),
    f.body.map((p) => h('p', {}, p)),

    h('h2', { class: 'sub' }, 'Z fc での操作'),
    h('ol', { class: 'steps' }, f.operation.map((s) => h('li', {}, s))),

    h('h2', { class: 'sub' }, 'よくある失敗'),
    h('ul', { class: 'hints' }, f.mistakes.map((s) => h('li', {}, s))),

    themes.length > 0 && h('div', { class: 'related' },
      h('h2', { class: 'sub' }, 'この機能を使うお題'),
      h('ul', { class: 'chips' }, themes.map((t) => h('li', {},
        h('button', { type: 'button', class: 'chip', onclick: () => app.go('theme', { id: t.id }) }, t.title))))),

    h('aside', { class: 'source' },
      h('p', { class: 'source__label' }, `出典（${f.checked} に確認）`),
      h('ul', {}, f.source.map((s) => h('li', {},
        h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.section),
        h('span', { class: 'source__site' }, s.url.includes('onlinemanual') ? '（Z fc オンライン説明書）' : '（Nikon 公式サイト）')))),
      h('p', { class: 'source__note' }, '説明は公式の説明書をもとに、このアプリの言葉で書き直したものです。'),
    ),
  );
}
