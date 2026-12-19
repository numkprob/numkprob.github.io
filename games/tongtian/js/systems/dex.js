// ============================================================
// 図鑑（設計書 4.10・5.8）
// 画面を持たない計算だけの部品。画面は ui/dex.js。
// 載る条件：語・字・音・文法＝竹简で学んだもの、敵＝倒したもの、装備＝持っているもの、仲間＝仲間になった人。
// 敵を倒した回数は state.stats.wins に数える（実績にも使う）。
// ============================================================

import { MASTERED_STAGE } from '../core/srs.js';
import { words, skills as seaSkills } from './cihai.js';
import { SKILLS_BY_KIND } from '../core/data.js';
import { isJoined } from './companions.js';

/** 図鑑の欄。kinds：その欄に載せる項目の種類 */
export const DEX_TABS = [
  { id: 'words', label: '語', kinds: ['word'] },
  { id: 'hanzi', label: '漢字', kinds: ['hanzi'] },
  { id: 'sounds', label: '音と文法', kinds: ['syllable', 'grammar'] },
  { id: 'enemies', label: '敵' },
  { id: 'equipment', label: '装備' },
  { id: 'companions', label: '仲間' },
];

/** 敵を倒した（回数を数える） */
export function recordWin(state, enemyId) {
  state.stats ??= {};
  state.stats.wins ??= {};
  state.stats.wins[enemyId] = (state.stats.wins[enemyId] ?? 0) + 1;
}

/**
 * 項目の覚え具合：{ learned, mastered（全スキルが段階4以上）, stage（いちばん低いスキルの段階）, skills: [{ skill, stage }] }
 */
export function itemStatus(state, item) {
  const recs = item.island ? state.cihai?.records[item.id] : state.srs[item.id];
  const names = item.island ? seaSkills : SKILLS_BY_KIND[item.kind] ?? Object.keys(recs ?? {});
  const skills = names.filter(k => item.kind === 'word' || recs?.[k])
    .map(skill => ({ skill, stage: recs?.[skill]?.stage ?? 0 }));
  const stage = skills.length ? Math.min(...skills.map((x) => x.stage)) : 0;
  return { learned: !!recs, mastered: skills.length > 0 && stage >= MASTERED_STAGE, stage, skills };
}

// 図鑑専用。レベル・実績・通常出題の data.items は変えない。
const seaItems = words.map(w => ({
  id: w.id, island: w.island, kind: 'word', hanzi: w.hanzi, pinyin: w.reading,
  meaning: [w.meaning], examples: [{ zh: w.example, ja: w.ja }],
}));

export function summarize(list) {
  return { have: list.filter(x => x.learned).length, total: list.length, mastered: list.filter(x => x.mastered).length };
}

/** 欄の項目（ID 順）と覚え具合 */
export function dexItems(state, data, kinds) {
  const list = [...data.items.values()]
    .filter((it) => kinds.includes(it.kind))
    .sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind) || a.id.localeCompare(b.id));
  if (kinds.includes('word')) list.push(...seaItems);
  return list.map((item) => ({ item, ...itemStatus(state, item) }));
}

/** 敵を倒した回数（古いセーブは、地図で倒した敵を1回と数える） */
export function winsOf(state, data, enemyId) {
  const n = state.stats?.wins?.[enemyId] ?? 0;
  if (n > 0) return n;
  for (const area of data.areas.values()) {
    if (area.objects.some((o) => o.type === 'battle' && o.enemy === enemyId && state.explore.cleared[o.id])) return 1;
  }
  return 0;
}

/** 敵の欄：[{ enemy, wins }]（区域の順） */
export function dexEnemies(state, data) {
  return [...data.enemies.values()].map((enemy) => ({ enemy, wins: winsOf(state, data, enemy.id) }));
}

/** 装備の入手先：作业台（craft あり）か屋台（地図の上の屋台が売っているもの） */
export function equipmentSource(data, def) {
  if (def.craft) return '作业台（野営地）';
  for (const area of data.areas.values()) {
    const shop = area.objects.find((o) => o.type === 'shop' && o.goods?.includes(def.id));
    if (shop) return `${area.name}の${shop.name}`;
  }
  return '—';
}

/** 欄ごとの「載った数 / 全部の数」 */
export function dexProgress(state, data) {
  const out = {};
  for (const tab of DEX_TABS) {
    if (tab.kinds) {
      const list = dexItems(state, data, tab.kinds);
      out[tab.id] = summarize(list);
    }
  }
  const enemies = dexEnemies(state, data);
  out.enemies = { have: enemies.filter((x) => x.wins > 0).length, total: enemies.length };
  const eq = [...data.equipment.values()];
  out.equipment = { have: eq.filter((d) => state.inventory.equipment.includes(d.id)).length, total: eq.length };
  const comp = data.companions ?? [];
  out.companions = { have: comp.filter((c) => isJoined(state, c.id)).length, total: comp.length };
  return out;
}
