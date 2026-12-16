// ============================================================
// 指令室（拠点。設計書 4.1・4.9）
// 章の路線図（クリアした駅に明かり、実地ミッションに合格した駅に銘板）と、メニュー
// 段階6では、章（0章〜終章）・練習場・事故対応・用語カード・自分の路線網・運用ルール帳・設定が開く。
// ============================================================

import { h, s, formatDateTime } from './dom.js';
import { awards } from '../systems/awards.js';
import { sfx } from '../core/sfx.js';
import { shapeIcon } from './icons.js';
import { enterScene } from './chapter.js';
import { chiefBox, conductor } from './chief.js';
import { CHAPTERS, MENU } from '../core/catalog.js';
import { DATA } from '../core/data.js';
import { chapterStatus, summary, PLAYABLE } from '../systems/progress.js';
import { countDue } from '../../../_shared/srs.js';
import { diagnose } from '../systems/netmap.js';
import { netOptions } from './netview.js';

export function hqScreen(game) {
  const p = game.state.player;
  const first = !Object.values(game.state.chapters).some(c => c.cleared || c.play);
  if (first) {
    return h('section', { class: 'screen induction' },
      h('p', { class: 'hq__kicker' }, 'Branch Line ／ 指令室'),
      h('h1', { class: 'screen__title', tabindex: '-1' }, '最初の乗務へ'),
      conductor(),
      chiefBox(['ようこそ、分岐線鉄道へ。まずは私と一緒に、Git と GitHub の違いを見てみよう。',
        '練習はゲームの中の模型で行う。自分の PC を使うのは、章末の「実地」からだ。']),
      h('button', { class: 'btn btn--primary', onclick: () => enterScene(game, 'ch0', 0) }, '0章「入社」を始める →'),
      h('details', {}, h('summary', {}, 'ほかの機能を見る'),
        MENU.map(item => menuCard(game, item))),
      h('button', { class: 'btn btn--ghost', onclick: () => game.go('title') }, '← タイトルへ'));
  }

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

    chiefBox(greeting(game.state)),

    nextStop(game),
    chapterBoard(game.state),
    awardBoard(game),

    h('nav', { class: 'menu', 'aria-label': '指令室のメニュー' },
      h('ul', { class: 'menu__list' }, MENU.map((item) => h('li', {}, menuCard(game, item, menuNote(game.state, item.id))))),
    ),

    h('footer', { class: 'hq__foot' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => game.go('title') }, '← タイトルへ'),
      h('span', { class: 'hq__saved' }, `最後のセーブ ${formatDateTime(game.state.lastSaved)}`),
    ),
  );
}

/** 指令長のあいさつ（進み具合で変える） */
function greeting(state) {
  const sum = summary(state, { incidents: DATA.incidents.incidents, rules: DATA.rules.rules });
  const due = countDue(state.glossary, Date.now());
  if (sum.chapters === 0) {
    return state.player.visits <= 1
      ? 'ようこそ、新人の運行設計士。ここが指令室だ。路線（プロジェクトの歴史）を延ばし、分け、合流させるのが我々の仕事だ。まずは「章を選ぶ」から0章「入社」へ行け。'
      : 'おかえり。0章「入社」から始めるといい。手を動かしたいだけなら、練習場はいつでも開いている。';
  }
  const parts = [`おかえり。${sum.chapters}章ぶんの線路が開業した。`];
  if (sum.plaques < sum.chapters) parts.push('実地ミッションがまだの章がある。自分の PC でもやってこそ本物だ。');
  if (due) parts.push(`用語カードの復習が ${due} 枚たまっている。`);
  if (sum.chapters >= 6 && !Object.keys(state.netmap?.latest ?? {}).length) parts.push('「自分の路線網」で、君の PC と研究室の計算機を読み込んでみろ。');
  if (sum.chapters >= PLAYABLE.length) parts.push(`全線開業だ。出発点と今の路線網を見比べてみよう。`);
  return parts.join('');
}

