import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { actionInfo } from '../games/tongtian/js/ui/battleIcons.js';
import { createBattle, actions, chooseAction, COMBO_MAX } from '../games/tongtian/js/systems/battle.js';

const skills = JSON.parse(readFileSync(new URL('../games/tongtian/data/common/skills.json', import.meta.url)));
const fight = () => createBattle({ hp: 100, name: '試験', question: { label: '意味' } }, {
  lv: 1, hp: 60, maxHp: 60, tea: 1, comboStart: COMBO_MAX,
  companions: skills.map(sk => ({ id: sk.owner, skills: [sk] })),
});

test('戦闘：全行動で担当者と効果の表示が対応し、戦闘状態は変わらない', () => {
  const b = fight();
  b.eaten.push({ id: 'w', hanzi: '你' });
  const before = structuredClone(b);
  const mapped = Object.fromEntries([...actions(b), { id: 'defense' }].map(({ id }) => {
    const info = actionInfo(b, id);
    return [id, [info.type, ...info.actors]];
  }));
  assert.deepEqual(mapped, {
    word: ['spell', 'player'], attack: ['physical', 'player'], tea: ['heal', 'player'],
    'skill:dagi': ['rally', 'xiaoyang'], 'skill:qingyin': ['sound', 'suyun'],
    'skill:pozi': ['pierce', 'gumo'], combo: ['combo', 'player', 'xiaoyang'],
    reclaim: ['reclaim', 'player'], defense: ['defense', 'enemy'],
  });
  assert.deepEqual(b, before);
});

test('戦闘：合体技は実際の参加者を表示し、仲間の技・合体技と言灵は同じ出題範囲', () => {
  const b = fight();
  b.companions.reverse();
  const info = actionInfo(b, 'combo');
  const mixed = chooseAction(fight(), 'word').question;
  assert.equal(chooseAction(b, 'combo').question, mixed);
  assert.equal(info.actors[1], b.pending.companion.id);
  for (const skill of skills) {
    const next = fight();
    const id = 'skill:' + skill.id;
    assert.equal(actionInfo(next, id).actors[0], skill.owner);
    assert.equal(chooseAction(next, id).question, mixed);
  }
});

test('戦闘：結界が有効な間だけ対処できる仲間の技を示す', () => {
  const b = fight();
  b.enemy.ward = { name: '咆哮', skill: 'qingyin' };
  b.wardUp = true;
  assert.equal(actionInfo(b, 'skill:qingyin').hint, '咆哮を解除');
  assert.equal(actionInfo(b, 'skill:pozi').hint, 'ランダム');
  b.wardUp = false;
  assert.equal(actionInfo(b, 'skill:qingyin').hint, 'ランダム');
});

test('戦闘：熱茶の使用制限と使用後の状態を表示する', () => {
  const b = fight();
  b.tea = 2;
  assert.match(actionInfo(b, 'tea').hint, /1戦1回/);
  chooseAction(b, 'tea');
  assert.match(actionInfo(b, 'tea').hint, /使用済み/);
  assert.equal(b.tea, 1);
});
