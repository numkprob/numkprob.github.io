// 通天塔：放置収益（設計書 4.9）と修行場の開き方（段階4-1）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newIdle, accrue, stashOf, collect, IDLE_CAP_HOURS } from '../games/tongtian/js/systems/idle.js';
import { createNewSave } from '../games/tongtian/js/core/state.js';
import { isOpen, anyOpen, openPlace, tickIdle, ratesOf, totalStashCoins, placeState } from '../games/tongtian/js/systems/training.js';

const HOUR = 3600 * 1000;
const T0 = Date.UTC(2026, 11, 14);
const rates = { coins: 10, materials: { yinZhong: 0.5 } };

test('初めて数えるときは、数え始めるだけ', () => {
  const idle = newIdle();
  assert.equal(accrue(idle, T0, rates), 0);
  assert.equal(idle.last, T0);
  assert.equal(stashOf(idle).coins, 0);
});

test('時間に比例してたまり、8時間ぶんで止まる', () => {
  const idle = newIdle();
  accrue(idle, T0, rates);
  accrue(idle, T0 + 3 * HOUR, rates);
  assert.equal(stashOf(idle).coins, 30);
  assert.equal(stashOf(idle).materials.yinZhong, 1); // 1.5 → 切り捨て
  accrue(idle, T0 + 30 * HOUR, rates);
  const s = stashOf(idle);
  assert.equal(s.coins, 10 * IDLE_CAP_HOURS);
  assert.equal(s.full, true);
});

test('受け取ると持ち物に入り、端数は箱に残り、また数え始める', () => {
  const state = createNewSave();
  const idle = newIdle();
  accrue(idle, T0, rates);
  accrue(idle, T0 + 3 * HOUR, rates);
  const got = collect(state, idle);
  assert.deepEqual(got, { coins: 30, materials: { yinZhong: 1 } });
  assert.equal(state.inventory.coins, 30);
  assert.equal(state.inventory.materials.yinZhong, 1);
  assert.equal(idle.hours, 0);
  assert.ok(Math.abs(idle.materials.yinZhong - 0.5) < 1e-9);
  accrue(idle, T0 + 4 * HOUR, rates);
  assert.equal(stashOf(idle).materials.yinZhong, 1); // 0.5 + 0.5
});

test('修行場は担当の仲間が加わると開き、初めて開くと素材をもらう', () => {
  const state = createNewSave();
  assert.equal(anyOpen(state), false);
  state.story.flags.suyunJoined = true;
  assert.equal(isOpen(state, 'toneFarm'), true);
  assert.equal(isOpen(state, 'glyphForge'), false);
  assert.equal(totalStashCoins(state), null); // まだ行っていない
  assert.deepEqual(openPlace(state, 'toneFarm', T0), { yinZhong: 5 });
  assert.equal(state.inventory.materials.yinZhong, 5);
  assert.equal(openPlace(state, 'toneFarm', T0 + 1), null); // 2回目はもらわない
});

test('習熟した項目がなければ生産しない。習熟2件までは従来の量を生産する', () => {
  const state = createNewSave();
  state.story.flags.suyunJoined = true;
  // 音節の項目（s2 は聞き分けもある）。作物は 四声 s1・s2・s3 と 聞き分け s2
  const data = { items: new Map([
    ['s1', { id: 's1', kind: 'syllable', hanzi: '妈', pinyin: 'mā', pinyinNum: 'ma1', tone: 1, meaning: ['母'] }],
    ['s2', { id: 's2', kind: 'syllable', hanzi: '知', pinyin: 'zhī', pinyinNum: 'zhi1', tone: 1, confuse: ['zi1'], meaning: ['知る'] }],
    ['s3', { id: 's3', kind: 'syllable', hanzi: '马', pinyin: 'mǎ', pinyinNum: 'ma3', tone: 3, meaning: ['馬'] }],
  ]) };
  openPlace(state, 'toneFarm', T0);
  tickIdle(state, data, T0 + 2 * HOUR);
  assert.equal(totalStashCoins(state), 0);
  assert.equal(placeState(state, 'toneFarm').idle.hours, 0);
  state.srs['s1'] = { tone: { stage: 4, due: T0, hist: [] } };
  state.minigames.toneFarm.harvests = 3; // 聞き分けの段階を開く
  state.srs['s2'] = { tone: { stage: 2, due: T0, hist: [] }, hear: { stage: 5, due: T0, hist: [] } };
  state.srs['s3'] = { tone: { stage: 3, due: T0, hist: [] } };
  assert.equal(ratesOf(state, data, 'toneFarm').count, 2);
  tickIdle(state, data, T0 + 4 * HOUR);
  assert.equal(totalStashCoins(state), 2 * 2 * 2); // 2つ × 2銅銭 × 2時間
  assert.equal(placeState(state, 'toneFarm').idle.hours, 2);
});

test('旧版の空の満杯箱は復帰し、端数や既存の報酬は減らない', () => {
  const idle = { ...newIdle(), hours: 8, last: T0, materials: { yinZhong: 0 } };
  accrue(idle, T0 + HOUR, rates);
  assert.equal(idle.hours, 1);
  assert.equal(idle.coins, 10);
  const old = { ...idle, hours: 8, coins: 512.25 };
  accrue(old, T0 + 2 * HOUR, rates);
  assert.deepEqual(collect(createNewSave(), old), { coins: 512, materials: {} });
  assert.equal(old.coins, 0.25);
  assert.equal(old.materials.yinZhong, 0.5);
});

test('時計を戻して同じ時間を二重に受け取れない', () => {
  const idle = { ...newIdle(), last: T0 };
  for (const t of [2, 1, 2]) accrue(idle, T0 + t * HOUR, rates);
  assert.equal(idle.coins, 20);
});

test('工房の基本生産量は習熟3字まで等倍、以降は増分が4分の1、15字で最大。悟りは別枠', () => {
  const state = createNewSave();
  const data = { items: new Map() };
  for (let i = 1; i <= 24; i++) {
    data.items.set(i, { id: i, kind: 'hanzi' });
    state.srs[i] = { meaning: { stage: 4 } };
    const rate = ratesOf(state, data, 'glyphForge');
    assert.equal(rate.count, i);
    if (i <= 3) assert.equal(rate.coins, 2 * i);
    if (i === 4) assert.equal(rate.coins, 6.5);
    if (i >= 15) assert.equal(rate.coins, 12);
  }
  state.story.flags.gumoJoined = true;
  openPlace(state, 'glyphForge', T0);
  tickIdle(state, data, T0 + 12 * HOUR);
  const idle = placeState(state, 'glyphForge').idle;
  assert.deepEqual(collect(state, idle), { coins: 96, materials: { moDing: 4, jiaguPian: 2 } });
  state.rinne = { wu: 10 };
  assert.equal(ratesOf(state, data, 'glyphForge').coins, 24);
});
