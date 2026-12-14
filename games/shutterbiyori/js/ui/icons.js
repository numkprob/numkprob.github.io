// ============================================================
// 絵（SVG）
// 絞り羽根の図。カメラの会社のロゴや製品の形は使わない（設計書 2）。
// ============================================================

import { s } from './dom.js';

/**
 * 絞り羽根（6枚）の図。open：0（ほぼ閉じる）〜1（開く）
 * 羽根は、円の中に回転させた直線を6本引いて、真ん中に六角形の穴を残す形で描く。
 */
export function aperture({ open = 0.55, size = 120, label = null } = {}) {
  const r = 50;
  const hole = 10 + open * 26; // 真ん中の穴の大きさ
  const blades = [];
  for (let i = 0; i < 6; i += 1) {
    const a = (Math.PI / 3) * i;
    // 穴の六角形の1辺を延長した線（羽根の縁）
    const x1 = Math.cos(a) * hole;
    const y1 = Math.sin(a) * hole;
    const x2 = x1 + Math.cos(a + Math.PI * 2 / 3) * 80;
    const y2 = y1 + Math.sin(a + Math.PI * 2 / 3) * 80;
    blades.push(s('line', { x1: x1.toFixed(2), y1: y1.toFixed(2), x2: x2.toFixed(2), y2: y2.toFixed(2) }));
  }
  const hex = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i;
    return `${(Math.cos(a) * hole).toFixed(2)},${(Math.sin(a) * hole).toFixed(2)}`;
  }).join(' ');

  return s('svg', {
    viewBox: '-60 -60 120 120', width: size, height: size, class: 'aperture',
    role: label ? 'img' : null, 'aria-label': label, 'aria-hidden': label ? null : 'true',
  },
  s('defs', {}, s('clipPath', { id: `ap-clip-${size}` }, s('circle', { r }))),
  s('circle', { r: r + 6, class: 'aperture__ring' }),
  s('g', { 'clip-path': `url(#ap-clip-${size})`, class: 'aperture__blades' }, blades),
  s('polygon', { points: hex, class: 'aperture__hole' }),
  s('circle', { r, class: 'aperture__edge' }),
  );
}
