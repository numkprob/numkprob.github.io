// ============================================================
// 漢字錬成工房（顾墨の修行場。設計書 5.7 B）
// - 錬成：学んだ字の問題（字→意味・意味→字・字→ピンイン）に正解すると、字が一段進化する。
//   甲骨文 → 金文 → 篆書 → 隷書 → 楷書 → 簡体字。簡体字まで錬成すると、墨锭・甲骨片と铜钱が入り、
//   納品済みの字は、棚から選んで再錬成を始めるまで簡体字のまま。
// - 合成：部品を組んで字を作る（女＋子＝好）。初めて作った字は褒美がある。
// - 部品の紹介：同じ部品を持つ字が2つ以上ある部品を学ぶと、その部品を持つ字がまとめて一段進化する。
// - 習熟（意味が段階4以上）した字は、工房で自動生産される（放置収益。training.js）。
// - 試練：部品の試練・全字の試練（段階4-5）。
// 画面を持たない計算だけの部品（tests/forge.test.js で確かめる）。
// ============================================================

import { isMastered, isDue, dayKey } from '../core/srs.js';
import { shuffle } from '../core/pinyin.js';
import { makeQuestion, CHOICE_COUNT } from './quiz.js';
import { answerPractice } from './learning.js';
import { newIdle } from './idle.js';

/** 進化の段階（演出）。古い字形の画像は、ライセンスの問題のない素材が見つかるまで出さない */
export const FORMS = [
  { zh: '甲骨文', ja: '亀の甲や骨に刻んだ字' },
  { zh: '金文', ja: '青銅器に鋳こんだ字' },
  { zh: '篆书', ja: '秦の時代にそろえた字' },
  { zh: '隶书', ja: '筆で速く書くための字' },
  { zh: '楷书', ja: '一画ずつ整えた字' },
  { zh: '简体字', ja: '今の中国で使う字' },
];
export const LAST_FORM = FORMS.length - 1;

/** 錬成で出す問題のスキル（今の段階ごと）。読み（字→ピンイン）は間隔反復の記録には入れない */
const SKILL_AT = ['meaning', 'writing', 'reading', 'meaning', 'writing'];

/** 1問正解の铜钱（炉のレベルで増える）と、簡体字まで錬成したときの褒美 */
export const COINS_PER_STEP = [2, 3, 4, 5];
export const COMPLETE_REWARD = { coins: 15, materials: { moDing: 1, jiaguPian: 1 } };
export const COMPOSE_REWARD = { coins: 15, materials: { moDing: 1 } };
export const RADICAL_REWARD = { coins: 10 };

/** 強化 */
export const UPGRADES = {
  furnace: { name: '炉を強くする', desc: '錬成で1問正解したときの铜钱が増える', costs: [100, 200, 350] },
};

// ------------------------------------------------------------
// セーブ
// ------------------------------------------------------------

/** 工房のセーブ（state.minigames.glyphForge）。足りない項目を埋めて返す */
export function forgeOf(state) {
  state.minigames.glyphForge ??= {};
  const g = state.minigames.glyphForge;
  g.idle ??= newIdle();
  g.forms ??= {};     // 字の ID → 今の段階（0＝甲骨文 … 5＝簡体字）
  g.completed ??= 0;  // 簡体字まで錬成した回数
  g.composed ??= {};  // 合成で作った字（ID → 時刻）
  g.radicals ??= {};  // 学んだ部品（部品 → 時刻）
  g.level ??= { furnace: 0 };
  g.trials ??= {};
  return g;
}

// ------------------------------------------------------------
// 字と部品
// ------------------------------------------------------------

/** 学んだ字（竹简で学んだもの）の一覧 */
export function learnedGlyphs(state, data) {
  return [...data.items.values()].filter((it) => it.kind === 'hanzi' && !!state.srs[it.id]);
}

export const allGlyphs = (data) => [...data.items.values()].filter((it) => it.kind === 'hanzi');

export const formOf = (state, id) => forgeOf(state).forms[id] ?? 0;

/** 2つ以上の部品でできた字（合成できる字） */
export const composable = (glyph) => (glyph.parts?.length ?? 0) >= 2;

/** 部品の並びの比べ方（順番は問わない） */
const partsKey = (parts) => [...parts].sort().join('+');

