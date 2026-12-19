import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNewSave, migrate } from '../games/tongtian/js/core/state.js';
import { ensureExplore, rideLift, objectAt, isWall, reachable, roomAt, step, tileAt } from '../games/tongtian/js/systems/explore.js';

const { areas } = JSON.parse(readFileSync(new URL('../games/tongtian/data/floor1/map.json', import.meta.url)));

test('細い通路の初戦は必須で、撃破済みなら往復も足元からの再開もできる', () => {
  const area = areas.find(a => a.id === 'a1');
  const s = createNewSave();
  ensureExplore(s, area);
  s.explore.pos = { x: 10, y: 21 };
  const first = step(s, area, 'up');
  assert.equal(first.result, 'encounter');
  assert.equal(first.obj.id, 'r02');
  assert.equal(s.explore.pos.y, 21);
  s.explore.cleared.r02 = true;
  const crossing = step(s, area, 'up');
  assert.equal(crossing.result, 'moved');
  assert.equal(crossing.obj.id, 'r02');
  // 词海導入前のセーブにも撃破済みの位置と敵が残っている。
  const legacy = structuredClone(s);
  legacy.version = 3;
  delete legacy.cihai;
  const resumed = migrate(legacy);
  ensureExplore(resumed, area);
  assert.deepEqual(resumed.explore.pos, { x: 10, y: 20 });
  for (const dir of ['up', 'down', 'down']) assert.equal(step(resumed, area, dir).result, 'moved');
  assert.deepEqual(resumed.explore.pos, { x: 10, y: 21 });
  assert.deepEqual(resumed.inventory, s.inventory);
  assert.deepEqual(resumed.stats, s.stats);
});

test('第1層の追加経路は両端から歩けて、移動後も現在地と探索済みの範囲を保つ', () => {
  const routes = [
    ['a2', 5, 15, 'dddrrrruuu', '蓮の渡り道'],
    ['a3', 4, 14, 'uuurrrrrddd', '西の鋳型橋'],
    ['a3', 13, 14, 'uuurrrrrddd', '東の鋳型橋'],
    ['a4', 3, 15, 'uuurrrrrrddd', '筆墨の裏通り'],
    ['a4', 15, 15, 'uuurrrrrrddd', '湯気の横丁'],
    ['a5', 5, 14, 'uuuuu', '西の灯廊'],
    ['a5', 15, 14, 'uuuuu', '東の灯廊'],
  ];
  for (const [id, x, y, moves, room] of routes) {
    const area = areas.find(a => a.id === id);
    const s = createNewSave();
    ensureExplore(s, area);
    s.explore.pos = { x, y };
    const path = [...moves].map(m => ({ u: 'up', d: 'down', r: 'right' })[m]);
    const reverse = [...path].reverse().map(d => ({ up: 'down', down: 'up', right: 'left' })[d]);
    const seen = new Set();
    for (const dir of [...path, ...reverse]) {
      assert.equal(step(s, area, dir).result, 'moved', room);
      const pos = { ...s.explore.pos };
      seen.add(roomAt(area, pos.x, pos.y)?.name);
      const fog = s.explore.fog[id];
      ensureExplore(s, area);
      assert.deepEqual(s.explore.pos, pos);
      assert.equal(s.explore.fog[id], fog);
    }
    assert.ok(seen.has(room), room);
    assert.deepEqual(s.explore.pos, { x, y });
  }
});

test('脇道から必須の戦闘や封印を迂回できず、開通後は全ての床に到達できる', () => {
  for (const area of areas) {
    const all = reachable(area);
    for (const [y, row] of area.tiles.entries()) {
      for (let x = 0; x < row.length; x++) {
        if (!isWall(tileAt(area, x, y))) assert.ok(all.has(x + ',' + y), area.id + ' ' + x + ',' + y);
      }
    }
    const gates = area.objects.filter(o => ['seal', 'battle'].includes(o.type));
    const required = {
      a1: ['r02', 'r05', 'r06', 'r10'], a2: ['a2-r03', 'a2-r09', 'a2-r11'],
      a3: ['a3-r03', 'a3-r11', 'a3-r12'], a4: ['a4-r03', 'a4-r09', 'a4-r13'], a5: ['a5-r03'],
    };
    for (const id of required[area.id]) {
      const s = createNewSave();
      for (const o of gates) {
        if (o.id !== id) s.explore[o.type === 'battle' ? 'cleared' : 'opened'][o.id] = true;
      }
      const exit = area.objects.find(o => o.type === 'exit' && o.y === 1);
      assert.ok(!reachable(area, s).has(exit.x + ',' + exit.y), id);
    }
  }
});

const stops = new Map(areas.map(a => [a.id, a]));

test('区域移動は饕餮撃破後のみ。現在地・他層・壁・隠れた物の上には移動しない', () => {
  const s = createNewSave();
  ensureExplore(s, stops.get('a1'));
  function refuse(id, map = stops) {
    const before = structuredClone(s);
    assert.equal(rideLift(s, map, id), false);
    assert.deepEqual(s, before);
  }
  refuse('a2');
  s.story.flags.taotieDefeated = true;
  refuse('a1');
  refuse('a6');
  const a = stops.get('a2');
  for (const start of [{ x: 0, y: 0 }, ...a.objects]) {
    refuse('a2', new Map([['a2', { ...a, start }]]));
  }
  refuse('a2', new Map([['a2', { ...a, objects: [{ ...a.start, needFlag: 'future' }] }]]));
});

test('v6の探索中に全5区域を往復し、各入口で再開。視界は広がるだけで報酬や戦歴は変わらない', () => {
  let s = createNewSave();
  ensureExplore(s, stops.get('a1'));
  s.version = 6;
  s.story.flags.taotieDefeated = true;
  Object.assign(s.explore, { hp: 13, run: { coins: 41 }, cleared: { 'a5-r08': true, r02: true },
    opened: { door: true }, taken: { chest: true }, solved: { puzzle: true }, seen: { event: true } });
  s = migrate(s);
  for (const id of ['a2', 'a3', 'a4', 'a5', 'a1']) {
    const before = structuredClone(s);
    const a = stops.get(id);
    assert.equal(rideLift(s, stops, id), true);
    assert.deepEqual(s.explore.pos, a.start);
    assert.equal(objectAt(a, a.start.x, a.start.y), null);
    for (const [key, fog] of Object.entries(before.explore.fog)) {
      assert.ok([...fog].every((c, i) => c === '0' || s.explore.fog[key][i] === '1'));
    }
    Object.assign(before.explore, { area: id, pos: a.start, face: 'up', fog: s.explore.fog });
    assert.deepEqual(s, before);
    s = migrate(JSON.parse(JSON.stringify(s)));
    ensureExplore(s, a);
    assert.deepEqual(s.explore, before.explore);
  }
});
