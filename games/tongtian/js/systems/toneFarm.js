// ============================================================
// 声調ファーム（苏云の修行場。設計書 5.7 A）
// 畑に音の種をまき、音を聞いて声調を当てると育つ。3回当てると実り、収穫すると铜钱と音の種が入る。
// - 作物は、学んだ音・語から作る（竹简で学んだものだけ。設計書 4.4 と同じ決まり）。
// - 作物ごとに習熟度を持つ。音節の作物は、その音の声調・聞き分けの記録（間隔反復）そのもの。
//   語から作った作物は、ファームの中に記録を持つ。答え方は戦闘と同じ（期限前の正解は段階を上げない）。
// - 習熟（段階4以上）した作物は、まいておけば自動で育つ。放置収益も習熟した作物の数で決まる。
// - 苦手な声調・組み合わせの作物ほど高く売れる。
// - 段階：四声 → 聞き分け → 2音節の組み合わせ（20通り）→ 声調の変化。
// 画面を持たない計算だけの部品（tests/farm.test.js で確かめる）。
// ============================================================

import { newRecord, review, practice, isMastered, isDue, dayKey } from '../core/srs.js';
import { parseNum, sandhiTones, shuffle, TONE_LABELS } from '../core/pinyin.js';
import { makeQuestion, CHOICE_COUNT } from './quiz.js';
import { answerPractice, today } from './learning.js';
import { newIdle } from './idle.js';

export const GROW_STEPS = 3;            // 何回当てると実るか
export const SEED_COST = 1;             // まくのに使う音の種
export const SEED_YIELD = 2;            // 収穫でもらう音の種
export const AUTO_GROW_MS = 20 * 60 * 1000; // 習熟した作物が自動で1段育つ時間
export const FERTILIZER_COST = 40;      // 肥料（その日の収穫の铜钱が 1.5倍）
export const FERTILIZER_MULT = 1.5;
export const BASE_PLOTS = 3;

/**
 * 段階。unlock：開く条件（harvests＝収穫の回数、trial＝越えた試練）。
 * price：収穫の基本の铜钱。skill：音節の作物で記録する間隔反復のスキル。
 */
export const TIERS = [
  { id: 'tones', name: '四声', desc: '1音節の声調（1声〜4声）', price: 6, skill: 'tone', unlock: null },
  { id: 'sounds', name: '聞き分け', desc: 'zh と z、-n と -ng など、似た音', price: 8, skill: 'hear', unlock: { harvests: 3 } },
  { id: 'pairs', name: '2音節の組み合わせ', desc: '2つの音の声調（20通り）', price: 10, skill: 'tone', unlock: { trial: 'fourTones' } },
  { id: 'sandhi', name: '声調の変化', desc: '3声＋3声、一・不の変化', price: 12, skill: null, unlock: { trial: 'pairs' } },
];
export const TIER = Object.fromEntries(TIERS.map((t) => [t.id, t]));

/** 強化（铜钱で買う）。costs[i]＝レベル i から i+1 に上げる値段 */
export const UPGRADES = {
  plots: { name: '畑を広げる', desc: '畑が1枚増える', costs: [60, 100, 150, 220, 300, 400] },
  water: { name: '水やり', desc: '音をもう一度聞ける回数が増える（ゆっくりも聞ける）', costs: [80, 200] },
};
/** 水やりのレベルごとの「もう一度聞く」の回数と、ゆっくり聞けるか */
export const WATER = [{ replays: 1, slow: false }, { replays: 3, slow: true }, { replays: Infinity, slow: true }];

// ------------------------------------------------------------
// セーブ
// ------------------------------------------------------------

/** ファームのセーブ（state.minigames.toneFarm）。足りない項目を埋めて返す */
export function farmOf(state) {
  state.minigames.toneFarm ??= {};
  const f = state.minigames.toneFarm;
  f.idle ??= newIdle();
  f.level ??= { plots: 0, water: 0 };
  f.plots ??= [];
  while (f.plots.length < BASE_PLOTS + f.level.plots) f.plots.push({ crop: null, growth: 0, at: 0 });
  f.harvests ??= 0;
  f.records ??= {};   // 語から作った作物の習熟度（間隔反復の記録）
  f.classHist ??= {}; // 声調・組み合わせごとの正誤（直近10回。苦手の値段に使う）
  f.trials ??= {};    // 越えた試練（id → 越えた時刻）
  f.fertDay ??= '';
  return f;
}