/** 部品の組み合わせから字を探す（学んだ字の中から）。見つからなければ null */
export function findByParts(state, data, parts) {
  const key = partsKey(parts);
  return learnedGlyphs(state, data).find((g) => composable(g) && partsKey(g.parts) === key) ?? null;
}

/** 合成の部品の棚：学んだ合成できる字の部品（重なりなし） */
export function partShelf(state, data) {
  return [...new Set(learnedGlyphs(state, data).filter(composable).flatMap((g) => g.parts))];
}

/**
 * 部品の紹介の一覧：forge.json の部品のうち、学んだ字が2つ以上持つもの。
 * 戻り値：[{ part, name, note, simplified, glyphs: [字], learned }]
 */
export function radicalsOf(state, data) {
  const glyphs = learnedGlyphs(state, data);
  return (data.forge?.radicals ?? []).map((r) => ({
    ...r, glyphs: glyphs.filter((g) => g.parts?.includes(r.part)), learned: !!forgeOf(state).radicals[r.part],
  })).filter((r) => r.glyphs.length >= 2);
}

// ------------------------------------------------------------
// 錬成
// ------------------------------------------------------------

/** 今の段階で出す問題のスキル */
export const refineSkill = (state, id) => SKILL_AT[Math.min(formOf(state, id), SKILL_AT.length - 1)];

/** 錬成の問題を作る */
export function refineQuestion(state, glyph, pool, rand = Math.random) {
  return makeQuestion(glyph, refineSkill(state, glyph.id), pool, rand);
}

/** 未納品の字から、復習期限・誤答、前の組で未出題、錬成が進んだ字の順に優先する */
export function suggestGlyph(state, data, now, rand = Math.random, excluded = new Set(), recent = new Set()) {
  const list = learnedGlyphs(state, data).filter(g => !excluded.has(g.id) && formOf(state, g.id) < LAST_FORM);
  if (!list.length) return null;
  const score = (g) => {
    const recs = Object.values(state.srs[g.id] ?? {});
    const needsReview = recs.some(r => isDue(r, now) || r.hist?.at(-1) === 0);
    const priority = needsReview ? 2 * LAST_FORM : formOf(state, g.id);
    return priority + (recent.has(g.id) ? 0 : LAST_FORM);
  };
  const best = Math.max(...list.map(score));
  return shuffle(list.filter((g) => score(g) === best), rand)[0];
}

/** 褒美を持ち物に入れる */
function give(state, reward) {
  state.inventory.coins += reward.coins ?? 0;
  for (const [m, n] of Object.entries(reward.materials ?? {})) state.inventory.materials[m] = (state.inventory.materials[m] ?? 0) + n;
}

/** 字を一段進める。簡体字で止める。戻り値：簡体字まで錬成したか */
function advance(state, id) {
  const g = forgeOf(state);
  const next = formOf(state, id) + 1;
  if (next > LAST_FORM) return false;
  g.forms[id] = next;
  return next === LAST_FORM;
}

/**
 * 錬成の問題に答えた。正解なら一段進化し、铜钱が入る。簡体字に届いたら完成の褒美。
 * 意味・書き分けの答えは、その字の間隔反復の記録に入る（戦闘と同じ決まり）。
 * 戻り値：{ advanced, form, completed, coins, reward }
 */
export function answerRefine(state, id, { correct, ms, skill, now }) {
  const g = forgeOf(state);
  const form = formOf(state, id);
  const unchanged = { advanced: false, form, completed: false, coins: 0 };
  if (form === LAST_FORM) return unchanged;
  if (skill === 'meaning' || skill === 'writing') answerPractice(state, id, skill, correct, ms, now);
  if (!correct) return unchanged;
  const coins = COINS_PER_STEP[g.level.furnace] ?? COINS_PER_STEP[0];
  state.inventory.coins += coins;
  const completed = advance(state, id);
  let reward = null;
  if (completed) {
    reward = COMPLETE_REWARD;
    give(state, reward);
    g.completed += 1;
  }
  return { advanced: true, form: formOf(state, id), completed, coins, reward };
}

/** 簡体字まで錬成した字を、また甲骨文から錬成し直す */
export function restart(state, id) {
  if (formOf(state, id) !== LAST_FORM) return false;
  forgeOf(state).forms[id] = 0;
  return true;
}

