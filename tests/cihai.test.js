import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canOpenCihai, answer, progress, plan, resume, words, islands, emptyCihai } from '../games/tongtian/js/systems/cihai.js';
import { winBattle, defeat } from '../games/tongtian/js/systems/explore.js';
import { finishRinne } from '../games/tongtian/js/systems/rinne.js';
import { choicesFor, seals, hasSeaPass } from '../games/tongtian/js/systems/cihai.js';
import { createNewSave, loadGame, saveGame, exportSave, importSave, SAVE_KEY } from '../games/tongtian/js/core/state.js';

const map = JSON.parse(readFileSync(new URL('../games/tongtian/data/floor1/map.json', import.meta.url)));
const boss = map.areas.flatMap(a => a.objects).find(o => o.id === 'a5-r08');
const sample = Array.from({ length: 6 }, (_, i) => ({ id: 'cihai-v-000' + (i + 1) }));
const first = sample[0].id;

test('8島300語を5語ずつ学び、全600問の選択肢・例文・保存復元を検査', () => {
  const vocab = JSON.parse(readFileSync(new URL('../games/tongtian/data/floor1/vocab.json', import.meta.url)));
  const items = new Map(vocab.map(v => [v.id, v]));
  const food = words.filter(w => w.island === 'food');
  assert.equal(food.length, 25);
  assert.equal(food.find(w => w.id === first).hanzi, '豆腐');
  // 是と吗は単語一覧ではなく第1層の文法 f1-g-01、04 で学ぶ。
  const known = new RegExp([...vocab.map(v => v.hanzi), '是', '吗'].sort((a, b) => b.length - a.length).join('|'), 'g');
  const s = createNewSave();
  assert.equal(words.length, 300);
  assert.equal(new Set(words.map(w => w.hanzi)).size, 300);
  for (let i = 0; i < 60; i++) {
    const queue = plan(progress(words, s.cihai.records, 0).rows, 'new');
    assert.equal(queue.length, 10);
    assert.ok(queue.slice(0, 5).every(q => q.skill === 'meaning'));
    assert.ok(queue.slice(5).every(q => q.skill === 'reading'));
    assert.deepEqual(queue.slice(0, 5).map(q => q.id).sort(), queue.slice(5).map(q => q.id).sort());
    assert.ok(queue.every((q, index) => q.id !== queue[index - 1]?.id));
    s.cihai.session = { queue, mode: 'new', index: 0 };
    for (const q of queue) {
      const w = words.find(v => v.id === q.id);
      assert.ok(w.ja && w.reading && !w.ja.includes('undefined'));
      assert.ok(w.example.includes(w.hanzi));
      assert.equal(w.example.replace(w.hanzi, '').replace(known, '').replace(/[。！？]/g, ''), '');
      const labels = choicesFor(w, q.skill, s.cihai.records, items);
      assert.equal(new Set(labels).size, 3);
      assert.ok(labels.includes(w[q.skill]));
      s.cihai = answer(s.cihai, s.cihai.session, true, 5000, 0);
      assert.deepEqual(importSave(exportSave(s)).cihai, s.cihai);
    }
    assert.equal(s.cihai.session, null);
  }
  assert.equal(progress(food, s.cihai.records, 600000).due, 25);
  assert.equal(progress(words, s.cihai.records, 600000).due, 300);
  assert.equal(seals(s.cihai.records).total, 24);
  assert.equal(seals(s.cihai.records).title, '八島の航海士');
  assert.deepEqual(s.srs, {});
});

test('両方に正解した語だけで銅・銀を判定し、誤答後も印章が残る', () => {
  const records = {};
  for (const island of islands) {
    const list = words.filter(w => w.island === island.id);
    for (const w of list.slice(0, 15)) records[w.id] = { meaning: { correct: 1 }, reading: { correct: 0 } };
  }
  assert.equal(seals(records).total, 0);
  for (let i = 0; i < 15; i++) {
    for (const island of islands) {
      const w = words.filter(w => w.island === island.id)[i];
      records[w.id].reading = { correct: 1, stage: 1, hist: [1, 0] };
    }
    assert.equal(seals(records).total, i < 4 ? 0 : i < 14 ? 8 : 16);
  }
  assert.equal(seals(records).title, '词海の案内人');
});

