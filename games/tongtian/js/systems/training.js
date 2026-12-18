// ============================================================
// 修行場のまとめ役（設計書 4.9・5.7）
// どの修行場が開いているか、放置収益（収穫箱）を数える。
// 声調ファームは苏云が仲間になると、漢字錬成工房は顾墨が仲間になると開く。
// ============================================================

import { isJoined } from './companions.js';
import { accrue, newIdle, collect, stashOf } from './idle.js';
import { masteredCrops } from './toneFarm.js';
import { masteredGlyphs, forgeOf, POZI_BONUS } from './glyphForge.js';
import { equipStats } from './equipment.js';
import { wuMult } from './rinne.js';

/**
 * 修行場の一覧。owner：その修行場の仲間。starter：初めて開いたときにもらう素材。
 * rate：習熟した項目1つあたり、1時間に生産する量。
 */
export const PLACES = {
  toneFarm: {
    zh: '声调农场', ja: '声調ファーム', owner: 'suyun',
    desc: '音の種をまき、聞いて声調を当てると育つ。収穫で铜钱と音の種。',
    starter: { yinZhong: 5 },
    rate: { coins: 2, materials: { yinZhong: 0.1 } },
    unit: '作物',
  },
  glyphForge: {
    zh: '炼字工坊', ja: '漢字錬成工房', owner: 'gumo',
    desc: '字を錬成して育てる。部品を組んで新しい字も作れる。墨锭・甲骨片と铜钱。',
    starter: {},
    rate: { coins: 2, materials: { moDing: 0.1, jiaguPian: 0.05 } },
    unit: '字',
  },
};

export const PLACE_IDS = Object.keys(PLACES);

/** その修行場が開いているか（担当の仲間が加わっているか） */
export const isOpen = (state, id) => isJoined(state, PLACES[id].owner);

/** どれか1つでも開いているか（拠点のメニューを押せるか） */
export const anyOpen = (state) => PLACE_IDS.some((id) => isOpen(state, id));

/** 修行場のセーブ（state.minigames.toneFarm など）。足りない項目を埋める */
export function placeState(state, id) {
  state.minigames[id] ??= {};
  const m = state.minigames[id];
  m.idle ??= newIdle();
  return m;
}

/**
 * その修行場で習熟した項目の数（放置収益の元。設計書 4.9）。
 * 声調ファーム：習熟した作物（toneFarm.js）。漢字錬成工房：意味を習熟した字。
 */
const counters = {
  toneFarm: (state, data) => masteredCrops(state, data),
  glyphForge: (state, data) => masteredGlyphs(state, data),
};
export const masteredCount = (state, data, id) => counters[id](state, data);

// 最初の3件は従来通り。以降は4件で1件分増え、15件で基本生産量が最大になる。
const FULL_RATE_COUNT = 3;
export const IDLE_MAX_COUNT = 15;

/** 習熟数による基本生産量に、試練と輪回の倍率を掛ける。 */
export function ratesOf(state, data, id) {
  const n = masteredCount(state, data, id);
  const units = Math.min(n, FULL_RATE_COUNT) + Math.max(0, Math.min(n, IDLE_MAX_COUNT) - FULL_RATE_COUNT) / 4;
  const mult = (placeState(state, id).idleMult ?? 1) * wuMult(state); // 試練の加護と、輪回の悟り
  const r = PLACES[id].rate;
  return {
    count: n,
    coins: units * r.coins * mult,
    materials: Object.fromEntries(Object.entries(r.materials).map(([m, v]) => [m, units * v * mult])),
  };
}

/**
 * 修行場を初めて開く（素材をもらい、放置収益を数え始める）。戻り値：初めてなら starter、そうでなければ null
 */
export function openPlace(state, id, now) {
  const m = placeState(state, id);
  if (m.openedAt) return null;
  m.openedAt = now;
  m.idle.last = now;
  for (const [mat, n] of Object.entries(PLACES[id].starter)) {
    state.inventory.materials[mat] = (state.inventory.materials[mat] ?? 0) + n;
  }
  return PLACES[id].starter;
}

/** 開いている修行場すべての収穫箱を、今の時刻まで数える */
export function tickIdle(state, data, now) {
  for (const id of PLACE_IDS) {
    if (!isOpen(state, id) || !placeState(state, id).openedAt) continue;
    accrue(placeState(state, id).idle, now, ratesOf(state, data, id));
  }
}

/** 収穫箱の中身（画面用） */
export const stash = (state, id) => stashOf(placeState(state, id).idle);

/** 収穫箱を受け取る */
export const collectStash = (state, id) => collect(state, placeState(state, id).idle);

/** 開いている修行場の収穫箱の銅銭の合計（拠点の「今日やること」用）。開いていなければ null */
export function totalStashCoins(state) {
  const open = PLACE_IDS.filter((id) => isOpen(state, id) && placeState(state, id).openedAt);
  if (!open.length) return null;
  return open.reduce((sum, id) => sum + stash(state, id).coins, 0);
}

/**
 * 仲間の技を、修行場と装備の強化を入れて返す（戦闘で使う）。
 * - 装備の skillMult（清音の墨：清音 ×1.3）
 * - 全字の試練：破字の倍率 +0.4
 */
export function companionSkills(state, data, owner) {
  const gear = equipStats(state, data.equipment);
  const pozi = forgeOf(state).trials.allGlyphs ? POZI_BONUS : 0;
  return Object.values(data.skills).filter((sk) => sk.owner === owner).map((sk) => {
    if (sk.effect?.type !== 'attack') return sk;
    let mult = (sk.effect.mult ?? 1.5) * (gear.skillMult[sk.id] ?? 1);
    if (sk.id === 'pozi') mult += pozi;
    mult = Math.round(mult * 100) / 100;
    return mult === sk.effect.mult ? sk : { ...sk, effect: { ...sk.effect, mult } };
  });
}
