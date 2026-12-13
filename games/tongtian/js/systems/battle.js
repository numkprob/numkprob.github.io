// ============================================================
// 戦闘（設計書 4.4）
// 画面を持たない計算だけの部品。画面は ui/battle.js、テストは tests/battle.test.js。
//
// 1ターンの流れ
//   プレイヤーの番：行動を選ぶ（言灵・仲間の技・合体技は問題に答える。攻撃・道具は問題なし）
//   敵の番：敵の攻撃が問題として来る。正解すると大きく防げる（守り）
// パーティの体力は1本（プレイヤーと仲間で共有）。
// ============================================================

import { isDue, isWeak, MASTERED_STAGE } from '../core/srs.js';
import { shuffle } from '../core/pinyin.js';

// ------------------------------------------------------------
// 五行（属性）。相克：木→土→水→火→金→木（左が右に強い）
// ------------------------------------------------------------
export const ELEMENTS = {
  wood: { zh: '木', name: '木', color: '#6fae6a' },
  fire: { zh: '火', name: '火', color: '#e0664f' },
  earth: { zh: '土', name: '土', color: '#c29a5b' },
  metal: { zh: '金', name: '金', color: '#c9c9c9' },
  water: { zh: '水', name: '水', color: '#5f9cc9' },
};
const OVERCOMES = { wood: 'earth', earth: 'water', water: 'fire', fire: 'metal', metal: 'wood' };

/** 属性補正：有利 1.5倍、不利 0.75倍、それ以外 1倍 */
export function elementMult(attack, defend) {
  if (!attack || !defend) return 1;
  if (OVERCOMES[attack] === defend) return 1.5;
  if (OVERCOMES[defend] === attack) return 0.75;
  return 1;
}

// ------------------------------------------------------------
// 数値の初期値（設計書 5.9。調整してよい）
// ------------------------------------------------------------
export const TIME_LIMIT_MS = 10000;     // 攻撃の問題の制限時間
export const DEFENSE_LIMIT_MS = 12000;  // 守りの問題の制限時間
export const CRIT = 1.3;                // 苦手（段階3以下）に正解したときの会心
export const COMBO_MAX = 5;             // 連撃ゲージ：連続正解でたまる
export const GUARD_RATE = 0.2;          // 守りに成功したときに受けるダメージの割合
export const ATTACK_MULT = 0.4;         // ふつうの攻撃（問題なし）
export const WORD_MULT = 1.0;           // 言灵（その敵の出題の種類で答える）
export const COMBO_MULT = 1.4;          // 合体技（2問。正解1問ごとに）
export const TEA_HEAL = 0.4;            // 热茶：最大体力の 40% 回復

/** 速さ補正：すぐ答えるほど強い。1秒以内 1.5倍 → 制限時間ちょうど 1.0倍 */
export function speedMult(ms, limit = TIME_LIMIT_MS) {
  const t = Math.min(1, Math.max(0, (ms - 1000) / (limit - 1000)));
  return Math.round((1.5 - 0.5 * t) * 100) / 100;
}

/** ダメージの式（設計書 4.4） */
export function calcDamage({ atk, mult = 1, speed = 1, element = 1, crit = 1, def = 0 }) {
  return Math.max(1, Math.round(atk * mult * speed * element * crit - def));
}

/** プレイヤーの攻撃力（Lv）と、仲間の攻撃力（親密度 Lv） */
export const playerAtk = (lv) => 10 + 2 * (lv - 1);
export const companionAtk = (affinityLv) => 6 + 2 * (affinityLv - 1);
export const partyMaxHp = (lv) => 60 + 5 * (lv - 1);

// ------------------------------------------------------------
// 出題する項目を選ぶ
// ------------------------------------------------------------

/** 音声がないときの置き換え（声調→読み、聞き取り→意味） */
const NO_AUDIO = { tone: 'reading', listening: 'meaning', hear: 'reading' };

/**
 * 戦闘で出す1問の項目を選ぶ。期限が来たもの・弱点を優先する（戦闘＝復習）。
 * spec：{ skills: ['meaning'], categories?: [...], kinds?: [...] }
 * 戻り値：{ item, skill } または null
 */
