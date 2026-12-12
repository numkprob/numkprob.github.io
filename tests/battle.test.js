// 戦闘・封印・探索のテスト（npm test で実行）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  elementMult, speedMult, calcDamage, createBattle, chooseAction, resolveAnswer, enemyTurn, resolveDefense,
  actions, pickBattleItem, rewardOf, COMBO_MAX, playerAtk,
} from '../games/tongtian/js/systems/battle.js';
import { evaluateSeal } from '../games/tongtian/js/systems/seals.js';
import { ensureExplore, canMove, moveTo, winBattle, openSeal, defeat, openChest, visibleRooms } from '../games/tongtian/js/systems/explore.js';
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
  assert.deepEqual(chooseAction(b, 'word').question.skills, ['meaning']);
  const r = resolveAnswer(b, { correct: true, ms: 1000, stage: 1 });
  assert.equal(r.damage, Math.round(playerAtk(1) * 1.5 * 1.3));
  assert.equal(b.enemy.hp, 36 - r.damage);
  assert.equal(r.next, 'enemy');
  const b2 = newBattle();
  chooseAction(b2, 'word');
  assert.equal(resolveAnswer(b2, { correct: false, ms: 1000 }).damage, undefined);
  assert.equal(b2.enemy.hp, 36);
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
  assert.deepEqual(chooseAction(b, 'skill:dagi').question.categories, ['greeting', 'chat']);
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
  const seal = area.rooms.find((r) => r.id === 'r07').seal;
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
  const seal = area.rooms.find((r) => r.id === 'r10').seal;
  assert.equal(evaluateSeal(state, seal, { items, skills, audio: true }).ok, false);
  state.story.flags.suyunJoined = true;
  assert.equal(evaluateSeal(state, seal, { items, skills, audio: true }).ok, true);
});

test('探索：敵を倒すまで先へ進めず、封印の先は開けるまで進めない', () => {
  const state = createNewSave();
  ensureExplore(state, area);
  assert.equal(state.explore.room, 'r01');
  assert.equal(canMove(state, area, 'r05').ok, false, 'つながっていない');
  const m = moveTo(state, area, 'r02');
  assert.equal(m.encounter, true);
  assert.equal(canMove(state, area, 'r03').ok, false, '迷字を倒すまで先へ行けない');
  assert.equal(canMove(state, area, 'r01').ok, true, '来た道は戻れる');
  winBattle(state, m.room, { coins: 5 });
  assert.equal(moveTo(state, area, 'r05').encounter, true);
  winBattle(state, area.rooms.find((r) => r.id === 'r05'), {});
  moveTo(state, area, 'r06');
  winBattle(state, area.rooms.find((r) => r.id === 'r06'), {});
  moveTo(state, area, 'r07');
  assert.equal(canMove(state, area, 'r08').ok, false, '石扉が閉じている');
  openSeal(state, area.rooms.find((r) => r.id === 'r07'));
  assert.equal(moveTo(state, area, 'r08').ok, true);
  const got = openChest(state, area.rooms.find((r) => r.id === 'r08'));
  assert.equal(got.coins, 40);
  assert.equal(openChest(state, area.rooms.find((r) => r.id === 'r08')), null, '宝箱は1回だけ');
  assert.equal(state.inventory.items.tea, 4);
  assert.equal(state.inventory.materials.jiaguPian, 2);
  assert.ok(visibleRooms(state, area).has('r09'));
  assert.ok(!visibleRooms(state, area).has('r11'));
});

test('負けると、探索で拾った銅銭の半分を失って入口へ戻る', () => {
  const state = createNewSave();
  ensureExplore(state, area);
  state.inventory.coins = 100;
  state.explore.run.coins = 30;
  state.explore.room = 'r06';
  assert.equal(defeat(state, area).lost, 15);
  assert.equal(state.inventory.coins, 85);
  assert.equal(state.explore.room, 'r01');
});
