import { partyMaxHp } from '../systems/battle.js';
import { h, toast } from './dom.js';

export function levelRing({ level, earned, need, goal }) {
  const label = 'レベル ' + level + '。次まであと' + (need - earned) + 'スキル（' + goal + '）';
  return h('button', {
    type: 'button', class: 'hud__level', title: label, 'aria-label': label,
    style: '--progress:' + earned / need * 100 + '%;color:hsl(' + ((42 + (level - 1) * 137.508) % 360) + ' 85% 76%)',
    onclick: () => toast(label),
  }, String(level));
}

export function showLevelUp(level, previousLevel) {
  const banner = h('div', { class: 'level-up', role: 'status' },
    h('span', {}, 'LEVEL UP'), h('strong', {}, 'Lv. ' + previousLevel + ' → ' + level),
    h('small', {}, '最大体力 ' + partyMaxHp(level)));
  document.body.append(banner);
  setTimeout(() => banner.remove(), 2000);
}