// ------------------------------------------------------------
// 作物
// ------------------------------------------------------------

const cropCache = new WeakMap();

/**
 * 層のデータから作物の一覧を作る（Map：作物ID → 作物）。
 * 作物：{ id, tier, itemId（記録を持つ学習項目。なければ null）, words（学ぶ必要のある語）,
 *         hanzi, pinyin, pinyinNum, meaning, tone?, tones?, confuse?, actual?（変調後の声調）, cls（苦手を数える組） }
 */
export function cropsOf(data) {
  if (cropCache.has(data)) return cropCache.get(data);
  const crops = new Map();
  const add = (c) => crops.set(c.id, c);
  const items = [...data.items.values()];
  const pairHanzi = new Set();
  for (const it of items.filter((i) => i.kind === 'syllable')) {
    const base = { itemId: it.id, hanzi: it.hanzi, pinyin: it.pinyin, pinyinNum: it.pinyinNum, meaning: it.meaning };
    if (it.tone) {
      add({ ...base, id: `tones:${it.id}`, tier: 'tones', tone: it.tone, cls: `t${it.tone}` });
      if (it.confuse?.length) add({ ...base, id: `sounds:${it.id}`, tier: 'sounds', tone: it.tone, confuse: it.confuse, cls: `s:${it.id}` });
    } else if (it.tones?.length === 2) {
      add({ ...base, id: `pairs:${it.id}`, tier: 'pairs', tones: it.tones, cls: `p${it.tones.join('')}` });
      pairHanzi.add(it.hanzi);
    }
  }
  // 2音節の語（記号を含まないもの）も、組み合わせの作物にする
  for (const it of items.filter((i) => i.kind === 'word')) {
    const tones = parseNum(it.pinyinNum).map((s) => s.tone);
    if (tones.length !== 2 || tones[0] === 5 || pairHanzi.has(it.hanzi) || /[^一-鿿]/.test(it.hanzi)) continue;
    pairHanzi.add(it.hanzi);
    add({ id: `pairs:${it.id}`, tier: 'pairs', itemId: null, words: [it.id], hanzi: it.hanzi, pinyin: it.pinyin,
      pinyinNum: it.pinyinNum, meaning: it.meaning, tones, cls: `p${tones.join('')}` });
  }
  for (const c of data.farm?.crops ?? []) {
    const tones = parseNum(c.pinyinNum).map((s) => s.tone);
    if (c.tier === 'pairs') add({ ...c, id: `pairs:${c.id}`, itemId: null, words: c.words ?? [], tones, cls: `p${tones.join('')}` });
    else if (c.tier === 'sandhi') add({ ...c, id: `sandhi:${c.id}`, itemId: null, words: c.words ?? [], tones, actual: sandhiTones(c.pinyinNum), cls: `v:${c.id}` });
  }
  cropCache.set(data, crops);
  return crops;
}

/** その段階が開いているか */
export function isTierOpen(state, tierId) {
  const u = TIER[tierId].unlock;
  if (!u) return true;
  const f = farmOf(state);
  if (u.harvests) return f.harvests >= u.harvests;
  if (u.trial) return !!f.trials[u.trial];
  return false;
}

/** 開く条件の説明 */
export function unlockText(tierId) {
  const u = TIER[tierId].unlock;
  if (!u) return '';
  if (u.harvests) return `収穫を${u.harvests}回すると開く`;
  return `「${TRIALS[u.trial].name}」を越えると開く`;
}

/** 作物をまけるか（その元の音・語を竹简で学んでいるか） */
export function isLearned(state, crop) {
  if (crop.itemId) return !!state.srs[crop.itemId];
  return (crop.words ?? []).every((w) => !!state.srs[w]);
}

/** まける作物の一覧（段階が開いていて、学んだもの）。tierId で段階をしぼれる */
export function availableCrops(state, data, tierId = null) {
  return [...cropsOf(data).values()].filter((c) => (!tierId || c.tier === tierId) && isTierOpen(state, c.tier) && isLearned(state, c));
}

/** 作物の習熟度の記録（なければ null） */
export function recordOf(state, crop) {
  if (crop.itemId) return state.srs[crop.itemId]?.[TIER[crop.tier].skill] ?? null;
  return farmOf(state).records[crop.id] ?? null;
}

export const isCropMastered = (state, crop) => isMastered(recordOf(state, crop));

