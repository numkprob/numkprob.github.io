import { partyMaxHp } from '../systems/battle.js';
import { h, toast, ruby } from './dom.js';
import { faceIcon } from './portraits.js';
import { CHARACTERS } from '../systems/companions.js';
import { speak } from '../core/audio.js';

const greetings = {
  xiaoyang: ['我们一起走吧！', 'Wǒmen yìqǐ zǒu ba!', '一緒に行こう！'],
  suyun: ['跟我一起唱吧！', 'Gēn wǒ yìqǐ chàng ba!', 'ぼくと一緒に歌おう！'],
  gumo: ['我来教你写字。', 'Wǒ lái jiāo nǐ xiězì.', '字の書き方は俺が教えよう。'],
};

export function showJoining(id, settings) {
  const friend = CHARACTERS[id];
  const [line, reading, meaning] = greetings[id];
  toast(h('div', { class: 'joining' },
    faceIcon(id, { face: 'smile', cls: 'avatar--small' }),
    h('div', {},
      h('small', {}, friend.name + ' が仲間になった！'),
      ruby(line, reading, settings.showPinyin),
      settings.showJa && h('small', {}, meaning))), 3600);
  if (settings.autoVoice && settings.sound?.voice !== 0) speak(line, { profile: friend.voice });
}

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
