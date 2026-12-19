// ============================================================
// 殷墟の市場の小さな遊び（設計書 5.7 D。第2層の「屋台経営」の前段階）
// 客の中国語の注文（我要两个包子。など）を聞いて、品物と数を当てる。
// 注文の文は market.json の形と、学んだ語（品物・量詞・数）から組み立てる。
// 答えは品物の語と数の語の記録（間隔反復）に入る（戦闘と同じ決まり）。
// 画面を持たない計算だけの部品（tests/market.test.js で確かめる）。
// ============================================================

import { shuffle } from '../core/pinyin.js';
import { answerPractice } from './learning.js';

export const SESSION = 8;       // 1回の店番の客の数
export const COINS_PER = 4;     // 1人に正しく売ると
export const STREAK_MAX = 5;    // 続けて正しく売ると、1人ごとに +1（5まで）
export const MIN_GOODS = 3;

/** 市場の遊びが開いているか（殷墟の市場に着いたら） */
export const isMarketOpen = (state) => !!state.story.flags.a4Arrived;

/** 市場のセーブ */
export function marketOf(state) {
  state.minigames.market ??= {};
  const m = state.minigames.market;
  m.played ??= 0;  // 店番をした回数
  m.served ??= 0;  // 正しく売った客の数
  m.best ??= 0;    // 1回の店番の最高の連続
  return m;
}

const learned = (state, id) => !!state.srs[id];

/** 売れる品物（品物と量詞を学んだもの）：[{ word, measure, unitJa, item, unit }] */
export function availableGoods(state, data) {
  return (data.market?.goods ?? [])
    .filter((g) => learned(state, g.word) && learned(state, g.measure))
    .map((g) => ({ ...g, item: data.items.get(g.word), unit: data.items.get(g.measure) }));
}

/** 使える数（学んだもの）：[{ n, item }]（1〜10。2は「两」） */
export function availableNumbers(state, data) {
  return (data.market?.numbers ?? []).map((id, i) => ({ n: i + 1, id, item: data.items.get(id) })).filter((x) => learned(state, x.id));
}

/** 使える注文の形 */
export const availableTemplates = (state, data) => (data.market?.templates ?? []).filter((t) => t.words.every((w) => learned(state, w)));

/** 店番ができるか：{ ok, reason } */
export function canPlay(state, data) {
  if (!isMarketOpen(state)) return { ok: false, reason: '殷墟の市場に着くと開く' };
  const g = availableGoods(state, data).length;
  if (g < MIN_GOODS) return { ok: false, reason: `売れる品物が${MIN_GOODS}つ以上いる（竹简で食べ物と量詞を学ぶ。今 ${g}）` };
  if (availableNumbers(state, data).length < 3) return { ok: false, reason: '竹简で数を学ぶ' };
  if (!availableTemplates(state, data).length) return { ok: false, reason: '竹简で「要」を学ぶ' };
  return { ok: true, reason: '' };
}

const fill = (text, parts) => text.replace(/\{(\w)\}/g, (_, k) => parts[k] ?? '');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const label = (good, n) => `${good.item.hanzi} ×${n}`;

/**
 * 客の注文を1つ作る。
 * 戻り値：{ good, num, zh, pinyin, ja, choices: [{ label, good, n }], answer }
 * 選択肢：正しい品物と数・数だけ違う・品物だけ違う・両方違う（同じ表示は重ねない）。
 */
export function makeOrder(state, data, rand = Math.random) {
  const goods = availableGoods(state, data);
  const nums = availableNumbers(state, data);
  const good = shuffle(goods, rand)[0];
  const num = shuffle(nums, rand)[0];
  const t = shuffle(availableTemplates(state, data), rand)[0];
  const zh = fill(t.zh, { n: num.item.hanzi, m: good.unit.hanzi, x: good.item.hanzi });
  const pinyin = fill(t.pinyin, { n: num.item.pinyin, m: good.unit.pinyin, x: good.item.pinyin, X: cap(good.item.pinyin) });
  const ja = `${good.item.meaning[0]}を${num.n}${good.unitJa}`;

  const correct = { label: label(good, num.n), kind: 'zh', good, n: num.n };
  const seen = new Set([correct.label]);
  const wrong = [];
  const push = (g, n) => {
    const l = label(g, n);
    if (!seen.has(l) && wrong.length < 3) { seen.add(l); wrong.push({ label: l, kind: 'zh', good: g, n }); }
  };
  const otherNum = () => shuffle(nums.filter((x) => x.n !== num.n), rand)[0].n;
  const otherGood = () => shuffle(goods.filter((g) => g.word !== good.word), rand)[0];
  push(good, otherNum());
  push(otherGood(), num.n);
  let guard = 0;
  while (wrong.length < 3 && guard++ < 50) push(rand() < 0.5 ? good : otherGood(), rand() < 0.5 ? num.n : otherNum());
  const choices = shuffle([correct, ...wrong], rand);
  return { good, num, zh, pinyin, ja, choices, answer: choices.indexOf(correct) };
}

/**
 * 注文に答えた。正しければ铜钱（続けて正しく売るほど増える）。
 * 品物の語と数の語の記録に入れる（声があれば聞き取り、なければ意味）。
 * 戻り値：{ coins, streak }
 */
export function answerOrder(state, order, { correct, ms, audio = true, streak = 0, now }) {
  const skill = audio ? 'listening' : 'meaning';
  const counted = state.srs[order.good.word]?.[skill]?.due <= now;
  answerPractice(state, order.good.word, skill, correct, ms, now);
  answerPractice(state, order.num.id, skill, correct, ms, now, { countReview: !counted });
  if (!correct) return { coins: 0, streak: 0 };
  const next = streak + 1;
  const coins = COINS_PER + Math.min(STREAK_MAX, next - 1);
  state.inventory.coins += coins;
  marketOf(state).served += 1;
  return { coins, streak: next };
}

/** 店番を終える（回数と最高の連続を記録） */
export function finishSession(state, bestStreak) {
  const m = marketOf(state);
  m.played += 1;
  m.best = Math.max(m.best, bestStreak);
  return m;
}
