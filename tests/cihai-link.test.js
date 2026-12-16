import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNewSave, exportSave, importSave } from '../games/tongtian/js/core/state.js';
import { reviewLink, battlePick, battleQuestion, battleAnswer } from '../games/tongtian/js/systems/cihaiLink.js';
import { rinneBattleOpts } from '../games/tongtian/js/systems/rinne.js';
import { words } from '../games/tongtian/js/systems/cihai.js';

const [a, b] = words;
const rec = due => ({ stage: 3, total: 3, correct: 3, due, hist: [1, 1, 1] });
function setup() {
  const s = createNewSave();
  s.story.flags.taotieDefeated = true;
  s.cihai.records[a.id] = { meaning: rec(100), reading: rec(100) };
  return s;
}

test('未撃破・未学習には入口なし。復習は2種類でも1語で数える', () => {
  const s = setup();
  assert.equal(reviewLink(s, 99), null);
  assert.deepEqual(reviewLink(s, 100), { label: '復習 1語', params: { reviewDue: true } });
  s.story.flags.taotieDefeated = false;
  assert.equal(reviewLink(s, 100), null);
  assert.equal(battlePick(s, null, null, 100), null);
  s.story.flags.taotieDefeated = true;
  s.cihai.records = {};
  assert.equal(battlePick(s, null, null, 100), null);
});

test('中断位置と本編の復習・レベル・実績を維持。戦闘正解を保存して復元', () => {
  const s = setup();
  s.cihai.session = { index: 0, mode: 'review', queue: [{ id: a.id, skill: 'meaning' }] };
  assert.ok(reviewLink(s, 100).params.study);
  const before = structuredClone(s);
  const pick = battlePick(s, null, null, 100);
  assert.equal(pick.skill, 'reading');
  assert.equal(battleAnswer(s, pick, true, 4000, 100), 3);
  assert.equal(s.cihai.records[a.id].reading.stage, 4);
  assert.deepEqual(importSave(exportSave(s)), s);
  before.cihai.records[a.id].reading = s.cihai.records[a.id].reading;
  assert.deepEqual(s, before);
});

test('輪回の縛り、期限と直近誤答の優先、期限前の練習', () => {
  const s = setup();
  for (const mods of [{ type: true }, { listen: true }]) {
    assert.equal(battlePick(s, rinneBattleOpts(1, mods), null, 100), null);
  }
  const opts = rinneBattleOpts(1, { half: true });
  const early = battlePick(s, opts, null, 99);
  battleAnswer(s, early, true, 1000, 99);
  assert.equal(s.cihai.records[a.id].meaning.stage, 3);
  assert.equal(s.cihai.records[a.id].meaning.due, 100);
  s.cihai.records[b.id] = { reading: { ...rec(101), hist: [1,1,0], correct: 2 } };
  assert.equal(battlePick(s, opts, a.id, 100).word.id, a.id);
  const weak = battlePick(s, opts, null, 101);
  assert.equal(weak.word.id, b.id);
  battleAnswer(s, weak, false, 5000, 101);
  assert.equal(s.cihai.records[b.id].reading.stage, 1);
  assert.equal(battlePick(s, opts, b.id, 101).word.id, a.id);
});

test('全島の戦闘問題は正解が一つで意味と読みを表示できる', () => {
  const vocab = JSON.parse(readFileSync(new URL('../games/tongtian/data/floor1/vocab.json', import.meta.url)));
  const items = new Map(vocab.map(v => [v.id, v]));
  for (const word of words) for (const skill of ['meaning', 'reading']) {
    const q = battleQuestion({ word, skill }, {}, items);
    assert.equal(q.choices[q.answer].label, word[skill]);
    assert.equal(new Set(q.choices.map(c => c.label)).size, 3);
    assert.equal(q.reveal.pinyin, word.reading);
    assert.equal(q.reveal.ja, word.meaning);
  }
});
