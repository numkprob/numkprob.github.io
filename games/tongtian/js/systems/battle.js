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
import { SKILLS_BY_KIND } from '../core/data.js';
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
export const OVERCOMES = { wood: 'earth', earth: 'water', water: 'fire', fire: 'metal', metal: 'wood' };

/** 表示と実際の攻撃で共用。無効な墨だけを外して撃つ場合は無属性。 */
export function matchup(enemy, element) {
  return element && element === enemy.immune ? 0 : elementMult(element, enemy.element);
}

export function inkElement(b) {
  return matchup(b.enemy, b.party.element) ? b.party.element : null;
}

export function comboPartner(b) {
  return b.pending?.kind === 'combo' ? b.pending.companion
    : b.companions.find(c => matchup(b.enemy, c.element) > 0);
}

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
export const WORD_MULT = 1.0;           // 言灵（学習済みの範囲から出題）
export const COMBO_MULT = 1.4;          // 合体技（2問。正解1問ごとに）
export const TEA_HEAL = 0.4;            // 热茶：最大体力の 40% 回復
// ボスの段階（饕餮。設計書 5.6）
export const EATEN_MAX = 3;             // 腹に入る語の数
export const EATEN_ATK = 2;             // 腹の中の語1つにつき、敵の攻撃 +2
export const RECLAIM_MULT = 1.5;        // 取り返して反撃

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

const MIXED = { mixed: true, label: 'ランダム', skills: [...new Set([...Object.values(SKILLS_BY_KIND).flat(), 'hear'])] };
/** 音声がないときの置き換え（声調→読み、聞き取り→意味） */
const NO_AUDIO = { tone: 'reading', listening: 'meaning', hear: 'reading' };

/**
 * 戦闘で出す1問の項目を選ぶ。期限が来たもの・弱点を優先する（戦闘＝復習）。
 * spec：{ skills: ['meaning'], categories?: [...], kinds?: [...] }
 * 戻り値：{ item, skill } または null
 */
export function pickBattleItem(srs, items, spec, {
  now, rand = Math.random, audio = true, exclude = [], previous = null, history = [], defense = false,
}) {
  const skills = [...new Set(spec.skills.map(s => audio ? s : NO_AUDIO[s] ?? s))];
  const candidates = [];
  const skip = new Set(exclude);
  const eaten = new Set(exclude.map(id => items.get(id)?.hanzi).filter(Boolean));
  for (const [id, recs] of Object.entries(srs)) {
    const item = items.get(id);
    if (!item || (spec.itemId ? id !== spec.itemId : skip.has(id) || eaten.has(item.hanzi))) continue;
    if (spec.kinds && !spec.kinds.includes(item.kind)) continue;
    if (spec.categories && !spec.categories.includes(item.category)) continue;
    for (const skill of skills) if (recs[skill]) candidates.push({ item, skill, rec: recs[skill] });
  }
  if (!candidates.length) {
    if (spec.fallback === false) return null;
    // 候補がないときだけ範囲を広げる。取り返す対象と、音声なしの条件は維持。
    const options = { now, rand, audio, exclude, previous, history, defense };
    const fallback = { itemId: spec.itemId, fallback: false };
    return pickBattleItem(srs, items, { ...fallback, skills: ['meaning', 'reading'] }, options)
      ?? pickBattleItem(srs, items, { ...fallback, skills: MIXED.skills }, options);
  }
  // 語と漢字でIDが違っても同じ表記は避ける。少数なら古い候補から戻す。
  let pool = candidates;
  function prefer(test) {
    const filtered = pool.filter(test);
    if (filtered.length) pool = filtered;
  }
  for (const h of history.slice(-3).reverse()) {
    prefer(c => c.item.id !== h.id && (!h.hanzi || c.item.hanzi !== h.hanzi));
  }
  if (!history.length && previous) prefer(c => c.item.id !== previous);
  const last = history.at(-1);
  if (last) prefer(c => c.skill !== last.skill);
  const own = [...history].reverse().find(h => h.defense === defense);
  if (own && own !== last) prefer(c => c.skill !== own.skill);
  if (spec.mixed) {
    const roll = rand();
    if (roll < 0.5) {
      // 直近の誤答ほど重く、正解を重ねるほど軽くする。
      const missed = [];
      for (const c of pool) {
        const hist = c.rec.hist ?? [];
        const last = hist.lastIndexOf(0);
        if (last >= 0) missed.push(...Array(isWeak(c.rec) ? 3 : last >= hist.length - 3 ? 2 : 1).fill(c));
      }
      if (missed.length) return sample(missed);
    }
    const due = roll < 0.75 ? pool.filter(c => isDue(c.rec, now)) : [];
    return sample(due.length ? due : pool);

    function sample(list) {
      const { item, skill } = list[Math.floor(rand() * list.length)];
      return { item, skill };
    }
  }
  const urgent = pool.filter((c) => isDue(c.rec, now) || isWeak(c.rec));
  const list = urgent.length && rand() < 0.7 ? urgent : pool;
  const pick = shuffle(list, rand)[0];
  return { item: pick.item, skill: pick.skill };
}

