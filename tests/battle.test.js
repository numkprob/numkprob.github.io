// 戦闘・封印・探索のテスト（npm test で実行）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  elementMult, speedMult, calcDamage, createBattle, chooseAction, resolveAnswer, enemyTurn, resolveDefense,
  actions, pickBattleItem, rewardOf, COMBO_MAX, playerAtk,
  currentStage, answerLimit, enemyAtk, wantsWord, pickDevourWord, EATEN_ATK, EATEN_MAX, TIME_LIMIT_MS, useHint, CRIT,
} from '../games/tongtian/js/systems/battle.js';
import { evaluateSeal, evaluateAll } from '../games/tongtian/js/systems/seals.js';
import {
  ensureExplore, step, winBattle, openSeal, defeat, openChest, solvePuzzle, objectOf, isRevealed, reachable, roomAt, seeEvent,
} from '../games/tongtian/js/systems/explore.js';
import { practice, newRecord } from '../games/tongtian/js/core/srs.js';
import { createNewSave } from '../games/tongtian/js/core/state.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../games/tongtian/data/${f}`, import.meta.url), 'utf8'));
const enemies = load('floor1/enemies.json');
const skills = Object.fromEntries(load('common/skills.json').map((s) => [s.id, s]));
const area = load('floor1/map.json').areas[0];
const items = new Map([
  ...load('floor1/syllables.json').map((it) => [it.id, { ...it, kind: 'syllable' }]),
  ...load('floor1/vocab.json').map((it) => [it.id, { ...it, kind: 'word' }]),
]);
const NOW = Date.UTC(2026, 11, 12, 3, 0, 0);
const mizi = enemies.find((e) => e.id === 'mizi');
const xiaoyang = { id: 'xiaoyang', name: '林晓阳', level: 2, element: 'fire', skills: [skills.dagi] };
const newBattle = (enemy = mizi) => createBattle(enemy, { lv: 1, hp: 60, maxHp: 60, companions: [xiaoyang], tea: 1 });

test('五行の相克：木→土→水→火→金→木', () => {
  assert.equal(elementMult('wood', 'earth'), 1.5);
  assert.equal(elementMult('earth', 'water'), 1.5);
  assert.equal(elementMult('water', 'fire'), 1.5);
  assert.equal(elementMult('fire', 'metal'), 1.5);
  assert.equal(elementMult('metal', 'wood'), 1.5);
  assert.equal(elementMult('earth', 'wood'), 0.75);
  assert.equal(elementMult('fire', 'water'), 0.75);
  assert.equal(elementMult('fire', 'earth'), 1);
  assert.equal(elementMult(null, 'earth'), 1);
});

test('速さ補正は 1.0〜1.5倍（速いほど強い）', () => {
  assert.equal(speedMult(500), 1.5);
  assert.equal(speedMult(10000), 1.0);
  assert.equal(speedMult(20000), 1.0);
  assert.ok(speedMult(5500) > 1.0 && speedMult(5500) < 1.5);
});

test('ダメージの式：攻撃力×倍率×速さ×属性×会心−守り（最低1）', () => {
  assert.equal(calcDamage({ atk: 10, mult: 1, speed: 1.5, element: 1.5, crit: 1.3, def: 2 }), Math.round(10 * 1.5 * 1.5 * 1.3 - 2));
  assert.equal(calcDamage({ atk: 1, mult: 0.1, def: 50 }), 1);
});

test('言灵：正解で会心つきのダメージ、間違いは0。どちらも敵の番へ', () => {
  const b = newBattle();
  assert.ok(chooseAction(b, 'word').question.skills.includes('meaning'));
  const r = resolveAnswer(b, { correct: true, ms: 1000, stage: 1 });
  assert.equal(r.damage, Math.round(playerAtk(1) * 1.5 * 1.3));
  assert.equal(b.enemy.hp, mizi.hp - r.damage);
  assert.equal(r.next, 'enemy');
  const b2 = newBattle();
  chooseAction(b2, 'word');
  assert.equal(resolveAnswer(b2, { correct: false, ms: 1000 }).damage, undefined);
  assert.equal(b2.enemy.hp, mizi.hp);
});