/** 章の路線図：駅を一列に並べる（クリアした駅に明かり、合格した駅に銘板） */
function chapterBoard(state) {
  const n = CHAPTERS.length;
  const gap = 60;
  const w = gap * (n - 1) + 80;
  const x = (i) => 40 + gap * i;
  const y = 40; // 線の高さ。駅名は上と下に交互に置いて、重ならないようにする

  const svg = s('svg', {
    class: 'board__map', viewBox: `0 0 ${w} 80`, role: 'img',
    'aria-label': `章の路線図。0章から終章まで ${n} 駅`,
  },
    s('line', { x1: x(0), y1: y, x2: x(n - 1), y2: y, class: 'board__rail' }),
    // 開業した区間（クリアした章まで）は実線
    (() => {
      let last = -1;
      CHAPTERS.forEach((c, i) => { if (state.chapters[c.id]?.cleared && i === last + 1) last = i; });
      return last > 0 ? s('line', { x1: x(0), y1: y, x2: x(last), y2: y, class: 'board__rail is-open' }) : null;
    })(),
    CHAPTERS.map((c, i) => {
      const status = DATA.chapters[c.id] ? chapterStatus(state, c.id) : 'soon';
      const word = { soon: '工事中', new: 'まだ', playing: '途中', cleared: 'クリア', plaque: 'クリア・銘板' }[status];
      return s('g', { class: `board__stn is-${status}` },
        s('title', {}, `${c.no === '終' ? '終章' : `${c.no}章`}「${c.name}」：${c.learn}（${word}）`),
        s('circle', { cx: x(i), cy: y, r: 11 }),
        s('text', { x: x(i), y: y + 4.5, 'text-anchor': 'middle', class: 'board__no' }, c.no),
        s('text', { x: x(i), y: i % 2 ? y - 19 : y + 30, 'text-anchor': 'middle', class: 'board__name' }, c.name),
        status === 'plaque' ? s('rect', { x: x(i) + 6, y: y - 16, width: 9, height: 9, rx: 2, class: 'board__plaque' }) : null,
      );
    }),
  );
  const sum = summary(state, { incidents: DATA.incidents.incidents, rules: DATA.rules.rules });

  return h('section', { class: 'board', 'aria-labelledby': 'board-title' },
    h('div', { class: 'board__head' },
      h('h2', { id: 'board-title', class: 'board__title' }, '章の路線図'),
      h('p', { class: 'board__status' },
        h('span', { class: 'badge badge--ok' }, `開業 ${sum.chapters} / ${n}`),
        ` 銘板 ${sum.plaques}・事故対応 ${sum.solved} / ${sum.incidents}`),
    ),
    h('div', { class: 'board__scroll' }, svg),
  );
}

/** メニューの札に添える一言（復習の枚数など） */
function menuNote(state, id) {
  if (id === 'glossary') {
    const due = countDue(state.glossary, Date.now());
    return due ? `今日の復習 ${due} 枚` : null;
  }
  if (id === 'netmap') {
    const net = state.netmap?.latest ?? {};
    const n = Object.keys(net).length;
    if (!n) return null;
    const diags = diagnose(Object.values(net), netOptions(state)).filter((d) => d.level !== 'info').length;
    return `${n} 台・診断 ${diags}`;
  }
  if (id === 'incidents') {
    const n = DATA.incidents.incidents.filter((i) => state.incidents[i.id]?.cleared).length;
    return `${n} / ${DATA.incidents.incidents.length} 問`;
  }
  return null;
}

/** メニューの1枚 */
function menuCard(game, item, note = null) {
  const ready = !!item.ready;
  return h('button', {
    type: 'button',
    class: `menu__card menu__card--${item.color}${ready ? '' : ' menu__card--soon'}`,
    onclick: () => (ready ? game.go(item.id) : game.go('soon', { id: item.id })),
  },
    h('span', { class: 'menu__icon' }, shapeIcon(item.shape)),
    h('span', { class: 'menu__text' },
      h('span', { class: 'menu__name' },
        item.name,
        h('span', { class: 'menu__en' }, item.en),
        h('span', { class: `badge ${ready ? 'badge--ok' : 'badge--wip'}` }, note ?? (ready ? '開く' : '準備中')),
      ),
      h('span', { class: 'menu__desc' }, item.desc),
    ),
  );
}

function awardBoard(game) {
  const rows = awards(game.state, DATA.incidents.incidents, netOptions(game.state));
  const fresh = rows.filter(r => r.fresh);
  if (fresh.length) {
    game.save();
    sfx.play('award');
  }
  return h('details', { class: 'board awards', open: fresh.length > 0 },
    h('summary', {}, `実績・称号　${rows.filter(r => r.done).length} / ${rows.length}`,
      fresh.length ? '　新着 ' + fresh.map(r => r.title).join('・') : ''),
    h('ul', {}, rows.map(r => h('li', { class: r.done ? 'earned' : '' },
      h('strong', {}, r.title),
      h('span', {}, r.done ? '獲得済み' : `${r.value} / ${r.target}`),
      h('small', {}, r.goal),
    ))),
  );
}

function nextStop(game) {
  const c = CHAPTERS.find(c => !game.state.chapters[c.id]?.cleared);
  if (!c) return null;
  const rec = game.state.chapters[c.id];
  return h('button', { class: 'btn btn--primary', onclick: () => rec?.play
    ? game.go('chapter', { id: c.id }) : enterScene(game, c.id, 0) },
    (rec?.play ? '続きから' : '次の駅へ') + '　' + c.no + '章「' + c.name + '」 →');
}
