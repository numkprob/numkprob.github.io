// 輪回と高難度モードのテスト（段階5-5）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNewSave } from '../games/tongtian/js/core/state.js';
import {
  rinneEnemy, rinneBattleOpts, finishRinne, wuFor, wuMult, rinneOf, nextRound, isUnlocked, checkTyped,
} from '../games/tongtian/js/systems/rinne.js';
import { createBattle, answerLimit, TIME_LIMIT_MS, chooseAction } from '../games/tongtian/js/systems/battle.js';
import { checkAchievements } from '../games/tongtian/js/systems/achievements.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../games/tongtian/data/${f}`, import.meta.url), 'utf8'));
const taotie = load('floor1/enemies.json').find((e) => e.id === 'taotie');

test('輪回：饕餮を倒すと開き、輪ごとに体力・攻撃が上がる。縛りで答える時間と出題が変わる', () => {
  const s = createNewSave();
  assert.equal(isUnlocked(s), false);
  s.story.flags.taotieDefeated = true;
  assert.equal(isUnlocked(s), true);
  assert.equal(nextRound(s), 1);
  const e1 = rinneEnemy(taotie, 1);
  const e3 = rinneEnemy(taotie, 3);
  assert.ok(e3.hp > e1.hp && e1.hp > taotie.hp);
  assert.equal(e3.atk, taotie.atk + 3);
  assert.equal(rinneBattleOpts(1).timeScale, 1);
  assert.equal(rinneBattleOpts(1, { half: true }).timeScale, 0.5);
  assert.equal(rinneBattleOpts(1, { type: true }).timeScale, 2);
  assert.equal(rinneBattleOpts(20).timeScale, 0.7, '輪が進んでも7割まで');
  const o = rinneBattleOpts(2, { listen: true, half: true });
  const b = createBattle(e1, { lv: 1, hp: 60, maxHp: 60, companions: [], timeScale: o.timeScale, questionOverride: o.question });
  assert.deepEqual(b.enemy.question.skills, ['listening', 'tone'], '段階が変わっても聞き取りだけ');
  assert.equal(answerLimit(b), Math.round(TIME_LIMIT_MS * o.timeScale));
  b.enemy.hp = Math.ceil(b.enemy.maxHp * taotie.phases[1].at) + 1;
  chooseAction(b, 'attack');
  assert.equal(b.stage, 1);
  assert.deepEqual(b.enemy.question.skills, ['listening', 'tone']);
});

test('輪回：勝つと次の輪へ進み、悟りは1＋縛りの数。悟りで放置収益が増え、実績も取れる', () => {
  const s = createNewSave();
  s.story.flags.taotieDefeated = true;
  assert.equal(wuFor({ listen: true, type: true }), 3);
  assert.deepEqual(finishRinne(s, { round: 2, ms: 1000 }), { wu: 0, best: false }, '飛ばして先の輪には進めない');
  assert.deepEqual(finishRinne(s, { round: 1, mods: { half: true }, ms: 90000 }), { wu: 2, best: true });
  assert.equal(rinneOf(s).round, 1);
  assert.equal(rinneOf(s).wins.half, 1);
  assert.equal(wuMult(s), 1.2);
  finishRinne(s, { round: 2, mods: { type: true }, ms: 120000 });
  finishRinne(s, { round: 3, mods: { listen: true }, ms: 120000 });
  assert.equal(rinneOf(s).wu, 6);
  rinneOf(s).wu = 25;
  assert.equal(wuMult(s), 2, '放置収益は ×2 まで');
  rinneOf(s).wu = 6;
  const data = { items: new Map(), lessons: [], enemies: new Map(), areas: new Map(), equipment: new Map(), achievements: load('floor1/achievements.json') };
  const got = checkAchievements(s, data).map((a) => a.id);
  for (const id of ['rinne-1', 'rinne-3', 'rinne-listen', 'rinne-half', 'rinne-type']) assert.ok(got.includes(id), id);
  assert.ok(!got.includes('rinne-5'));
});

test('ピンイン入力：数字・記号・空白なし・ü の書き方・軽声の数字なしを受け付け、声調の違いはまちがい', () => {
  assert.ok(checkTyped('ni3 hao3', 'ni3 hao3'));
  assert.ok(checkTyped('Ni3Hao3', 'ni3 hao3'));
  assert.ok(checkTyped('nǐ hǎo', 'ni3 hao3'));
  assert.ok(checkTyped('xie4xie', 'xie4 xie5'));
  assert.ok(checkTyped('xie4 xie5', 'xie4 xie5'));
  assert.ok(checkTyped('nv3', 'nü3'));
  assert.ok(checkTyped('lu:4', 'lü4'));
  assert.ok(!checkTyped('ni2 hao3', 'ni3 hao3'));
  assert.ok(!checkTyped('ni3', 'ni3 hao3'));
  assert.ok(!checkTyped('', 'ni3'));
});