test('守り：正解なら敵の攻撃力の2割、間違いなら全部受ける', () => {
  const b = newBattle();
  chooseAction(b, 'attack');
  enemyTurn(b);
  assert.equal(resolveDefense(b, { correct: true }).damage, Math.round(8 * 0.2));
  chooseAction(b, 'attack');
  enemyTurn(b);
  assert.equal(resolveDefense(b, { correct: false }).damage, 8);
  assert.equal(b.party.hp, 60 - 2 - 8);
});

test('打气：回復と攻撃力アップ、使ったあとは待ち時間', () => {
  const b = newBattle();
  b.party.hp = 20;
  assert.deepEqual(chooseAction(b, 'skill:dagi').question, chooseAction(newBattle(), 'word').question);
  resolveAnswer(b, { correct: true, ms: 2000 });
  assert.equal(b.party.hp, 20 + 18);
  enemyTurn(b);
  resolveDefense(b, { correct: true });
  assert.ok(actions(b).find((a) => a.id === 'skill:dagi').disabled, '待ち時間中は使えない');
  chooseAction(b, 'word');
  const r = resolveAnswer(b, { correct: true, ms: 10000, stage: 5 });
  assert.equal(r.damage, Math.round(Math.round(playerAtk(1) * 1.3)), '攻撃力 1.3倍');
});

test('打气の攻撃力アップは、かけた次のターンから3ターン続く', () => {
  const b = newBattle();
  b.enemy.hp = 999;
  chooseAction(b, 'skill:dagi');
  resolveAnswer(b, { correct: true, ms: 2000 });
  const buffed = [];
  for (let t = 0; t < 5; t++) {
    enemyTurn(b);
    resolveDefense(b, { correct: true });
    buffed.push(b.atkUpTurns > 0);
    chooseAction(b, 'attack');
  }
  assert.deepEqual(buffed, [true, true, true, false, false]);
});

test('連撃ゲージが満タンで合体技（2問）。間違えるとゲージは0', () => {
  const b = newBattle(enemies.find((e) => e.id === 'jiaguchong'));
  b.enemy.hp = 999;
  for (let i = 0; i < COMBO_MAX; i++) {
    if (b.phase === 'player') { chooseAction(b, 'word'); resolveAnswer(b, { correct: true, ms: 5000, stage: 5 }); }
    else { enemyTurn(b); resolveDefense(b, { correct: true }); }
  }
  if (b.phase === 'enemy') { enemyTurn(b); resolveDefense(b, { correct: false }); }
  assert.equal(b.combo, 0, '守りに失敗してゲージが消えた');
  b.combo = COMBO_MAX;
  assert.ok(actions(b).some((a) => a.id === 'combo'));
  chooseAction(b, 'combo');
  assert.equal(resolveAnswer(b, { correct: true, ms: 1000, stage: 5 }).next, 'question');
  const r = resolveAnswer(b, { correct: true, ms: 1000, stage: 5 });
  assert.ok(r.damage > 20);
  assert.equal(b.combo, 0);
});

test('倒すと勝ち、体力が0で負け', () => {
  const b = newBattle();
  b.enemy.hp = 1;
  chooseAction(b, 'attack');
  assert.equal(b.phase, 'won');
  const b2 = newBattle();
  b2.party.hp = 3;
  chooseAction(b2, 'attack');
  enemyTurn(b2);
  assert.equal(resolveDefense(b2, { correct: false }).next, 'lost');
});

test('报酬：銅銭は範囲内', () => {
  for (let i = 0; i < 20; i++) {
    const r = rewardOf(mizi);
    assert.ok(r.coins >= 4 && r.coins <= 8);
  }
});

