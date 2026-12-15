// ============================================================
// 輪回（りんね）と高難度モード（設計書 4.10・5.8）
// 画面を持たない計算だけの部品。
// 饕餮を倒すと、饕餮に「輪回」で何度でも挑める。輪を重ねるごとに強くなり、勝つと「悟り」がたまる。
// 悟りは学習を飛ばさない種類の強化だけ：修行場の放置収益が 1つにつき +10%（10個・×2 まで。お金が増えすぎないように）。
// 高難度の縛り（mods）を付けると、もらえる悟りが増える：
//   listen … 聞き取りだけ（言灵と守りの問題が、音を聞く問題だけになる。字が出ない）
//   half   … 制限時間半分
//   type   … ピンイン入力（読みを選ぶ代わりに、ni3 hao3 のように打つ）
// セーブ（state.rinne）：{ round（越えた輪の数）, wu（悟り）, best: { 輪: 最速のミリ秒 }, wins: { listen, half, type } }
// ============================================================

import { parseNum, parseMarked } from '../core/pinyin.js';

export const RINNE_BOSS = 'taotie';
export const WU_RATE = 0.1; // 悟り1つあたりの放置収益の上乗せ
export const WU_CAP = 10; // 放置収益に効く悟りの上限（それより先は記録と実績だけ）

export const MODS = {
  listen: { name: '聞き取りだけ', desc: '言灵と守りの問題が、音を聞く問題だけになる（字が出ない）。中国語の声が要る' },
  half: { name: '制限時間半分', desc: '答える時間が半分になる' },
  type: { name: 'ピンイン入力', desc: '字の読みを、選ぶ代わりに打って答える（例：ni3 hao3）。答える時間は2倍' },
};

/** 輪回のセーブ（足りない項目を埋める） */
export function rinneOf(state) {
  state.rinne ??= {};
  const r = state.rinne;
  r.round ??= 0;
  r.wu ??= 0;
  r.best ??= {};
  r.wins ??= { listen: 0, half: 0, type: 0 };
  return r;
}

/** 輪回が開いているか（饕餮を倒したあと） */
export const isUnlocked = (state) => !!state.story.flags.taotieDefeated;

/** 次に挑む輪の番号 */
export const nextRound = (state) => rinneOf(state).round + 1;

/** 輪の強さ：体力 +15%・攻撃 +1 ずつ、答える時間は輪ごとに 5% 短く（7割まで） */
export function rinneEnemy(enemy, round) {
  return { ...enemy, hp: Math.round(enemy.hp * (1 + 0.15 * round)), atk: enemy.atk + round, rinne: round };
}

/** 戦闘に渡す設定：{ timeScale, question（聞き取りだけのとき）, typing } */
export function rinneBattleOpts(round, mods = {}) {
  const scale = Math.max(0.7, 1 - 0.05 * (round - 1)) * (mods.half ? 0.5 : 1) * (mods.type ? 2 : 1);
  return {
    timeScale: Math.round(scale * 100) / 100,
    question: mods.listen ? { label: '聞き取りだけ', skills: ['listening', 'tone'] } : null,
    typing: !!mods.type,
  };
}

/** 勝ったときにもらえる悟り：1＋付けた縛りの数 */
export const wuFor = (mods = {}) => 1 + Object.keys(MODS).filter((k) => mods[k]).length;

/**
 * 輪回に勝った。戻り値：{ wu（もらった悟り）, best（最速を更新したか） }
 */
export function finishRinne(state, { round, mods = {}, ms }) {
  const r = rinneOf(state);
  if (round !== r.round + 1) return { wu: 0, best: false };
  r.round = round;
  const wu = wuFor(mods);
  r.wu += wu;
  for (const k of Object.keys(MODS)) if (mods[k]) r.wins[k] = (r.wins[k] ?? 0) + 1;
  const best = !(r.best[round] <= ms);
  if (best) r.best[round] = ms;
  return { wu, best };
}

/** 悟りによる放置収益の倍率 */
export const wuMult = (state) => 1 + WU_RATE * Math.min(WU_CAP, state.rinne?.wu ?? 0);

// ------------------------------------------------------------
// ピンイン入力（読みを打つ）
// ------------------------------------------------------------

/** 音節の列を比べられる形にする（ü は v でも u: でもよい） */
const syllables = (text) => {
  const marked = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/i.test(text);
  return (marked ? parseMarked(text) : parseNum(text)).map((s) => `${s.base.replace(/v|u:/g, 'ü')}${s.tone}`);
};

/**
 * 打ったピンインが正しいか。数字（ni3 hao3・ni3hao3）でも記号（nǐ hǎo）でもよい。
 * 軽声は 5 を付けても付けなくてもよい。大文字・空白・句読点は気にしない。
 */
export function checkTyped(input, pinyinNum) {
  const a = syllables(String(input).trim().toLowerCase());
  const b = syllables(pinyinNum.toLowerCase());
  return a.length > 0 && a.length === b.length && a.every((x, i) => x === b[i]);
}
