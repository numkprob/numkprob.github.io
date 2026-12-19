import { TEA_HEAL, comboPartner } from '../systems/battle.js';
import { h } from './dom.js';
import { playerIcon } from './avatar.js';
import { faceIcon } from './portraits.js';
import { monster } from './monsters.js';
import { CHARACTERS } from '../systems/companions.js';

// 表示専用の分類。ダメージ・属性・出題分野は既存の戦闘処理に従う。
const marks = {
  physical: ['物理', '#ffad79', 'M4 20L10 14M5 11L13 19M8 14L16 4L21 3L20 8L10 16M4 18L6 20'],
  spell: ['魔法', '#d8b3ff', 'M10 3Q11 12 19 13Q11 14 10 22Q9 14 2 13Q9 12 10 3ZM18 2V8M15 5H21'],
  sound: ['音の魔法', '#89d7ff', 'M9 16V6L20 3V14M9 10L20 7M9 16C9 12 2 14 2 18C2 22 9 20 9 16ZM20 14C20 10 13 12 13 16C13 20 20 18 20 14Z'],
  pierce: ['防御無視', '#ffd27d', 'M9 3L3 6V11Q3 16 10 21M15 4L21 6V11Q21 17 14 21M14 2L8 12H15L10 22'],
  rally: ['回復・強化', '#8be6b8', 'M7 20V10H3L10 3L17 10H13V13M16 14V22M12 18H20'],
  heal: ['回復', '#8be6b8', 'M9 3H15V9H21V15H15V21H9V15H3V9H9Z'],
  combo: ['連携', '#ffe27d', 'M10 8L14 4Q17 1 20 4Q23 7 20 10L16 14M8 10L4 14Q1 17 4 20Q7 23 10 20L14 16M8 16L16 8'],
  reclaim: ['反撃', '#ffba82', 'M10 4L3 11L10 18V14Q18 13 21 20Q21 7 10 8Z'],
  defense: ['防御', '#9fd6ff', 'M12 2L21 6V11Q20 18 12 22Q4 18 3 11V6ZM12 6V18M7 10H17'],
};

export function actionInfo(b, id) {
  if (id.startsWith('skill:')) {
    for (const c of b.companions) {
      const skill = c.skills.find(sk => sk.id === id.slice(6));
      if (!skill) continue;
      const type = skill.effect.type === 'rally' ? 'rally'
        : skill.effect.ignoreDef ? 'pierce' : skill.id === 'qingyin' ? 'sound' : 'spell';
      const breaksWard = b.wardUp && b.enemy.ward?.skill === skill.id;
      return { type, actors: [c.id], skill, hint: breaksWard ? b.enemy.ward.name + 'を解除' : 'ランダム' };
    }
    throw new Error('未登録の技 ' + id);
  }
  if (id === 'defense') return { type: 'defense', actors: ['enemy'] };
  if (id === 'combo') return { type: 'combo', actors: ['player', comboPartner(b).id], hint: '2問連続' };
  if (id === 'attack') return { type: 'physical', actors: ['player'], hint: '問題なし・弱' };
  if (id === 'tea') return { type: 'heal', actors: ['player'], hint: b.teaUsed ? 'この戦闘では使用済み' : b.tea ? Math.round(TEA_HEAL * 100) + '％回復・1戦1回' : '所持なし' };
  if (id === 'reclaim') return { type: 'reclaim', actors: ['player'], hint: b.eaten[0].hanzi };
  return { type: 'spell', actors: ['player'], hint: 'ランダム' };
}

export function actionMark(type) {
  const [text, color, d] = marks[type];
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return h('span', { class: 'act-mark', style: '--mark:' + color }, svg, text);
}

export function actionFaces(info, player, enemy) {
  const names = [];
  const faces = info.actors.map(id => {
    if (id === 'enemy') {
      names.push(enemy.name);
      return monster(enemy.id, { name: enemy.name, cls: 'act-mon' });
    }
    if (id === 'player') {
      names.push(player.name || '主人公');
      return playerIcon(player.avatar);
    }
    names.push(CHARACTERS[id].name);
    return faceIcon(id, { face: 'serious', fallback: CHARACTERS[id] });
  });
  const name = names.join('・');
  return h('span', { class: 'act-faces', role: 'img', 'aria-label': name, title: name }, faces);
}