/** 習熟した作物の数（放置収益の元） */
export function masteredCrops(state, data) {
  return availableCrops(state, data).filter((c) => isCropMastered(state, c)).length;
}

// ------------------------------------------------------------
// 苦手と値段
// ------------------------------------------------------------

/** その作物の組（声調・組み合わせ）の正解率から、苦手の倍率（1.0〜2.0）。答えが3回より少なければ 1.0 */
export function weakMult(state, crop) {
  const hist = farmOf(state).classHist[crop.cls] ?? [];
  if (hist.length < 3) return 1;
  const acc = hist.reduce((a, b) => a + b, 0) / hist.length;
  return Math.round((1 + (1 - acc)) * 10) / 10;
}

export const isFertilized = (state, now) => farmOf(state).fertDay === dayKey(now);

/** 収穫の値段（铜钱）：段階の基本の値段 × 苦手の倍率 × 肥料 */
export function priceOf(state, crop, now) {
  return Math.round(TIER[crop.tier].price * weakMult(state, crop) * (isFertilized(state, now) ? FERTILIZER_MULT : 1));
}

// ------------------------------------------------------------
// まく・育てる・収穫する
// ------------------------------------------------------------

/** まく。戻り値：{ ok, reason } */
export function plant(state, data, plotIndex, cropId, now) {
  const f = farmOf(state);
  const plot = f.plots[plotIndex];
  if (!plot) return { ok: false, reason: '畑がない' };
  if (plot.crop) return { ok: false, reason: 'もう植わっている' };
  const crop = cropsOf(data).get(cropId);
  if (!crop || !availableCrops(state, data).includes(crop)) return { ok: false, reason: 'その種はまだまけない' };
  if (f.plots.some(p => p.crop === cropId)) return { ok: false, reason: 'その種はもう植わっている' };
  if ((state.inventory.materials.yinZhong ?? 0) < SEED_COST) return { ok: false, reason: '音の種が足りない' };
  state.inventory.materials.yinZhong -= SEED_COST;
  f.plots[plotIndex] = { crop: cropId, growth: 0, at: now };
  return { ok: true };
}

/**
 * おまかせで、まく種を選ぶ。期限が来た・苦手・まだ答えていない作物を先に、畑にない作物から。
 * tierId を渡すと、その段階からだけ選ぶ。
 */
export function suggestCrop(state, data, now, { tierId = null, rand = Math.random } = {}) {
  const planted = new Set(farmOf(state).plots.map((p) => p.crop));
  const list = availableCrops(state, data, tierId).filter((c) => !planted.has(c.id));
  if (!list.length) return null;
  const score = (c) => {
    const rec = recordOf(state, c);
    if (!rec) return 3;                                   // まだ答えていない
    if (isDue(rec, now)) return 4;                         // 復習の期限が来ている
    if (rec.hist?.length && rec.hist[rec.hist.length - 1] === 0) return 4; // 最後に間違えた
    return isMastered(rec) ? 0 : 2;
  };
  const best = Math.max(...list.map(score));
  return shuffle(list.filter((c) => score(c) === best), rand)[0];
}

/** 習熟した作物は自動で育つ（最後に育った時刻から AUTO_GROW_MS ごとに1段）。戻り値：育った畑の数 */
export function tickFarm(state, data, now) {
  const f = farmOf(state);
  const crops = cropsOf(data);
  let grown = 0;
  for (const p of f.plots) {
    const crop = p.crop && crops.get(p.crop);
    if (!crop || p.growth >= GROW_STEPS || !isCropMastered(state, crop)) continue;
    const steps = Math.floor((now - p.at) / AUTO_GROW_MS);
    if (steps <= 0) continue;
    p.growth = Math.min(GROW_STEPS, p.growth + steps);
    p.at += steps * AUTO_GROW_MS;
    grown++;
  }
  return grown;
}

/**
 * 畑の作物の問題を作る。
 * 四声・組み合わせ＝声調、聞き分け＝聞き分け、声調の変化＝実際の発音の声調（下の sandhiQuestion）。
 * 中国語の声がないときは、声調・聞き分けを「読み」（字→ピンイン）に置き換える。
 */
export function questionFor(crop, pool, { audio = true, rand = Math.random } = {}) {
  if (crop.tier === 'sandhi') return sandhiQuestion(crop, rand);
  const skill = !audio ? 'reading' : crop.tier === 'sounds' ? 'hear' : 'tone';
  const item = { ...crop, kind: 'syllable', id: crop.itemId ?? crop.id };
  return { ...makeQuestion(item, skill, pool, rand), cropId: crop.id };
}

