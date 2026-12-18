import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gearChanges } from '../games/tongtian/js/ui/items.js';

const defs = JSON.parse(readFileSync(new URL('../games/tongtian/data/common/equipment.json', import.meta.url), 'utf8'));
const effect = id => defs.find(d => d.id === id).effect;

test('装備の比較は効果のある項目だけを着脱の向きに合わせて示す', () => {
  for (const d of defs) {
    const add = gearChanges(undefined, d.effect);
    const remove = gearChanges(d.effect, undefined);
    assert.ok(add.length, d.id);
    assert.equal(add.length, remove.length);
    assert.deepEqual(gearChanges(d.effect, d.effect), []);
  }
  assert.deepEqual(gearChanges(effect('zhubi'), effect('qingtongbi')), ['攻撃力補正 2 → 5']);
  assert.deepEqual(gearChanges(effect('xuanzhi'), effect('zhuzhi')), ['ヒント 2回 → 1回']);
  assert.deepEqual(gearChanges(effect('shiyan')), ['守り 1 → 0', '追加時間 2秒 → 0秒']);
});

test('同属性の墨への変更でも失う技の倍率を示す', () => {
  const skills = { qingyin: { name: '清音' } };
  assert.deepEqual(gearChanges(effect('qingyinmo'), effect('qingmo'), skills), ['清音 ×1.3 → ×1']);
  assert.deepEqual(gearChanges(effect('zhumo'), effect('qingyinmo'), skills), ['属性 火 → 水', '清音 ×1 → ×1.3']);
});

test('印章の交換で失う会心と加わる連撃を両方示す', () => {
  assert.deepEqual(gearChanges(effect('huixinyin'), effect('lianzhuyin')), ['初期連撃 0 → 2', '段階4の会心 あり → なし']);
});
