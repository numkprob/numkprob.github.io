import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNewSave } from '../games/tongtian/js/core/state.js';
import { buildItems } from '../games/tongtian/js/core/data.js';
import { FLOOR_GOALS, HSK_WORDS, floorStats } from '../games/tongtian/js/systems/floorGuide.js';

const read = file => JSON.parse(readFileSync(new URL('../games/tongtian/data/floor1/' + file + '.json', import.meta.url)));
const items = buildItems({ vocab: read('vocab'), hanzi: read('hanzi'), syllables: read('syllables'), grammar: read('grammar') });

test('学習案内は第1層の収録語を漢字・発音・文法と分け、目標語数と混同しない', () => {
  const stats = floorStats(createNewSave(), { items });
  assert.deepEqual(stats, { word: 138, hanzi: 24, syllable: 32, grammar: 16, learned: 0, mastered: 0 });
  assert.equal(FLOOR_GOALS.length, 10);
  assert.equal(FLOOR_GOALS[0].words, 500);
  assert.equal(FLOOR_GOALS[9].words, 5000);
  assert.deepEqual(HSK_WORDS, [300, 500, 1000, 2000, 3600, 5400]);
});

test('同じ語は一度だけ数え、習熟は図鑑と同じ判定。閲覧で記録を変えない', () => {
  const s = createNewSave();
  s.srs['f1-w-0001'] = { meaning: { stage: 4 }, reading: { stage: 2 } };
  s.srs['f1-w-0002'] = { meaning: { stage: 4 }, reading: { stage: 6 } };
  const original = structuredClone(s);
  const result = floorStats(s, { items });
  assert.equal(result.learned, 2);
  assert.equal(result.mastered, 1);
  assert.deepEqual(s, original);
});