test('出題の項目：音声がなければ声調は読みに置き換わる。条件に合う学んだ項目から選ぶ', () => {
  const srs = { 'f1-s-0001': { tone: newRecord(NOW), reading: newRecord(NOW) }, 'f1-w-0003': { meaning: newRecord(NOW) } };
  const spec = { skills: ['tone'], kinds: ['syllable'] };
  assert.equal(pickBattleItem(srs, items, spec, { now: NOW, audio: true }).skill, 'tone');
  const p = pickBattleItem(srs, items, spec, { now: NOW, audio: false });
  assert.equal(p.skill, 'reading');
  assert.equal(p.item.id, 'f1-s-0001');
  const g = pickBattleItem(srs, items, skills.dagi.domain, { now: NOW, audio: false });
  assert.equal(g.item.id, 'f1-w-0003');
});

test('戦闘の記録：期限前の正解は正誤だけ残し、間違いは段階を下げる', () => {
  const rec = { stage: 3, due: NOW + 1000, hist: [1] };
  assert.deepEqual(practice(rec, { correct: true, now: NOW }), { stage: 3, due: NOW + 1000, hist: [1, 1] });
  assert.equal(practice(rec, { correct: false, now: NOW }).stage, 1);
  assert.equal(practice({ ...rec, due: NOW - 1 }, { correct: true, ms: 5000, now: NOW }).stage, 4);
});

test('封印（正解率）：四声それぞれ直近3回で2回正解すると開く。音声がなければ読みで数える', () => {
  const state = createNewSave();
  const seal = objectOf(area, 'r07').seal;
  const ctx = { items, skills, audio: false };
  let r = evaluateSeal(state, seal, ctx);
  assert.equal(r.ok, false);
  assert.equal(r.progress, 0);
  for (const id of seal.items) state.srs[id] = { reading: { stage: 1, due: NOW, hist: [1, 0, 1] }, tone: { stage: 0, due: NOW, hist: [] } };
  r = evaluateSeal(state, seal, ctx);
  assert.equal(r.ok, true);
  assert.equal(evaluateSeal(state, seal, { ...ctx, audio: true }).ok, true, '声調か読みのどちらかで足りる');
  state.srs['f1-s-0003'].reading.hist = [1, 0, 0];
  r = evaluateSeal(state, seal, ctx);
  assert.equal(r.ok, false);
  assert.equal(r.progress, (3 + 0.5) / 4);
});

test('封印（仲間の技）：苏云がいなければ開かない', () => {
  const state = createNewSave();
  const seal = objectOf(area, 'r10').seal;
  assert.equal(evaluateSeal(state, seal, { items, skills, audio: true }).ok, false);
  state.story.flags.suyunJoined = true;
  assert.equal(evaluateSeal(state, seal, { items, skills, audio: true }).ok, true);
});

/** 決まった向きに n マス歩く（途中で歩けなくなったらその結果を返す） */
function walk(state, dir, n = 1) {
  let r = null;
  for (let i = 0; i < n; i++) {
    r = step(state, area, dir);
    if (r.result !== 'moved') return r;
  }
  return r;
}

