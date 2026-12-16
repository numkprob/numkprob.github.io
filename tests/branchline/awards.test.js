import test from 'node:test';
import assert from 'node:assert/strict';
import { awards } from '../../games/branchline/js/systems/awards.js';
import { PLAYABLE } from '../../games/branchline/js/systems/progress.js';
import { startNewGame } from '../../games/branchline/js/core/state.js';

test('旧セーブで開業・銘板・全問解決を一度だけ表彰する', () => {
  const s = startNewGame();
  const cases = [{ id: 'a' }, { id: 'b' }];
  s.incidents.a = { cleared: true };
  assert.equal(awards(s, cases).some(r => r.done), false);
  for (const id of PLAYABLE) s.chapters[id] = { cleared: true, real: { passed: true } };
  s.incidents.b = { cleared: true };
  assert.deepEqual(awards(s, cases).filter(r => r.fresh).map(r => r.id), ['first', 'field', 'rescue', 'line']);
  assert.equal(awards(structuredClone(s), cases).some(r => r.fresh), false);
});

test('習熟10枚で獲得し、復習で減っても保持する', () => {
  const s = startNewGame();
  for (let i = 0; i < 10; i++) s.glossary[i] = { meaning: { stage: 6 } };
  assert.ok(awards(s, []).some(r => r.id === 'cards' && r.fresh));
  s.glossary = {};
  assert.ok(awards(s, []).some(r => r.id === 'cards' && r.done && !r.fresh));
});

test('全件対象外では保線の達人にならない', () => {
  const s = startNewGame();
  s.netmap.latest.pc = { machine: 'pc', repos: [{ path: 'demo' }] };
  assert.equal(awards(s, [], { ignore: { 'pc|demo': true } }).some(r => r.done), false);
});