/**
 * 饕餮が食べる語を選ぶ：学んだ「語」のうち、よく覚えている（段階の高い）ものから。
 * 戻り値：{ id, hanzi, pinyin } または null
 */
export function pickDevourWord(srs, items, eatenIds = [], rand = Math.random) {
  const skip = new Set(eatenIds);
  const list = [];
  for (const [id, recs] of Object.entries(srs)) {
    const item = items.get(id);
    if (!item || item.kind !== 'word' || skip.has(id)) continue;
    const stages = Object.values(recs).map((r) => r.stage ?? 0);
    list.push({ item, stage: Math.max(0, ...stages), r: rand() });
  }
  if (!list.length) return null;
  list.sort((a, b) => b.stage - a.stage || a.r - b.r);
  const top = list.slice(0, 5);
  const { item } = top[Math.floor(rand() * top.length)];
  return { id: item.id, hanzi: item.hanzi, pinyin: item.pinyin };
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
  const b = {
    enemy: { ...enemy, hp: enemy.hp, maxHp: enemy.hp },
    // 装備：atkBonus（筆）・timeMs（硯で延びる答える時間）・guard（硯の守り）・element（墨の属性）
    party: { hp: p.hp, maxHp: p.maxHp, lv: p.lv, element: p.element ?? null, atkBonus: p.atkBonus ?? 0, timeMs: p.timeMs ?? 0, guard: p.guard ?? 0 },
    // 紙：選択肢を消せる回数。印章：会心になる段階の上限（ふつうは習熟の手前まで）
    hints: p.hints ?? 0,
    critStage: p.critStage ?? MASTERED_STAGE,
    companions: p.companions,
    tea: p.tea ?? 0, teaUsed: false,
    combo: Math.min(COMBO_MAX, p.comboStart ?? 0), // 印章（连珠印）で始めからたまっている
    atkUpTurns: 0, defenseMs: 0, guardCleared: false, guardMisses: 0,
    cooldowns: {},
    turn: 1,
    phase: 'player', // player → (question) → enemy → (defense) → player … / won / lost
    pending: null,
    // 守り（夔の「雷の咆哮」など）：決まった技で破るまで、受けるダメージが減る
    wardUp: !!enemy.ward,
    log: enemy.ward ? [`${enemy.name}が現れた！`, `${enemy.ward.name}が言葉の力を打ち消している。${enemy.ward.hint}。`] : [`${enemy.name}が現れた！`],
    // ボスの段階（phases があるときだけ）。eaten：饕餮の腹の中の語
    stage: -1, baseQuestion: enemy.question, timeMult: 1, stageAtk: 0, eaten: [], volleyLeft: 0,
    // 輪回（systems/rinne.js）：timeScale＝答える時間の倍率、questionOverride＝出題の種類を固定（聞き取りだけ）
    timeScale: p.timeScale ?? 1, questionOverride: p.questionOverride ?? null,
  };
  if (b.questionOverride) b.enemy.question = b.questionOverride;
  if (enemy.phases?.length) enterStage(b, 0);
  return b;
}

// ------------------------------------------------------------
// ボスの段階（設計書 5.6。今は饕餮だけ）
// enemy.phases：[{ at（体力の割合。この値を下回ると次の段階）, name, text, mode?: 'devour',
//                  question?（出題の種類を変える）, ward?（守り。volley があれば守りが続く間その回数だけ続けて攻撃）,
//                  timeMult?（答える時間の倍率）, atkBonus? }]
// 1回の攻撃で段階を飛ばさないよう、次の段階の境目で体力が止まる。
// ------------------------------------------------------------

