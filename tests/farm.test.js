// 通天塔：声調ファーム（設計書 5.7 A、段階4-2・4-3）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNewSave } from '../games/tongtian/js/core/state.js';
import { buildItems } from '../games/tongtian/js/core/data.js';
import { newRecord } from '../games/tongtian/js/core/srs.js';
import { sandhiTones } from '../games/tongtian/js/core/pinyin.js';
import {
  cropsOf, farmOf, availableCrops, isTierOpen, plant, answerPlot, harvest, GROW_STEPS, SEED_YIELD,
  weakMult, priceOf, tickFarm, AUTO_GROW_MS, masteredCrops, buyUpgrade, upgradeCost, buyFertilizer,
  questionFor, sandhiQuestion, suggestCrop, trialStatus, trialQuestions, finishTrial, TRIALS, recordAnswer,
} from '../games/tongtian/js/systems/toneFarm.js';
import { ratesOf } from '../games/tongtian/js/systems/training.js';

const floor = (f) => JSON.parse(readFileSync(new URL(`../games/tongtian/data/floor1/${f}`, import.meta.url), 'utf8'));
const items = buildItems({ vocab: floor('vocab.json'), syllables: floor('syllables.json'), hanzi: floor('hanzi.json'), grammar: floor('grammar.json') });
const data = { items, farm: floor('farm.json') };
const T0 = Date.UTC(2026, 11, 14, 3);
const rand = () => 0.42;

/** すべての音・語を学んだセーブ */
function learnedSave() {
  const s = createNewSave();
  s.story.flags.suyunJoined = true;
  for (const it of items.values()) if (it.kind === 'syllable' || it.kind === 'word') s.srs[it.id] = { tone: newRecord(T0), hear: newRecord(T0), reading: newRecord(T0) };
  s.inventory.materials.yinZhong = 10;
  return s;
}

test('作物：2音節の組み合わせは20通り（4声×軽声を含む5通り）がそろう', () => {
  const crops = [...cropsOf(data).values()];
  const combos = new Set(crops.filter((c) => c.tier === 'pairs').map((c) => c.tones.join('+')));
  for (let a = 1; a <= 4; a++) for (let b = 1; b <= 5; b++) assert.ok(combos.has(`${a}+${b}`), `${a}声＋${b === 5 ? '軽声' : `${b}声`} の作物がない`);
  assert.ok(crops.filter((c) => c.tier === 'tones').length >= 20);
  assert.ok(crops.filter((c) => c.tier === 'sounds').length >= 10);
});

test('声調の変化：3声＋3声、不・一の変化', () => {
  assert.deepEqual(sandhiTones('ni3 hao3'), [2, 3]);
  assert.deepEqual(sandhiTones('bu4 qu4'), [2, 4]);
  assert.deepEqual(sandhiTones('bu4 chi1'), [4, 1]);
  assert.deepEqual(sandhiTones('yi1 ge4'), [2, 4]);
  assert.deepEqual(sandhiTones('yi1 tian1'), [4, 1]);
  assert.deepEqual(sandhiTones('bu4 ke4 qi5'), [2, 4, 5]);
  const crop = cropsOf(data).get('sandhi:f1-c-107'); // 不去
  const q = sandhiQuestion(crop, rand);
  assert.deepEqual(q.choices[q.answer].tones, [2, 4]);
  assert.ok(q.choices.some((c) => c.tones.join() === '4,4'), '書き方のまま（4声＋4声）の選択肢がある');
  assert.equal(new Set(q.choices.map((c) => c.label)).size, q.choices.length);
  assert.equal(q.choices.length, 4);
});

test('まける作物は、学んだ音・語だけ。段階は収穫・試練で開く', () => {
  const s = createNewSave();
  s.story.flags.suyunJoined = true;
  assert.equal(availableCrops(s, data).length, 0);
  s.srs['f1-s-0001'] = { tone: newRecord(T0), reading: newRecord(T0) }; // 妈
  assert.deepEqual(availableCrops(s, data).map((c) => c.id), ['tones:f1-s-0001']);
  assert.equal(isTierOpen(s, 'sounds'), false);
  farmOf(s).harvests = 3;
  assert.equal(isTierOpen(s, 'sounds'), true);
  assert.equal(isTierOpen(s, 'pairs'), false);
  farmOf(s).trials.fourTones = T0;
  assert.equal(isTierOpen(s, 'pairs'), true);
});

