import test from 'node:test';
import assert from 'node:assert/strict';
import { createNewSave, importSave, loadGame, saveGame } from '../games/tongtian/js/core/state.js';
import { dayKey, newRecord } from '../games/tongtian/js/core/srs.js';
import { dailyTaskRecords, dailyTaskStatus } from '../games/tongtian/js/systems/dailyTasks.js';
import { answerPractice, answerReviewSession, createReviewSession, today } from '../games/tongtian/js/systems/learning.js';
import { answerOrder } from '../games/tongtian/js/systems/market.js';
import { collectStash, placeState } from '../games/tongtian/js/systems/training.js';
import { farmOf, GROW_STEPS, harvest } from '../games/tongtian/js/systems/toneFarm.js';

const day = date => new Date(2026, 11, date, 12).getTime();
const now = day(19);

function storage(t) {
  const values = new Map();
  let fails = false;
  t.mock.method(console, 'warn', () => {});
  const previous = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem(key, value) {
      if (fails) throw new Error('simulated full storage');
      values.set(key, value);
    },
  };
  t.after(() => { globalThis.localStorage = previous; });
  return { fail: value => { fails = value; } };
}

test('通常・期限分の戦闘・追加練習・词海を合計し、誤答・再送・達成後の回答・再開を扱う', t => {
  storage(t);
  const state = createNewSave();
  state.settings.reviewGoal = 4;
  state.srs.a = { meaning: { ...newRecord(now), due: now } };
  state.srs.b = { meaning: { ...newRecord(now), due: now } };
  answerPractice(state, 'b', 'meaning', false, 300, now);
  const session = state.learning.reviewSession = createReviewSession(state, now);
  assert.ok(answerReviewSession(state, session, 0, false, 300, now));
  assert.equal(answerReviewSession(state, session, 0, false, 300, now), false);
  const extra = state.learning.reviewSession = createReviewSession(state, now);
  assert.equal(extra.mode, 'practice');
  assert.ok(answerReviewSession(state, extra, 0, false, 300, now));
  today(state, now).seaReviewed++;
  assert.ok(saveGame(state, undefined, now));
  let reopened = loadGame().state;
  assert.deepEqual(dailyTaskStatus(reopened, now),
    { target: 4, review: true, harvest: false, answered: 4, marks: 1, decorated: false });
  const next = reopened.learning.reviewSession = createReviewSession(reopened, now);
  assert.ok(answerReviewSession(reopened, next, 0, true, 300, now));
  assert.ok(saveGame(reopened, undefined, now));
  reopened = loadGame().state;
  assert.equal(dailyTaskStatus(reopened, now).answered, 5);
  assert.equal(dailyTaskStatus(reopened, now).marks, 1);
});

test('設定は翌日から反映され、日付をまたいだ保存とv5移行で二重・過去日付与しない', t => {
  storage(t);
  const old = createNewSave();
  old.version = 5;
  delete old.dailyTasks;
  delete old.settings.reviewGoal;
  old.learning.daily = { day: dayKey(now), reviewed: 20, newLearned: 7, practiced: 1, seaReviewed: 1 };
  old.minigames.toneFarm = { harvests: 100 };
  const state = importSave(JSON.stringify(old));
  assert.equal(state.version, 6);
  assert.equal(state.learning.daily.newLearned, 7);
  const migrationDay = day(20);
  const stale = importSave(JSON.stringify(old));
  assert.ok(saveGame(stale, undefined, migrationDay));
  assert.equal(dailyTaskStatus(stale, migrationDay).marks, 0);
  state.dailyTasks = dailyTaskRecords(state, now);
  state.settings.reviewGoal = 35;
  assert.ok(saveGame(state, undefined, now));
  const reopened = loadGame().state;
  assert.equal(dailyTaskStatus(reopened, now).target, 20);
  assert.equal(dailyTaskStatus(reopened, now).review, true);
  assert.equal(dailyTaskStatus(reopened, now).harvest, false);
  assert.equal(dailyTaskStatus(reopened, migrationDay).target, 35);
  assert.equal(dailyTaskStatus(reopened, migrationDay).answered, 0);
  assert.equal(dailyTaskStatus(reopened, migrationDay).review, false);
  assert.equal(dailyTaskStatus(reopened, day(22)).marks, 1);
});

test('畑だけが収穫タスクになり、複数の畑でも同日1印。保存成功時に9→10で解放', t => {
  const store = storage(t);
  const state = createNewSave();
  const data = { items: new Map([['ma', { id: 'ma', kind: 'syllable', tone: 1 }]]) };
  const farm = farmOf(state);
  const idle = placeState(state, 'toneFarm').idle;
  idle.coins = 10;
  collectStash(state, 'toneFarm');
  assert.ok(saveGame(state, undefined, now));
  assert.equal(dailyTaskStatus(state, now).harvest, false);
  for (const date of [1, 3, 6, 8, 10]) {
    today(state, day(date)).reviewed = 20;
    today(state, day(date)).harvested = date !== 10;
    assert.ok(saveGame(state, undefined, day(date)));
  }
  assert.equal(dailyTaskStatus(state, now).marks, 9);
  for (const index of [0, 1]) {
    farm.plots[index] = { crop: 'tones:ma', growth: GROW_STEPS, at: 0 };
    assert.ok(harvest(state, data, index, now).ok);
    assert.equal(harvest(state, data, index, now).ok, false);
  }
  store.fail(true);
  assert.equal(saveGame(state, undefined, now), false);
  assert.equal(dailyTaskStatus(state, now).decorated, false);
  assert.equal(dailyTaskStatus(loadGame().state, now).marks, 9);
  store.fail(false);
  assert.ok(saveGame(state, undefined, now));
  assert.ok(saveGame(state, undefined, now));
  const status = dailyTaskStatus(loadGame().state, now);
  assert.equal(status.marks, 10);
  assert.equal(status.decorated, true);
  assert.equal(status.harvest, true);
  assert.equal(dailyTaskStatus(loadGame().state, day(25)).decorated, true);
});

test('店番の1解答で品物と数の両方を復習しても1問として数える', () => {
  const state = createNewSave();
  const due = () => ({ meaning: { ...newRecord(now), due: now } });
  state.srs.apple = due();
  state.srs.two = due();
  answerOrder(state, { good: { word: 'apple' }, num: { id: 'two' } }, { correct: true, ms: 300, audio: false, now });
  assert.equal(today(state, now).reviewed, 1);
  assert.equal(state.srs.apple.meaning.stage, 1);
  assert.equal(state.srs.two.meaning.stage, 1);
});
