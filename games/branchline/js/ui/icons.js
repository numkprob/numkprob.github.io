// ============================================================
// 形の印（色だけに頼らず見分けるため。設計書 4.10）と、タイトルの路線図
// ============================================================

import { s } from './dom.js';

/** メニューの形の印（24×24） */
export function shapeIcon(shape) {
  const common = { class: 'shape', viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' };
  const st = { fill: 'none', stroke: 'currentColor', 'stroke-width': '2.2', 'stroke-linejoin': 'round' };
  switch (shape) {
    case 'circle': return s('svg', common, s('circle', { cx: 12, cy: 12, r: 8, ...st }), s('circle', { cx: 12, cy: 12, r: 3, fill: 'currentColor' }));
    case 'triangle': return s('svg', common, s('path', { d: 'M12 3.5 21 19.5H3Z', ...st }), s('path', { d: 'M12 9.5v4.5M12 16.6v.4', ...st }));
    case 'square': return s('svg', common, s('rect', { x: 4, y: 4, width: 16, height: 16, rx: 2, ...st }), s('path', { d: 'M8 10h8M8 14h5', ...st }));
    case 'diamond': return s('svg', common, s('path', { d: 'M12 3 21 12 12 21 3 12Z', ...st }), s('circle', { cx: 12, cy: 12, r: 2.4, fill: 'currentColor' }));
    case 'hexagon': return s('svg', common, s('path', { d: 'M12 3 19.8 7.5v9L12 21l-7.8-4.5v-9Z', ...st }), s('path', { d: 'M9 10h6M9 14h6', ...st }));
    case 'gear': return s('svg', common,
      s('circle', { cx: 12, cy: 12, r: 3.2, ...st }),
      s('path', { d: 'M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M5.5 18.5l2.1-2.1M16.4 7.6l2.1-2.1', ...st }));
    case 'track': return s('svg', common,
      s('path', { d: 'M8 3 6 21M16 3l2 18', ...st }),
      s('path', { d: 'M5.5 7h13M5 12h14M4.5 17h15', ...st, 'stroke-width': '1.8' }));
    default: return s('svg', common, s('circle', { cx: 12, cy: 12, r: 6, ...st }));
  }
}

/**
 * タイトルの路線図（本線から支線が分かれて、また合流する）。
 * 線は class="rail" で、CSS で「描かれていく」動きを付ける（動きを減らす設定なら止まる）。
 */
export function titleRailmap() {
  const rail = (d, color, delay, extra = {}) => s('path', {
    d, class: `rail rail--${color}`, style: `--delay:${delay}s`, pathLength: '1', ...extra,
  });
  const station = (x, y, color, big = false) => s('circle', {
    cx: x, cy: y, r: big ? 9 : 6.5, class: `stn stn--${color}`,
  });

  return s('svg', { class: 'title-map', viewBox: '0 0 640 260', 'aria-hidden': 'true', focusable: 'false' },
    // 本社（リモート）の線：点線で上を走る
    rail('M40 40H600', 'remote', 1.1),
    // 本線（main）
    rail('M40 150H600', 'main', 0),
    // 支線（feature）：分かれて合流する
    rail('M170 150C210 150 210 92 250 92H400C440 92 440 150 480 150', 'feature', 0.45),
    // 臨時線（hotfix）：下に分かれたまま
    rail('M320 150C350 150 350 212 380 212H540', 'hotfix', 0.8),

    station(40, 150, 'main'),
    station(110, 150, 'main'),
    station(170, 150, 'main'),
    station(250, 92, 'feature'),
    station(325, 92, 'feature'),
    station(400, 92, 'feature'),
    station(320, 150, 'main'),
    station(380, 212, 'hotfix'),
    station(460, 212, 'hotfix'),
    station(540, 212, 'hotfix'),
    station(480, 150, 'main', true), // 合流駅（親が2つ）
    station(600, 150, 'main'),
    station(120, 40, 'remote'),
    station(320, 40, 'remote'),
    station(600, 40, 'remote'),

    // 列車（HEAD）
    s('g', { class: 'train', transform: 'translate(600 150)' },
      s('rect', { x: -15, y: -29, width: 30, height: 14, rx: 4 }),
      s('path', { d: 'M0 -15V-9', 'stroke-width': '2' }),
    ),
    s('text', { x: 600, y: 182, class: 'map-label', 'text-anchor': 'middle' }, 'HEAD → main'),
    s('text', { x: 250, y: 74, class: 'map-label', 'text-anchor': 'middle' }, 'feature'),
    s('text', { x: 540, y: 240, class: 'map-label', 'text-anchor': 'middle' }, 'hotfix'),
    s('text', { x: 40, y: 24, class: 'map-label' }, 'origin（本社）'),
  );
}