// ------------------------------------------------------------
// 合成
// ------------------------------------------------------------

/**
 * 部品を組む。学んだ字になれば成功。初めて作った字なら褒美。
 * 戻り値：{ ok, glyph?, first?, reward? }
 */
export function compose(state, data, parts, now) {
  const glyph = findByParts(state, data, parts);
  if (!glyph) return { ok: false };
  const g = forgeOf(state);
  const first = !g.composed[glyph.id];
  if (first) {
    g.composed[glyph.id] = now;
    give(state, COMPOSE_REWARD);
  }
  return { ok: true, glyph, first, reward: first ? COMPOSE_REWARD : null };
}

/** 部品の問題：「〇＋〇 でできる字は？」（試練でも使う）。選択肢は同じ部品を持つ字を先に */
export function partsQuestion(glyph, pool, rand = Math.random) {
  const others = pool.filter((g) => g.id !== glyph.id && g.kind === 'hanzi');
  const near = shuffle(others.filter((g) => g.parts?.some((p) => glyph.parts.includes(p))), rand);
  const far = shuffle(others.filter((g) => !near.includes(g)), rand);
  const wrong = [...near, ...far].slice(0, CHOICE_COUNT - 1);
  const choices = shuffle([glyph, ...wrong], rand).map((g) => ({ label: g.hanzi, kind: 'zh', id: g.id }));
  return {
    itemId: glyph.id, skill: 'parts',
    prompt: { kind: 'meaning', text: `${glyph.parts.join(' ＋ ')} ＝ ？` },
    choices, answer: choices.findIndex((c) => c.id === glyph.id), speakText: glyph.hanzi,
  };
}

// ------------------------------------------------------------
// 部品の紹介
// ------------------------------------------------------------

/**
 * 部品の問題：「〇 を持つ字は？」。その部品を持つ字1つ＋持たない字3つ。
 */
export function radicalQuestion(radical, pool, rand = Math.random) {
  const right = shuffle(radical.glyphs, rand)[0];
  const wrong = shuffle(pool.filter((g) => g.kind === 'hanzi' && !g.parts?.includes(radical.part)), rand).slice(0, CHOICE_COUNT - 1);
  const choices = shuffle([right, ...wrong], rand).map((g) => ({ label: g.hanzi, kind: 'zh', id: g.id }));
  return {
    itemId: right.id, skill: 'parts',
    prompt: { kind: 'meaning', text: `「${radical.part}」（${radical.name}）を持つ字は？` },
    choices, answer: choices.findIndex((c) => c.id === right.id), speakText: right.hanzi,
  };
}

/**
 * 部品を学ぶ（部品の問題に正解したとき）。その部品を持つ学んだ字が、まとめて一段進化する。
 * 戻り値：{ ok, first, advanced: [字の ID], completed: 簡体字に届いた数 }
 */
export function learnRadical(state, data, part, now) {
  const r = radicalsOf(state, data).find((x) => x.part === part);
  if (!r || !radicalReady(state, part, now)) return { ok: false };
  const g = forgeOf(state);
  const first = !g.radicals[part];
  g.radicals[part] = now;
  if (first) give(state, RADICAL_REWARD);
  const advanced = [];
  let completed = 0;
  for (const glyph of r.glyphs) {
    if (formOf(state, glyph.id) >= LAST_FORM) continue;
    if (advance(state, glyph.id)) { completed++; give(state, COMPLETE_REWARD); g.completed += 1; }
    advanced.push(glyph.id);
  }
  return { ok: true, first, advanced, completed };
}

/** 部品は1日に1回ずつ学び直せる（まとめて進化させられる） */
export function radicalReady(state, part, now) {
  const t = forgeOf(state).radicals[part];
  return !t || dayKey(t) !== dayKey(now);
}

// ------------------------------------------------------------
// 強化
// ------------------------------------------------------------

export const upgradeCost = (state, key) => UPGRADES[key].costs[forgeOf(state).level[key]] ?? null;

export function buyUpgrade(state, key) {
  const cost = upgradeCost(state, key);
  if (cost === null) return { ok: false, reason: 'これ以上は上げられない' };
  if (state.inventory.coins < cost) return { ok: false, reason: `铜钱が足りない（あと ${cost - state.inventory.coins}）` };
  state.inventory.coins -= cost;
  forgeOf(state).level[key] += 1;
  return { ok: true };
}

