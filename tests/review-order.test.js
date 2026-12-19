import test from 'node:test';
import assert from 'node:assert/strict';
import { createNewSave, exportSave, importSave } from '../games/tongtian/js/core/state.js';
import { answerReviewSession, createReviewSession, orderReview, reviewQueue, today } from '../games/tongtian/js/systems/learning.js';

const now = 1765500000000;
const question = (itemId, skill = 'meaning', ok = 1) =>
  ({ itemId, skill, rec: { stage: 1, due: now, hist: [ok] } });
const ids = queue => queue.map(q => q.itemId);
const keys = queue => queue.map(q => q.itemId + '/' + q.skill).sort();

test('空・1問・同じ語だけでも全問を一度ずつ出し、入力は変更しない', () => {
  const a = question('a');
  for (const q of [[], [a], [a, question('a', 'reading'), question('a', 'tone')]]) {
    const original = structuredClone(q);
    assert.deepEqual(keys(orderReview(q, () => .95)), keys(original));
    assert.deepEqual(q, original);
  }
});

test('同じ対象でも順番は変わり、前回誤答の抽選の重みは通常の2倍', () => {
  const q = [question('a'), question('b', 'meaning', 0), question('c')];
  const draws = [.125, .375, .625, .875].map(n => orderReview(q, () => n));
  assert.deepEqual(draws.map(d => d[0].itemId), ['a', 'b', 'b', 'c']);
  for (const d of draws) assert.deepEqual(keys(d), keys(q));
});

test('同じ語の別スキルの間隔を空け、終盤に同じ語が固まるのを防ぐ', () => {
  const q = ['a','a','a','b','c','d','e'].map((id, i) => question(id, String(i)));
  assert.deepEqual(ids(orderReview(q, () => 0)), ['a','b','c','a','d','e','a']);
  for (const n of [0, .25, .5, .75, .99]) {
    const ordered = ids(orderReview(q.slice(0, 5), () => n));
    assert.ok(ordered.every((id, i) => id !== ordered[i - 1]));
  }
});

test('20語を選ぶ前に技能をまとめ、期限超過・前回誤答・音声を考慮する', () => {
  const s = createNewSave();
  for (let i = 0; i < 25; i++) {
    s.srs[i] = Object.fromEntries(['meaning', 'writing', 'reading', 'listening'].map(skill =>
      [skill, { stage: 1, due: i < 19 ? now - 3600000 : now, hist: [1] }]));
  }
  s.srs.weak = { meaning: { stage: 1, due: now, hist: [0] } };
  s.srs.skip = { listening: { stage: 1, due: now, hist: [0] }, reading: { stage: 1, due: now + 1, hist: [0] } };
  const queue = random => reviewQueue(s, now, { audio: false, random });
  for (const draw of [0, .99]) {
    const selected = queue(() => draw);
    assert.equal(selected.length, 20);
    assert.deepEqual(ids(selected).sort(), ['weak', ...Array.from({ length: 19 }, (_, i) => String(i))].sort());
    assert.ok(selected.every(q => q.skill !== 'listening'));
  }
  assert.notDeepEqual(keys(queue(() => 0)), keys(queue(() => .99)));
});

test('候補が1語なら1問。誤答で再び期限が来ても別の技能に順番が回る', () => {
  const s = createNewSave();
  const skills = ['meaning', 'writing', 'listening', 'reading'];
  s.srs.a = Object.fromEntries(skills.map(skill => [skill, question('a', skill, 0).rec]));
  const seen = [];
  for (let i = 0; i < 4; i++) {
    const time = now + i * 600000;
    const session = s.learning.reviewSession = createReviewSession(s, time, { random: () => .99 });
    assert.equal(session.queue.length, 1);
    seen.push(session.queue[0].skill);
    assert.ok(answerReviewSession(s, session, 0, false, 5000, time));
  }
  assert.deepEqual(seen.sort(), skills.sort());
});

test('旧版v4の150問を保持し、151問目以降と中断再開は回答を重複計上しない', () => {
  const old = createNewSave();
  old.version = 4;
  delete old.learning.reviewSession;
  today(old, now).reviewed = 150;
  delete old.learning.daily.practiced;
  delete old.learning.daily.seaReviewed;
  for (const id of ['a', 'b']) old.srs[id] = { meaning: question(id).rec };
  const s = importSave(exportSave(old));
  assert.deepEqual(s.srs, old.srs);
  assert.equal(s.learning.daily.practiced, 0);
  const session = s.learning.reviewSession = createReviewSession(s, now);
  assert.ok(answerReviewSession(s, session, 0, true, 5000, now));
  const resumed = importSave(exportSave(s));
  const saved = resumed.learning.reviewSession;
  assert.deepEqual(saved, session);
  assert.equal(answerReviewSession(resumed, saved, 0, true, 5000, now), false);
  assert.ok(answerReviewSession(resumed, saved, 1, false, 5000, now));
  assert.equal(today(resumed, now).reviewed, 152);
  assert.equal(resumed.stats.correct, 1);
  saved.answers[2] = true;
  assert.throws(() => importSave(exportSave(resumed)), /途中の復習記録/);
});

test('未学習・音声のみを除き、期限前の追加練習は正誤によらず予定と習熟を維持', () => {
  const s = createNewSave();
  const nextDay = now + 86400000;
  assert.equal(createReviewSession(s, now), null);
  s.srs.a = { listening: question('a').rec };
  assert.equal(createReviewSession(s, now, { audio: false }), null);
  for (const id of ['a', 'b']) {
    s.srs[id] ??= {};
    s.srs[id].reading = { ...question(id).rec, due: now + 1000 };
  }
  const before = structuredClone(s.srs);
  const session = s.learning.reviewSession = createReviewSession(s, now, { audio: false });
  assert.equal(session.mode, 'practice');
  assert.equal(session.queue.length, 2);
  assert.ok(session.queue.every(q => q.skill === 'reading'));
  assert.ok(answerReviewSession(s, session, 0, true, 500, now));
  assert.ok(answerReviewSession(s, session, 1, false, 5000, nextDay));
  assert.deepEqual(s.srs, before);
  assert.equal(s.stats.correct, 0);
  assert.equal(today(s, nextDay).practiced, 1);
  assert.equal(today(s, nextDay).reviewed, 0);
  assert.equal(createReviewSession(s, nextDay, { audio: false }).mode, 'review');
});