/** 今の段階（段階のない敵は null） */
export const currentStage = (b) => (b.stage >= 0 ? b.enemy.phases[b.stage] : null);

function enterStage(b, i) {
  const ph = b.enemy.phases[i];
  b.stage = i;
  b.enemy.question = b.questionOverride ?? ph.question ?? b.baseQuestion;
  b.enemy.ward = ph.ward ?? null;
  b.wardUp = !!ph.ward;
  b.timeMult = ph.timeMult ?? 1;
  b.stageAtk = ph.atkBonus ?? 0;
  b.stageChanged = i; // 画面が段階の切り替わりを見せたら消す
  b.log.push(`【${ph.name}】${ph.text ?? ''}`);
  if (ph.ward) b.log.push(`${ph.ward.name}：${ph.ward.hint}。`);
}

/** 答える時間（装備の硯で延び、ボスの段階で縮む）。kind：'attack' | 'defense' */
export function answerLimit(b, kind = 'attack') {
  const base = kind === 'defense' ? DEFENSE_LIMIT_MS : TIME_LIMIT_MS;
  const extra = kind === 'defense' ? b.defenseMs : 0;
  return Math.round((base + (b.party.timeMs ?? 0) + (extra ?? 0)) * (b.timeMult ?? 1) * (b.timeScale ?? 1));
}

/** 敵の攻撃力（段階の上乗せと、腹の中の語の数） */
export const enemyAtk = (b) => b.enemy.atk + (b.stageAtk ?? 0) + EATEN_ATK * (b.eaten?.length ?? 0);

/** 紙のヒントを1回使う（選択肢をひとつ消す）。使えたら true */
export function useHint(b) {
  if (!(b.hints > 0)) return false;
  b.hints -= 1;
  return true;
}

/** 敵の番に語を食べるか（画面が食べる語を選んで enemyTurn に渡す） */
export const wantsWord = (b) => currentStage(b)?.mode === 'devour' && b.eaten.length < EATEN_MAX;

/** 今選べる行動 */
export function actions(b) {
  const list = [];
  if (b.eaten?.length) {
    const w = b.eaten[0];
    list.push({ id: 'reclaim', label: '取り返す', sub: `食べられた「${w.hanzi}」に答えて反撃（腹の中 ${b.eaten.length}語）`, question: true, special: true });
  }
  list.push({ id: 'word', label: '言灵', sub: `問題に答えて攻撃（ランダム）`, question: true });
  for (const c of b.companions) {
    for (const sk of c.skills) {
      const cd = b.cooldowns[sk.id] ?? 0;
      const blocked = sk.effect.type === 'attack' && !matchup(b.enemy, c.element);
      list.push({
        id: `skill:${sk.id}`, label: sk.name, sub: `${c.name}の技（ランダム出題）`,
        question: true, disabled: blocked || cd > 0, reason: blocked ? '属性無効' : cd > 0 ? `あと${cd}ターン` : '', zh: true,
      });
    }
  }
  if (b.combo >= COMBO_MAX && comboPartner(b)) {
    list.push({ id: 'combo', label: '合体技', sub: '2問続けて答える大技', question: true, special: true });
  }
  list.push({ id: 'attack', label: '攻撃', sub: '問題なし（弱い）', question: false });
  list.push({ id: 'tea', label: `热茶 ×${b.tea}`, sub: b.teaUsed ? '使用済み' : '体力を回復（1戦1回）', question: false, disabled: b.teaUsed || b.tea <= 0, zh: true });
  return list;
}

/**
 * 行動を選ぶ。
 * 問題が要る行動なら b.pending に出題の条件を入れて { question: spec } を返す（画面が出題し、resolveAnswer を呼ぶ）。
 * 問題が要らない行動はすぐに効果を出し、敵の番に移る。
 */
