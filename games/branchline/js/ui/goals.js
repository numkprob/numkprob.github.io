// ============================================================
// 章と事故対応の左の区切りで使う部品：目標の一覧・段階的なヒント・押せるコマンドの一覧（設計書 4.2）
// ============================================================

import { h } from './dom.js';
import { rich } from './rich.js';

/** 目標の一覧（満たしたものに印）。update(results) で描き直す */
export function goalList(goals) {
  const items = goals.map((g) => h('li', { class: 'goal' },
    h('span', { class: 'goal__mark', 'aria-hidden': 'true' }),
    h('span', { class: 'goal__text' }, rich(g.label)),
    h('span', { class: 'visually-hidden goal__state' }, '（まだ）'),
  ));
  const el = h('ul', { class: 'goals', 'aria-label': '今の目標' }, items);
  return {
    el,
    update(results) {
      results.forEach((ok, k) => {
        items[k].classList.toggle('is-done', !!ok);
        items[k].querySelector('.goal__state').textContent = ok ? '（できた）' : '（まだ）';
      });
    },
  };
}

const HINT_NAMES = ['考え方', '使うコマンド', '答え'];

/**
 * 段階的なヒント（考え方 → 使うコマンド → 答え）。shown は見せた数、onReveal(n) で記録する
 */
export function hintBox(hints, shown, onReveal) {
  let n = shown ?? 0;
  const list = h('ol', { class: 'hints__list' });
  const btn = h('button', { type: 'button', class: 'btn btn--ghost btn--small' });
  function render() {
    list.replaceChildren(...hints.slice(0, n).map((t, k) => h('li', { class: 'hints__item' },
      h('span', { class: 'hints__name' }, HINT_NAMES[k] ?? `ヒント${k + 1}`), h('span', {}, rich(t)))));
    btn.hidden = n >= hints.length;
    btn.textContent = n === 0 ? 'ヒントを見る' : `次のヒント（${HINT_NAMES[n] ?? n + 1}）`;
  }
  btn.addEventListener('click', () => {
    n = Math.min(hints.length, n + 1);
    onReveal?.(n);
    render();
  });
  render();
  return h('div', { class: 'hints' }, list, btn);
}

/** 押すとターミナルの入力欄に入るコマンドの一覧 */
export function cmdList(cmds, onUse) {
  return h('ol', { class: 'cmds' }, cmds.map((c) => h('li', {},
    h('button', { type: 'button', class: 'cmd', title: c.note, onclick: () => onUse(c.cmd) }, c.cmd),
    c.note ? h('span', { class: 'cmd__note' }, c.note) : null)));
}
