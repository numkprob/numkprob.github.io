// ============================================================
// 封印（進むための条件。設計書 4.6）
// 条件の種類：
//   accuracy       … 決まった項目の正解率（例：四声それぞれ直近3回で2回正解）
//   mastery        … 決まった項目のスキルの習熟（段階4以上）の割合
//   companionSkill … 特定の仲間の技（その仲間がいて、技の問題に正解すると開く）
//   equipment      … 特定の装備を持っている
//   affinity       … 特定の仲間の親密度 Lv
//   affinityAll    … 仲間全員の親密度 Lv（饕餮に挑む条件）
//   trials         … 修行場の試練を越えている（"toneFarm.fourTones" の形）
// 地図の上の敵に require（条件の配列）があれば、そろうまで戦えない（evaluateAll）。
// どの条件も「あと何%か」（progress：0〜1）と、項目ごとの内訳（lines）を返す。
// ============================================================

import { MASTERED_STAGE } from '../core/srs.js';
import { CHARACTERS, isJoined } from './companions.js';
import { TRIALS as FARM_TRIALS } from './toneFarm.js';
import { TRIALS as FORGE_TRIALS } from './glyphForge.js';

const TRIAL_DEFS = { toneFarm: FARM_TRIALS, glyphForge: FORGE_TRIALS };
const COMPANIONS = Object.keys(CHARACTERS).filter((id) => CHARACTERS[id].companion);

const AUDIO_SKILLS = new Set(['tone', 'listening']);

/**
 * 条件を調べる。
 * ctx：{ items: Map（項目）, skills: 技のデータ（ID→技）, audio: 中国語の声があるか }
 * 戻り値：{ ok, progress, lines: [{ label, ok, detail }], summary }
 */
export function evaluateSeal(state, cond, ctx) {
  switch (cond.kind) {
    case 'accuracy': return accuracy(state, cond, ctx);
    case 'mastery': return mastery(state, cond, ctx);
    case 'companionSkill': {
      const joined = isJoined(state, cond.companion);
      const skill = ctx.skills?.[cond.skill];
      const who = CHARACTERS[cond.companion]?.name ?? cond.companion;
      return {
        ok: joined,
        progress: joined ? 1 : 0,
        lines: [{ label: `${who}の「${skill?.name ?? cond.skill}」`, ok: joined, detail: joined ? '技の問題に正解すると開く' : `${who}がまだ仲間にいない` }],
        summary: joined ? `${who}の技で開けられる` : `${who}の「${skill?.name ?? cond.skill}」が要る`,
      };
    }
    case 'equipment': {
      const ok = state.inventory.equipment.includes(cond.item);
      return { ok, progress: ok ? 1 : 0, lines: [{ label: cond.label ?? cond.item, ok, detail: ok ? '持っている' : 'まだ持っていない' }], summary: ok ? '装備で開けられる' : `「${cond.label ?? cond.item}」が要る` };
    }
    case 'affinity': {
      const c = state.companions[cond.companion];
      const lv = c?.level ?? 1;
      const ok = lv >= cond.level;
      const who = CHARACTERS[cond.companion]?.name ?? cond.companion;
      return { ok, progress: Math.min(1, lv / cond.level), lines: [{ label: `${who}の親密度`, ok, detail: `Lv${lv} / Lv${cond.level}` }], summary: `${who}の親密度 Lv${cond.level} 以上` };
    }
    case 'affinityAll': {
      const lines = COMPANIONS.map((id) => {
        const lv = state.companions[id]?.level ?? 1;
        return { label: `${CHARACTERS[id].name}の親密度`, ok: isJoined(state, id) && lv >= cond.level, detail: isJoined(state, id) ? `Lv${lv} / Lv${cond.level}` : 'まだ仲間にいない', value: isJoined(state, id) ? Math.min(1, lv / cond.level) : 0 };
      });
      return { ok: lines.every((l) => l.ok), progress: avgValue(lines), lines, summary: `仲間全員の親密度 Lv${cond.level} 以上` };
    }
    case 'trials': {
      const lines = cond.trials.map((key) => {
        const [place, id] = key.split('.');
        const ok = !!state.minigames[place]?.trials?.[id];
        return { label: TRIAL_DEFS[place]?.[id]?.name ?? key, ok, detail: ok ? '越えた' : 'まだ（修行場で受けられる）', value: ok ? 1 : 0 };
      });
      return { ok: lines.every((l) => l.ok), progress: avgValue(lines), lines, summary: '修行場の試練を越えている' };
    }
    default:
      throw new Error(`不明な条件：${cond.kind}`);
  }
}