test('まいて、3回当てると実り、収穫で铜钱と音の種が入る', () => {
  const s = learnedSave();
  assert.equal(farmOf(s).plots.length, 3);
  assert.equal(plant(s, data, 0, 'tones:f1-s-0002', T0).ok, true);
  assert.equal(s.inventory.materials.yinZhong, 9);
  assert.equal(plant(s, data, 0, 'tones:f1-s-0003', T0).ok, false, '植わっている畑にはまけない');
  assert.equal(plant(s, data, 1, 'tones:f1-s-0002', T0).ok, false, '同じ作物は別の畑にもまけない');
  assert.equal(s.inventory.materials.yinZhong, 9, 'まけないときは種を使わない');
  assert.equal(harvest(s, data, 0, T0).ok, false, '実る前は収穫できない');
  answerPlot(s, data, 0, { correct: true, ms: 2000, skill: 'tone', now: T0 });
  answerPlot(s, data, 0, { correct: false, ms: 2000, skill: 'tone', now: T0 });
  assert.equal(farmOf(s).plots[0].growth, 1, 'まちがえると育たない');
  answerPlot(s, data, 0, { correct: true, ms: 2000, skill: 'tone', now: T0 });
  const r3 = answerPlot(s, data, 0, { correct: true, ms: 2000, skill: 'tone', now: T0 });
  assert.equal(r3.ripe, true);
  const coins = s.inventory.coins;
  const h = harvest(s, data, 0, T0);
  assert.equal(h.ok, true);
  assert.ok(h.coins >= 6);
  assert.equal(s.inventory.coins, coins + h.coins);
  assert.equal(s.inventory.materials.yinZhong, 9 + SEED_YIELD);
  assert.equal(farmOf(s).harvests, 1);
  assert.equal(farmOf(s).plots[0].crop, null);
  assert.equal(harvest(s, data, 0, T0).ok, false, '収穫済みの畑からは受け取れない');
  // 音節の作物の答えは、その音の声調の記録（間隔反復）に入る
  assert.equal(s.srs['f1-s-0002'].tone.hist.length, 4);
});

test('苦手な声調ほど高く売れ、肥料で1.5倍', () => {
  const s = learnedSave();
  const crop = cropsOf(data).get('tones:f1-s-0003'); // 3声
  assert.equal(weakMult(s, crop), 1);
  for (const ok of [false, false, true, false]) recordAnswer(s, crop, { correct: ok, ms: 3000, skill: 'tone', now: T0 });
  assert.equal(weakMult(s, crop), 1.8);
  const base = priceOf(s, crop, T0);
  assert.equal(base, Math.round(6 * 1.8));
  assert.equal(buyFertilizer(s, T0).ok, false, '铜钱がないと買えない');
  s.inventory.coins = 100;
  assert.equal(buyFertilizer(s, T0).ok, true);
  assert.equal(priceOf(s, crop, T0), Math.round(6 * 1.8 * 1.5));
  assert.ok(plant(s, data, 0, crop.id, T0).ok);
  farmOf(s).plots[0].growth = GROW_STEPS;
  assert.equal(harvest(s, data, 0, T0).coins, priceOf(s, crop, T0));
  assert.equal(buyFertilizer(s, T0).ok, false, '1日1回');
});

test('語から作った作物は、ファームの中に習熟度を持つ。習熟すると自動で育ち、放置収益も増える', () => {
  const s = learnedSave();
  farmOf(s).trials.fourTones = T0;
  const crop = cropsOf(data).get('pairs:f1-w-0060'); // 生日
  assert.ok(crop, '生日の作物');
  assert.deepEqual(crop.tones, [1, 4]);
  plant(s, data, 1, crop.id, T0);
  assert.equal(tickFarm(s, data, T0 + 5 * AUTO_GROW_MS), 0, '習熟していなければ自動では育たない');
  farmOf(s).records[crop.id] = { stage: 4, due: T0 + 1e9, hist: [1, 1, 1, 1] };
  const before = masteredCrops(s, data);
  assert.ok(before >= 1);
  tickFarm(s, data, T0 + 2 * AUTO_GROW_MS);
  assert.equal(farmOf(s).plots[1].growth, 2);
  tickFarm(s, data, T0 + 9 * AUTO_GROW_MS);
  assert.equal(farmOf(s).plots[1].growth, GROW_STEPS);
  assert.equal(ratesOf(s, data, 'toneFarm').count, before);
});

