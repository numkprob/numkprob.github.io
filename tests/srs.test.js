// 間隔反復のテスト（npm test で実行）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  INTERVALS, newRecord, review, buildQueue, countDue, isMastered, isWeak, speedOf, dayKey, FAST_BONUS,
} from '../games/tongtian/js/core/srs.js';

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
const NOW = Date.UTC(2026, 11, 12, 12, 0, 0);

test('間隔の初期値が設計書どおり（段階1〜6：10分／1日／3日／7日／16日／35日）', () => {
  assert.deepEqual(INTERVALS.slice(1), [10 * MIN, DAY, 3 * DAY, 7 * DAY, 16 * DAY, 35 * DAY]);
});

test('覚えたばかりの記録は段階0で、10分後に復習', () => {
  const r = newRecord(NOW);
  assert.equal(r.stage, 0);
  assert.equal(r.due, NOW + 10 * MIN);
});

test('ふつうの速さで正解すると段階が1上がり、その段階の間隔になる', () => {
  let r = newRecord(NOW);
  const expected = [10 * MIN, DAY, 3 * DAY, 7 * DAY, 16 * DAY, 35 * DAY];
  for (let stage = 1; stage <= 6; stage++) {
    r = review(r, { correct: true, ms: 5000, now: NOW });
    assert.equal(r.stage, stage);
    assert.equal(r.due - NOW, expected[stage - 1]);
  }
});

test('段階6より上には上がらない', () => {
  const r = review({ stage: 6, due: NOW, hist: [] }, { correct: true, ms: 5000, now: NOW });
  assert.equal(r.stage, 6);
  assert.equal(r.due - NOW, 35 * DAY);
});

test('速い正解は間隔を少し延ばす（1.2倍）', () => {
  const r = review({ stage: 2, due: NOW, hist: [] }, { correct: true, ms: 1500, now: NOW });
  assert.equal(r.stage, 3);
  assert.equal(r.due - NOW, Math.round(3 * DAY * FAST_BONUS));
});

test('迷った（遅い）正解は延ばさない', () => {
  const r = review({ stage: 2, due: NOW, hist: [] }, { correct: true, ms: 9500, now: NOW });
  assert.equal(r.stage, 3);
  assert.equal(r.due - NOW, 3 * DAY);
});

test('間違えると段階が2下がる（最低1）', () => {
  assert.equal(review({ stage: 5, due: NOW, hist: [] }, { correct: false, now: NOW }).stage, 3);
  assert.equal(review({ stage: 2, due: NOW, hist: [] }, { correct: false, now: NOW }).stage, 1);
  const r = review({ stage: 0, due: NOW, hist: [] }, { correct: false, now: NOW });
  assert.equal(r.stage, 1);
  assert.equal(r.due - NOW, 10 * MIN);
});

test('習熟は段階4以上', () => {
  assert.equal(isMastered({ stage: 3 }), false);
  assert.equal(isMastered({ stage: 4 }), true);
});

test('正誤の記録は直近10回だけ残り、最後に間違えると弱点メモに入る', () => {
  let r = newRecord(NOW);
  for (let i = 0; i < 12; i++) r = review(r, { correct: true, ms: 5000, now: NOW });
  assert.equal(r.hist.length, 10);
  assert.equal(isWeak(r), false);
  r = review(r, { correct: false, now: NOW });
  assert.equal(isWeak(r), true);
});

test('元の記録は書き換えない', () => {
  const r = { stage: 2, due: NOW, hist: [1] };
  review(r, { correct: true, ms: 5000, now: NOW });
  assert.deepEqual(r, { stage: 2, due: NOW, hist: [1] });
});

test('復習の列：期限が来たものだけ、弱点が先、次に期限の古い順', () => {
  const srs = {
    a: { meaning: { stage: 2, due: NOW - 5 * MIN, hist: [1] } },
    b: { meaning: { stage: 1, due: NOW - 1 * MIN, hist: [0] }, reading: { stage: 3, due: NOW + DAY, hist: [1] } },
    c: { listening: { stage: 2, due: NOW - 60 * MIN, hist: [1] } },
  };
  const q = buildQueue(srs, NOW);
  assert.deepEqual(q.map((x) => `${x.itemId}/${x.skill}`), ['b/meaning', 'c/listening', 'a/meaning']);
  assert.equal(countDue(srs, NOW), 3);
  assert.equal(buildQueue(srs, NOW, 2).length, 2);
});

test('速さの分類', () => {
  assert.equal(speedOf(1000), 'fast');
  assert.equal(speedOf(5000), 'normal');
  assert.equal(speedOf(9000), 'slow');
});

test('日の区切りは端末の日付', () => {
  assert.match(dayKey(NOW), /^\d{4}-\d{2}-\d{2}$/);
});