test('探索（2D）：壁は通れず、敵を倒すまで先へ進めず、封印は開けるまで通れない', () => {
  const state = createNewSave();
  ensureExplore(state, area);
  assert.deepEqual(state.explore.pos, area.start);
  assert.equal(roomAt(area, 10, 24).name, '入口の広間');
  assert.equal(walk(state, 'left', 5).result, 'wall', '広間の西の壁');
  state.explore.pos = { ...area.start };
  let r = walk(state, 'up', 4);
  assert.equal(r.result, 'encounter', '迷字が回廊をふさいでいる');
  assert.equal(r.obj.id, 'r02');
  assert.deepEqual(state.explore.pos, { x: 10, y: 21 }, 'ぶつかっても動かない');
  winBattle(state, r.obj, { coins: 5 });
  r = walk(state, 'up');
  assert.equal(r.result, 'moved', '倒した敵の上は通れる');
  assert.equal(r.obj.id, 'r02');
  // 脇の部屋：出来事（乗る）と宝箱（ぶつかる）
  walk(state, 'up');
  r = walk(state, 'left', 5);
  assert.equal(r.obj?.id, 'r03', '出来事の上に乗った');
  assert.equal(seeEvent(state, r.obj).coins, 10);
  assert.equal(seeEvent(state, r.obj), null, '出来事の報酬は1回だけ');
  r = walk(state, 'left', 4);
  assert.equal(r.result, 'bump');
  assert.equal(r.obj.id, 'r04');
  // 北へ：声调蝠・甲骨虫・四声の石扉
  state.explore.pos = { x: 10, y: 19 };
  assert.equal(walk(state, 'up', 2).result, 'encounter');
  winBattle(state, objectOf(area, 'r05'), {});
  assert.equal(walk(state, 'up', 5).result, 'encounter');
  winBattle(state, objectOf(area, 'r06'), {});
  walk(state, 'up', 3);
  r = walk(state, 'right', 5);
  assert.equal(r.result, 'bump', '石扉が閉じている');
  assert.equal(r.obj.id, 'r07');
  openSeal(state, objectOf(area, 'r07'));
  assert.equal(walk(state, 'right').result, 'moved');
  walk(state, 'right', 3);
  r = walk(state, 'up');
  assert.equal(r.result, 'bump');
  assert.equal(r.obj.id, 'r08');
  const got = openChest(state, objectOf(area, 'r08'));
  assert.equal(got.coins, 40);
  assert.equal(openChest(state, objectOf(area, 'r08')), null, '宝箱は1回だけ');
  assert.equal(state.inventory.items.tea, 4);
  assert.equal(state.inventory.materials.jiaguPian, 2);
  // 見えたマス：書庫は見え、階段の間はまだ見えない
  assert.ok(isRevealed(state, area, 18, 10));
  assert.ok(!isRevealed(state, area, 10, 1));
});

test('探索（2D）：鐘の結界を開けるまで階段へ行けない。地図はどこへでもたどり着ける作り', () => {
  const state = createNewSave();
  ensureExplore(state, area);
  for (const id of ['r02', 'r05', 'r06']) state.explore.cleared[id] = true;
  const before = reachable(area, state);
  assert.ok(before.has('10,5'), '焚き火の間までは行ける');
  assert.ok(!before.has('10,1'), '鐘の結界の先へは行けない');
  openSeal(state, objectOf(area, 'r10'));
  assert.ok(reachable(area, state).has('10,1'));
  const all = reachable(area);
  for (const o of area.objects) assert.ok(all.has(`${o.x},${o.y}`), `${o.id} にたどり着ける`);
});

test('負けると、探索で拾った銅銭の半分を失って入口へ戻る', () => {
  const state = createNewSave();
  ensureExplore(state, area);
  state.inventory.coins = 100;
  state.explore.run.coins = 30;
  state.explore.pos = { x: 10, y: 12 };
  assert.equal(defeat(state, area).lost, 15);
  assert.equal(state.inventory.coins, 85);
  assert.deepEqual(state.explore.pos, area.start);
});

test('謎解き：まちがえると回数が増え、正解でフラグと報酬（1回だけ）', async () => {
  const { solvePuzzle } = await import('../games/tongtian/js/systems/explore.js');
  const state = createNewSave();
  const p01 = area.objects.find((o) => o.id === 'p01');
  const coins = state.inventory.coins;
  let r = solvePuzzle(state, p01, 0);
  assert.equal(r.correct, false);
  assert.equal(r.tries, 1);
  r = solvePuzzle(state, p01, p01.answer);
  assert.equal(r.correct, true);
  assert.equal(state.story.flags.a1Sign, true);
  assert.equal(state.inventory.coins, coins + p01.reward.coins);
  r = solvePuzzle(state, p01, p01.answer);
  assert.equal(r.reward, null);
});

