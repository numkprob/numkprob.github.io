import { h, zh } from './dom.js';
import { actionFaces } from './battleIcons.js';
import { ELEMENTS, OVERCOMES, inkElement, matchup, charged, needsGuard } from '../systems/battle.js';

const labels = { 0: '無効', 0.75: '不利', 1: '等倍', 1.5: '有利' };

export function affinity(b, element, detail = false) {
  const mult = matchup(b.enemy, element);
  return h('span', { class: 'affinity', 'data-mult': mult },
    element ? ELEMENTS[element].name + ' ' + labels[mult] : '無属性',
    detail && mult > 0 && ' ×' + mult);
}

// 相克の順に外周を一周。矢印と照合表は戦闘計算と同じ関係から作る。
function wheel(b) {
  const ring = h('div', { class: 'five-ring', 'aria-hidden': 'true' },
    h('span', { class: 'five-ring__center' }, '五行'));
  const list = h('div', { class: 'five-list' });
  let id = 'wood';
  for (let i = 0; i < 5; i++) {
    const angle = i * 72;
    const node = h('span', { class: 'elem' + (b.enemy.element === id ? ' is-foe' : ''),
      style: `--elem:${ELEMENTS[id].color};--angle:${angle}deg` }, ELEMENTS[id].zh);
    ring.append(node, h('span', { class: 'five-arrow', style: `--angle:${angle + 36}deg` }, '→'));
    list.append(affinity(b, id, true));
    id = OVERCOMES[id];
  }
  return h('div', { class: 'five-chart' }, ring, list);
}

export function warning(b) {
  if (needsGuard(b)) {
    const when = charged(b) ? 'この手の後' : '第2ターンから';
    return h('div', { class: 'battle-note battle-note--guard', role: 'status' },
      h('strong', {}, when + '・' + b.enemy.guardTest),
      h('span', {}, '守りに正解するまで敵は体力1で耐える。', b.guardMisses ? ' 次の失敗に注意！' : ' 初回は失敗しても生存。'));
  }
  if (b.enemy.immune) return h('div', { class: 'battle-note' },
    h('strong', {}, ELEMENTS[b.enemy.immune].name + 'の攻撃は無効'),
    inkElement(b) !== b.party.element ? '言灵は自動で無属性に切替' : '別の属性か無属性で攻撃');
  if (b.wardUp) return h('div', { class: 'battle-note' },
    h('strong', {}, b.enemy.ward.name), b.enemy.ward.hint.split('。')[0]);
  return null;
}

export function guideContent(b, player) {
  const role = (id, name, desc, effect) => h('div', { class: 'five-role' },
    actionFaces({ actors: [id] }, player, b.enemy),
    h('div', {}, h('strong', {}, name), h('span', {}, desc)), effect);
  return [
    h('h2', {}, '五行の相性', h('small', {}, '対 ', zh(b.enemy.name), '（' + ELEMENTS[b.enemy.element].name + '）')),
    wheel(b),
    h('p', {}, '矢印の先に強く、逆向きに弱い。敵の無効が優先。'),
    warning(b),
    h('h3', {}, 'この戦いでの役割'),
    role('player', '主人公・言灵', inkElement(b) ? '墨の属性で攻撃' : 'どの敵にも届く一撃', affinity(b, inkElement(b), true)),
    ...b.companions.flatMap(c => c.skills.map(sk => role(c.id, zh(c.name + '・' + sk.name),
      sk.effect.type === 'rally' ? '30%回復・主人公の攻撃力を3ターン×1.3'
      : sk.effect.ignoreDef ? '防御を無視・霧と大口を破る' : '咆哮を解除・次の守りの基本時間＋2秒',
      sk.effect.type === 'rally' ? '支援' : affinity(b, c.element, true)))),
    h('p', {}, '通常攻撃は無属性。取り返す・词海は言灵と同じ属性。連続正解で連撃を満たすと、選んだ仲間の属性で合体技を撃てる。'),
  ];
}

export function comboContent(b, player, select) {
  return [
    h('h2', {}, '合体技の相手を選ぶ'),
    h('p', {}, '2問に挑戦。正解数が多いほど強い一撃に。'),
    ...b.companions.map(c => h('button', { class: 'btn five-partner', disabled: !matchup(b.enemy, c.element),
      onclick: () => select(c.id) },
      actionFaces({ actors: [c.id] }, player, b.enemy),
      zh(c.name), h('small', {}, 'Lv.' + c.level), affinity(b, c.element, true))),
  ];
}