const avgValue = (lines) => lines.reduce((a, l) => a + l.value, 0) / lines.length;

/** 条件をまとめて調べる（地図の上の敵の require など）。lines はすべての条件の内訳をつなげたもの */
export function evaluateAll(state, conds, ctx) {
  const evs = conds.map((c) => evaluateSeal(state, c, ctx));
  return {
    ok: evs.every((e) => e.ok),
    progress: evs.reduce((a, e) => a + e.progress, 0) / evs.length,
    lines: evs.flatMap((e) => e.lines),
    summary: evs.map((e) => e.summary).join('・'),
  };
}

/** 使うスキル（音声がなければ、聞き取り・声調を外す。全部外れるときは読みに置き換える） */
function usableSkills(cond, ctx) {
  if (ctx.audio) return cond.skills;
  const rest = cond.skills.filter((s) => !AUDIO_SKILLS.has(s));
  return rest.length ? rest : ['reading'];
}

/**
 * 正解率の条件：項目ごとに、使うスキルのどれかで「直近 last 回のうち need 回以上正解」なら合格。
 * 例：{ kind:'accuracy', items:[妈,麻,马,骂], skills:['tone','reading'], last:3, need:2 }
 */
function accuracy(state, cond, ctx) {
  const skills = usableSkills(cond, ctx);
  const lines = cond.items.map((id) => {
    const item = ctx.items.get(id);
    let best = 0;
    for (const s of skills) {
      const hist = state.srs[id]?.[s]?.hist ?? [];
      const recent = hist.slice(-cond.last);
      best = Math.max(best, recent.filter((x) => x === 1).length);
    }
    return { label: item?.hanzi ?? id, ok: best >= cond.need, detail: `直近${cond.last}回で ${Math.min(best, cond.need)}/${cond.need} 回正解`, value: Math.min(best, cond.need) / cond.need };
  });
  const progress = lines.reduce((a, l) => a + l.value, 0) / lines.length;
  return {
    ok: lines.every((l) => l.ok),
    progress,
    lines,
    summary: `それぞれ直近${cond.last}回で${cond.need}回以上正解（${skills.map((s) => SKILL_NAMES[s]).join('か')}）`,
  };
}

/** 習熟の条件：対象のスキルのうち、段階4以上の割合が rate 以上 */
function mastery(state, cond, ctx) {
  const skills = usableSkills(cond, ctx);
  let total = 0;
  let done = 0;
  for (const id of cond.items) {
    for (const s of skills) {
      total++;
      if ((state.srs[id]?.[s]?.stage ?? 0) >= MASTERED_STAGE) done++;
    }
  }
  const rate = total ? done / total : 0;
  return {
    ok: rate >= cond.rate,
    progress: Math.min(1, rate / cond.rate),
    lines: [{ label: '習熟', ok: rate >= cond.rate, detail: `${done} / ${total}（目標 ${Math.round(cond.rate * 100)}%）` }],
    summary: `習熟の割合 ${Math.round(cond.rate * 100)}% 以上`,
  };
}

const SKILL_NAMES = { meaning: '意味', writing: '書き分け', listening: '聞き取り', reading: '読み', tone: '声調' };