export function pickBattleItem(srs, items, spec, { now, rand = Math.random, audio = true }) {
  const skills = [...new Set(spec.skills.map((s) => (audio ? s : NO_AUDIO[s] ?? s)))];
  const candidates = [];
  for (const [id, recs] of Object.entries(srs)) {
    const item = items.get(id);
    if (!item) continue;
    if (spec.kinds && !spec.kinds.includes(item.kind)) continue;
    if (spec.categories && !spec.categories.includes(item.category)) continue;
    for (const skill of skills) if (recs[skill]) candidates.push({ item, skill, rec: recs[skill] });
  }
  if (candidates.length === 0) {
    // 条件に合う項目がなければ、学んだ項目の「意味」か「読み」
    if (spec.fallback === false) return null;
    return pickBattleItem(srs, items, { skills: ['meaning', 'reading'], fallback: false }, { now, rand, audio });
  }
  const urgent = candidates.filter((c) => isDue(c.rec, now) || isWeak(c.rec));
  const list = urgent.length && rand() < 0.7 ? urgent : candidates;
  const pick = shuffle(list, rand)[0];
  return { item: pick.item, skill: pick.skill };
}

// ------------------------------------------------------------
// 戦闘の状態と進行
// ------------------------------------------------------------

/**
 * 戦闘を始める。
 * @param {object} enemy 敵のデータ（enemies.json の1件）
 * @param {object} p { lv, hp, maxHp, companions: [{ id, level, skills: [技のデータ] }], tea, element }
 */
export function createBattle(enemy, p) {
  return {
    enemy: { ...enemy, hp: enemy.hp, maxHp: enemy.hp },
    // 装備：atkBonus（筆）・timeMs（硯で延びる答える時間）・guard（硯の守り）・element（墨の属性）
    party: { hp: p.hp, maxHp: p.maxHp, lv: p.lv, element: p.element ?? null, atkBonus: p.atkBonus ?? 0, timeMs: p.timeMs ?? 0, guard: p.guard ?? 0 },
    companions: p.companions,
    tea: p.tea ?? 0,
    combo: 0,
    atkUpTurns: 0,
    cooldowns: {},
    turn: 1,
    phase: 'player', // player → (question) → enemy → (defense) → player … / won / lost
    pending: null,
    // 守り（夔の「雷の咆哮」など）：決まった技で破るまで、受けるダメージが減る
    wardUp: !!enemy.ward,
    log: enemy.ward ? [`${enemy.name}が現れた！`, `${enemy.ward.name}が言葉の力を打ち消している。${enemy.ward.hint}。`] : [`${enemy.name}が現れた！`],
  };
}

/** 今選べる行動 */
export function actions(b) {
  const list = [
    { id: 'word', label: '言灵', sub: `問題に答えて攻撃（${b.enemy.question.label}）`, question: true },
  ];
  for (const c of b.companions) {
    for (const sk of c.skills) {
      const cd = b.cooldowns[sk.id] ?? 0;
      list.push({
        id: `skill:${sk.id}`, label: sk.name, sub: `${c.name}の技（${sk.domain.label}の問題）`,
        question: true, disabled: cd > 0, reason: cd > 0 ? `あと${cd}ターン` : '', zh: true,
      });
    }
  }
  if (b.combo >= COMBO_MAX && b.companions.length > 0) {
    list.push({ id: 'combo', label: '合体技', sub: '2問続けて答える大技', question: true, special: true });
  }
  list.push({ id: 'attack', label: '攻撃', sub: '問題なし（弱い）', question: false });
  list.push({ id: 'tea', label: `热茶 ×${b.tea}`, sub: '体力を回復', question: false, disabled: b.tea <= 0, zh: true });
  return list;
}

/**
 * 行動を選ぶ。
 * 問題が要る行動なら b.pending に出題の条件を入れて { question: spec } を返す（画面が出題し、resolveAnswer を呼ぶ）。
 * 問題が要らない行動はすぐに効果を出し、敵の番に移る。
 */