const toneText = (t) => TONE_LABELS[t].name;

/**
 * 声調の変化の問題：書き方（元の声調）を見せて、実際に発音する声調を選ぶ。
 * 選択肢：正しい（変調後）・書き方のまま（変わる語なら）・1音節だけ違うもの。
 * 声がなくても、書き方と決まりから答えられる。
 */
export function sandhiQuestion(crop, rand = Math.random) {
  const actual = crop.actual;
  const key = (ts) => ts.join('-');
  const make = (ts) => ({ label: ts.map(toneText).join('＋'), kind: 'tone', sub: ts.map((t) => TONE_LABELS[t].shape).join(' '), tones: ts });
  const seen = new Set([key(actual)]);
  const wrong = [];
  const push = (ts) => { if (!seen.has(key(ts)) && wrong.length < CHOICE_COUNT - 1) { seen.add(key(ts)); wrong.push(ts); } };
  push(crop.tones); // 書き方のまま（変わらない語では正解と同じなので入らない）
  // 変わる音節の、ほかの声調
  const idx = actual.findIndex((t, i) => t !== crop.tones[i]);
  const first = idx >= 0 ? idx : 0;
  for (const t of shuffle([1, 2, 3, 4], rand)) push(actual.map((x, i) => (i === first ? t : x)));
  let guard = 0;
  while (wrong.length < CHOICE_COUNT - 1 && guard++ < 50) {
    const i = Math.floor(rand() * actual.length);
    if (actual[i] === 5) continue;
    push(actual.map((x, j) => (j === i ? 1 + Math.floor(rand() * 4) : x)));
  }
  const correct = make(actual);
  const choices = shuffle([correct, ...wrong.map(make)], rand);
  return {
    itemId: crop.id, cropId: crop.id, skill: 'sandhi',
    prompt: { kind: 'sandhi', text: crop.hanzi, pinyin: crop.pinyin },
    choices, answer: choices.indexOf(correct), speakText: crop.hanzi,
  };
}

/**
 * 畑の作物の問題に答えた。習熟度と苦手の記録を更新し、正解なら1段育つ。
 * skill：実際に出したスキル（声がなくて「読み」にしたときは、音節の読みの記録に入れる）。
 * 戻り値：{ grew, ripe }
 */
export function answerPlot(state, data, plotIndex, { correct, ms, skill, now }) {
  const f = farmOf(state);
  const plot = f.plots[plotIndex];
  const crop = plot?.crop && cropsOf(data).get(plot.crop);
  if (!crop) return { grew: false, ripe: false };
  recordAnswer(state, crop, { correct, ms, skill, now });
  if (correct && plot.growth < GROW_STEPS) { plot.growth += 1; plot.at = now; }
  return { grew: correct, ripe: plot.growth >= GROW_STEPS };
}

/** 作物の答えを記録する（試練でも使う） */
export function recordAnswer(state, crop, { correct, ms, skill, now }) {
  const f = farmOf(state);
  if (crop.itemId) {
    // 音節の作物：その音の記録（声調・聞き分け。声がないときは読み）
    answerPractice(state, crop.itemId, skill === 'reading' ? 'reading' : TIER[crop.tier].skill, correct, ms, now);
  } else if (skill !== 'reading') {
    // 語から作った作物：ファームの中の記録。初めての答えは、ふつうの復習として数える
    const rec = f.records[crop.id];
    f.records[crop.id] = rec ? practice(rec, { correct, ms, now }) : review(newRecord(now), { correct, ms, now });
  }
  const hist = f.classHist[crop.cls] ?? [];
  f.classHist[crop.cls] = [...hist, correct ? 1 : 0].slice(-10);
}

/** 収穫する。戻り値：{ ok, coins, seeds, weak（苦手の倍率）} */
export function harvest(state, data, plotIndex, now) {
  const f = farmOf(state);
  const plot = f.plots[plotIndex];
  const crop = plot?.crop && cropsOf(data).get(plot.crop);
  if (!crop || plot.growth < GROW_STEPS) return { ok: false };
  const coins = priceOf(state, crop, now);
  const weak = weakMult(state, crop);
  state.inventory.coins += coins;
  state.inventory.materials.yinZhong = (state.inventory.materials.yinZhong ?? 0) + SEED_YIELD;
  f.plots[plotIndex] = { crop: null, growth: 0, at: 0 };
  f.harvests += 1;
  today(state, now).harvested = true;
  return { ok: true, coins, seeds: SEED_YIELD, weak, crop };
}