test('おまかせは期限・苦手の作物を先に選び、畑にあるものは選ばない', () => {
  const s = learnedSave();
  const due = cropsOf(data).get('tones:f1-s-0004');
  s.srs['f1-s-0004'].tone = { stage: 2, due: T0 - 1, hist: [1] };
  for (const id of Object.keys(s.srs)) if (id !== 'f1-s-0004') for (const r of Object.values(s.srs[id])) { r.due = T0 + 1e9; r.hist = [1]; }
  assert.equal(suggestCrop(s, data, T0, { tierId: 'tones', rand }).id, due.id);
  plant(s, data, 0, due.id, T0);
  assert.notEqual(suggestCrop(s, data, T0, { tierId: 'tones', rand }).id, due.id);
});

test('声がないときは、読み（字→ピンイン）の問題で育てる', () => {
  const crop = cropsOf(data).get('tones:f1-s-0002');
  const pool = { learned: [...items.values()], all: [...items.values()] };
  assert.equal(questionFor(crop, pool, { audio: true, rand }).skill, 'tone');
  assert.equal(questionFor(crop, pool, { audio: false, rand }).skill, 'reading');
  const pair = cropsOf(data).get('pairs:f1-w-0060');
  const q = questionFor(pair, pool, { audio: true, rand });
  assert.equal(q.skill, 'tone');
  assert.deepEqual(q.choices[q.answer].tones, [1, 4]);
});

test('強化：畑を広げると枚数が増え、最大で止まる', () => {
  const s = learnedSave();
  s.inventory.coins = 5000;
  let n = 0;
  while (upgradeCost(s, 'plots') !== null) { assert.equal(buyUpgrade(s, 'plots').ok, true); n++; }
  assert.equal(farmOf(s).plots.length, 3 + n);
  assert.equal(farmOf(s).plots.length, 9);
  assert.equal(buyUpgrade(s, 'plots').ok, false);
  const s2 = learnedSave();
  assert.equal(buyUpgrade(s2, 'water').ok, false, '铜钱が足りない');
});

test('試練：条件・問題の数・合格で段階が開き、褒美は初めての1回だけ', () => {
  const s = createNewSave();
  s.story.flags.suyunJoined = true;
  s.srs['f1-s-0001'] = { tone: newRecord(T0) };
  assert.equal(trialStatus(s, data, 'fourTones').ok, false, '作物が4つより少ない');
  for (const id of ['f1-s-0002', 'f1-s-0003', 'f1-s-0004']) s.srs[id] = { tone: newRecord(T0) };
  assert.equal(trialStatus(s, data, 'fourTones').ok, true);
  const pool = { learned: [...items.values()], all: [...items.values()] };
  const qs = trialQuestions(s, data, 'fourTones', pool, { rand });
  assert.equal(qs.length, TRIALS.fourTones.count);
  assert.equal(finishTrial(s, 'fourTones', 8, T0).passed, false);
  assert.equal(isTierOpen(s, 'pairs'), false);
  const r = finishTrial(s, 'fourTones', 9, T0);
  assert.deepEqual([r.passed, r.first], [true, true]);
  assert.equal(s.inventory.coins, 100);
  assert.equal(isTierOpen(s, 'pairs'), true);
  assert.equal(finishTrial(s, 'fourTones', 10, T0).first, false);
  assert.equal(s.inventory.coins, 100);
  assert.equal(trialStatus(s, data, 'sandhi').ok, false, '組み合わせの試練の前は受けられない');
});

test('変調の試練を越えると、ファームの放置収益が1.5倍', () => {
  const s = learnedSave();
  Object.assign(farmOf(s).trials, { fourTones: T0, pairs: T0 });
  assert.equal(trialStatus(s, data, 'sandhi').ok, true);
  const crop = availableCrops(s, data, 'pairs')[0];
  farmOf(s).records[crop.id] = { stage: 5, due: T0 + 1e9, hist: [1] };
  const before = ratesOf(s, data, 'toneFarm').coins;
  finishTrial(s, 'sandhi', 8, T0);
  assert.equal(ratesOf(s, data, 'toneFarm').coins, before * 1.5);
});
