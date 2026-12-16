// ============================================================
// 案内役の指令長（名前は付けず役職で呼ぶ。見た目は制帽と信号灯の小さな記号。設計書 2.1・9章で決定）
// ============================================================

import { h, s } from './dom.js';
import { rich } from './rich.js';

/** 制帽と信号灯の絵（顔は描かない） */
export function chiefIcon() {
  return s('svg', { class: 'chief__icon', viewBox: '0 0 48 48', 'aria-hidden': 'true' },
    s('rect', { x: 1.5, y: 1.5, width: 45, height: 45, rx: 11, class: 'chief__tile' }),
    // 制帽
    s('path', { d: 'M11 22 C 13 12, 35 12, 37 22 Z', class: 'chief__cap' }),
    s('path', { d: 'M9 23 H 39 C 37 28, 31 29, 24 29 C 17 29, 11 28, 9 23 Z', class: 'chief__brim' }),
    s('circle', { cx: 24, cy: 17.5, r: 2.6, class: 'chief__badge' }),
    // 信号灯
    s('rect', { x: 17, y: 32, width: 14, height: 9, rx: 3, class: 'chief__signal' }),
    s('circle', { cx: 21, cy: 36.5, r: 2.2, class: 'chief__lamp is-go' }),
    s('circle', { cx: 27, cy: 36.5, r: 2.2, class: 'chief__lamp' }),
  );
}

/** 指令長のせりふの枠 */
export function chiefBox(lines, { small = false } = {}) {
  return h('div', { class: `chief chief--icon${small ? ' chief--small' : ''}` },
    chiefIcon(),
    h('div', { class: 'chief__body' },
      h('p', { class: 'chief__name' }, '指令長'),
      [].concat(lines).map((l) => h('p', { class: 'chief__line' }, rich(l))),
    ),
  );
}

// 入社時だけ、旗を掲げて迎える指令長を描く。
export function conductor() {
  const path = (d, fill) => s('path', { d, fill });
  return s('svg', { viewBox: '0 0 200 140', width: 200, height: 140, style: 'align-self:center', 'aria-hidden': 'true' },
    s('circle', { cx: 95, cy: 75, r: 63, fill: 'var(--panel-2)' }),
    path('M40 136 Q43 92 80 88 H110 L139 101 L157 74 L173 83 L150 130 L136 120 V136 Z', '#395676'),
    path('M75 88 H115 L95 134 Z', '#edf3fb'),
    path('M88 103 L95 95 L102 103 L99 109 L102 121 L95 134 L88 121 L91 109 Z', 'var(--main)'),
    path('M59 49 Q57 13 95 16 Q133 13 131 49 L128 82 L63 82 Z', '#121b2a'),
    s('ellipse', { cx: 95, cy: 60, rx: 31, ry: 33, fill: '#ffd3a1' }),
    path('M62 49 L49 23 Q95 -3 141 23 L128 49 Z', '#395676'),
    path('M60 40 H130 V45 H60 Z', 'var(--main)'),
    path('M59 45 H131 Q95 62 59 45', '#121b2a'),
    s('circle', { cx: 95, cy: 27, r: 7, fill: 'var(--main)' }),
    [83,107].map(cx => s('circle', { cx, cy: 62, r: 3, fill: '#192339' })),
    path('M86 74 Q95 81 104 74 Q95 88 86 74', '#923d39'),
    path('M163 96 L147 20 L151 19 L167 95 Z', '#e9edf3'),
    path('M151 21 L192 27 L157 49 Z', 'var(--feature)'),
    s('circle', { cx: 161, cy: 77, r: 10, fill: '#fff' }));
}