test('8島の固定ID・本編との重複・参照先・選択肢を確認', () => {
  const read = name => JSON.parse(readFileSync(new URL('../games/tongtian/data/floor1/' + name + '.json', import.meta.url)));
  const vocab = read('vocab');
  const grammar = read('grammar');
  assert.equal(new Set(islands.map(i => i.id)).size, 8);
  assert.equal(new Set(words.map(w => w.id)).size, words.length);
  for (const w of words) {
    assert.ok(islands.some(i => i.id === w.island));
    assert.ok(grammar.some(g => g.id === w.grammar));
    assert.ok(!vocab.some(v => v.hanzi === w.hanzi && v.pinyin === w.reading));
    const others = w.alternatives.map(id => vocab.find(v => v.id === id));
    assert.equal(new Set([w.meaning, ...others.map(v => v.meaning[0])]).size, 3);
    assert.equal(new Set([w.reading, ...others.map(v => v.pinyin)]).size, 3);
  }
});

test('空・残り1語・6語から最大5語。途中保存と片方の未回答、再開時の休止語', () => {
  const make = list => plan(progress(list, {}, 0).rows, 'new');
  assert.equal(make([]).length, 0);
  assert.equal(make(sample.slice(0, 1)).length, 2);
  const session = { queue: make(sample), index: 0, mode: 'new' };
  assert.equal(session.queue.length, 10);
  const data = emptyCihai();
  const next = answer(data, session, true, 5000, 0);
  assert.deepEqual(data, emptyCihai());
  const s = createNewSave();
  s.cihai = next;
  assert.deepEqual(importSave(exportSave(s)).cihai, next);
  assert.equal(next.session.index, 1);
  assert.deepEqual(plan(progress(sample, next.records, 1).rows, 'review', 1), [{ id: first, skill: 'reading' }]);
  const resumed = resume(next.session, sample.slice(1));
  assert.equal(resumed.queue[resumed.index].id, sample[1].id);
  assert.equal(resume(next.session, []), null);
  assert.equal(next.records[first].meaning.total, 1);
});

test('期限前、期限到達、両方習熟、読みだけ誤答。語数は二重計上しない', () => {
  let data = emptyCihai();
  const list = [sample[0]];
  const stats = now => progress(list, data.records, now);
  function round(now, mode, correct, random = () => .99) {
    const session = { queue: plan(stats(now).rows, mode, now, random), index: 0, mode };
    data = answer(data, session, correct, 3000, now);
    while (data.session) data = answer(data, data.session, correct, 3000, now);
    assert.equal(data.session, null);
  }
  round(0, 'new', true);
  assert.equal(stats(599999).due, 0);
  assert.equal(stats(600000).due, 1);
  for (let i = 0; i < 6; i++) round(stats(0).next, 'review', true);
  assert.equal(stats(0).mastered, 1);
  round(stats(0).next, 'review', false, () => 0);
  assert.equal(stats(0).mastered, 0);
  assert.equal(stats(0).learned, 1);
  assert.equal(data.records[first].reading.stage, 2);
  assert.equal(data.records[first].reading.correct, 4);
  assert.equal(data.records[first].meaning.stage, 4);
});

test('直近の誤答を優先し、同じ語の期限が来た種類のみ出す', () => {
  const records = Object.fromEntries(sample.map(({ id }, i) => [id, {
    meaning: { due: i, hist: [i === 5 ? 0 : 1] }, reading: { due: 100 },
  }]));
  const queue = plan(progress(sample, records, 10).rows, 'review', 10);
  assert.equal(queue.length, 5);
  assert.equal(queue[0].id, sample[5].id);
  assert.ok(queue.every(q => q.skill === 'meaning'));
  const both = plan(progress(sample, records, 100).rows, 'review', 100);
  assert.equal(new Set(both.map(q => q.id)).size, 5);
});

