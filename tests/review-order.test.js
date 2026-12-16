import test from 'node:test';
import assert from 'node:assert/strict';
import { createNewSave } from '../games/tongtian/js/core/state.js';
import { orderReview, reviewQueue, today } from '../games/tongtian/js/systems/learning.js';

const now = 1765500000000;
const question = (itemId, skill = 'meaning', ok = 1) =>
  ({ itemId, skill, rec: { stage: 1, due: now, hist: [ok] } });
const ids = queue => queue.map(q => q.itemId);
const keys = queue => queue.map(q => q.itemId + '/' + q.skill).sort();

test('空・1問・同じ語だけでも全問を一度ずつ出し、入力は変更しない', () => {
  const a = question('a');
  for (const q of [[], [a], [a, question('a', 'reading'), question('a', 'tone')]]) {
    const original = structuredClone(q);
    assert.deepEqual(keys(orderReview(q, () => .95)), keys(original));
    assert.deepEqual(q, original);
  }
});

test('同じ対象でも順番は変わり、前回誤答の抽選の重みは通常の2倍', () => {
  const q = [question('a'), question('b', 'meaning', 0), question('c')];
  const draws = [.125, .375, .625, .875].map(n => orderReview(q, () => n));
  assert.deepEqual(draws.map(d => d[0].itemId), ['a', 'b', 'b', 'c']);
  for (const d of draws) assert.deepEqual(keys(d), keys(q));
});

test('同じ語の別スキルの間隔を空け、終盤に同じ語が固まるのを防ぐ', () => {
  const q = ['a','a','a','b','c','d','e'].map((id, i) => question(id, String(i)));
  assert.deepEqual(ids(orderReview(q, () => 0)), ['a','b','c','a','d','e','a']);
  for (const n of [0, .25, .5, .75, .99]) {
    const ordered = ids(orderReview(q.slice(0, 5), () => n));
    assert.ok(ordered.every((id, i) => id !== ordered[i - 1]));
  }
});

test('選定時の期限・前回誤答・音声の有無・20問と1日150問の上限を維持', () => {
  const s = createNewSave();
  for (let i = 0; i < 25; i++) s.srs[i] = { meaning: { stage: 1, due: now - 50 + i, hist: [1] } };
  s.srs.weak = { meaning: { stage: 1, due: now, hist: [0] } };
  s.srs.skip = { listening: { stage: 1, due: now, hist: [0] }, reading: { stage: 1, due: now + 1, hist: [0] } };
  const queue = () => orderReview(reviewQueue(s, now, { audio: false }));
  const selected = queue();
  assert.equal(selected.length, 20);
  assert.deepEqual(ids(selected).sort(), ['weak', ...Array.from({ length: 19 }, (_, i) => String(i))].sort());
  today(s, now).reviewed = 149;
  assert.deepEqual(ids(queue()), ['weak']);
  today(s, now).reviewed++;
  assert.deepEqual(queue(), []);
});
