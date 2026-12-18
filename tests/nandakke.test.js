import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PLAYERS, MIN_PLAYERS, Round } from '../games/nandakke/round.js';

const drawing = [{ color: '#332238', points: [{ x: 20, y: 30 }] }];

test('4人では絵とことばが交互に渡り、直前の一手だけを開ける', () => {
  const round = new Round(4, '傘をさす猫');
  const contents = [drawing, '猫のお散歩', drawing, '雨の日'];
  let previous = { kind: 'word', value: '傘をさす猫' };
  for (const [index, value] of contents.entries()) {
    assert.equal(round.player, index + 1);
    assert.equal(round.phase, 'handoff');
    assert.equal(round.submit(value), false);
    assert.equal(round.revealNext(), undefined);
    assert.deepEqual(round.openTurn(), previous);
    assert.equal(round.openTurn(), undefined);
    assert.equal(round.submit(value), true);
    assert.equal(round.submit(value), false);
    previous = { kind: index % 2 ? 'word' : 'drawing', value };
  }
  assert.equal(round.phase, 'ready');
  assert.equal(round.openTurn(), undefined);
  assert.deepEqual(Array.from({ length: 5 }, () => round.revealNext().value), ['傘をさす猫', ...contents]);
  assert.equal(round.phase, 'complete');
  assert.equal(round.revealNext(), undefined);
});

test('空の伝言を拒否し、回答の前後の空白を落とす', () => {
  const round = new Round(3, 'ペンギン');
  round.openTurn();
  assert.equal(round.submit([]), false);
  assert.equal(round.submit('絵の代わりの文章'), false);
  assert.equal(round.submit(drawing), true);
  round.openTurn();
  assert.equal(round.submit('　 '), false);
  assert.equal(round.submit('  鳥  '), true);
  assert.deepEqual(round.openTurn(), { kind: 'word', value: '鳥' });
  assert.equal(round.submit(drawing), true);
  assert.equal(round.phase, 'ready');
});

test('全対応人数で全員が一回ずつ伝言し、範囲外の人数では開始しない', () => {
  for (let people = MIN_PLAYERS; people <= MAX_PLAYERS; people++) {
    const round = new Round(people, '月');
    for (let player = 1; player <= people; player++) {
      assert.equal(round.player, player);
      round.openTurn();
      assert.equal(round.submit(round.kind === 'drawing' ? drawing : '月'), true);
    }
    assert.equal(round.phase, 'ready');
    for (let index = 0; index <= people; index++) assert.equal(round.revealNext().index, index);
    assert.equal(round.phase, 'complete');
  }
  for (const people of [2, 9, 4.5, '4']) assert.throws(() => new Round(people, '月'), RangeError);
});
