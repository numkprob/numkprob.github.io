// Branch Line のセーブと、共通部品（games/_shared/save.js）のテスト（npm test で実行）
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createSaveStore } from '../../games/_shared/save.js';
import {
  store, createNewSave, startNewGame, recordVisit, makeStaffNo, SAVE_KEY, SAVE_VERSION,
} from '../../games/branchline/js/core/state.js';

/** localStorage の代わり（Node には localStorage がないので、Map で作る） */
class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}

const NOW = Date.UTC(2026, 11, 13, 3, 0, 0);

beforeEach(() => {
  globalThis.localStorage = new MemoryStorage();
});

// ------------------------------------------------------------
// Branch Line のセーブ
// ------------------------------------------------------------

test('新しいセーブは版1で、Branch Line の印（game）と初期の設定を持つ', () => {
  const s = createNewSave(NOW);
  assert.equal(s.version, SAVE_VERSION);
  assert.equal(s.game, 'branchline');
  assert.deepEqual(s.settings, { sound: { se: 0.5 }, motion: 'auto' });
  assert.deepEqual(s.netmap, { start: {}, latest: {}, owner: null, ignore: {}, plan: {}, roles: {} });
  assert.equal(s.player.visits, 0);
});

test('社員番号は BL- と4桁の数字', () => {
  assert.equal(makeStaffNo(() => 0), 'BL-0000');
  assert.equal(makeStaffNo(() => 0.0427), 'BL-0427');
  assert.equal(makeStaffNo(() => 0.99999), 'BL-9999');
  assert.match(startNewGame(NOW).player.staffNo, /^BL-\d{4}$/);
});

test('出勤の記録で回数が増え、日時が残る', () => {
  const s = startNewGame(NOW);
  recordVisit(s, NOW + 1000);
  recordVisit(s, NOW + 2000);
  assert.equal(s.player.visits, 2);
  assert.equal(s.player.lastVisit, NOW + 2000);
});

test('セーブがないときは state も error も null', () => {
  assert.equal(store.has(), false);
  assert.deepEqual(store.load(), { state: null, error: null });
});

test('保存して読み直すと同じ中身に戻る（再読み込みしても残る）', () => {
  const s = startNewGame(NOW);
  s.settings.sound.se = 0.2;
  s.settings.motion = 'reduce';
  recordVisit(s, NOW);
  assert.equal(store.save(s), true);
  assert.ok(s.lastSaved > 0);
  assert.equal(store.has(), true);

  const { state, error } = store.load();
  assert.equal(error, null);
  assert.deepEqual(state, s);
});

test('localStorage には branchline.save の名前で入り、通天塔のセーブとぶつからない', () => {
  localStorage.setItem('tongtian.save', '{"version":1}');
  store.save(startNewGame(NOW));
  assert.equal(SAVE_KEY, 'branchline.save');
  assert.ok(localStorage.getItem('branchline.save'));
  assert.equal(localStorage.getItem('tongtian.save'), '{"version":1}');
});

test('足りない項目は初期値で埋めて読む（古いデータや手で直したデータでも動く）', () => {
  localStorage.setItem(SAVE_KEY, JSON.stringify({ game: 'branchline', version: 1, player: { staffNo: 'BL-0001' } }));
  const { state, error } = store.load();
  assert.equal(error, null);
  assert.equal(state.player.staffNo, 'BL-0001');
  assert.equal(state.player.visits, 0);
  assert.deepEqual(state.settings, { sound: { se: 0.5 }, motion: 'auto' });
  assert.deepEqual(state.rulebook, { research: {}, dev: {} });
});

test('壊れたセーブは読まずに退避し、理由を返す', () => {
  localStorage.setItem(SAVE_KEY, '{"game":"branchline","vers');
  const { state, error } = store.load();
  assert.equal(state, null);
  assert.match(error, /壊れている/);
  assert.equal(localStorage.getItem(store.brokenKey), '{"game":"branchline","vers');
  assert.equal(store.brokenKey, 'branchline.save.broken');
});

