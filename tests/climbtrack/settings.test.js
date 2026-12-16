// climbtrack の設定（localStorage）と保存の状態（容量・消されにくい保存）のテスト（npm test で実行）
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  store, createNewSettings, loadOrCreate, recordVisit, mergeSettings, SETTINGS_KEY, TEXT_SIZES,
} from '../../games/climbtrack/js/core/state.js';
import {
  storageStatus, requestPersist, formatBytes, usagePercent, persistLabel,
} from '../../games/climbtrack/js/core/storage.js';
import { TABS, findTab, CURRENT_STAGE } from '../../games/climbtrack/js/core/catalog.js';

/** localStorage の代わり（Node には localStorage がないので、Map で作る） */
class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}

const NOW = Date.UTC(2026, 11, 14, 3, 0, 0);

beforeEach(() => {
  globalThis.localStorage = new MemoryStorage();
});

// ------------------------------------------------------------
// 設定
// ------------------------------------------------------------
test('新しい設定は版1で、文字の大きさは「ふつう」', () => {
  const s = createNewSettings(NOW);
  assert.equal(s.game, 'climbtrack');
  assert.equal(s.version, 1);
  assert.deepEqual(s.settings, { text: 'normal' });
  assert.deepEqual(TEXT_SIZES.map((t) => t.value), ['normal', 'large', 'xlarge']);
});

test('設定には記録や体の情報を入れない（それは IndexedDB と端末の中だけ）', () => {
  const text = JSON.stringify(createNewSettings(NOW)).toLowerCase();
  for (const word of ['post', 'video', 'weight', 'pain', 'gym']) {
    assert.equal(text.includes(word), false, `${word} の欄がある`);
  }
});

test('設定は再読み込みしても残る', () => {
  const first = loadOrCreate(NOW);
  assert.equal(first.isNew, true);
  recordVisit(first.state, NOW + 1000);
  first.state.settings.text = 'xlarge';
  store.save(first.state);

  const second = loadOrCreate(NOW + 5000);
  assert.equal(second.isNew, false);
  assert.equal(second.state.settings.text, 'xlarge');
  assert.equal(second.state.user.visits, 1);
  assert.equal(second.state.createdAt, NOW);
});

test('壊れた設定は退避して、はじめの設定で始める', () => {
  localStorage.setItem(SETTINGS_KEY, '{こわれた');
  const r = loadOrCreate(NOW);
  assert.equal(r.isNew, true);
  assert.match(r.error, /読めませんでした/);
  assert.equal(localStorage.getItem(`${SETTINGS_KEY}.broken`), '{こわれた');
});

test('読み込んだファイルの設定は、知っている値だけ取り込む', () => {
  const s = createNewSettings(NOW);
  mergeSettings(s, { text: 'large', evil: '<script>' });
  assert.deepEqual(s.settings, { text: 'large' });
  mergeSettings(s, { text: 'huge' });
  assert.equal(s.settings.text, 'large');
  mergeSettings(s, undefined);
  assert.equal(s.settings.text, 'large');
});

// ------------------------------------------------------------
// 保存の状態（navigator.storage を偽物に差し替える）
// ------------------------------------------------------------
function fakeNav({ usage = 1234567, quota = 2e9, persisted = false, grant = true } = {}) {
  const calls = { persist: 0 };
  let state = persisted;
  return {
    calls,
    storage: {
      estimate: async () => ({ usage, quota }),
      persisted: async () => state,
      persist: async () => { calls.persist += 1; state = grant; return grant; },
    },
  };
}

test('使っている容量と、消されにくい保存の状態を調べる', async () => {
  const st = await storageStatus(fakeNav({ usage: 5_000_000, quota: 1e9, persisted: true }));
  assert.deepEqual(st, { supported: true, usage: 5_000_000, quota: 1e9, persisted: true });
});

test('仕組みのないブラウザでは「わからない」（null）を返し、止まらない', async () => {
  assert.deepEqual(await storageStatus({}), { supported: false, usage: null, quota: null, persisted: null });
  assert.deepEqual(await storageStatus(undefined), { supported: false, usage: null, quota: null, persisted: null });
  assert.equal(await requestPersist({}), null);
  const broken = { storage: { estimate: async () => { throw new Error('x'); }, persisted: async () => { throw new Error('x'); } } };
  assert.deepEqual(await storageStatus(broken), { supported: true, usage: null, quota: null, persisted: null });
});

test('消されにくい保存のお願い：まだならお願いし、もう許されていればお願いしない', async () => {
  const nav = fakeNav({ persisted: false, grant: true });
  assert.equal(await requestPersist(nav), true);
  assert.equal(nav.calls.persist, 1);
  assert.equal(await requestPersist(nav), true);
  assert.equal(nav.calls.persist, 1); // 2回目はお願いしない

  const denied = fakeNav({ persisted: false, grant: false });
  assert.equal(await requestPersist(denied), false);
});

test('容量の見せ方', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(999), '999 B');
  assert.equal(formatBytes(1234567), '1.2 MB');
  assert.equal(formatBytes(48_200_000), '48.2 MB');
  assert.equal(formatBytes(250_000_000), '250 MB');
  assert.equal(formatBytes(2e9), '2.0 GB');
  assert.equal(formatBytes(null), '—');
  assert.equal(usagePercent(5e6, 1e9), 0.5);
  assert.equal(usagePercent(1, 0), null);
  assert.match(persistLabel(true), /許可されています/);
  assert.match(persistLabel(false), /まだ/);
  assert.match(persistLabel(null), /調べられません/);
});

// ------------------------------------------------------------
// 画面の一覧
// ------------------------------------------------------------
test('下のタブは履歴・今日・投稿・グラフ・設定の5つで、段階3.5ですべて使える', () => {
  assert.deepEqual(TABS.map((t) => t.id), ['timeline', 'today', 'post', 'charts', 'settings']);
  assert.equal(CURRENT_STAGE, 3.5);
  assert.deepEqual(TABS.filter((t) => t.stage <= CURRENT_STAGE).map((t) => t.id), TABS.map(t => t.id));
  assert.equal(findTab('nope'), null);
  for (const t of TABS) assert.ok(t.label && t.title, `${t.id} に名前がない`);
});

test('破損時は起動だけで上書きせず、退避後の設定変更を再読込できる', () => {
  localStorage.setItem(SETTINGS_KEY, '{bad');
  const {state, blocked} = loadOrCreate(NOW);
  assert.equal(blocked, null);
  assert.equal(localStorage.getItem(SETTINGS_KEY), '{bad');
  state.settings.text = 'large';
  assert.ok(store.save(state));
  assert.equal(loadOrCreate().state.settings.text, 'large');
  assert.equal(localStorage.getItem(store.brokenKey), '{bad');
});

test('新しい版の設定は写しがあっても保護する', () => {
  const raw = JSON.stringify({...createNewSettings(), version: store.version + 1});
  localStorage.setItem(SETTINGS_KEY, raw);
  assert.match(loadOrCreate().blocked, /新しい版/);
  assert.equal(localStorage.getItem(SETTINGS_KEY), raw);
});

test('退避に失敗した場合は破損した原文も保護する', () => {
  localStorage.setItem(SETTINGS_KEY, '{bad');
  localStorage.setItem = () => { throw Error('容量不足'); };
  assert.match(loadOrCreate().blocked, /空き容量/);
  assert.equal(localStorage.getItem(SETTINGS_KEY), '{bad');
});