export function chooseAction(b, actionId) {
  if (b.phase !== 'player') throw new Error('プレイヤーの番ではない');
  if (actionId === 'word') {
    b.pending = { kind: 'word', spec: b.enemy.question };
  } else if (actionId.startsWith('skill:')) {
    const { companion, skill } = findSkill(b, actionId.slice(6));
    b.pending = { kind: 'skill', companion, skill, spec: skill.domain };
  } else if (actionId === 'combo') {
    const companion = b.companions[0];
    const skill = companion.skills[0];
    b.pending = { kind: 'combo', companion, step: 1, correct: 0, speeds: [], specs: [b.enemy.question, skill.domain] };
    b.pending.spec = b.pending.specs[0];
  } else if (actionId === 'attack') {
    hitEnemy(b, calcDamage({ atk: currentAtk(b), mult: ATTACK_MULT, def: b.enemy.def }), '攻撃');
    return afterPlayer(b);
  } else if (actionId === 'tea') {
    if (b.tea <= 0) return { ignored: true };
    b.tea -= 1;
    const heal = Math.round(b.party.maxHp * TEA_HEAL);
    b.party.hp = Math.min(b.party.maxHp, b.party.hp + heal);
    b.log.push(`热茶を飲んだ。体力が ${heal} 回復した。`);
    return afterPlayer(b);
  }
  b.phase = 'question';
  return { question: b.pending.spec, kind: b.pending.kind };
}

function findSkill(b, skillId) {
  for (const c of b.companions) {
    const skill = c.skills.find((s) => s.id === skillId);
    if (skill) return { companion: c, skill };
  }
  throw new Error(`技 ${skillId} がない`);
}

const currentAtk = (b) => Math.round((playerAtk(b.party.lv) + (b.party.atkBonus ?? 0)) * (b.atkUpTurns > 0 ? 1.3 : 1));

function hitEnemy(b, dmg, label, skillId = null) {
  const ward = b.enemy.ward;
  if (ward && b.wardUp) {
    if (skillId === ward.skill) {
      b.wardUp = false;
      b.log.push(ward.breakText);
    } else {
      dmg = Math.max(1, Math.round(dmg * ward.mult));
      b.log.push(`${ward.name}に阻まれ、力が弱まった。`);
    }
  }
  b.enemy.hp = Math.max(0, b.enemy.hp - dmg);
  b.log.push(`${label}！ ${b.enemy.name}に ${dmg} のダメージ。`);
  return dmg;
}

function countCombo(b, correct) {
  b.combo = correct ? Math.min(COMBO_MAX, b.combo + 1) : 0;
}

/**
 * 問題の答えを反映する。
 * answer：{ correct, ms, stage（その項目のスキルの段階。会心に使う）}
 * 戻り値：{ damage?, heal?, next: 'question'（合体技の2問目）| 'enemy' | 'won' }
 */
export function resolveAnswer(b, { correct, ms, stage = 0 }) {
  if (b.phase !== 'question') throw new Error('問題に答える番ではない');
  const p = b.pending;
  const speed = speedMult(ms, TIME_LIMIT_MS + (b.party.timeMs ?? 0));
  const crit = correct && stage < MASTERED_STAGE ? CRIT : 1;
  countCombo(b, correct);

  if (p.kind === 'word') {
    if (!correct) { b.log.push('言灵は届かなかった……'); return afterPlayer(b); }
    const dmg = calcDamage({ atk: currentAtk(b), mult: WORD_MULT, speed, element: elementMult(b.party.element, b.enemy.element), crit, def: b.enemy.def });
    const dealt = hitEnemy(b, dmg, crit > 1 ? '言灵・会心' : '言灵');
    return { ...afterPlayer(b), damage: dealt, speed, crit };
  }

  if (p.kind === 'skill') {
    const { skill, companion } = p;
    b.cooldowns[skill.id] = skill.cooldown ?? 0;
    if (!correct) { b.log.push(`${skill.name}は不発に終わった……`); return afterPlayer(b); }
    return { ...applySkill(b, skill, companion, speed, crit), ...afterPlayer(b) };
  }

  if (p.kind === 'combo') {
    if (correct) { p.correct += 1; p.speeds.push(speed); }
    if (p.step === 1) {
      p.step = 2;
      p.spec = p.specs[1];
      return { next: 'question', question: p.spec, kind: 'combo' };
    }
    b.combo = 0;
    if (p.correct === 0) { b.log.push('合体技は失敗した……'); return afterPlayer(b); }
    const avg = p.speeds.reduce((a, s) => a + s, 0) / p.speeds.length;
    const atk = currentAtk(b) + companionAtk(p.companion.level);
    const dmg = calcDamage({ atk, mult: COMBO_MULT * p.correct, speed: avg, element: elementMult(p.companion.element, b.enemy.element), def: b.enemy.def });
    const dealt = hitEnemy(b, dmg, `合体技（${p.correct}/2）`);
    return { ...afterPlayer(b), damage: dealt };
  }
  throw new Error('不明な行動');
}