test('v4の不正な記録や位置は補完せず元の文字列を保護', () => {
  for (const cihai of [undefined, null, { records: {}, session: { queue: [], index: 0, mode: 'new' } },
    { records: { [first]: { reading: { stage: 9 } } }, session: null }]) {
    const raw = JSON.stringify({ ...createNewSave(), version: 4, cihai });
    store.set(SAVE_KEY, raw);
    assert.ok(loadGame().error);
    assert.equal(store.get(SAVE_KEY), raw);
    assert.throws(() => importSave(raw));
  }
});
const store = new Map([['other', 'untouched']]);
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, value),
} });

test('初戦敗北では閉じたまま、撃破直後に解放し輪回後も維持', () => {
  const s = createNewSave();
  defeat(s, map.areas[0]);
  assert.equal(canOpenCihai(s), false);
  winBattle(s, boss);
  assert.equal(canOpenCihai(s), true);
  finishRinne(s, { round: 1, ms: 12000 });
  defeat(s, map.areas[0]);
  assert.equal(canOpenCihai(importSave(exportSave(s))), true);
});

for (const version of [1, 2, 3]) for (const cleared of [false, true]) {
  test(`词海 v${version} 撃破=${cleared} の変換・再保存・復元`, () => {
    const old = createNewSave();
    old.version = version;
    delete old.cihai;
    if (version === 1) delete old.player.avatar;
    if (cleared) winBattle(old, boss);
    old.srs['f1-w-0084'] = { meaning: { stage: 0, hist: [], due: 1000 } };
    old.achievements.example = 999;
    old.inventory.coins = 123;
    const raw = JSON.stringify(old);
    store.set(SAVE_KEY, raw);
    const { state } = loadGame();
    assert.equal(store.get(SAVE_KEY), raw);
    assert.equal(canOpenCihai(state), cleared);
    assert.deepEqual(state.cihai, { records: {}, session: null });
    for (const key of ['srs', 'inventory', 'achievements', 'story', 'rinne']) assert.deepEqual(state[key], old[key]);
    assert.ok(saveGame(state));
    assert.deepEqual(loadGame().state, state);
    assert.deepEqual(importSave(exportSave(state)), state);
  });
}

test('矛盾・不正な型・未来版・破損は元データを保持', () => {
  for (const raw of ['{', '{"version":999}', '{"version":2,"srs":null}',
    '{"version":3,"story":{"flags":{"taotieDefeated":"false"}}}',
    '{"version":3,"explore":{"cleared":{"a5-r08":true}}}', '{"version":3,"rinne":{"round":1}}']) {
    store.set(SAVE_KEY, raw);
    const result = loadGame();
    assert.equal(result.state, null);
    assert.ok(result.error);
    assert.equal(result.original, raw);
    assert.throws(() => importSave(raw));
    assert.equal(store.get(SAVE_KEY), raw);
    assert.equal(store.get('other'), 'untouched');
  }
});

test('容量不足で保存時刻と保存内容を更新しない', t => {
  const s = createNewSave();
  const raw = JSON.stringify(s);
  store.set(SAVE_KEY, raw);
  t.mock.method(globalThis.localStorage, 'setItem', () => { throw new Error('quota'); });
  t.mock.method(console, 'warn', () => {});
  assert.equal(saveGame(s), false);
  assert.equal(s.lastSaved, 0);
  assert.equal(store.get(SAVE_KEY), raw);
});

test('通行証は同じ島の5語の意味と読みに正解し、饕餮を倒していれば取得', () => {
  const s = createNewSave();
  const group = words.filter(w => w.island === words[0].island).slice(0, 5);
  for (const w of group) s.cihai.records[w.id] = { meaning: { correct: 1 }, reading: { correct: 1 } };
  assert.equal(hasSeaPass(s), false);
  s.story.flags.taotieDefeated = true;
  assert.equal(hasSeaPass(s), true);
  s.cihai.records[group[4].id].reading.correct = 0;
  assert.equal(hasSeaPass(s), false);
});
