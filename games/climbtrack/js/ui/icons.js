// ============================================================
// 絵（SVG の線画）
// タブの印・アプリの印（壁とホールド）・ホーム画面に追加する手順の図。
// ジムやメーカーのロゴ、ほかのアプリの印は使わない（設計書 2）。
// ============================================================

import { s } from './dom.js';

const LINE = { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };

/** タブの印（24×24） */
export function tabIcon(name) {
  const svg = (...children) => s('svg', { viewBox: '0 0 24 24', width: 24, height: 24, 'aria-hidden': 'true', class: 'icon' }, s('g', LINE, ...children));
  switch (name) {
    case 'timeline': // 重なった投稿のカード
      return svg(
        s('rect', { x: 4, y: 3.5, width: 16, height: 7, rx: 1.5 }),
        s('rect', { x: 4, y: 13.5, width: 16, height: 7, rx: 1.5 }),
        s('line', { x1: 7, y1: 7, x2: 12, y2: 7 }),
        s('line', { x1: 7, y1: 17, x2: 12, y2: 17 }),
      );
    case 'plus':
      return svg(
        s('line', { x1: 12, y1: 5, x2: 12, y2: 19 }),
        s('line', { x1: 5, y1: 12, x2: 19, y2: 12 }),
      );
    case 'today':
      return svg(s('path',{d:'M2 12h5l3-8 4 16 3-8h5'}));
    case 'chart': // 段級の棒グラフ
      return svg(
        s('line', { x1: 3.5, y1: 20, x2: 20.5, y2: 20 }),
        s('rect', { x: 5, y: 13, width: 3, height: 7 }),
        s('rect', { x: 10.5, y: 9, width: 3, height: 11 }),
        s('rect', { x: 16, y: 4.5, width: 3, height: 15.5 }),
      );
    case 'settings': // つまみの付いた3本の線
      return svg(
        s('line', { x1: 4, y1: 6, x2: 20, y2: 6 }),
        s('line', { x1: 4, y1: 12, x2: 20, y2: 12 }),
        s('line', { x1: 4, y1: 18, x2: 20, y2: 18 }),
        s('circle', { cx: 9, cy: 6, r: 2.2, fill: 'var(--paper)' }),
        s('circle', { cx: 15, cy: 12, r: 2.2, fill: 'var(--paper)' }),
        s('circle', { cx: 8, cy: 18, r: 2.2, fill: 'var(--paper)' }),
      );
    default:
      return svg();
  }
}

/**
 * アプリの印：正面から見た壁に、ホールドの点と登る順の点線。ゴールは塗りつぶし。
 * ポートフォリオのカードの絵と同じ形（index.html の .wall）。
 */
export function wallMark({ size = 40, label = null } = {}) {
  return s('svg', {
    viewBox: '0 0 120 90', width: size, height: Math.round(size * 0.75), class: 'mark',
    role: label ? 'img' : null, 'aria-label': label, 'aria-hidden': label ? null : 'true',
  },
  s('g', { fill: 'none', stroke: 'currentColor', 'stroke-width': '3' },
    s('rect', { x: 15, y: 6, width: 90, height: 78 }),
    s('polyline', { points: '38,76 52,62 46,46 64,36 60,22 78,12', 'stroke-dasharray': '4 5', 'stroke-width': '2' }),
    s('circle', { cx: 38, cy: 76, r: 5 }),
    s('circle', { cx: 52, cy: 62, r: 4.5 }),
    s('circle', { cx: 46, cy: 46, r: 4.5 }),
    s('circle', { cx: 64, cy: 36, r: 4.5 }),
    s('circle', { cx: 60, cy: 22, r: 4.5 }),
  ),
  s('circle', { cx: 78, cy: 12, r: 6, fill: 'currentColor' }),
  );
}

/** iPhone の Safari の「共有」の印（四角から上向きの矢印）。手順の図に使う */
export function shareGlyph() {
  return s('svg', { viewBox: '0 0 24 24', width: 22, height: 22, 'aria-hidden': 'true', class: 'icon icon--inline' },
    s('g', LINE,
      s('path', { d: 'M8 9H6.5v11h11V9H16' }),
      s('line', { x1: 12, y1: 3.5, x2: 12, y2: 14 }),
      s('polyline', { points: '8.5,7 12,3.5 15.5,7' }),
    ),
  );
}

/** 「ホーム画面に追加」の印（角の丸い四角に＋） */
export function addHomeGlyph() {
  return s('svg', { viewBox: '0 0 24 24', width: 22, height: 22, 'aria-hidden': 'true', class: 'icon icon--inline' },
    s('g', LINE,
      s('rect', { x: 4, y: 4, width: 16, height: 16, rx: 4 }),
      s('line', { x1: 12, y1: 8.5, x2: 12, y2: 15.5 }),
      s('line', { x1: 8.5, y1: 12, x2: 15.5, y2: 12 }),
    ),
  );
}