test('夔の「雷の咆哮」：清音で破るまでダメージが減り、清音で破ると元に戻る', () => {
  const kui = enemies.find((e) => e.id === 'kui');
  const suyun = { id: 'suyun', name: '苏云', level: 1, element: 'water', skills: [skills.qingyin] };
  const b = createBattle(kui, { lv: 1, hp: 60, maxHp: 60, companions: [suyun], tea: 0 });
  assert.equal(b.wardUp, true);
  chooseAction(b, 'word');
  const weak = resolveAnswer(b, { correct: true, ms: 10000 });
  const full = calcDamage({ atk: playerAtk(1), mult: 1.0, speed: speedMult(10000), element: elementMult(null, 'metal'), def: kui.def });
  assert.ok(weak.damage < full, `守りでダメージが減る（${weak.damage} < ${full}）`);
  enemyTurn(b); resolveDefense(b, { correct: true });
  chooseAction(b, 'skill:qingyin');
  resolveAnswer(b, { correct: true, ms: 10000 });
  assert.equal(b.wardUp, false);
  assert.ok(b.log.some((l) => l.includes('打ち返した')));
});

test('装備：屋台で買うと付き、筆で攻撃力・硯で答える時間と守り・墨で属性が変わる。贈り物で親密度が上がる', async () => {
  const { buy, canBuy, equip, equipStats, goodsOf } = await import('../games/tongtian/js/systems/equipment.js');
  const equipment = new Map(load('common/equipment.json').map((e) => [e.id, e]));
  const data = { equipment, itemDefs: load('floor1/items.json') };
  const s = createNewSave();
  s.inventory.coins = 1000;
  assert.equal(canBuy(s, goodsOf('langhaobi', data)).ok, false, '素材がないと買えない');
  assert.ok(buy(s, goodsOf('zhubi', data)).ok);
  assert.ok(buy(s, goodsOf('shiyan', data)).ok);
  assert.ok(buy(s, goodsOf('zhumo', data)).ok);
  assert.equal(canBuy(s, goodsOf('zhubi', data)).ok, false, '同じ装備は2つ買えない');
  assert.deepEqual(equipStats(s, equipment), { atk: 2, timeMs: 2000, guard: 1, element: 'fire', skillMult: {}, hints: 0, comboStart: 0, critStage: null });
  assert.ok(buy(s, goodsOf('qingmo', data)).ok);
  equip(s, 'ink', 'qingmo');
  assert.equal(equipStats(s, equipment).element, 'water');
  const g = buy(s, goodsOf('tanghulu', data));
  assert.equal(g.ok, true);
  assert.equal(s.companions.xiaoyang.affinity, 4);
  // 戦闘：攻撃力と守りに効く
  const b = createBattle(mizi, { lv: 1, hp: 60, maxHp: 60, companions: [], atkBonus: 2, guard: 1, element: 'water' });
  chooseAction(b, 'attack');
  assert.equal(b.enemy.hp, mizi.hp - calcDamage({ atk: playerAtk(1) + 2, mult: 0.4, def: mizi.def }));
});

// ------------------------------------------------------------
// 饕餮の3段階（段階5）
// ------------------------------------------------------------
const taotie = enemies.find((e) => e.id === 'taotie');
const suyun = { id: 'suyun', name: '苏云', level: 3, element: 'water', skills: [skills.qingyin] };
const gumo = { id: 'gumo', name: '顾墨', level: 3, element: 'wood', skills: [skills.pozi] };
const bossBattle = () => createBattle(taotie, { lv: 1, hp: 60, maxHp: 60, companions: [xiaoyang, suyun, gumo], tea: 3 });
const word = (id, hanzi) => ({ id, hanzi });
const ok = { correct: true, ms: 2000, stage: 5 };

