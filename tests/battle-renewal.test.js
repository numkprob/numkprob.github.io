import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildItems, skillsOf } from '../games/tongtian/js/core/data.js';
import { createNewSave, importSave, exportSave } from '../games/tongtian/js/core/state.js';
import { finishLesson } from '../games/tongtian/js/systems/learning.js';
import { ELEMENT_OF } from '../games/tongtian/js/systems/companions.js';
import { rinneBattleOpts } from '../games/tongtian/js/systems/rinne.js';
import { actionInfo } from '../games/tongtian/js/ui/battleIcons.js';
import { battlePick } from '../games/tongtian/js/systems/cihaiLink.js';
import { words } from '../games/tongtian/js/systems/cihai.js';
import {
  createBattle, chooseAction, actions, enemyTurn, resolveDefense, resolveAnswer, answerLimit, COMBO_MAX,
  charged, needsGuard, inkElement, matchup, pickBattleItem, OVERCOMES,
} from '../games/tongtian/js/systems/battle.js';

const data = name => JSON.parse(readFileSync(new URL('../games/tongtian/data/' + name + '.json', import.meta.url)));
const floor = name => data('floor1/' + name);
const items = buildItems(Object.fromEntries(['vocab', 'syllables', 'hanzi', 'grammar'].map(k => [k, floor(k)])));
const enemies = floor('enemies');
const companions = data('common/skills').map(sk => ({
  id: sk.owner, name: sk.owner, element: ELEMENT_OF[sk.owner], level: 2, skills: [sk],
}));
const fight = (id, opts = {}) => createBattle(enemies.find(e => e.id === id),
  { lv: 3, hp: 70, maxHp: 70, tea: 1, companions, comboStart: COMBO_MAX, ...opts });
const ok = { correct: true, ms: 5000, stage: 4 };
const mixed = chooseAction(fight('mizi'), 'word').question;
const rec = { due: 1, hist: [0], stage: 1 };
const options = { now: 2, audio: false, rand: () => 0 };

test('攻守をまたいで同じ表記・形式を避け、候補が少なければ古い語から戻す', () => {
  const subset = new Map(['你','我','你','他','她'].map((hanzi, id) => [String(id), { id: String(id), hanzi }]));
  const srs = Object.fromEntries([...subset.keys()].map(id => [id, { meaning: rec, reading: rec, writing: rec }]));
  const history = ['0','1','3'].map((id, i) => ({ ...subset.get(id), skill: i === 1 ? 'meaning' : 'reading', defense: i !== 1 }));
  const draw = exclude => pickBattleItem(srs, subset, mixed, { ...options, history, exclude });
  assert.equal(draw([]).item.id, '4');
  assert.equal(draw([]).skill, 'writing');
  assert.equal(draw(['4']).item.hanzi, '你');
  assert.equal(draw(['4', '0']).item.hanzi, '我');
  assert.equal(draw(['4','0','1']).item.hanzi, '他');
  assert.equal(draw(['4','0','1','3']), null);
  assert.equal(pickBattleItem(srs, subset, { skills: ['listening'], itemId: '0' }, { ...options, exclude: ['0'] }).skill, 'meaning');
});

test('v6の各竹简だけを覚えた状態でも全敵で音声なしの代替問題がある。空なら未習語を出さない', () => {
  for (const lesson of floor('lessons')) {
    const s = createNewSave();
    finishLesson(s, lesson, items, [], 1);
    const saved = importSave(exportSave(s));
    assert.equal(saved.version, 6);
    for (const e of enemies) {
      const pick = pickBattleItem(saved.srs, items, e.question, options);
      assert.ok(pick, lesson.id + '/' + e.id);
      assert.ok(lesson.items.includes(pick.item.id));
      assert.ok(!['hear', 'tone', 'listening'].includes(pick.skill));
      assert.ok(skillsOf(pick.item).includes(pick.skill));
    }
  }
  const guard = fight('xuangui').enemy.question;
  assert.equal(pickBattleItem({}, items, guard, options), null);
  assert.equal(pickBattleItem({ 'f1-w-0001': { listening: rec } }, items, guard, options), null);
  assert.equal(pickBattleItem({ 'f1-g-01': { order: rec } }, items, guard, options).skill, 'order');
});

