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
