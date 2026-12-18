// ============================================================
// 装備と贈り物（設計書 4.7）
// 装備は筆（攻撃力）・硯（答える時間と守り）・墨（攻撃の属性）・紙（ヒントの回数）・印章（特殊な効果）。
// 紙と印章は作业台で作る（段階5）。
// 市場の屋台で、銅銭と素材を払って買う。買った装備は枠ごとに1つ付けられる。
// 贈り物は買うとすぐ仲間に渡り、親密度が上がる。
// ============================================================

import { TEA_LIMIT } from './rewards.js';
import { dayKey } from '../core/srs.js';
import { addAffinity } from './companions.js';
import { addStat } from './achievements.js';

export const SLOTS = { brush: '筆', inkstone: '硯', ink: '墨', paper: '紙', stamp: '印章' };

/** 買えるか：{ ok, reason } */
export function canBuy(state, def) {
  // 市場で一度買うことが必須。探索報酬で既に上限に達していても初回は買える。
  if (def.consumable && def.id === 'tea' && state.story.flags.a4Bought && state.inventory.items.tea >= TEA_LIMIT)
    return { ok: false, reason: `熱茶は所持${TEA_LIMIT}杯まで` };
  const friend = def.gift && state.companions[def.gift];
  if (friend?.level >= 10) return { ok: false, reason: '親密度は最高です' };
  if (friend?.level >= 4 && friend.lastGift === dayKey(Date.now()))
    return { ok: false, reason: '親密度Lv4からは明日また渡せます' };
  if (def.slot && state.inventory.equipment.includes(def.id)) return { ok: false, reason: '持っている' };
  if (state.inventory.coins < def.price) return { ok: false, reason: `铜钱が足りない（あと ${def.price - state.inventory.coins}）` };
  for (const [id, n] of Object.entries(def.materials ?? {})) {
    const have = state.inventory.materials[id] ?? 0;
    if (have < n) return { ok: false, reason: `素材が足りない（${id} ${have}/${n}）`, material: id };
  }
  return { ok: true };
}

/** 買う。装備は持ち物に入れ、その枠が空なら付ける。贈り物は仲間に渡す。戻り値：{ ok, affinity? } */
export function buy(state, def) {
  const can = canBuy(state, def);
  if (!can.ok) return can;
  state.inventory.coins -= def.price;
  for (const [id, n] of Object.entries(def.materials ?? {})) state.inventory.materials[id] -= n;
  if (def.gift) {
    addStat(state, 'gifts');
    const affinity = addAffinity(state, def.gift, def.affinity ?? 3);
    if (affinity) state.companions[def.gift].lastGift = dayKey(Date.now());
    return { ok: true, affinity };
  }
  if (def.consumable) {
    state.inventory.items[def.id] = (state.inventory.items[def.id] ?? 0) + 1;
    return { ok: true };
  }
  state.inventory.equipment.push(def.id);
  if (!state.inventory.equipped[def.slot]) state.inventory.equipped[def.slot] = def.id;
  return { ok: true };
}

/**
 * 屋台の品の ID から、売り物の中身を引く：装備・贈り物・道具（price のある道具）。
 * 戻り値：{ id, name, pinyin, ja/desc, price, materials?, slot? | gift? | consumable? } または null
 */
export function goodsOf(id, data) {
  const eq = data.equipment?.get(id);
  if (eq) return eq;
  const gift = data.itemDefs?.gifts?.[id];
  if (gift) return { id, ...gift };
  const item = data.itemDefs?.items?.[id];
  if (item?.price) return { id, ...item, consumable: true };
  return null;
}

// ------------------------------------------------------------
// 作业台での製作（段階4）。craft.trials：越えている必要のある修行場の試練（"toneFarm.fourTones" の形）
// ------------------------------------------------------------

/** 修行場の試練を越えたか（"toneFarm.fourTones" の形で渡す） */
export function trialPassed(state, key) {
  const [place, id] = key.split('.');
  return !!state.minigames[place]?.trials?.[id];
}

/** 作れるか：{ ok, reason, missingTrials } */
export function canCraft(state, def) {
  const missingTrials = (def.craft?.trials ?? []).filter((k) => !trialPassed(state, k));
  if (missingTrials.length) return { ok: false, reason: '試練を越えていない', missingTrials };
  return { ...canBuy(state, def), missingTrials };
}

/** 作る（払い方と持ち物への入れ方は、買うときと同じ） */
export function craft(state, def) {
  const can = canCraft(state, def);
  if (!can.ok) return can;
  return buy(state, def);
}

/** 付ける（同じ枠のものと入れかえ）。id が null なら外す */
export function equip(state, slot, id) {
  if (id && !state.inventory.equipment.includes(id)) return false;
  if (id) state.inventory.equipped[slot] = id;
  else delete state.inventory.equipped[slot];
  return true;
}

/**
 * 付けている装備の効果の合計：{ atk, timeMs, guard, element, skillMult: { 技の ID: 倍率 },
 *   hints（紙：選択肢を消せる回数）, comboStart（印章：始めの連撃ゲージ）, critStage（印章：この段階より下の項目で会心） }
 */
export function equipStats(state, defs) {
  const out = { atk: 0, timeMs: 0, guard: 0, element: null, skillMult: {}, hints: 0, comboStart: 0, critStage: null };
  for (const id of Object.values(state.inventory.equipped ?? {})) {
    const e = defs.get(id)?.effect;
    if (!e) continue;
    out.atk += e.atk ?? 0;
    out.timeMs += e.timeMs ?? 0;
    out.guard += e.guard ?? 0;
    if (e.element) out.element = e.element;
    out.hints += e.hints ?? 0;
    out.comboStart += e.comboStart ?? 0;
    if (e.critStage) out.critStage = Math.max(out.critStage ?? 0, e.critStage);
    for (const [sk, m] of Object.entries(e.skillMult ?? {})) out.skillMult[sk] = (out.skillMult[sk] ?? 1) * m;
  }
  return out;
}