// ------------------------------------------------------------
// 強化と肥料
// ------------------------------------------------------------

/** 次の強化の値段（最大なら null） */
export const upgradeCost = (state, key) => UPGRADES[key].costs[farmOf(state).level[key]] ?? null;

export function buyUpgrade(state, key) {
  const f = farmOf(state);
  const cost = upgradeCost(state, key);
  if (cost === null) return { ok: false, reason: 'これ以上は上げられない' };
  if (state.inventory.coins < cost) return { ok: false, reason: `铜钱が足りない（あと ${cost - state.inventory.coins}）` };
  state.inventory.coins -= cost;
  f.level[key] += 1;
  farmOf(state); // 畑が増えたら埋める
  return { ok: true };
}

export function buyFertilizer(state, now) {
  const f = farmOf(state);
  if (isFertilized(state, now)) return { ok: false, reason: '今日はもうまいた' };
  if (state.inventory.coins < FERTILIZER_COST) return { ok: false, reason: '铜钱が足りない' };
  state.inventory.coins -= FERTILIZER_COST;
  f.fertDay = dayKey(now);
  return { ok: true };
}

export const waterOf = (state) => WATER[farmOf(state).level.water];

// ------------------------------------------------------------
// 試練（段階4-3）
// ------------------------------------------------------------

/**
 * 試練：正解率の小テスト（設計書 4.6・5.7）。count 問のうち pass 問以上の正解で越える。
 * need：受けるのに要る、まける作物の数。reward：越えたときにもらうもの。
 */
export const TRIALS = {
  fourTones: { name: '四声の試練', tier: 'tones', count: 10, pass: 9, need: 4,
    desc: '1音節の声調を10問。9問以上正解すると「2音節の組み合わせ」が開く。青铜笔を作る条件の1つ（作业台）。',
    reward: { coins: 100 } },
  pairs: { name: '組み合わせの試練', tier: 'pairs', count: 10, pass: 8, need: 8,
    desc: '2音節の声調の組み合わせを10問。8問以上正解すると「声調の変化」が開く。作业台で清音の墨（清音 ×1.3）が作れるようになる。',
    reward: { coins: 150 } },
  sandhi: { name: '変調の試練', tier: 'sandhi', count: 8, pass: 7, need: 6,
    desc: '声調の変化を8問。7問以上の正解で越える。越えると、苏云の加護でファームの放置収益が1.5倍になる。',
    reward: { coins: 200, idleMult: 1.5 } },
};

/** 試練を受けられるか：{ passed, ok, reason } */
export function trialStatus(state, data, id) {
  const t = TRIALS[id];
  const passed = !!farmOf(state).trials[id];
  if (!isTierOpen(state, t.tier)) return { passed, ok: false, reason: unlockText(t.tier) };
  const n = availableCrops(state, data, t.tier).length;
  if (n < t.need) return { passed, ok: false, reason: `「${TIER[t.tier].name}」でまける作物が${t.need}つ以上いる（今 ${n}）` };
  return { passed, ok: true, reason: '' };
}

/**
 * 試練の問題を作る：その段階のまける作物から count 問（作物が少なければ、ひと回りしてから繰り返す）。
 * 戻り値：[{ crop, q }]
 */
export function trialQuestions(state, data, id, pool, { audio = true, rand = Math.random } = {}) {
  const t = TRIALS[id];
  const list = availableCrops(state, data, t.tier);
  const out = [];
  while (out.length < t.count && list.length) {
    for (const crop of shuffle(list, rand)) {
      if (out.length >= t.count) break;
      out.push({ crop, q: questionFor(crop, pool, { audio, rand }) });
    }
  }
  return out;
}

/**
 * 試練を終える。pass 問以上の正解なら越え、初めてなら褒美をもらう。
 * 戻り値：{ passed, first, reward }
 */
export function finishTrial(state, id, correctCount, now) {
  const t = TRIALS[id];
  const f = farmOf(state);
  const passed = correctCount >= t.pass;
  const first = passed && !f.trials[id];
  if (first) {
    f.trials[id] = now;
    state.inventory.coins += t.reward.coins ?? 0;
    if (t.reward.idleMult) f.idleMult = t.reward.idleMult;
  }
  return { passed, first, reward: first ? t.reward : null };
}