test('饕餮：第1段階は語を食べ、腹の中の語1つにつき攻撃が上がる。取り返すと反撃になり、語が戻る', () => {
  const b = bossBattle();
  assert.equal(currentStage(b).mode, 'devour');
  assert.equal(b.enemy.ward, null, '第1段階には守りがない');
  chooseAction(b, 'attack');
  assert.ok(wantsWord(b));
  const e = enemyTurn(b, { word: word('w1', '你好') });
  assert.equal(e.ate.id, 'w1');
  assert.equal(enemyAtk(b), taotie.atk + EATEN_ATK);
  resolveDefense(b, { correct: false });
  assert.equal(b.party.hp, 60 - (taotie.atk + EATEN_ATK - 0));
  // 取り返す行動が出る
  const re = actions(b).find((a) => a.id === 'reclaim');
  assert.ok(re && re.sub.includes('你好'));
  const q = chooseAction(b, 'reclaim');
  assert.equal(q.question.itemId, 'w1');
  const hp = b.enemy.hp;
  const r = resolveAnswer(b, ok);
  assert.equal(r.reclaimed.id, 'w1');
  assert.ok(b.enemy.hp < hp, '取り返すと反撃');
  assert.equal(b.eaten.length, 0);
  assert.equal(enemyAtk(b), taotie.atk);
});

test('饕餮：腹に入るのは3語まで。同じ語は食べない。まちがえると取り返せない', () => {
  const b = bossBattle();
  for (let i = 0; i < 5; i++) {
    chooseAction(b, 'attack');
    enemyTurn(b, { word: word(i < 2 ? 'same' : `w${i}`, '字') });
    resolveDefense(b, { correct: true });
  }
  assert.equal(b.eaten.length, EATEN_MAX);
  assert.equal(new Set(b.eaten.map((w) => w.id)).size, EATEN_MAX);
  assert.equal(wantsWord(b), false);
  chooseAction(b, 'reclaim');
  resolveAnswer(b, { correct: false, ms: 2000 });
  assert.equal(b.eaten.length, EATEN_MAX);
});

test('饕餮：1回の攻撃で段階を飛ばさず、境目で止まって次の段階へ。第2段階は声調・咆哮で2回続けて攻撃', () => {
  const b = bossBattle();
  const border = Math.ceil(b.enemy.maxHp * taotie.phases[1].at);
  b.enemy.hp = border + 1;
  chooseAction(b, 'word');
  resolveAnswer(b, ok);
  assert.equal(b.enemy.hp, border, '境目で止まる');
  assert.equal(b.stage, 1);
  assert.deepEqual(b.enemy.question.skills, ['tone']);
  assert.equal(b.enemy.ward.skill, 'qingyin');
  // 咆哮：2回続けて守る
  const e = enemyTurn(b);
  assert.equal(e.volley, 2);
  assert.equal(resolveDefense(b, { correct: true }).next, 'defense');
  assert.equal(resolveDefense(b, { correct: true }).next, 'player');
  assert.equal(b.turn, 2, 'ターンは1回だけ進む');
  // 清音で咆哮を打ち消すと1回に戻る
  chooseAction(b, 'skill:qingyin');
  resolveAnswer(b, ok);
  assert.equal(b.wardUp, false);
  assert.equal(enemyTurn(b).volley, 1);
});

test('饕餮：第3段階は答える時間が短く、大口（破字で崩す）。最後まで倒せる', () => {
  const b = bossBattle();
  const limit = answerLimit(b);
  b.enemy.hp = Math.ceil(b.enemy.maxHp * taotie.phases[2].at) + 1;
  b.stage = 1;
  chooseAction(b, 'word');
  resolveAnswer(b, ok);
  assert.equal(b.stage, 2);
  assert.equal(b.enemy.ward.skill, 'pozi');
  assert.equal(answerLimit(b), Math.round(TIME_LIMIT_MS * taotie.phases[2].timeMult));
  assert.ok(answerLimit(b) < limit);
  assert.equal(enemyAtk(b), taotie.atk + taotie.phases[2].atkBonus);
  let guard = 0;
  while (b.phase !== 'won' && guard++ < 100) {
    if (b.phase === 'enemy') { enemyTurn(b); let d; do d = resolveDefense(b, { correct: true }); while (d.next === 'defense'); continue; }
    const act = b.wardUp && !b.cooldowns.pozi ? 'skill:pozi' : 'word';
    chooseAction(b, act);
    resolveAnswer(b, ok);
  }
  assert.equal(b.phase, 'won');
});