/** 仲間の技の効果 */
function applySkill(b, skill, companion, speed, crit) {
  const e = skill.effect;
  if (e.type === 'rally') {
    // 回復＋数ターン攻撃力アップ（晓阳の「打气」）
    const heal = Math.round(b.party.maxHp * e.heal);
    b.party.hp = Math.min(b.party.maxHp, b.party.hp + heal);
    b.atkUpTurns = e.turns;
    b.buffFresh = true; // かけたターンの終わりには減らさない
    b.log.push(`${companion.name}の${skill.name}！ 体力が ${heal} 回復し、${e.turns}ターン攻撃力が上がった。`);
    return { heal };
  }
  // 攻撃の技（顾墨の「破字」など）
  const dmg = calcDamage({
    atk: companionAtk(companion.level), mult: e.mult ?? 1.5, speed, crit,
    element: elementMult(companion.element, b.enemy.element), def: e.ignoreDef ? 0 : b.enemy.def,
  });
  const dealt = hitEnemy(b, dmg, `${companion.name}の${skill.name}`, skill.id);
  return { damage: dealt };
}

/** プレイヤーの行動のあと：勝ったか、敵の番か */
function afterPlayer(b) {
  b.pending = null;
  if (b.enemy.hp <= 0) {
    b.phase = 'won';
    b.log.push(`${b.enemy.name}を倒した！`);
    return { next: 'won' };
  }
  b.phase = 'enemy';
  return { next: 'enemy' };
}

/** 敵の番：攻撃が問題として来る（守り） */
export function enemyTurn(b) {
  if (b.phase !== 'enemy') throw new Error('敵の番ではない');
  b.phase = 'defense';
  b.pending = { kind: 'defense', spec: b.enemy.question };
  b.log.push(`${b.enemy.name}の攻撃！ 答えて守ろう。`);
  return { question: b.enemy.question, kind: 'defense' };
}

/** 守りの答え：正解ならダメージを大きく減らす */
export function resolveDefense(b, { correct }) {
  if (b.phase !== 'defense') throw new Error('守りの番ではない');
  countCombo(b, correct);
  const raw = Math.max(1, b.enemy.atk - (b.party.guard ?? 0));
  const dmg = correct ? Math.max(1, Math.round(raw * GUARD_RATE)) : raw;
  b.party.hp = Math.max(0, b.party.hp - dmg);
  b.log.push(correct ? `守った！ ダメージは ${dmg} だけ。` : `守れなかった。${dmg} のダメージ。`);
  b.pending = null;
  // ターンの終わり：待ち時間と効果を1減らす
  for (const id of Object.keys(b.cooldowns)) b.cooldowns[id] = Math.max(0, b.cooldowns[id] - 1);
  if (b.buffFresh) b.buffFresh = false;
  else b.atkUpTurns = Math.max(0, b.atkUpTurns - 1);
  b.turn += 1;
  if (b.party.hp <= 0) {
    b.phase = 'lost';
    b.log.push('力尽きてしまった……');
    return { damage: dmg, next: 'lost' };
  }
  b.phase = 'player';
  return { damage: dmg, next: 'player' };
}

/** 勝ったときの報酬（銅銭と素材） */
export function rewardOf(enemy, rand = Math.random) {
  const [min, max] = enemy.coins ?? [0, 0];
  const coins = min + Math.floor(rand() * (max - min + 1));
  const materials = {};
  for (const d of enemy.drops ?? []) {
    if (rand() < d.rate) materials[d.id] = (materials[d.id] ?? 0) + (d.count ?? 1);
  }
  return { coins, materials };
}
