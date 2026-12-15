// 実績のテスト（段階5-4）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNewSave } from '../games/tongtian/js/core/state.js';
import { buildItems } from '../games/tongtian/js/core/data.js';
import { newRecord } from '../games/tongtian/js/core/srs.js';
import { checkAchievements, progressOf, addStat, maxStat } from '../games/tongtian/js/systems/achievements.js';
import { answerPractice } from '../games/tongtian/js/systems/learning.js';
import { buy, goodsOf } from '../games/tongtian/js/systems/equipment.js';
import { defeat, winBattle } from '../games/tongtian/js/systems/explore.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../games/tongtian/data/${f}`, import.meta.url), 'utf8'));
const floor = (f) => load(`floor1/${f}`);
const items = buildItems({ vocab: floor('vocab.json'), syllables: floor('syllables.json'), hanzi: floor('hanzi.json'), grammar: floor('grammar.json') });
const map = floor('map.json');
const data = {
  items,
  lessons: floor('lessons.json'),
  enemies: new Map(floor('enemies.json').map((e) => [e.id, e])),
  areas: new Map(map.areas.map((a) => [a.id, a])),
  equipment: new Map(load('common/equipment.json').map((e) => [e.id, e])),
  itemDefs: floor('items.json'),
  achievements: floor('achievements.json'),
};
const byId = (id) => data.achievements.find((a) => a.id === id);
const NOW = Date.UTC(2026, 11, 15);

test('実績は50個以上あり、新しいセーブでは1つも取れていない。どの条件も計算できる', () => {
  assert.ok(data.achievements.length >= 50);
  const s = createNewSave();
  for (const a of data.achievements) assert.doesNotThrow(() => progressOf(s, data, a), a.id);
  assert.deepEqual(checkAchievements(s, data, NOW), []);
});

test('実績：条件を満たすと一度だけ取れる（取った時刻を残す）', () => {
  const s = createNewSave();
  s.story.chapter = 1;
  const got = checkAchievements(s, data, NOW).map((a) => a.id);
  assert.deepEqual(got, ['story-0']);
  assert.equal(s.achievements['story-0'], NOW);
  assert.deepEqual(checkAchievements(s, data, NOW + 1), []);
});

test('実績の記録：正解・負け・贈り物・連撃・勝利を数える', () => {
  const s = createNewSave();
  const id = [...items.values()].find((it) => it.kind === 'word').id;
  s.srs[id] = { meaning: newRecord(NOW) };
  answerPractice(s, id, 'meaning', true, 2000, NOW);
  answerPractice(s, id, 'meaning', false, 2000, NOW);
  assert.equal(s.stats.correct, 1);
  defeat(s, map.areas[0]);
  assert.equal(s.stats.defeats, 1);
  s.inventory.coins = 100;
  assert.ok(buy(s, goodsOf('tanghulu', data)).ok);
  assert.equal(s.stats.gifts, 1);
  maxStat(s, 'bestCombo', 5);
  maxStat(s, 'bestCombo', 2);
  assert.equal(s.stats.bestCombo, 5);
  addStat(s, 'combos');
  winBattle(s, map.areas[0].objects.find((o) => o.type === 'battle'), { coins: 0 });
  const got = checkAchievements(s, data, NOW).map((a) => a.id).sort();
  assert.deepEqual(got, ['combo-full', 'combo-skill', 'defeat-1', 'win-1'].sort());
});

test('実績：仲間全員の親密度・装備の枠・声調の組の正答率', () => {
  const s = createNewSave();
  for (const id of ['xiaoyang', 'suyun']) s.companions[id] = { affinity: 70, level: 5 };
  assert.equal(progressOf(s, data, byId('aff-all-5')).ok, false);
  s.companions.gumo = { affinity: 70, level: 5 };
  assert.equal(progressOf(s, data, byId('aff-all-5')).ok, true);
  s.inventory.equipment = ['zhubi', 'shiyan', 'zhumo', 'zhuzhi', 'lianzhuyin'];
  s.inventory.equipped = { brush: 'zhubi', inkstone: 'shiyan', ink: 'zhumo', paper: 'zhuzhi' };
  assert.equal(progressOf(s, data, byId('gear-5slots')).have, 4);
  s.inventory.equipped.stamp = 'lianzhuyin';
  assert.equal(progressOf(s, data, byId('gear-5slots')).ok, true);
  assert.equal(progressOf(s, data, byId('gear-craft')).ok, true, '竹纸・连珠印は作业台で作るもの');
  s.minigames.toneFarm = { classHist: { p11: [1, 1, 1, 1, 1], p12: [1, 0, 1, 1, 1], t1: [1, 1, 1, 1, 1] } };
  assert.equal(progressOf(s, data, byId('tone-pairs')).have, 1, '組み合わせ（p）で、5回以上・9割以上のものだけ');
});