test('饕餮が食べる語：学んだ「語」のうち段階の高いもの。食べた語は戦闘の問題に出ない', () => {
  const srs = {
    'f1-w-0001': { meaning: { ...newRecord(NOW), stage: 5 } },
    'f1-w-0002': { meaning: { ...newRecord(NOW), stage: 1 } },
  };
  const w = pickDevourWord(srs, items, [], () => 0);
  assert.equal(w.id, 'f1-w-0001');
  assert.equal(pickDevourWord(srs, items, ['f1-w-0001', 'f1-w-0002']), null);
  for (let i = 0; i < 20; i++) {
    const p = pickBattleItem(srs, items, { skills: ['meaning'] }, { now: NOW, exclude: ['f1-w-0001'] });
    assert.equal(p.item.id, 'f1-w-0002');
  }
  const p = pickBattleItem(srs, items, { skills: ['meaning', 'listening'], itemId: 'f1-w-0001' }, { now: NOW, audio: false });
  assert.deepEqual([p.item.id, p.skill], ['f1-w-0001', 'meaning']);
});

test('饕餮に挑む条件：仲間全員の親密度と修行場の試練。足りないものを内訳で返す', () => {
  const map = load('floor1/map.json');
  const boss = map.areas.find((a) => a.id === 'a5').objects.find((o) => o.enemy === 'taotie');
  const s = createNewSave();
  Object.assign(s.story.flags, { chapter0Done: true, suyunJoined: true, gumoJoined: true });
  let ev = evaluateAll(s, boss.require, { skills });
  assert.equal(ev.ok, false);
  assert.ok(ev.lines.some((l) => l.label === '苏云の親密度' && !l.ok));
  assert.ok(ev.lines.some((l) => l.label === '四声の試練' && !l.ok));
  for (const id of ['xiaoyang', 'suyun', 'gumo']) s.companions[id] = { affinity: 25, level: 3 };
  s.minigames.toneFarm = { trials: { fourTones: NOW, pairs: NOW } };
  s.minigames.glyphForge = { trials: { parts: NOW } };
  ev = evaluateAll(s, boss.require, { skills });
  assert.equal(ev.ok, true);
  assert.equal(ev.progress, 1);
});

test('紙と印章（段階5-2）：紙はヒントの回数、连珠印は始めの連撃ゲージ、会心印は段階4でも会心', async () => {
  const { equipStats, equip, SLOTS } = await import('../games/tongtian/js/systems/equipment.js');
  const defs = new Map(load('common/equipment.json').map((e) => [e.id, e]));
  assert.equal(SLOTS.paper, '紙');
  assert.equal(SLOTS.stamp, '印章');
  const s = createNewSave();
  s.inventory.equipment.push('xuanzhi', 'lianzhuyin', 'huixinyin');
  equip(s, 'paper', 'xuanzhi');
  equip(s, 'stamp', 'lianzhuyin');
  let g = equipStats(s, defs);
  assert.equal(g.hints, 2);
  assert.equal(g.comboStart, 2);
  assert.equal(g.critStage, null);
  const b = createBattle(mizi, { lv: 1, hp: 60, maxHp: 60, companions: [xiaoyang], hints: g.hints, comboStart: g.comboStart });
  assert.equal(b.combo, 2);
  assert.equal(useHint(b), true);
  assert.equal(useHint(b), true);
  assert.equal(useHint(b), false, '紙の回数を使い切ると消せない');
  // 会心印：段階4の項目に正解しても会心
  equip(s, 'stamp', 'huixinyin');
  g = equipStats(s, defs);
  const plain = createBattle(mizi, { lv: 1, hp: 60, maxHp: 60, companions: [] });
  const stamped = createBattle(mizi, { lv: 1, hp: 60, maxHp: 60, companions: [], critStage: g.critStage });
  chooseAction(plain, 'word');
  chooseAction(stamped, 'word');
  assert.equal(resolveAnswer(plain, { correct: true, ms: 2000, stage: 4 }).crit, 1);
  assert.equal(resolveAnswer(stamped, { correct: true, ms: 2000, stage: 4 }).crit, CRIT);
});

