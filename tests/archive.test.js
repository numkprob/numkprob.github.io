import test from 'node:test';
import assert from 'node:assert/strict';
import { memories, unitQueue } from '../games/tongtian/js/systems/archive.js';
import { createNewSave } from '../games/tongtian/js/core/state.js';

test('回想は過去と現在の発言・選んだ返信・既見の出来事限定。進行や報酬は不変', () => {
  const s = createNewSave();
  const script = { threads: { a: { nodes: { start: {}, unread: {} } } } };
  const area = { objects: ['seen', 'hidden'].map(id => ({ id, type: 'event' })) };
  const data = { chapterOrder: ['old', 'now', 'later'], chapters: { old: script, now: script, later: script }, areas: [area] };
  assert.deepEqual(memories(s, data), { stories: [], events: [] });
  s.chat = { chapter: 'now', past: { old: { a: { log: [{ n: 'start' }, { n: 'start', c: 1 }] } } },
    threads: { a: { log: [{ n: 'start' }], unread: true, at: 'unread' } } };
  s.explore.seen = { seen: true };
  const before = structuredClone(s);
  const { stories, events } = memories(s, data);
  assert.deepEqual(stories.map(x => x.log), [[{ n: 'start' }, { n: 'start', c: 1 }], [{ n: 'start' }]]);
  assert.deepEqual(events.map(x => x.event.id), ['seen']);
  assert.deepEqual(s, before);
});

test('単元復習は学習済みのみ。音声の有無と誤答に対応し、同じ項目は1問、予定変更なし', () => {
  const s = createNewSave();
  const data = { lessonById: new Map([['u', { items: ['a','b','a'] }]]),
    items: new Map([['a', { kind: 'word' }], ['b', { kind: 'grammar' }]]) };
  s.srs = { a: { meaning: { hist: [1] }, listening: { hist: [0] } }, b: { order: { hist: [] } } };
  assert.deepEqual(unitQueue(s, data, 'u', true), []);
  s.learning.lessons.u = 100;
  const before = structuredClone(s);
  for (const audio of [true, false]) {
    const q = unitQueue(s, data, 'u', audio, () => 0);
    assert.equal(q.length, 2);
    assert.equal(q.find(x => x.itemId === 'a').skill, audio ? 'listening' : 'meaning');
    assert.equal(q.find(x => x.itemId === 'b').skill, 'order');
  }
  assert.deepEqual(s, before);
});
