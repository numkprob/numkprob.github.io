// 章と事故対応のデータのテスト：どの場面も、準備が動き、用意した答え（solution）で目標を満たせることを確かめる。
// 前の場面から続けて来た場合（carry）と、その場面から始めた場合（setup）の両方を試す。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  prepareScene, computeMarks, checkGoals, noteCommand, allMet, GOAL_TYPES,
} from '../../games/branchline/js/systems/mission.js';
import { resolvePath } from '../../games/branchline/js/git/fs.js';
import { REAL_CHECKS } from '../../games/branchline/js/systems/realcheck.js';
import { START } from './helpers.js';

const DATA = resolve(import.meta.dirname, '../../games/branchline/data');
const load = (p) => JSON.parse(readFileSync(resolve(DATA, p), 'utf8'));
const IDS = ['ch0', 'ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6', 'ch7', 'ch8', 'ch9', 'final'];
const CHAPTERS = IDS.map((id) => load(`chapters/${id}.json`));
const GLOSSARY = load('glossary.json');
const INCIDENTS = load('incidents.json');
const RULES = load('rules.json');

function clock() {
  let t = START;
  return { now: () => (t += 1000), tz: 540 };
}

/** 答えの手順を打つ（ran の目標の記録も付ける） */
async function play(sb, steps, goals, sticky) {
  for (const step of steps) {
    if (typeof step === 'string') {
      const r = await sb.exec(step);
      noteCommand(goals, step, r.code, sticky);
    } else if (step.write !== undefined) {
      sb.fs.writeDeep(resolvePath(sb.cwd, step.write), step.text);
    }
  }
}

async function solveScene(scene, prev) {
  const { sb, carried } = await prepareScene(scene, prev, clock());
  const marks = computeMarks(sb, scene.marks);
  const sticky = {};
  const before = await checkGoals(sb, scene.goals, { sticky, marks });
  assert.ok(!allMet(before), `${scene.id}：始まった時点で目標を全部満たしている`);
  await play(sb, scene.solution, scene.goals, sticky);
  const after = await checkGoals(sb, scene.goals, { sticky, marks });
  const missing = scene.goals.filter((_, k) => !after[k]).map((g) => g.label);
  assert.deepEqual(missing, [], `${scene.id}：答えで満たせない目標がある`);
  return { sb, carried };
}

for (const ch of CHAPTERS) {
  test(`${ch.id}「${ch.name}」：場面の形がそろっている`, () => {
    const ids = new Set();
    for (const s of ch.scenes) {
      assert.ok(!ids.has(s.id), `${s.id} が重複`);
      ids.add(s.id);
      assert.ok(['talk', 'quiz', 'task', 'real'].includes(s.kind), `${s.id} の kind`);
      assert.ok(s.title && s.lines?.length, `${s.id} に title と lines がある`);
      if (s.kind === 'task') {
        assert.ok(s.goals?.length && s.solution?.length, `${s.id} に goals と solution がある`);
        assert.equal(s.hints?.length, 3, `${s.id} のヒントは3段階`);
        for (const g of s.goals) {
          assert.ok(GOAL_TYPES.includes(g.type), `${s.id} の目標の種類 ${g.type}`);
          assert.ok(g.label, `${s.id} の目標に label`);
        }
      }
      if (s.kind === 'quiz') {
        assert.equal(s.choices.filter((c) => c.correct).length, 1, `${s.id} の正解は1つ`);
        assert.ok(s.choices.every((c) => c.why), `${s.id} の選択肢に解説`);
      }
      if (s.kind === 'real') {
        // 6章は、貼り付けのかわりに自分の路線網（netmap.js の judgeNetmap）で判定する
        assert.ok(REAL_CHECKS[s.check] || s.check === 'netmap', `${s.id} の判定 ${s.check}`);
        assert.ok(s.steps?.length && s.command && s.privacy, `${s.id} に手順・コマンド・保存の説明`);
      }
    }
    assert.equal(ch.scenes.at(-1).kind, 'real', '最後の場面は実地ミッション');
    for (const id of ch.terms) assert.ok(GLOSSARY.terms.some((t) => t.id === id), `用語 ${id} が glossary.json にある`);
  });

  test(`${ch.id}「${ch.name}」：最初から順に、答えで全部の場面を抜けられる`, async () => {
    let prev = null;
    for (const scene of ch.scenes) {
      if (scene.kind === 'task') {
        const { sb, carried } = await solveScene(scene, prev);
        if (prev && scene.carry) assert.ok(carried, `${scene.id}：前の場面から続けられなかった`);
        prev = sb;
      } else if (scene.kind !== 'real') {
        prev = (await prepareScene(scene, prev, clock())).sb;
      }
    }
  });

  test(`${ch.id}「${ch.name}」：どの場面からでも、その場面の準備だけで抜けられる`, async () => {
    for (const scene of ch.scenes.filter((s) => s.kind === 'task')) {
      assert.ok(scene.setup, `${scene.id} に setup がある`);
      await solveScene(scene, null);
    }
  });
}

test('事故対応：どの問題も、準備が動き、用意した答えで抜けられる', async () => {
  const ids = new Set();
  for (const inc of INCIDENTS.incidents) {
    assert.ok(!ids.has(inc.id));
    ids.add(inc.id);
    assert.ok(inc.story.length && inc.alternatives.length && inc.lesson, `${inc.id} の文`);
    for (const sol of inc.solutions ?? [inc.solution]) {
      await solveScene({ ...inc, solution: sol }, null);
    }
  }
  assert.ok(INCIDENTS.incidents.length >= 4, '最初の数問がある');
});

test('事故対応：準備の時点で、事故が起きている', async () => {
  const get = (id) => INCIDENTS.incidents.find((i) => i.id === id);
  let { sb } = await prepareScene(get('detached-commit'), null, clock());
  assert.match(sb.prompt().branch, /^\([0-9a-f]{7}\.\.\.\)$/, '札なし運行');
  ({ sb } = await prepareScene(get('stuck-merge'), null, clock()));
  assert.match(sb.prompt().branch, /MERGING/);
  ({ sb } = await prepareScene(get('deleted-branch'), null, clock()));
  const v = await sb.view();
  assert.ok(v.repo.commits.some((c) => c.lost), '迷子の駅がある');
});

test('用語カード：ID が重ならず、章と意味がある。コマンドのある用語には「したいこと」もある', () => {
  const ids = new Set();
  for (const t of GLOSSARY.terms) {
    assert.ok(!ids.has(t.id), t.id);
    ids.add(t.id);
    assert.ok(IDS.includes(t.ch) && t.term && t.meaning && t.rail, t.id);
    if (t.cmd) assert.ok(t.task, `${t.id} に task`);
    assert.ok(CHAPTERS.find((c) => c.id === t.ch).terms.includes(t.id), `${t.id} は ${t.ch} の terms に入っている`);
  }
});

test('運用ルール帳：項目の章が実在し、おすすめが選択肢の中にある', () => {
  for (const r of RULES.rules) {
    assert.ok([...IDS, 'incidents'].includes(r.ch), r.id);
    const ids = r.options.map((o) => o.id);
    for (const book of RULES.books) {
      const s = r.suggest[book.id];
      for (const x of [].concat(s)) assert.ok(ids.includes(x), `${r.id} の ${book.id} のおすすめ ${x}`);
      if (r.multi) assert.ok(Array.isArray(s));
    }
  }
});
