import test from 'node:test';
import assert from 'node:assert/strict';
import { RelayRound } from '../games/pittari/round.js';

test('端末の受け渡しを除き、全員の計測後に合計と相殺分が出る', () => {
  const round = new RelayRound(2);
  assert.equal(round.phase, 'ready');
  round.tap(1000);
  round.tap(7373);
  assert.equal(round.phase, 'ready');
  assert.equal(round.result(), null);

  round.tap(76000);
  round.tap(83628);
  assert.equal(round.phase, 'complete');
  assert.deepEqual(round.result(), {
    splits: [{ time: 637, difference: -63 }, { time: 763, difference: 63 }],
    target: 1400, total: 1400, difference: 0, offset: 63,
  });
  assert.equal(round.tap(85000), false);
});

test('連打で停止や次の人の開始が起きず、中断時はその番だけやり直せる', () => {
  const round = new RelayRound(2);
  assert.equal(round.tap(0), true);
  assert.equal(round.tap(100), false);
  assert.equal(round.phase, 'timing');
  assert.equal(round.tap(7050), true);
  assert.equal(round.tap(7190), false);
  assert.equal(round.phase, 'ready');

  round.tap(9500);
  assert.equal(round.interrupt(), true);
  assert.equal(round.interrupt(), false);
  assert.deepEqual(round.splits, [705]);
  round.tap(50000);
  round.tap(57100);
  assert.equal(round.result().difference, 15);
  assert.equal(round.result().offset, 0);
  assert.equal(round.canTap(57200), false);
  assert.equal(round.canTap(57500), true);
});

test('2〜8人の各設定で全員分だけ計り、次のリレーは空から始まる', () => {
  for (let people = 2; people <= 8; people += 1) {
    const round = new RelayRound(people);
    for (let i = 0; i < people; i += 1) {
      assert.notEqual(round.phase, 'complete');
      round.tap(i * 10000);
      round.tap(i * 10000 + 6900);
    }
    assert.equal(round.result().total, 690 * people);
    assert.equal(round.result().difference, -10 * people);
    assert.equal(new RelayRound(people).result(), null);
  }
  for (const invalid of [1, 9, 2.5, '2', NaN]) {
    assert.throws(() => new RelayRound(invalid), RangeError);
  }
});
