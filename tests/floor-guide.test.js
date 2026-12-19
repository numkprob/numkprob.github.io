import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNewSave } from '../games/tongtian/js/core/state.js';
import { buildItems } from '../games/tongtian/js/core/data.js';
import { FLOOR_GOALS, HSK_WORDS, floorStats } from '../games/tongtian/js/systems/floorGuide.js';

import { dexItems, summarize } from '../games/tongtian/js/systems/dex.js';
import { words, islands, seals, hasSeaPass } from '../games/tongtian/js/systems/cihai.js';
import { seaRoute } from '../games/tongtian/js/systems/seaRoute.js';
import { commitSea } from '../games/tongtian/js/ui/cihaiMap.js';
import { medal } from '../games/tongtian/js/ui/dex.js';

const read = file => JSON.parse(readFileSync(new URL('../games/tongtian/data/floor1/' + file + '.json', import.meta.url)));
const items = buildItems({ vocab: read('vocab'), hanzi: read('hanzi'), syllables: read('syllables'), grammar: read('grammar') });

test('学習案内は第1層の収録語を漢字・発音・文法と分け、目標語数と混同しない', () => {
  const stats = floorStats(createNewSave(), { items });
  assert.deepEqual(stats, { word: 438, hanzi: 24, syllable: 32, grammar: 16, learned: 0, mastered: 0 });
  assert.equal(FLOOR_GOALS.length, 10);
  assert.equal(FLOOR_GOALS[0].words, 500);
  assert.equal(FLOOR_GOALS[9].words, 5000);
  assert.deepEqual(HSK_WORDS, [300, 500, 1000, 2000, 3600, 5400]);
});

test('同じ語は一度だけ数え、習熟は図鑑と同じ判定。閲覧で記録を変えない', () => {
  const s = createNewSave();
  s.srs['f1-w-0001'] = { meaning: { stage: 4 }, reading: { stage: 2 } };
  s.srs['f1-w-0002'] = { meaning: { stage: 4 }, reading: { stage: 6 }, writing: { stage: 4 }, listening: { stage: 5 } };
  const original = structuredClone(s);
  const result = floorStats(s, { items });
  assert.equal(result.learned, 2);
  assert.equal(result.mastered, 1);
  assert.deepEqual(s, original);
});

test('図鑑と層目標は未解放から全438語を数え、未回答の技能は段階0', () => {
  const s = createNewSave();
  const list = () => dexItems(s, { items }, ['word']);
  assert.equal(seaRoute(s), null);
  assert.equal(list().filter(x => !x.item.island).length, 138);
  assert.equal(new Set(list().map(x => x.item.hanzi)).size, 438);
  assert.equal(list().filter(x => x.item.island).length, 300);
  assert.ok(list().every(x => x.item.examples[0].zh && x.item.examples[0].ja && x.item.pinyin));
  s.story.flags.taotieDefeated = true;
  s.srs['f1-w-0001'] = { meaning: { stage: 6 }, reading: { stage: 6 } };
  const pair = s.cihai.records[words[0].id] = { meaning: { stage: 5 } };
  assert.deepEqual(list().filter(x => x.learned).map(x => x.stage), [0, 0]);
  pair.reading = { stage: 4 };
  const before = structuredClone(s);
  assert.deepEqual(summarize(list()), { have: 2, total: 438, mastered: 1 });
  assert.equal(floorStats(s, { items }).mastered, 1);
  assert.deepEqual(s, before);
});

test('島印は習熟と独立。最後の片方に正解するたびに銅、銀、金。入場は全島銅', () => {
  const s = createNewSave();
  s.story.flags.taotieDefeated = true;
  const records = s.cihai.records;
  const hit = { stage: 1, correct: 1 };
  assert.equal(hasSeaPass(s), false);
  for (const island of islands) {
    const group = words.filter(w => w.island === island.id);
    const rank = () => seals(records).stamps.find(x => x.id === island.id).rank;
    group.forEach((w, i) => {
      records[w.id] = { meaning: hit, reading: { correct: 0 } };
      if ([4,14,group.length-1].includes(i)) assert.equal(rank(), i === 4 ? 0 : i === 14 ? 1 : 2);
      records[w.id].reading = hit;
      if (i === 4) {
        assert.equal(rank(), 1);
        assert.ok(hasSeaPass(s));
        assert.equal(seaRoute(s).ready, island === islands.at(-1));
      }
      if (i === 14) assert.equal(rank(), 2);
    });
    assert.equal(rank(), 3);
  }
  assert.equal(seals(records).total, 24);
  assert.equal(floorStats(s, { items }).mastered, 0);
});

test('銅印の保存失敗で途中の問題・実績・デイリーも元に戻り、再試行で1回分だけ保存', () => {
  const state = createNewSave();
  state.story.flags.taotieDefeated = true;
  const pair = { meaning: { correct: 1 }, reading: { correct: 1 } };
  for (const w of words.slice(0,4)) state.cihai.records[w.id] = pair;
  state.cihai.session = { queue: [{ id: words[4].id, skill: 'reading' }], mode: 'review', index: 0 };
  const before = structuredClone(state);
  const next = { records: { ...state.cihai.records, [words[4].id]: pair }, session: null };
  const game = { state, save() { state.achievements['word-all'] = 123; return false; } };
  assert.equal(commitSea(game, next, Date.now()), false);
  assert.deepEqual(state, before);
  game.save = () => true;
  assert.ok(commitSea(game, next, Date.now()));
  assert.equal(state.learning.daily.seaReviewed, 1);
  assert.equal(seals(state.cihai.records).total, 1);
});

test('実績は初回・反復・制覇の3色で全IDに対応', () => {
  const ids = read('achievements').map(a => a.id);
  assert.deepEqual(['lesson-1','lesson-10','lesson-all'].map(medal), ['銅','銀','金']);
  assert.ok(ids.every(id => ['銅','銀','金'].includes(medal(id))));
});