test('味方の出題：過去の誤答、期限、全候補を抽選し、直前の語と食べられた語を避ける', () => {
  const spec = chooseAction(newBattle(), 'word').question;
  const items = new Map(['a','b','c','d'].map(id => [id, { id }]));
  const rec = (hist, due = NOW + 1) => ({ hist, due, stage: 1 });
  const srs = {
    a: { meaning: rec([0,1,1,1]) }, b: { reading: rec([0]) },
    c: { writing: rec([1], NOW) }, d: { order: rec([1]) },
  };
  const before = structuredClone(srs);
  function draw(roll, index, options = {}) {
    const seq = [roll, index];
    return pickBattleItem(srs, items, spec, { now: NOW, rand: () => seq.shift(), ...options }).item.id;
  }
  assert.equal(draw(0, 0), 'a');
  assert.equal(draw(0, .26), 'b');
  assert.equal(draw(.5, 0), 'c');
  assert.equal(draw(.75, .99), 'd');
  assert.equal(draw(0, .9, { previous: 'b' }), 'a');
  assert.equal(draw(0, 0, { previous: 'b', exclude: ['a'] }), 'c');
  assert.equal(draw(0, 0, { previous: 'a', exclude: ['b','c','d'] }), 'a');
  assert.deepEqual(srs, before);
});

test('味方の出題：音声なしでは聞き取りの誤答より表示できる形式を優先', () => {
  const spec = chooseAction(newBattle(), 'word').question;
  const items = new Map([['a', { id: 'a' }]]);
  const srs = { a: { listening: { hist: [0] }, meaning: { hist: [1] } } };
  for (const audio of [true, false]) {
    const pick = pickBattleItem(srs, items, spec, { now: NOW, audio, rand: () => 0 });
    assert.equal(pick.skill, audio ? 'listening' : 'meaning');
  }
});

test('熱茶は1戦1回。余った在庫は保持する', () => {
  const b = newBattle();
  b.tea = 6;
  b.party.hp = 12;
  chooseAction(b, 'tea');
  assert.equal(b.party.hp, 36);
  enemyTurn(b);
  resolveDefense(b, { correct: true });
  assert.equal(b.tea, 5);
  assert.ok(actions(b).find(a => a.id === 'tea').disabled);
  assert.ok(chooseAction(b, 'tea').ignored);
  assert.equal(b.tea, 5);
});

test('探索の熱茶は不足分だけ補充する。銅銭・素材と次のセーブの報酬は変わらない', () => {
  const chest = objectOf(load('floor1/map.json').areas[1], 'a2-r06');
  for (const [stock, add] of [[3, 1], [4, 0], [9, 0], [1, 2]]) {
    const s = createNewSave();
    s.inventory.items.tea = stock;
    const got = openChest(s, chest);
    assert.equal(got.items.tea ?? 0, add);
    assert.equal(!!got.teaLimited, add < 2);
    assert.equal(s.inventory.items.tea, stock + add);
    assert.equal(s.inventory.coins, 50);
    assert.equal(s.explore.run.coins, 50);
    assert.equal(s.inventory.materials.jiaguPian, 2);
    assert.equal(openChest(s, chest), null);
  }
  assert.equal(chest.reward.items.tea, 2);
});

test('旧セーブで熱茶が多くても謎解きの進行と初回報酬は残る', () => {
  const s = createNewSave();
  s.inventory.items.tea = 12;
  const puzzle = objectOf(area, 'p01');
  const { reward } = solvePuzzle(s, puzzle, puzzle.answer);
  assert.equal(reward.teaLimited, true);
  assert.ok(s.story.flags[puzzle.flag]);
  assert.equal(s.inventory.items.tea, 12);
  assert.equal(s.inventory.coins, puzzle.reward.coins);
  assert.equal(solvePuzzle(s, puzzle, puzzle.answer).reward, null);
});
