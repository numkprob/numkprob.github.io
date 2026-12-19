import { h } from './dom.js';

export function sealSlots(award, animate = false) {
  return h('div', { class: 'imprints' }, ['銅','銀','金'].map((name, n) => {
    const got = n < award.rank;
    const fresh = animate && award.rank === n + 1;
    return h('span', {
      role: 'img', 'aria-label': name + '印' + (got ? '獲得済み' : '未獲得'),
      class: 'imprint grade-' + name + (got ? ' filled' : '') + (fresh ? ' stamping' : ''),
    }, h('b', {}, got && h('small', {}, ['◆','✥','✹'][n]), name), fresh && h('i'));
  }));
}
