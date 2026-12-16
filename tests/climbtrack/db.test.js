// climbtrack の記録の保存場所（IndexedDB の部品）のテスト（npm test で実行）
// Node には IndexedDB がないので、同じ形で使えるメモリの偽物（openDB({ memory: true })）で確かめる。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  openDB, createMemoryDB, upgradeSteps, UPGRADES, STORE_NAMES, DB_VERSION, DB_NAME,
} from '../../games/climbtrack/js/core/db.js';

const post = (id, extra = {}) => ({
  id, sessionId: 's_20261214', problemId: 'pr_1', grade: '3級', gradeN: 8,
  angle: '強傾斜', result: 'send', tries: 4, createdAt: '2026-12-14T19:32:00+09:00', ...extra,
});

test('保存先は sessions・problems・posts・videos・wellness・pain・measurements・goals・favorites の9つ（設計書 5.3）', () => {
  assert.deepEqual(STORE_NAMES, ['sessions', 'problems', 'posts', 'videos', 'wellness', 'pain', 'measurements', 'goals', 'favorites']);
  assert.equal(DB_VERSION, 4);
  assert.equal(DB_NAME, 'climbtrack');
});

test('版の上げ方：0 → 1 で4つの保存先を作り、どれも id で引ける', () => {
  const steps = upgradeSteps(0, 1);
  assert.deepEqual(steps.map((x) => x.name), STORE_NAMES.slice(0,4));
  for (const s of steps) {
    assert.equal(s.version, 1);
    assert.equal(s.keyPath, 'id');
  }
  // 投稿は、セッション・課題・日時で探せるよう索引を持つ
  const posts = steps.find((x) => x.name === 'posts');
  assert.deepEqual(posts.indexes.map((i) => i.name), ['sessionId', 'problemId', 'createdAt']);
  // 今の版のまま開き直すときは、作るものがない
  assert.deepEqual(upgradeSteps(DB_VERSION, DB_VERSION), []);
});

test('版の作り方が抜けていたら、黙って進まずに知らせる', () => {
  assert.throws(() => upgradeSteps(0, DB_VERSION + 1), /v5 の作り方が見つかりません/);
  // 版の番号は 1 から順に、抜けなく並んでいる
  const versions = Object.keys(UPGRADES).map(Number).sort((a, b) => a - b);
  assert.deepEqual(versions, Array.from({ length: DB_VERSION }, (_, i) => i + 1));
});

test('書いて・読んで・上書きして・消せる', async () => {
  const db = await openDB({ memory: true });
  assert.equal(db.kind, 'memory');
  assert.equal(await db.get('posts', 'p1'), undefined);

  await db.put('posts', post('p1'));
  await db.put('posts', post('p2', { result: 'project', tries: 6 }));
  assert.equal(await db.count('posts'), 2);
  assert.equal((await db.get('posts', 'p2')).tries, 6);

  await db.put('posts', post('p1', { tries: 5 })); // 同じ id は上書き
  assert.equal(await db.count('posts'), 2);
  assert.equal((await db.get('posts', 'p1')).tries, 5);

  await db.delete('posts', 'p1');
  assert.deepEqual((await db.getAll('posts')).map((p) => p.id), ['p2']);

  await db.clear('posts');
  assert.equal(await db.count('posts'), 0);
});

test('全部読むときは id の順に並ぶ', async () => {
  const db = createMemoryDB();
  for (const id of ['p_03', 'p_01', 'p_02']) await db.put('posts', post(id));
  assert.deepEqual((await db.getAll('posts')).map((p) => p.id), ['p_01', 'p_02', 'p_03']);
});

test('読んだ記録を書き換えても、保存されたものは変わらない（本物の IndexedDB と同じ）', async () => {
  const db = createMemoryDB();
  const original = post('p1', { tags: ['ヒール'] });
  await db.put('posts', original);
  original.tags.push('書いたあとに足した'); // 書いたあとに元を変えても
  const read = await db.get('posts', 'p1');
  read.tags.push('読んだあとに足した');    // 読んだものを変えても
  assert.deepEqual((await db.get('posts', 'p1')).tags, ['ヒール']);
});

test('動画（Blob）もそのまま入る', async () => {
  const db = createMemoryDB();
  const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'video/mp4' });
  await db.put('videos', { id: 'v1', blob, type: 'video/mp4', bytes: 4 });
  const v = await db.get('videos', 'v1');
  assert.equal(v.blob.size, 4);
  assert.equal(v.blob.type, 'video/mp4');
});

test('id のない記録・知らない保存先は断る', async () => {
  const db = createMemoryDB();
  await assert.rejects(db.put('posts', { grade: '3級' }), /id が要ります/);
  await assert.rejects(db.put('posts', { id: '' }), /id が要ります/);
  await assert.rejects(db.put('unknown', { id: 'w1' }), /保存先「unknown」はありません/);
  await assert.rejects(db.getAll('nope'), /保存先「nope」はありません/);
});

test('まとめて入れ替え：全部入れ替わり、渡さなかった保存先はそのまま', async () => {
  const db = createMemoryDB();
  await db.put('posts', post('old'));
  await db.put('videos', { id: 'v1', bytes: 1 });
  await db.replace({ posts: [post('a'), post('b')], sessions: [{ id: 's1', date: '2026-12-14' }] });
  assert.deepEqual((await db.getAll('posts')).map((p) => p.id), ['a', 'b']);
  assert.equal(await db.count('sessions'), 1);
  assert.equal(await db.count('videos'), 1); // 動画には触らない
  assert.deepEqual(await db.counts(), { sessions: 1, problems: 0, posts: 2, videos: 1, wellness: 0, pain: 0, measurements: 0, goals: 0, favorites: 0 });
});

test('まとめて入れ替えの中に悪い記録があれば、何も変えない', async () => {
  const db = createMemoryDB();
  await db.put('posts', post('keep'));
  await assert.rejects(db.replace({ posts: [post('a'), { grade: '1級' }] }), /id のない記録/);
  await assert.rejects(db.replace({ posts: 'こわれた' }), /配列ではありません/);
  await assert.rejects(db.replace({ posts: [], nope: [] }), /保存先「nope」はありません/);
  assert.deepEqual((await db.getAll('posts')).map((p) => p.id), ['keep']);
});

test('IndexedDB がない環境では、わかる言葉で知らせる', async () => {
  await assert.rejects(openDB({ indexedDB: undefined }), /IndexedDB（記録の保存場所）が使えません/);
});

test('投稿の削除は共有動画を最後まで残し、課題・セッションを保護する', async () => {
  const db = createMemoryDB();
  await db.saveRecords({sessions:{id:'s_20261214'}, problems:{id:'pr_1'}, videos:{id:'v'}});
  for (const id of ['a','b']) await db.put('posts', post(id,{videoId:'v'}));
  await db.deletePost('a');
  await db.deletePost('a');
  assert.deepEqual(await db.getAll('posts'), [post('b',{videoId:'v'})]);
  assert.equal(await db.count('videos'),1);
  await db.deletePost('b');
  assert.equal(await db.count('videos'),0);
  assert.equal(await db.count('sessions'),1);
  assert.equal(await db.count('problems'),1);
});
