import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNewSave } from '../games/tongtian/js/core/state.js';
import { ensureThreads, next, choose } from '../games/tongtian/js/systems/chat.js';
import { campAction } from '../games/tongtian/js/ui/base.js';

const load = file => JSON.parse(readFileSync(new URL('../games/tongtian/data/floor1/' + file + '.json', import.meta.url), 'utf8'));
const data = { lessonById: new Map(load('lessons').map(l => [l.id, l])) };
function setup(n) {
  const s = createNewSave();
  s.story.chapter = n;
  const c = load('dialogues/chapter' + n);
  ensureThreads(s, c);
  return { s, c, action: () => campAction(s, data, c) };
}

test('第2章は林晓阳の伝音・返信が鐘の探索より先。表示で既読にならない', () => {
  const { s, c, action } = setup(2);
  assert.equal(action().screen, 'chat');
  assert.equal(action().id, 'xiaoyang');
  assert.equal(s.chat.threads.xiaoyang.unread, true);
  next(s, c, 'xiaoyang');
  assert.equal(action().kind, 'reply');
  choose(s, c, 'xiaoyang', 0);
  while (next(s, c, 'xiaoyang').kind === 'shown') {}
  assert.equal(action().screen, 'explore');
  assert.match(action().note, /鐘/);
  s.story.flags.a1BellSeen = true;
  assert.equal(action().screen, 'scene');
  assert.equal(action().id, 'suyun');
});

test('物語で必要な竹简は対面と伝音それぞれの相手へ戻る', () => {
  for (const [n, at, lessonId, returnTo] of [[0, 'g01', 'f1-l-00', 'scene'], [7, 'g701', 'f1-l-39', 'chat']]) {
    const { s, action } = setup(n);
    s.chat.threads.bai.at = at;
    assert.equal(action().screen, 'learn');
    assert.deepEqual(action().params, { lessonId, returnTo, returnParams: { thread: 'bai' } });
  }
});

test('饕餮戦後は白先生の伝音を優先し、会話が終われば词海を案内する', () => {
  const { s, action } = setup(8);
  s.story.flags.taotieDefeated = true;
  s.chat.threads.bai.at = 'b806';
  assert.equal(action().kind, 'ready');
  s.chat.threads.bai.done = true;
  assert.equal(action().screen, 'cihai');
});