export function chooseAction(b, actionId, partnerId) {
  if (b.phase !== 'player') throw new Error('プレイヤーの番ではない');
  if (actionId === 'word') {
    b.pending = { kind: 'word', spec: b.questionOverride ?? MIXED };
  } else if (actionId === 'reclaim') {
    if (!b.eaten?.length) return { ignored: true };
    const word = b.eaten[0];
    b.pending = { kind: 'reclaim', word, spec: { label: `取り返す：${word.hanzi}`, skills: b.questionOverride?.skills ?? ['meaning', 'listening'], itemId: word.id } };
  } else if (actionId.startsWith('skill:')) {
    const { companion, skill } = findSkill(b, actionId.slice(6));
    if (b.cooldowns[skill.id] > 0 || (skill.effect.type === 'attack' && !matchup(b.enemy, companion.element))) return { ignored: true };
    b.pending = { kind: 'skill', companion, skill, spec: b.questionOverride ?? MIXED };
  } else if (actionId === 'combo') {
    const companion = partnerId ? b.companions.find(c => c.id === partnerId) : comboPartner(b);
    if (b.combo < COMBO_MAX || !companion || !matchup(b.enemy, companion.element)) return { ignored: true };
    b.pending = { kind: 'combo', companion, step: 1, correct: 0, speeds: [], spec: b.questionOverride ?? MIXED };
  } else if (actionId === 'attack') {
    hitEnemy(b, calcDamage({ atk: currentAtk(b), mult: ATTACK_MULT, def: b.enemy.def }), '攻撃');
    return afterPlayer(b);
  } else if (actionId === 'tea') {
    if (b.teaUsed || b.tea <= 0) return { ignored: true };
    b.teaUsed = true;
    b.tea -= 1;
    const heal = Math.min(b.party.maxHp - b.party.hp, Math.round(b.party.maxHp * TEA_HEAL));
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

// 予告した敵は第2ターンから一度守りに成功するまで踏みとどまる。
export const needsGuard = b => !!b.enemy.guardTest && !b.guardCleared;
export const charged = b => needsGuard(b) && b.turn >= 2;

function hitEnemy(b, dmg, label, skillId = null) {
  if (needsGuard(b)) dmg = Math.min(dmg, b.enemy.hp - 1);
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
  // ボスの段階：次の段階の境目で止まり、段階が変わる
  const next = b.enemy.phases?.[b.stage + 1];
  const floor = next ? Math.ceil(b.enemy.maxHp * next.at) : 0;
  if (next && b.enemy.hp - dmg <= floor) dmg = Math.max(0, b.enemy.hp - floor);
  b.enemy.hp = Math.max(0, b.enemy.hp - dmg);
  b.log.push(`${label}！ ${b.enemy.name}に ${dmg} のダメージ。`);
  if (next && b.enemy.hp <= floor) enterStage(b, b.stage + 1);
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
  const speed = speedMult(ms, answerLimit(b));
  const crit = correct && stage < (b.critStage ?? MASTERED_STAGE) ? CRIT : 1;
  countCombo(b, correct);

  if (p.kind === 'reclaim') {
    if (!correct) { b.log.push(`「${p.word.hanzi}」は取り返せなかった……`); return afterPlayer(b); }
    b.eaten = b.eaten.filter((w) => w.id !== p.word.id);
    b.log.push(`「${p.word.hanzi}」を取り返した！`);
    const dmg = calcDamage({ atk: currentAtk(b), mult: RECLAIM_MULT, speed, element: matchup(b.enemy, inkElement(b)), crit, def: b.enemy.def });
    const dealt = hitEnemy(b, dmg, '取り返して反撃');
    return { ...afterPlayer(b), damage: dealt, speed, crit, reclaimed: p.word };
  }

  if (p.kind === 'word') {
    if (!correct) { b.log.push('言灵は届かなかった……'); return afterPlayer(b); }
    const dmg = calcDamage({ atk: currentAtk(b), mult: WORD_MULT, speed, element: matchup(b.enemy, inkElement(b)), crit, def: b.enemy.def });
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
      return { next: 'question', question: p.spec, kind: 'combo' };
    }
    b.combo = 0;
    if (p.correct === 0) { b.log.push('合体技は失敗した……'); return afterPlayer(b); }
    const avg = p.speeds.reduce((a, s) => a + s, 0) / p.speeds.length;
    const atk = currentAtk(b) + companionAtk(p.companion.level);
    const dmg = calcDamage({ atk, mult: COMBO_MULT * p.correct, speed: avg, element: matchup(b.enemy, p.companion.element), def: b.enemy.def });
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
    const heal = Math.min(b.party.maxHp - b.party.hp, Math.round(b.party.maxHp * e.heal));
    b.party.hp = Math.min(b.party.maxHp, b.party.hp + heal);
    b.atkUpTurns = e.turns;
    b.buffFresh = true; // かけたターンの終わりには減らさない
    b.log.push(`${companion.name}の${skill.name}！ 体力が ${heal} 回復し、${e.turns}ターン攻撃力が上がった。`);
    return { heal, rally: e.turns };
  }
  // 攻撃の技（顾墨の「破字」など）
  const dmg = calcDamage({
    atk: companionAtk(companion.level), mult: e.mult ?? 1.5, speed, crit,
    element: matchup(b.enemy, companion.element), def: e.ignoreDef ? 0 : b.enemy.def,
  });
  const dealt = hitEnemy(b, dmg, `${companion.name}の${skill.name}`, skill.id);
  b.defenseMs = e.defenseMs ?? 0;
  return { damage: dealt, defenseMs: b.defenseMs };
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

/**
 * 敵の番：攻撃が問題として来る（守り）。
 * word：饕餮が食べる語（wantsWord(b) のとき、画面が pickDevourWord で選んで渡す）
 * 守り（ward）に volley があれば、守りが続く間はその回数だけ続けて攻撃してくる。
 */
export function enemyTurn(b, { word = null } = {}) {
  if (b.phase !== 'enemy') throw new Error('敵の番ではない');
  b.phase = 'defense';
  b.pending = { kind: 'defense', spec: b.enemy.question };
  let ate = null;
  if (word && wantsWord(b) && !b.eaten.some((w) => w.id === word.id)) {
    b.eaten.push(word);
    ate = word;
    b.log.push(`${b.enemy.name}が「${word.hanzi}」を食べた！ 腹の中の言葉で力が増す。`);
  }
  b.volleyLeft = (b.enemy.ward && b.wardUp && b.enemy.ward.volley) || 1;
  b.log.push(b.volleyLeft > 1 ? `${b.enemy.name}の攻撃！ ${b.volleyLeft}回続けて来る。` : `${b.enemy.name}の攻撃！ 答えて守ろう。`);
  return { question: b.enemy.question, kind: 'defense', ate, volley: b.volleyLeft };
}

/** 守りの答え：正解ならダメージを大きく減らす */
export function resolveDefense(b, { correct }) {
  if (b.phase !== 'defense') throw new Error('守りの番ではない');
  countCombo(b, correct);
  const raw = Math.max(1, enemyAtk(b) - (b.party.guard ?? 0));
  b.defenseMs = 0;
  const special = charged(b);
  let dmg = correct ? Math.max(1, Math.round(raw * GUARD_RATE)) : raw;
  if (special && correct) {
    b.guardCleared = true;
    dmg = 0;
    if (b.enemy.hp === 1) hitEnemy(b, 1, '守って反撃');
  } else if (special) {
    dmg = raw + 6;
    if (++b.guardMisses === 1) dmg = Math.min(dmg, b.party.hp - 1);
  }
  b.party.hp = Math.max(0, b.party.hp - dmg);
  b.log.push(correct ? `守った！ ダメージは ${dmg} だけ。` : `守れなかった。${dmg} のダメージ。`);
  b.volleyLeft = Math.max(0, (b.volleyLeft ?? 1) - 1);
  if (b.party.hp > 0 && b.volleyLeft > 0) {
    // 続けて攻撃してくる（ターンはまだ終わらない）
    b.log.push('まだ来る！');
    return { damage: dmg, next: 'defense', question: b.enemy.question };
  }
  b.pending = null;
  if (b.enemy.hp === 0) {
    b.phase = 'won';
    b.log.push(`${b.enemy.name}を倒した！`);
    return { damage: dmg, special, next: 'won' };
  }
  // ターンの終わり：待ち時間と効果を1減らす
  for (const id of Object.keys(b.cooldowns)) b.cooldowns[id] = Math.max(0, b.cooldowns[id] - 1);
  if (b.buffFresh) b.buffFresh = false;
  else b.atkUpTurns = Math.max(0, b.atkUpTurns - 1);
  b.turn += 1;
  if (b.party.hp <= 0) {
    b.phase = 'lost';
    b.log.push('力尽きてしまった……');
    return { damage: dmg, special, next: 'lost' };
  }
  b.phase = 'player';
  return { damage: dmg, special, next: 'player' };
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