test('新しい版のセーブは読まない', () => {
  localStorage.setItem(SAVE_KEY, JSON.stringify({ game: 'branchline', version: SAVE_VERSION + 1 }));
  const { state, error } = store.load();
  assert.equal(state, null);
  assert.match(error, /新しい版/);
});

test('消すとセーブがなくなる', () => {
  store.save(startNewGame(NOW));
  store.remove();
  assert.equal(store.has(), false);
});

test('localStorage が使えないブラウザでも止まらない', () => {
  globalThis.localStorage = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('denied'); },
    removeItem() { throw new Error('denied'); },
  };
  assert.equal(store.has(), false);
  assert.match(store.load().error, /使えません/);
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(store.save(startNewGame(NOW)), false);
  } finally {
    console.warn = warn;
  }
  assert.doesNotThrow(() => store.remove());
});

// ------------------------------------------------------------
// 書き出しと読み込み
// ------------------------------------------------------------

test('書き出した文字列は目印で始まり、読み込むと同じ中身に戻る（日本語も壊れない）', () => {
  const s = startNewGame(NOW);
  s.rulebook.research.branch = '実験ごとに exp/ で始まる路線を作る';
  const text = store.exportText(s);
  assert.ok(text.startsWith('BRANCHLINE-SAVE.'));
  assert.match(text.slice('BRANCHLINE-SAVE.'.length), /^[A-Za-z0-9+/=]+$/);
  assert.deepEqual(store.importText(text), s);
});

test('途中で改行が入っても、目印がなくても、JSON をそのまま貼っても読める', () => {
  const s = startNewGame(NOW);
  const text = store.exportText(s);
  const body = text.slice('BRANCHLINE-SAVE.'.length);
  const wrapped = `  BRANCHLINE-SAVE.${body.slice(0, 20)}\n${body.slice(20)}\n`;
  assert.deepEqual(store.importText(wrapped), s);
  assert.deepEqual(store.importText(body), s);
  assert.deepEqual(store.importText(JSON.stringify(s)), s);
});

test('空・途中で切れた文字列・ほかのゲームのセーブは読まない', () => {
  assert.throws(() => store.importText('   '), /空/);
  const text = store.exportText(startNewGame(NOW));
  assert.throws(() => store.importText(text.slice(0, 30)), /読み取れません/);
  assert.throws(() => store.importText('{"version":1,"player":{}'), /JSON/);
  // 通天塔のセーブ（game の印がない）
  assert.throws(() => store.importText(JSON.stringify({ version: 1, player: { name: 'x' } })), /Branch Line のセーブデータではない/);
  assert.throws(() => store.importText(store.exportText([1, 2, 3])), /形が正しくありません/);
});

// ------------------------------------------------------------
// 共通部品：版の変換（マイグレーション）
// ------------------------------------------------------------

test('古い版のデータは、変換を順にかけて今の版にする', () => {
  const s2 = createSaveStore({
    key: 'demo.save', version: 3, game: 'demo', gameName: 'デモ',
    createNew: () => ({ game: 'demo', version: 3, a: 0, b: 0, c: 0 }),
    migrations: {
      1: (d) => ({ ...d, b: d.a + 1, version: 2 }),
      2: (d) => ({ ...d, c: d.b + 1, version: 3 }),
    },
  });
  assert.deepEqual(s2.normalize({ game: 'demo', version: 1, a: 5 }), { game: 'demo', version: 3, a: 5, b: 6, c: 7 });
  assert.throws(() => s2.normalize({ game: 'demo', version: 0 }), /変換が見つかりません/);
  assert.throws(() => s2.normalize({ game: 'demo' }), /版番号がない/);
});

test('game を決めない置き場は、印のないデータも読める（通天塔が切り替えるときのため）', () => {
  const s3 = createSaveStore({
    key: 'old.save', version: 1, createNew: () => ({ version: 1, x: 1 }),
  });
  assert.deepEqual(s3.normalize({ version: 1 }), { version: 1, x: 1 });
});
