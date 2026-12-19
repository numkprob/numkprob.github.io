// 図鑑のテスト（段階5-3）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNewSave } from '../games/tongtian/js/core/state.js';
import { buildItems } from '../games/tongtian/js/core/data.js';
import { newRecord } from '../games/tongtian/js/core/srs.js';
import { itemStatus, dexItems, dexProgress, recordWin, winsOf, equipmentSource } from '../games/tongtian/js/systems/dex.js';
import { winBattle } from '../games/tongtian/js/systems/explore.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../games/tongtian/data/${f}`, import.meta.url), 'utf8'));
const floor = (f) => load(`floor1/${f}`);
const items = buildItems({ vocab: floor('vocab.json'), syllables: floor('syllables.json'), hanzi: floor('hanzi.json'), grammar: floor('grammar.json') });
const map = floor('map.json');
const data = {
  items,
  enemies: new Map(floor('enemies.json').map((e) => [e.id, e])),
  areas: new Map(map.areas.map((a) => [a.id, a])),
  equipment: new Map(load('common/equipment.json').map((e) => [e.id, e])),
  companions: load('common/companions.json'),
};
const NOW = Date.UTC(2026, 11, 15);

test('図鑑：学んだ項目だけが載り、すべての力が段階4以上なら習熟', () => {
  const s = createNewSave();
  const word = [...items.values()].find((it) => it.kind === 'word');
  assert.equal(itemStatus(s, word).learned, false);
  s.srs[word.id] = Object.fromEntries(['meaning', 'writing', 'listening', 'reading'].map((sk) => [sk, { ...newRecord(NOW), stage: 4 }]));
  assert.deepEqual([itemStatus(s, word).learned, itemStatus(s, word).mastered, itemStatus(s, word).stage], [true, true, 4]);
  s.srs[word.id].listening.stage = 2;
  assert.equal(itemStatus(s, word).mastered, false);
  assert.equal(itemStatus(s, word).stage, 2);
  const p = dexProgress(s, data);
  assert.equal(p.words.have, 1);
  assert.equal(p.words.total, dexItems(s, data, ['word']).length);
  assert.equal(p.words.mastered, 0);
});

test('図鑑：敵は倒すと載り、回数を数える。古いセーブは地図で倒した敵を1回と数える', () => {
  const s = createNewSave();
  const area = map.areas[0];
  const obj = area.objects.find((o) => o.type === 'battle');
  assert.equal(winsOf(s, data, obj.enemy), 0);
  winBattle(s, obj, { coins: 0 });
  winBattle(s, obj, { coins: 0 });
  assert.equal(winsOf(s, data, obj.enemy), 2);
  const old = createNewSave();
  delete old.stats;
  old.explore.cleared[obj.id] = true;
  assert.equal(winsOf(old, data, obj.enemy), 1);
  recordWin(old, obj.enemy);
  assert.equal(old.stats.wins[obj.enemy], 1);
  assert.equal(dexProgress(s, data).enemies.have, 1);
});

test('図鑑：装備の入手先と、仲間は仲間になると載る', () => {
  const s = createNewSave();
  assert.equal(equipmentSource(data, data.equipment.get('qingtongbi')), '作业台（野営地）');
  assert.match(equipmentSource(data, data.equipment.get('zhubi')), /屋台|市/);
  assert.equal(dexProgress(s, data).companions.have, 0);
  s.story.flags.chapter0Done = true;
  assert.equal(dexProgress(s, data).companions.have, 1);
  assert.equal(dexProgress(s, data).companions.total, 3);
});
