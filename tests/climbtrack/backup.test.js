// climbtrack の書き出し・読み込みのテスト（npm test で実行）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryDB } from '../../games/climbtrack/js/core/db.js';
import {
  exportBackup, parseBackup, applyBackup, backupFileName, BACKUP_STORES, BACKUP_FORMAT,
} from '../../games/climbtrack/js/core/backup.js';

const NOW = Date.UTC(2026, 11, 14, 10, 30, 0);

async function filledDB() {
  const db = createMemoryDB();
  await db.put('sessions', { id: 's_20261214', date: '2026-12-14', gym: 'A', intensity: '中' });
  await db.put('problems', { id: 'pr_1', name: 'ピンクの3級', color: 'ピンク' });
  await db.put('posts', { id: 'p_1', sessionId: 's_20261214', problemId: 'pr_1', grade: '3級', result: 'send', tries: 4, videoId: 'v_1', note: '左手のピンチ' });
  await db.put('videos', { id: 'v_1', blob: new Blob([new Uint8Array(10)]), bytes: 10 });
  return db;
}

test('書き出しには記録と設定が入り、動画は入らない（設計書 3.8）', async () => {
  const db = await filledDB();
  const text = await exportBackup(db, { text: 'large' }, NOW);
  const data = JSON.parse(text);
  assert.equal(data.app, 'climbtrack');
  assert.equal(data.format, BACKUP_FORMAT);
  assert.equal(data.dbVersion, 4);
  assert.equal(data.exportedAt, '2026-12-14T10:30:00.000Z');
  assert.deepEqual(data.settings, { text: 'large' });
  assert.deepEqual(Object.keys(data.stores), ['sessions', 'problems', 'posts', 'wellness', 'pain', 'measurements', 'goals', 'favorites']);
  assert.deepEqual(BACKUP_STORES, ['sessions', 'problems', 'posts', 'wellness', 'pain', 'measurements', 'goals', 'favorites']);
  assert.equal('videos' in data.stores, false);
  assert.equal(data.stores.posts[0].note, '左手のピンチ'); // 日本語も壊れない
});

test('書き出して読み込むと、同じ記録に戻る（動画はそのまま残る）', async () => {
  const db = await filledDB();
  const text = await exportBackup(db, { text: 'normal' }, NOW);

  // 別の端末（空の保存場所）に読み込む
  const other = createMemoryDB();
  await other.put('posts', { id: 'p_old', grade: '5級' });
  const parsed = parseBackup(text);
  assert.deepEqual(parsed.counts, { sessions: 1, problems: 1, posts: 1, wellness: 0, pain: 0, measurements: 0, goals: 0, favorites: 0 });
  await applyBackup(other, parsed);
  for (const s of BACKUP_STORES) assert.deepEqual(await other.getAll(s), await db.getAll(s));
  assert.equal(await other.get('posts', 'p_old'), undefined); // 前の記録は置き換わる

  // 同じ端末に読み込み直しても、動画は消えない
  await applyBackup(db, parsed);
  assert.equal(await db.count('videos'), 1);
});

test('足りない保存先は空として読む', () => {
  const parsed = parseBackup(JSON.stringify({ app: 'climbtrack', format: 1, stores: { posts: [{ id: 'p1' }] } }));
  assert.deepEqual(parsed.counts, { sessions: 0, problems: 0, posts: 1, wellness: 0, pain: 0, measurements: 0, goals: 0, favorites: 0 });
  assert.deepEqual(parsed.settings, {});
});

test('違うファイル・壊れたファイル・新しすぎるファイルは、理由をつけて断る', () => {
  assert.throws(() => parseBackup(''), /空です/);
  assert.throws(() => parseBackup('{こわれた'), /読み取れませんでした/);
  assert.throws(() => parseBackup('[1,2]'), /形が正しくありません/);
  assert.throws(() => parseBackup(JSON.stringify({ game: 'shutterbiyori', version: 1 })), /climbtrack の記録のファイルではない/);
  assert.throws(() => parseBackup(JSON.stringify({ app: 'climbtrack' })), /版番号がありません/);
  assert.throws(() => parseBackup(JSON.stringify({ app: 'climbtrack', format: BACKUP_FORMAT + 1 })), /新しい版/);
  assert.throws(() => parseBackup(JSON.stringify({ app: 'climbtrack', format: 0 })), /v0 からの変換が見つかりません/);
});

test('中身のおかしいファイルも断る（id なし・id の重複・動画・知らない種類）', () => {
  const file = (stores) => JSON.stringify({ app: 'climbtrack', format: 1, stores });
  assert.throws(() => parseBackup(file({ posts: [{ grade: '3級' }] })), /id のない記録/);
  assert.throws(() => parseBackup(file({ posts: [{ id: 'p1' }, { id: 'p1' }] })), /同じ id（p1）/);
  assert.throws(() => parseBackup(file({ posts: {} })), /中身が正しくありません/);
  assert.throws(() => parseBackup(file({ videos: [{ id: 'v1' }] })), /知らない記録の種類「videos」/);
  assert.throws(() => parseBackup(file({ unknown: [] })), /知らない記録の種類「unknown」/);
});

test('書き出すファイルの名前は日付入り', () => {
  assert.equal(backupFileName(new Date(2026, 11, 4, 9).getTime()), 'climbtrack-20261204.json');
});

test('旧形式の課題に写真と印を追加し復元できる。不正な座標・外部画像は断る',async()=>{
  const db=createMemoryDB();
  const old=parseBackup(JSON.stringify({app:'climbtrack',format:4,stores:{problems:[{id:'a'}]}}));
  const wall={photo:'data:image/jpeg;base64,/9j/2Q==',marks:[{kind:'手',x:0,y:1}]};
  old.stores.problems[0].wall=wall;
  await applyBackup(db,old);
  const file=await exportBackup(db);
  const restored=createMemoryDB();
  await applyBackup(restored,parseBackup(file));
  assert.deepEqual((await restored.getAll('problems'))[0].wall,wall);
  assert.throws(()=>parseBackup(file.replace('"x":0','"x":2').replace('"x": 0','"x": 2')),/課題カード/);
  assert.throws(()=>parseBackup(file.replace(wall.photo,'https://example.org')),/課題カード/);
});
