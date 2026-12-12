// 传音の進行と竹简の記録のテスト：序章を最後まで通す（npm test で実行）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNewSave } from '../games/tongtian/js/core/state.js';
import { ensureThreads, next, choose, unreadCount, requiredLessons, openScenes } from '../games/tongtian/js/systems/chat.js';
import { finishLesson, isLessonLearned, today, reviewQueue } from '../games/tongtian/js/systems/learning.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../games/tongtian/data/floor1/${f}`, import.meta.url), 'utf8'));
const chapter = load('dialogues/chapter0.json');
const lessons = load('lessons.json');
const items = new Map([
  ...load('syllables.json').map((it) => [it.id, { ...it, kind: 'syllable' }]),
  ...load('vocab.json').map((it) => [it.id, { ...it, kind: 'word' }]),
]);
const NOW = Date.UTC(2026, 11, 12, 3, 0, 0);

/** スレッドを止まるところまで進める。pick：選択肢をどう選ぶか */
function runThread(state, tid, pick) {
  for (let guard = 0; guard < 200; guard++) {
    const r = next(state, chapter, tid);
    if (r.kind === 'choices') choose(state, chapter, tid, pick(r.node));
    else if (r.kind !== 'shown') return r;
  }
  throw new Error('進行が止まらない');
}
const natural = (node) => node.choices.findIndex((c) => c.grade === 'natural');
const learn = (state, id) => finishLesson(state, lessons.find((l) => l.id === id), items, [], NOW);

test('序章：自然な返事を選び続けると最後まで進み、報酬と親密度が入る', () => {
  const state = createNewSave();
  ensureThreads(state, chapter);
  // 白先生は会って話す場面（scene）なので、传音の未読には数えず「物語の続き」に出る
  assert.equal(unreadCount(state, chapter), 0);
  assert.deepEqual(openScenes(state, chapter), ['bai']);

  // 白先生：竹简の gate で止まる
  let r = runThread(state, 'bai', natural);
  assert.equal(r.kind, 'gate');
  assert.deepEqual(r.missing, ['f1-l-00', 'f1-l-01']);
  assert.deepEqual([...requiredLessons(state, chapter)], ['f1-l-00', 'f1-l-01']);

  learn(state, 'f1-l-00');
  learn(state, 'f1-l-01');
  r = runThread(state, 'bai', natural);
  assert.equal(r.kind, 'finished');
  assert.ok(state.chat.threads.xiaoyang, '晓阳のスレッドが開く');
  assert.deepEqual(openScenes(state, chapter), []);
  assert.equal(unreadCount(state, chapter), 1, '晓阳から传音が届いている');

  // 林晓阳：2つ目の gate で止まる
  r = runThread(state, 'xiaoyang', natural);
  assert.equal(r.kind, 'gate');
  assert.deepEqual(r.missing, ['f1-l-02']);
  learn(state, 'f1-l-02');
  r = runThread(state, 'xiaoyang', natural);
  assert.equal(r.kind, 'finished');

  assert.equal(state.story.chapter, 1);
  assert.equal(state.inventory.coins, 30);
  assert.equal(state.companions.xiaoyang.affinity, 18);
  assert.equal(state.companions.xiaoyang.level, 2);
  assert.equal(state.companions.bai, undefined, '白先生は仲間ではないので親密度なし');
});

test('間違えた返事でも先へ進み、親密度は上がらない', () => {
  const state = createNewSave();
  ensureThreads(state, chapter);
  for (const l of lessons) learn(state, l.id);
  const wrong = (node) => node.choices.findIndex((c) => c.grade === 'wrong');
  runThread(state, 'bai', wrong);
  const r = runThread(state, 'xiaoyang', wrong);
  assert.equal(r.kind, 'finished');
  assert.equal(state.story.chapter, 1);
  assert.equal(state.companions.xiaoyang, undefined);
});

test('セーブを書き出して読み直しても、途中から続けられる', async () => {
  const { exportSave, importSave } = await import('../games/tongtian/js/core/state.js');
  const state = createNewSave();
  ensureThreads(state, chapter);
  runThread(state, 'bai', natural); // gate で止まる
  const restored = importSave(exportSave(state));
  assert.equal(restored.chat.threads.bai.at, 'g01');
  assert.equal(next(restored, chapter, 'bai').kind, 'gate');
});

test('竹简で学ぶと全スキルの記録ができ、今日の数が増え、10分後に復習に出る', () => {
  const state = createNewSave();
  const lesson = lessons.find((l) => l.id === 'f1-l-01');
  finishLesson(state, lesson, items, [{ itemId: 'f1-w-0003', skill: 'meaning', correct: true, ms: 4000 }], NOW);
  assert.ok(isLessonLearned(state, 'f1-l-01'));
  assert.equal(today(state, NOW).newLearned, 5);
  assert.deepEqual(Object.keys(state.srs['f1-w-0003']).sort(), ['listening', 'meaning', 'reading', 'writing']);
  assert.equal(state.srs['f1-w-0003'].meaning.stage, 1);
  assert.equal(reviewQueue(state, NOW).length, 0, '直後はまだ出ない');
  const later = NOW + 10 * 60 * 1000;
  assert.equal(reviewQueue(state, later).length, 20, '1回は20問まで');
  assert.equal(reviewQueue(state, later, { audio: false }).every((q) => q.skill !== 'listening'), true);
});
