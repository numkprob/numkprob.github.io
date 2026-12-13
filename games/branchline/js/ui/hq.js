// ============================================================
// 指令室（拠点。設計書 4.1）
// 章の路線図と、6つのメニュー（章を選ぶ／事故対応／用語カード／自分の路線網／運用ルール帳／設定）
// 段階0では設定だけが開き、ほかは「準備中」の案内を出す。
// ============================================================

import { h, s, formatDateTime } from './dom.js';
import { shapeIcon } from './icons.js';
import { CHAPTERS, MENU } from '../core/catalog.js';

export function hqScreen(game) {
  const p = game.state.player;

  return h('section', { class: 'screen hq' },
    h('header', { class: 'hq__bar' },
      h('div', { class: 'hq__heading' },
        h('p', { class: 'hq__kicker' }, 'Branch Line ／ 指令室'),
        h('h1', { class: 'screen__title', tabindex: '-1' }, '指令室'),
      ),
      h('dl', { class: 'staff' },
        h('div', {}, h('dt', {}, '社員番号'), h('dd', { class: 'mono' }, p.staffNo)),
        h('div', {}, h('dt', {}, '出勤'), h('dd', {}, `${p.visits} 回目`)),
        h('div', {}, h('dt', {}, '入社'), h('dd', {}, formatDateTime(p.joinedAt).slice(0, 10))),
      ),
    ),

    h('div', { class: 'chief' },
      h('p', { class: 'chief__name' }, '指令長', h('span', { class: 'tmp' }, '（仮）')),
      h('p', { class: 'chief__line' }, greeting(p.visits)),
    ),

    chapterBoard(),

    h('nav', { class: 'menu', 'aria-label': '指令室のメニュー' },
      h('ul', { class: 'menu__list' }, MENU.map((item) => h('li', {}, menuCard(game, item)))),
    ),

    h('footer', { class: 'hq__foot' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => game.go('title') }, '← タイトルへ'),
      h('span', { class: 'hq__saved' }, `最後のセーブ ${formatDateTime(game.state.lastSaved)}`),
    ),
  );
}

/** 指令長のあいさつ（出勤の回数で少し変える） */
function greeting(visits) {
  if (visits <= 1) {
    return 'ようこそ、新人の運行設計士。ここが指令室だ。路線（プロジェクトの歴史）を延ばし、分け、合流させるのが我々の仕事だ。……と言いたいところだが、線路はまだ工事中。開業まで少し待ってくれ。';
  }
  return 'おかえり。線路の工事は進んでいる。開業した路線から順に案内しよう。';
}

/** 章の路線図：駅を一列に並べる（すべて工事中） */
function chapterBoard() {
  const n = CHAPTERS.length;
  const gap = 60;
  const w = gap * (n - 1) + 80;
  const x = (i) => 40 + gap * i;
  const y = 40; // 線の高さ。駅名は上と下に交互に置いて、重ならないようにする

  const svg = s('svg', {
    class: 'board__map', viewBox: `0 0 ${w} 80`, role: 'img',
    'aria-label': `章の路線図。0章から終章まで ${n} 駅、すべて工事中`,
  },
    s('line', { x1: x(0), y1: y, x2: x(n - 1), y2: y, class: 'board__rail' }),
    CHAPTERS.map((c, i) => s('g', { class: 'board__stn' },
      s('title', {}, `${c.no === '終' ? '終章' : `${c.no}章`}「${c.name}」：${c.learn}（工事中）`),
      s('circle', { cx: x(i), cy: y, r: 11 }),
      s('text', { x: x(i), y: y + 4.5, 'text-anchor': 'middle', class: 'board__no' }, c.no),
      s('text', { x: x(i), y: i % 2 ? y - 19 : y + 30, 'text-anchor': 'middle', class: 'board__name' }, c.name),
    )),
  );

  return h('section', { class: 'board', 'aria-labelledby': 'board-title' },
    h('div', { class: 'board__head' },
      h('h2', { id: 'board-title', class: 'board__title' }, '章の路線図'),
      h('p', { class: 'board__status' }, h('span', { class: 'badge badge--wip' }, '工事中'), ' 全線、段階1〜5で順に開業'),
    ),
    h('div', { class: 'board__scroll' }, svg),
  );
}

/** メニューの1枚 */
function menuCard(game, item) {
  const ready = !!item.ready;
  return h('button', {
    type: 'button',
    class: `menu__card menu__card--${item.color}${ready ? '' : ' menu__card--soon'}`,
    onclick: () => (item.id === 'settings' ? game.go('settings') : game.go('soon', { id: item.id })),
  },
    h('span', { class: 'menu__icon' }, shapeIcon(item.shape)),
    h('span', { class: 'menu__text' },
      h('span', { class: 'menu__name' },
        item.name,
        h('span', { class: 'menu__en' }, item.en),
        h('span', { class: `badge ${ready ? 'badge--ok' : 'badge--wip'}` }, ready ? '開く' : '準備中'),
      ),
      h('span', { class: 'menu__desc' }, item.desc),
    ),
  );
}
