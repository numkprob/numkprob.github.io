import test from 'node:test';
import assert from 'node:assert/strict';
import { createNewSave, importSave, exportSave } from '../games/tongtian/js/core/state.js';
import { answerPractice, answerReview } from '../games/tongtian/js/systems/learning.js';
import { levelProgress, playerLevel } from '../games/tongtian/js/systems/level.js';
import { partyMaxHp } from '../games/tongtian/js/systems/battle.js';

test('初正解は1回だけ、5・20スキルで昇級。期限前の反復や誤答で増減しない', () => {
  const s = createNewSave();
  for (let i = 1; i <= 20; i++) {
    s.srs[i] = { meaning: { stage: 0, hist: [], due: 0 } };
    answerReview(s, i, 'meaning', true, 4000, 10);
    assert.equal(playerLevel(s), i < 5 ? 1 : i < 20 ? 2 : 3);
    answerPractice(s, i, 'meaning', true, 4000, 11);
    assert.equal(s.srs[i].meaning.stage, 1);
  }
  for (let i = 0; i < 12; i++) answerPractice(s, 1, 'meaning', false, 4000, 20);
  assert.equal(playerLevel(importSave(exportSave(s))), 3);
  assert.equal(levelProgress(s).earned, 0);
});

test('旧版の習熟を移行し誤答・再習熟でも二重計上しない', () => {
  const s = createNewSave();
  s.version = 2;
  for (let i = 0; i < 40; i++) s.srs[i] = { reading: { stage: 4, due: 0, hist: [1] } };
  const next = importSave(exportSave(s));
  assert.equal(playerLevel(next), 5);
  assert.equal(partyMaxHp(playerLevel(next)), 80);
  answerPractice(next, 0, 'reading', false, 4000, 0);
  assert.equal(next.srs[0].reading.stage, 2);
  assert.equal(playerLevel(next), 5);
  for (let i = 0; i < 2; i++) answerReview(next, 0, 'reading', true, 4000, 100);
  assert.equal(levelProgress(next).earned, 0);
  assert.equal(playerLevel(importSave(exportSave(next))), 5);
  assert.equal(s.srs[0].reading.everMastered, undefined);
});
