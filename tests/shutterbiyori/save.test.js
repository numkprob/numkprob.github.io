// シャッター日和のセーブのテスト（npm test で実行）
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  store, createNewSave, recordVisit, loadOrCreate, SAVE_KEY, SAVE_VERSION,
} from '../../games/shutterbiyori/js/core/state.js';
import { MENU, CURRENT_STAGE } from '../../games/shutterbiyori/js/core/catalog.js';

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

test('新しいセーブは版2で、シャッター日和の印（game）と初期の設定を持つ', () => {
  const s = createNewSave(NOW);
  assert.equal(s.version, SAVE_VERSION);
  assert.equal(s.game, 'shutterbiyori');
  assert.deepEqual(s.settings, { motion: 'auto', text: 'normal' });
  assert.deepEqual(s.gear, { lenses: ['nikkor-z-dx-16-50'], format: 'raw+fine' });
  assert.equal(s.today, null);
  assert.equal(s.user.visits, 0);
});

test('セーブに写真や位置の情報を入れる欄がない（設計書 3.4）', () => {
  const text = JSON.stringify(createNewSave(NOW)).toLowerCase();
  for (const word of ['gps', 'latitude', 'longitude', 'location', 'photo', 'image']) {
    assert.equal(text.includes(word), false, `${word} の欄がある`);
  }
});

test('セーブがなければ新しく作り、あればそれを読む', () => {
  const first = loadOrCreate(NOW);
  assert.equal(first.isNew, true);
  assert.equal(first.error, null);
  assert.equal(first.state.createdAt, NOW);

  recordVisit(first.state, NOW + 1000);
  first.state.settings.text = 'large';
  store.save(first.state);

  const second = loadOrCreate(NOW + 5000);
  assert.equal(second.isNew, false);
  assert.equal(second.state.user.visits, 1);
  assert.equal(second.state.user.lastVisit, NOW + 1000);
  assert.equal(second.state.settings.text, 'large');
  assert.equal(second.state.createdAt, NOW);
});

test('壊れたセーブは退避して、新しい記録で始める', () => {
  localStorage.setItem(SAVE_KEY, '{こわれた');
  const r = loadOrCreate(NOW);
  assert.equal(r.isNew, true);
  assert.match(r.error, /セーブを読めませんでした/);
  assert.equal(localStorage.getItem(`${SAVE_KEY}.broken`), '{こわれた');
});

test('ほかのゲームのセーブは読み込まない', () => {
  const other = { ...createNewSave(NOW), game: 'branchline' };
  assert.throws(() => store.importText(JSON.stringify(other)), /シャッター日和のセーブデータではない/);
});

test('書き出した文字列を読み込むと、日本語のメモも含めて同じ中身に戻る', () => {
  const s = createNewSave(NOW);
  s.themes.t01 = { done: true, at: NOW, note: '背景がよくぼけた', checks: {} };
  const text = store.exportText(s);
  assert.ok(text.startsWith('SHUTTERBIYORI-SAVE.'));
  const back = store.importText(text);
  assert.equal(back.themes.t01.note, '背景がよくぼけた');
  assert.deepEqual(back.settings, s.settings);
});

test('足りない項目は初期値で埋まる（手で直したセーブでも動く）', () => {
  const back = store.importText(JSON.stringify({ game: 'shutterbiyori', version: 1 }));
  assert.deepEqual(back.settings, { motion: 'auto', text: 'normal' });
  assert.deepEqual(back.themes, {});
});

test('メニューの ID は重ならず、できているものには開く画面がある', () => {
  const ids = MENU.map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const m of MENU) {
    if (m.stage <= CURRENT_STAGE) assert.ok(m.screen, `${m.id} に screen がない`);
  }
  assert.deepEqual(MENU.filter((m) => m.stage <= CURRENT_STAGE).map((m) => m.id), ['themes', 'features', 'lessons', 'log', 'glossary']);
});

test('版1の1枚とメモを版2で読み直し、複数枚保存しても印が残る', () => {
  const photo = { values: { iso: 400 }, status: '情報不足' };
  const old = { ...createNewSave(), version: 1, themes: { t10: { done: true, note: '夜', photo } } };
  localStorage.setItem(SAVE_KEY, JSON.stringify(old));
  const { state } = loadOrCreate();
  assert.equal(state.version, 2);
  assert.deepEqual(state.themes.t10, { done: true, note: '夜', photos: [photo] });
  state.themes.t10.photos.push({ values: { iso: 1600 }, status: '情報不足' });
  assert.ok(store.save(state));
  assert.deepEqual(loadOrCreate().state.themes, state.themes);
});
