import { playerLevel } from './level.js';
// ============================================================
// 実績（バッジ。設計書 4.10・5.8）
// 画面を持たない計算だけの部品。データは data/floorN/achievements.json、画面は ui/dex.js の「実績」の欄。
// 取った実績は state.achievements（ID → 取った時刻）。セーブのたびに調べる（main.js の game.save）。
//
// 条件（cond.kind）
//   chapter { atLeast }        … 物語の章の番号（終えた章の数）
//   flag { flag }              … 物語のフラグ
//   lessons { count }          … 学んだ竹简の束（count: 'all' はその層の全部）
//   learned { itemKind, count } / mastered { count } … 学んだ・習熟した項目（習熟＝すべての力が段階4以上）
//   level { level }            … プレイヤーの Lv（習熟したスキル20ごとに +1）
//   stat { stat, count }       … state.stats の数（correct・bestCombo・combos・defeats・gifts）
//   wins { count } / sameFoe { count } / foes { count } … 敵に勝った回数の合計・同じ敵に・倒した種類
//   count { of, count }        … 探索の数（solved＝謎解き・taken＝宝箱・opened＝封印）
//   affinity { companion（'all' で全員）, level }
//   minigame { place, key, count } … 修行場の数（key が物（composed）なら中の数）
//   trial { trial }            … 修行場の試練（"toneFarm.fourTones"）
//   toneClasses { prefix, count, min, rate } … 声調の組の正答率（ファームの classHist）
//   equipment { count } / crafted { count } / slots { count } / coins { count }
//   rinne { key（round・wu・listen・half・type）, count } … 輪回（systems/rinne.js）
// ============================================================

import { MASTERED_STAGE } from '../core/srs.js';
import { SKILLS_BY_KIND } from '../core/data.js';
import { winsOf } from './dex.js';

const COMPANIONS = ['xiaoyang', 'suyun', 'gumo'];

/** 項目が習熟しているか（すべての力が段階4以上） */
function isMasteredItem(item, recs) {
  const skills = (SKILLS_BY_KIND[item.kind] ?? []).filter((sk) => recs[sk]);
  return skills.length > 0 && skills.every((sk) => recs[sk].stage >= MASTERED_STAGE);
}

/** 数の条件：{ have, need } を返す（'all' はその層の全部） */
function measure(state, data, c) {
  const items = [...data.items.values()];
  const chests = () => [...data.areas.values()].flatMap((a) => a.objects.filter((o) => o.type === 'chest'));
  switch (c.kind) {
    case 'chapter': return { have: state.story.chapter ?? 0, need: c.atLeast };
    case 'flag': return { have: state.story.flags[c.flag] ? 1 : 0, need: 1 };
    case 'lessons': return { have: Object.keys(state.learning.lessons).length, need: c.count === 'all' ? data.lessons.length : c.count };
    case 'learned': {
      const pool = items.filter((it) => !c.itemKind || it.kind === c.itemKind);
      return { have: pool.filter((it) => state.srs[it.id]).length, need: c.count === 'all' ? pool.length : c.count };
    }
    case 'mastered': return { have: items.filter((it) => state.srs[it.id] && isMasteredItem(it, state.srs[it.id])).length, need: c.count };
    case 'level': return { have: playerLevel(state), need: c.level };
    case 'stat': return { have: state.stats?.[c.stat] ?? 0, need: c.count };
    case 'wins': return { have: [...data.enemies.keys()].reduce((a, id) => a + winsOf(state, data, id), 0), need: c.count };
    case 'sameFoe': return { have: Math.max(0, ...[...data.enemies.keys()].map((id) => winsOf(state, data, id))), need: c.count };
    case 'foes': return { have: [...data.enemies.keys()].filter((id) => winsOf(state, data, id) > 0).length, need: c.count === 'all' ? data.enemies.size : c.count };
    case 'count': {
      const have = Object.keys(state.explore[c.of] ?? {}).length;
      return { have, need: c.count === 'all' ? (c.of === 'taken' ? chests().length : have) : c.count };
    }
    case 'affinity': {
      const lv = (id) => state.companions[id]?.level ?? 1;
      return { have: c.companion === 'all' ? Math.min(...COMPANIONS.map(lv)) : lv(c.companion), need: c.level };
    }
    case 'minigame': {
      const v = state.minigames[c.place]?.[c.key] ?? 0;
      return { have: typeof v === 'object' ? Object.keys(v).length : v, need: c.count };
    }
    case 'trial': {
      const [place, id] = c.trial.split('.');
      return { have: state.minigames[place]?.trials?.[id] ? 1 : 0, need: 1 };
    }
    case 'toneClasses': {
      const hist = state.minigames.toneFarm?.classHist ?? {};
      const good = Object.entries(hist).filter(([k, h]) => k.startsWith(c.prefix) && /\d/.test(k[c.prefix.length])
        && h.length >= c.min && h.filter((x) => x === 1).length / h.length >= c.rate);
      return { have: good.length, need: c.count };
    }
    case 'equipment': return { have: state.inventory.equipment.length, need: c.count };
    case 'crafted': return { have: state.inventory.equipment.filter((id) => data.equipment.get(id)?.craft).length, need: c.count };
    case 'slots': return { have: Object.values(state.inventory.equipped ?? {}).filter(Boolean).length, need: c.count };
    case 'coins': return { have: state.inventory.coins, need: c.count };
    case 'rinne': {
      const r = state.rinne ?? {};
      const have = c.key === 'round' || c.key === 'wu' ? r[c.key] ?? 0 : r.wins?.[c.key] ?? 0;
      return { have, need: c.count };
    }
    default: throw new Error(`不明な実績の条件：${c.kind}`);
  }
}

/** 実績の進み具合：{ ok, have, need, progress（0〜1） } */
export function progressOf(state, data, a) {
  const { have, need } = measure(state, data, a.cond);
  return { ok: have >= need, have: Math.min(have, need), need, progress: need ? Math.min(1, have / need) : 1 };
}

/**
 * まだ取っていない実績を調べ、条件を満たしたものを取る。
 * 戻り値：新しく取った実績の配列
 */
export function checkAchievements(state, data, now = Date.now()) {
  state.achievements ??= {};
  const got = [];
  for (const a of data.achievements ?? []) {
    if (state.achievements[a.id]) continue;
    if (progressOf(state, data, a).ok) {
      state.achievements[a.id] = now;
      got.push(a);
    }
  }
  return got;
}

/** 記録の数を足す（state.stats） */
export function addStat(state, key, n = 1) {
  state.stats ??= {};
  state.stats[key] = (state.stats[key] ?? 0) + n;
}

/** 記録の最高値を更新する */
export function maxStat(state, key, value) {
  state.stats ??= {};
  state.stats[key] = Math.max(state.stats[key] ?? 0, value);
}
