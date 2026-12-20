// ============================================================
// トップ（設計書 3.1）
// 今日のお題を1つ大きく出し、その下にメニューを並べる。
// ============================================================

import { h, formatDay, toast } from './dom.js';
import { aperture } from './icons.js';
import { themeBody } from './themes.js';
import { MENU, CURRENT_STAGE } from '../core/catalog.js';
import { data } from '../core/data.js';
import { ensureToday, nextToday } from '../systems/pick.js';
import { doneCount } from '../systems/records.js';

export function topScreen(app) {
  const before = app.state.today;
  const id = ensureToday(app.state, data);
  if (app.state.today !== before) app.save();
  const theme = data.themeById.get(id);

  const another = () => {
    nextToday(app.state, data);
    app.save();
    toast('別のお題にしました');
    app.render('top');
  };

  return h('section', { class: 'screen top' },
    h('header', { class: 'top__head' },
      h('div', { class: 'top__mark' }, aperture({ open: 0.6, size: 56 })),
      h('div', {},
        h('p', { class: 'kicker' }, 'Shutter Days'),
        h('h1', { class: 'top__name', tabindex: '-1' }, 'シャッター日和'),
      ),
      h('button', {
        type: 'button', class: 'btn btn--ghost btn--small top__settings',
        onclick: () => app.go('settings'),
      }, '設定'),
    ),

    h('p', { class: 'top__lead' }, 'お題に沿って写真を撮り、JPEGの撮影設定を比べて、気づいたことを記録できます。'),
    h('div', { class: 'tcard__actions' },
      theme && h('button', { type: 'button', class: 'btn btn--primary',
        onclick: () => app.go('theme', { id: theme.id }) }, '今日のお題で始める'),
      h('button', { type: 'button', class: 'btn btn--ghost',
        onclick: () => app.go('themes') }, 'お題を選ぶ'),
    ),
    h('details', { class: 'fold' },
      h('summary', {}, 'はじめての使い方'),
      h('ol', { class: 'steps' },
        h('li', {}, '上のボタンからお題を開き、「撮影中」で被写体とカメラの設定を確認します。'),
        h('li', {}, 'お手持ちのカメラで、お題に合わせて撮ります。'),
        h('li', {}, '同じお題の「帰宅後の比較・記録」でJPEGを選び、写りの違いをメモします。写真は送信されません。'),
      ),
      h('ul', { class: 'menu__list', 'aria-label': '撮影を助ける機能' },
        ['features', 'glossary', 'lessons', 'log'].map(id => MENU.find(item => item.id === id))
          .filter(item => item?.screen && item.stage <= CURRENT_STAGE)
          .map(item => h('li', {},
            h('button', { type: 'button', class: 'menu__item', onclick: () => app.go(item.screen) },
              h('span', { class: 'menu__title' }, item.title),
              h('span', { class: 'menu__desc' }, item.desc)))),
      ),
    ),

    h('div', { class: 'today' },
      h('div', { class: 'today__bar' },
        h('p', { class: 'today__label' }, `今日のお題・${formatDay(Date.now())}`),
        h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: another }, '別のお題'),
      ),
      theme
        ? themeBody(app, theme, { heading: 'h2', compact: true })
        : h('p', { class: 'notice' }, 'お題が見つかりませんでした。'),
    ),

    h('p', { class: 'progress' }, `やったお題 ${doneCount(app.state, data.themes)} / ${data.themes.length}`),

    h('nav', { class: 'menu', 'aria-label': 'メニュー' },
      h('ul', { class: 'menu__list' },
        MENU.map((m) => {
          const ready = m.stage <= CURRENT_STAGE && m.screen;
          return h('li', {},
            h('button', {
              type: 'button', class: 'menu__item',
              onclick: () => (ready ? app.go(m.screen) : app.go('soon', { id: m.id })),
            },
            h('span', { class: 'menu__en' }, m.en),
            h('span', { class: 'menu__title' }, m.title),
            h('span', { class: 'menu__desc' }, m.desc),
            !ready && h('span', { class: 'menu__badge' }, '準備中'),
            ));
        }),
      ),
    ),

    h('footer', { class: 'foot' },
      h('a', { class: 'link-back', href: '../../' }, '← ポートフォリオへ'),
      app.testStore && h('button', { type: 'button', class: 'btn btn--ghost btn--small',
        onclick: () => app.go('playtest') }, '検証モード'),
      h('p', { class: 'foot__note' }, 'このアプリはカメラの会社の公式のものではありません。操作の説明は公式の説明書で確かめ、出典を示します。'),
    ),
  );
}