test('聞き取り輪回では仲間・合体も音の問題。词海は任意枠の期限内で直近を避ける', () => {
  const opts = rinneBattleOpts(1, { listen: true });
  for (const action of ['word','skill:dagi','combo']) {
    const b = fight('taotie', { questionOverride: opts.question });
    assert.equal(chooseAction(b, action).question, opts.question);
  }
  const s = createNewSave();
  s.story.flags.taotieDefeated = true;
  for (const w of words.slice(0, 2)) s.cihai.records[w.id] = { meaning: rec, reading: rec };
  const history = [{ hanzi: words[0].hanzi }, { skill: 'meaning' }];
  const pick = battlePick(s, null, null, 2, history);
  assert.equal(pick.word.id, words[1].id);
  assert.equal(pick.skill, 'reading');
});

test('五行と無効の優先順位。無効な墨は装備を保ったまま無属性、支援は使える', () => {
  for (const [from,to] of Object.entries(OVERCOMES)) {
    assert.equal(matchup({ element: to }, from), 1.5);
    assert.equal(matchup({ element: from }, to), 0.75);
    assert.equal(matchup({ element: to, immune: from }, from), 0);
  }
  const b = fight('suanchoujing', { element: 'water' });
  assert.equal(inkElement(b), null);
  assert.equal(b.party.element, 'water');
  assert.ok(actions(b).find(a => a.id === 'skill:qingyin').disabled);
  assert.ok(chooseAction(b, 'skill:qingyin').ignored);
  assert.ok(chooseAction(b, 'combo', 'suyun').ignored);
  assert.equal(b.phase, 'player');
  assert.equal(b.combo, COMBO_MAX);
  const plain = fight('suanchoujing', { companions: [] });
  const word = state => { chooseAction(state, 'word'); return resolveAnswer(state, ok).damage; };
  assert.equal(word(b), word(plain));
  assert.ok(b.enemy.hp < b.enemy.maxHp);
  const fire = fight('taotiejuanshu', { hp: 30 });
  assert.ok(chooseAction(fire, 'combo', 'xiaoyang').ignored);
  chooseAction(fire, 'skill:dagi');
  assert.equal(resolveAnswer(fire, ok).heal, 21);
});

test('選んだ合体相手の属性が両問の表示と実ダメージに反映される', () => {
  function damage(id) {
    const b = fight('taotiewending');
    chooseAction(b, 'combo', id);
    for (let step = 1; step <= 2; step++) {
      assert.equal(actionInfo(b, 'combo').actors[1], id);
      const result = resolveAnswer(b, ok);
      if (step === 2) return result.damage;
    }
  }
  assert.ok(damage('gumo') > damage('xiaoyang'));
  assert.ok(damage('xiaoyang') > damage('suyun'));
  assert.ok(chooseAction(fight('mizi', { comboStart: 0 }), 'combo').ignored);
});

test('清音は次の守り1回を延長。再使用待ちの技を二重に使えない', () => {
  const b = fight('kui', { timeMs: 2000, timeScale: .5 });
  chooseAction(b, 'skill:qingyin');
  resolveAnswer(b, ok);
  assert.equal(b.wardUp, false);
  enemyTurn(b);
  assert.equal(answerLimit(b, 'defense'), 8000);
  resolveDefense(b, ok);
  assert.equal(answerLimit(b, 'defense'), 7000);
  assert.ok(chooseAction(b, 'skill:qingyin').ignored);
});

for (const id of ['xuangui','taotiewending']) {
  test(id + 'は予告後の守りに正解が必要。単独・高火力でも飛ばせず、初回失敗後に再挑戦できる', () => {
    const b = fight(id, { companions: [], lv: 200, hp: 6 });
    assert.ok(needsGuard(b) && !charged(b));
    chooseAction(b, 'word'); resolveAnswer(b, ok);
    assert.equal(b.enemy.hp, 1);
    enemyTurn(b); resolveDefense(b, ok);
    assert.ok(charged(b));
    chooseAction(b, 'attack'); enemyTurn(b);
    const miss = resolveDefense(b, { correct: false });
    assert.equal(miss.next, 'player');
    assert.equal(b.party.hp, 1);
    assert.ok(charged(b));
    chooseAction(b, 'tea'); enemyTurn(b);
    const counter = resolveDefense(b, ok);
    assert.equal(counter.damage, 0);
    assert.equal(counter.next, 'won');
    assert.equal(b.enemy.hp, 0);
    assert.ok(!needsGuard(b));
  });
}
