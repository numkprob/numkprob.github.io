import test from 'node:test';
import assert from 'node:assert/strict';
import { DrawingDraft, Round } from '../games/nandakke/round.js';

test('中断は途中の一本だけを破棄し、全消去は筆順と色を一度復元する', () => {
  const draft = new DrawingDraft();
  const first = { color: '#332238', points: [{ x: 3, y: 4 }, { x: 30, y: 40 }] };
  const second = { color: '#be3958', points: [{ x: 50, y: 60 }] };
  draft.begin(first.color, first.points[0]);
  draft.extend(first.points[1]);
  draft.finish(true);
  draft.begin(second.color, { x: 9, y: 10 });
  draft.finish(false);
  assert.deepEqual(draft.strokes, [first]);
  draft.begin(second.color, second.points[0]);
  draft.finish(true);
  draft.clear();
  draft.clear();
  assert.deepEqual(draft.strokes, []);
  assert.equal(draft.canRestore, true);
  draft.restore();
  assert.deepEqual(draft.strokes, [first, second]);
  assert.equal(draft.canRestore, false);
});

for (const people of [3, 8]) {
  test(`${people}人の受け渡しで編集履歴が次の番に残らず、結果は順番どおり`, () => {
    const round = new Round(people, '最初のお題');
    const expected = ['最初のお題'];
    for (let player = 1; player <= people; player++) {
      assert.equal(round.revealNext(), undefined);
      assert.deepEqual(round.openTurn().value, expected.at(-1));
      let value = `答え${player}`;
      if (round.kind === 'drawing') {
        const draft = new DrawingDraft();
        assert.equal(draft.canRestore, false);
        draft.begin('#236c85', { x: player, y: player });
        draft.finish(true);
        draft.clear();
        draft.restore();
        value = draft.strokes;
      }
      assert.equal(round.submit(value), true);
      assert.equal(round.submit(value), false);
      expected.push(value);
    }
    assert.deepEqual(expected.map(() => round.revealNext().value), expected);
    assert.equal(round.revealNext(), undefined);
  });
}


test('3〜8人・1〜3周で全員が毎周1回。奇数人数も役が切り替わり、周境界で同じ人が続かない', () => {
  for (let people = 3; people <= 8; people++) {
    const ids = Array.from({ length: people }, (_, i) => i + 1);
    for (let laps = 1; laps <= 3; laps++) {
      for (let sample = 0; sample < 40; sample++) {
        const round = new Round(people, 'はじまり', laps);
        const expected = [{ index: 0, kind: 'word', value: 'はじまり' }];
        const roles = new Map();
        let previous = expected[0];
        for (let lap = 1; lap <= laps; lap++) {
          const recipients = [];
          for (let position = 1; position <= people; position++) {
            const { recipient, kind, player } = round;
            assert.equal(round.lap, lap);
            assert.equal(round.position, position);
            assert.notEqual(recipient, previous.recipient);
            assert.notEqual(kind, previous.kind);
            assert.equal(round.revealNext(), undefined);
            assert.deepEqual(round.openTurn(), { kind: previous.kind, value: previous.value });
            const value = kind === 'drawing' ? [{ color: '#236c85', points: [{ x: player, y: lap }] }] : `伝言 ${player}`;
            assert.equal(round.submit(value), true);
            assert.equal(round.submit(value), false);
            if (lap === 1) roles.set(recipient, kind);
            if (lap === 2) assert.notEqual(kind, roles.get(recipient));
            recipients.push(recipient);
            previous = { index: player, recipient, lap, kind, value };
            expected.push(previous);
          }
          assert.deepEqual(recipients.sort((a, b) => a - b), ids);
        }
        assert.equal(round.phase, 'ready');
        assert.equal(round.totalTurns, people * laps);
        assert.deepEqual(expected.map(() => round.revealNext()), expected);
        assert.equal(round.phase, 'complete');
      }
    }
  }
  for (const laps of [0, 4, 1.5, '2']) assert.throws(() => new Round(4, 'お題', laps), RangeError);
});
