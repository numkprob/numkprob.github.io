// 通天塔：殷墟の市場の店番（設計書 5.7 D、段階4-6）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNewSave } from '../games/tongtian/js/core/state.js';
import { buildItems } from '../games/tongtian/js/core/data.js';
import { newRecord } from '../games/tongtian/js/core/srs.js';
import {
  canPlay, availableGoods, availableNumbers, makeOrder, answerOrder, finishSession, marketOf, COINS_PER, STREAK_MAX,
} from '../games/tongtian/js/systems/market.js';

const floor = (f) => JSON.parse(readFileSync(new URL(`../games/tongtian/data/floor1/${f}`, import.meta.url), 'utf8'));
const items = buildItems({ vocab: floor('vocab.json'), syllables: floor('syllables.json'), hanzi: floor('hanzi.json'), grammar: floor('grammar.json') });
const data = { items, market: floor('market.json') };
const T0 = Date.UTC(2026, 11, 14, 3);

function learnedSave() {
  const s = createNewSave();
  s.story.flags.a4Arrived = true;
  for (const it of items.values()) if (it.kind === 'word') s.srs[it.id] = { meaning: newRecord(T0), listening: newRecord(T0) };
  return s;
}

test('市場に着いて、品物・数・「要」を学ぶと店番ができる', () => {
  const s = createNewSave();
  assert.equal(canPlay(s, data).ok, false);
  s.story.flags.a4Arrived = true;
  assert.match(canPlay(s, data).reason, /品物/);
  assert.equal(canPlay(learnedSave(), data).ok, true);
  assert.equal(availableGoods(learnedSave(), data).length, 8);
  assert.deepEqual(availableNumbers(learnedSave(), data).map((x) => x.item.hanzi).slice(0, 3), ['一', '两', '三']);
});

test('注文の文と答え：品物と数が文と合い、選択肢は4つでかぶらない', () => {
  const s = learnedSave();
  let seed = 1;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 200; i++) {
    const o = makeOrder(s, data, rand);
    assert.ok(o.zh.includes(o.good.item.hanzi) && o.zh.includes(o.num.item.hanzi + o.good.unit.hanzi), o.zh);
    assert.ok(o.pinyin.toLowerCase().includes(o.good.item.pinyin.toLowerCase()), o.pinyin);
    assert.equal(o.choices.length, 4);
    assert.equal(new Set(o.choices.map((c) => c.label)).size, 4);
    const c = o.choices[o.answer];
    assert.deepEqual([c.good.word, c.n], [o.good.word, o.num.n]);
    assert.ok(!o.zh.includes('二个'), '2は「两」');
  }
});

test('正しく売ると铜钱。続けて当てるほど増え、まちがえると連続が切れる。答えは語の記録に入る', () => {
  const s = learnedSave();
  const o = makeOrder(s, data, () => 0.3);
  let r = answerOrder(s, o, { correct: true, ms: 2000, streak: 0, now: T0 });
  assert.deepEqual(r, { coins: COINS_PER, streak: 1 });
  r = answerOrder(s, o, { correct: true, ms: 2000, streak: 1, now: T0 });
  assert.equal(r.coins, COINS_PER + 1);
  assert.equal(answerOrder(s, o, { correct: true, ms: 2000, streak: 20, now: T0 }).coins, COINS_PER + STREAK_MAX);
  assert.deepEqual(answerOrder(s, o, { correct: false, ms: 2000, streak: 3, now: T0 }), { coins: 0, streak: 0 });
  assert.equal(s.srs[o.good.word].listening.hist.length, 4);
  assert.equal(s.srs[o.num.id].listening.hist.length, 4);
  answerOrder(s, o, { correct: true, ms: 2000, audio: false, streak: 0, now: T0 });
  assert.equal(s.srs[o.good.word].meaning.hist.length, 1, '声がないときは意味の記録');
  finishSession(s, 6);
  assert.deepEqual([marketOf(s).played, marketOf(s).best, marketOf(s).served], [1, 6, 4]);
});