/** 習熟した字の数（放置収益の元）：意味が段階4以上の字 */
export const masteredGlyphs = (state, data) => learnedGlyphs(state, data).filter((g) => isMastered(state.srs[g.id]?.meaning)).length;

// ------------------------------------------------------------
// 試練（段階4-5。設計書 5.7 B。「三百字の試練」は、字が300になるまで「全字の試練」）
// ------------------------------------------------------------

/** 顾墨の技「破字」の倍率に足す値（全字の試練を越えたとき） */
export const POZI_BONUS = 0.4;

export const TRIALS = {
  parts: { name: '部品の試練', count: 10, pass: 8, need: 8,
    desc: '「〇＋〇＝？」の部品の問題を10問。8問以上の正解で越える。青铜笔を作る条件の1つ。',
    reward: { coins: 100 } },
  allGlyphs: { name: '全字の試練', count: null, pass: 0.9,
    desc: 'この層の字をすべて学んでから受ける。全部の字の意味を1問ずつ、9割以上の正解で越える。越えると顾墨の技「破字」が強くなる。',
    reward: { coins: 200, pozi: POZI_BONUS } },
};

/** その試練の問題数と合格の数 */
export function trialSize(data, id) {
  const t = TRIALS[id];
  const count = t.count ?? allGlyphs(data).length;
  const pass = t.pass < 1 ? Math.ceil(count * t.pass) : t.pass;
  return { count, pass };
}

/** 試練を受けられるか：{ passed, ok, reason } */
export function trialStatus(state, data, id) {
  const passed = !!forgeOf(state).trials[id];
  if (id === 'parts') {
    const n = learnedGlyphs(state, data).filter(composable).length;
    if (n < TRIALS.parts.need) return { passed, ok: false, reason: `部品でできた字を${TRIALS.parts.need}つ以上学ぶ（今 ${n}）` };
  } else {
    const n = learnedGlyphs(state, data).length;
    const all = allGlyphs(data).length;
    if (n < all) return { passed, ok: false, reason: `この層の字をすべて学ぶ（今 ${n} / ${all}）` };
  }
  return { passed, ok: true, reason: '' };
}

/** 試練の問題：[{ item, q }] */
export function trialQuestions(state, data, id, pool, { rand = Math.random } = {}) {
  const glyphs = learnedGlyphs(state, data);
  if (id === 'parts') {
    const list = glyphs.filter(composable);
    const picks = [];
    while (picks.length < TRIALS.parts.count && list.length) picks.push(...shuffle(list, rand));
    return picks.slice(0, TRIALS.parts.count).map((g) => ({ item: g, q: partsQuestion(g, glyphs, rand) }));
  }
  return shuffle(glyphs, rand).map((g) => ({ item: g, q: makeQuestion(g, 'meaning', pool, rand) }));
}

/** 試練の答えの記録：意味の問題は字の記録に入れる（部品の問題は入れない） */
export function recordTrialAnswer(state, glyph, { correct, ms, skill, now }) {
  if (skill === 'meaning') answerPractice(state, glyph.id, 'meaning', correct, ms, now);
}

/** 試練を終える：{ passed, first, reward } */
export function finishTrial(state, data, id, correctCount, now) {
  const g = forgeOf(state);
  const passed = correctCount >= trialSize(data, id).pass;
  const first = passed && !g.trials[id];
  if (first) {
    g.trials[id] = now;
    state.inventory.coins += TRIALS[id].reward.coins ?? 0;
  }
  return { passed, first, reward: first ? TRIALS[id].reward : null };
}

export function refineBatch(state, data, now, count, rand = Math.random, previous = []) {
  const recent = new Set(previous);
  const ids = new Set();
  // 組の境目で同じ字が続くときは、別の字から始める。1字しかなければ通常どおり出す。
  if (count > 0 && previous.length) {
    const first = suggestGlyph(state, data, now, rand, new Set([previous.at(-1)]), recent);
    if (first) ids.add(first.id);
  }
  while (ids.size < count) {
    const glyph = suggestGlyph(state, data, now, rand, ids, recent);
    if (!glyph) break;
    ids.add(glyph.id);
  }
  return [...ids];
}
