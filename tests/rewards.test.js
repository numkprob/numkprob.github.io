import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inventoryCounts, gains } from '../games/tongtian/js/systems/rewards.js';
import { hasItemArt } from '../games/tongtian/js/ui/itemArt.js';
import { createNewSave } from '../games/tongtian/js/core/state.js';
import { buy, equip } from '../games/tongtian/js/systems/equipment.js';

const read = path => JSON.parse(readFileSync(new URL('../games/tongtian/data/' + path, import.meta.url)));
const equipment = read('common/equipment.json');
const items = read('floor1/items.json');

test('貨幣、全道具・贈り物・素材・装備の絵が揃う', () => {
  const ids = ['coins', ...equipment.map(e => e.id), ...Object.values(items).flatMap(Object.keys)];
  for (const key of ids) assert.ok(hasItemArt(key), key);
});

test('読み込み、消費、付け替え、再保存では演出なし。購入では増えた装備だけ', () => {
  const s = createNewSave();
  s.inventory.coins = 5000;
  const initial = inventoryCounts(s.inventory);
  assert.deepEqual(gains(null, initial), []);
  const pen = equipment.find(e => e.id === 'zhubi');
  assert.ok(buy(s, pen).ok);
  const after = inventoryCounts(s.inventory);
  assert.deepEqual(gains(initial, after), [{id: pen.id, amount: 1}]);
  equip(s, pen.slot, null);
  s.inventory.items.tea--;
  assert.deepEqual(gains(after, inventoryCounts(s.inventory)), []);
  assert.deepEqual(gains(after, after), []);
});

test('同時入手では銅銭・道具・素材の増分をまとめる', () => {
  const { inventory } = createNewSave();
  const before = inventoryCounts(inventory);
  inventory.coins += 25;
  inventory.items.tea++;
  inventory.materials.moDing = 2;
  assert.deepEqual(gains(before, inventoryCounts(inventory)), [
    { id: 'coins', amount: 25 }, { id: 'tea', amount: 1 }, { id: 'moDing', amount: 2 },
  ]);
});
