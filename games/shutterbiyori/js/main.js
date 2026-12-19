// ============================================================
// シャッター日和の入口：画面の切り替えとセーブ（設計書 docs/photo-design.md 3.1）
// トップ → 各メニュー
//
// スマホのブラウザの「戻る」で前の画面に戻れるよう、画面の名前を URL の # のあとに入れる
// （例：#settings、#theme/t01、#feature/aperture）。
// ============================================================

import { store, playtestStore, createNewSave, loadOrCreate, recordVisit } from './core/state.js';
import { observePlaytestAccount } from '../../_shared/playtest-account.js';
import { playtestScreen } from './ui/playtest.js';
import { seedTheme } from './systems/playtest.js';
import { topScreen } from './ui/top.js';
import { soonScreen } from './ui/soon.js';
import { settingsScreen } from './ui/settings.js';
import { themesScreen, themeScreen } from './ui/themes.js';
import { featuresScreen, featureScreen } from './ui/features.js';
import { data, loadData } from './core/data.js';
import { h, toast } from './ui/dom.js';

import { lessonsScreen, lessonScreen } from './ui/lessons.js';

import { logScreen } from './ui/log.js';
import { glossaryScreen } from './ui/glossary.js';
import { unlockCards } from './systems/cards.js';


const SCREENS = {
  playtest: { render: playtestScreen, label: '検証モード' },
  log: { render: logScreen, label: '撮影の記録' },
  glossary: { render: glossaryScreen, label: '用語カード' },
  lessons: { render: lessonsScreen, label: '加工の講座' },
  lesson: { render: lessonScreen, label: '加工の講座' },
  top: { render: topScreen, label: null },
  soon: { render: soonScreen, label: '準備中' },
  settings: { render: settingsScreen, label: '設定' },
  themes: { render: themesScreen, label: 'お題' },
  theme: { render: themeScreen, label: 'お題' },
  features: { render: featuresScreen, label: '機能の解説' },
  feature: { render: featureScreen, label: '機能の解説' },
};

const TITLE = 'シャッター日和 — お題とカメラの使い方、写真の仕上げ方';
const root = document.getElementById('app');

const app = {
  state: null,   // セーブデータ（開けば必ずある）
  current: null, // 今の画面

  /** 画面を切り替える（URL の # も変える） */
  go(name, params = {}) {
    const testing = name === 'playtest' || Boolean(this.testing);
    const route = testing && ['top', 'themes'].includes(name) ? 'playtest' : name;
    const hash = toHash(route, params, testing);
    if (location.hash !== hash) {
      history.pushState(null, '', hash || location.pathname);
    }
    showRoute();
  },

  /** 画面を描く（URL は変えない） */
  render(name, params = {}) {
    if (this.testing && app.testSession !== this) return;
    const screen = SCREENS[name] ? name : 'top';
    this.current = screen;
    const def = SCREENS[screen];
    root.dataset.screen = screen;
    if (this.testing && screen === 'theme' && data.themeById.has(params.id)) {
      if (seedTheme(this.state, params.id)) this.save();
    }
    root.replaceChildren(def.render(this, params));
    if (this.testing) {
      const control = (label, onclick) => h('button', {
        type: 'button', class: 'btn btn--ghost btn--small', onclick,
      }, label);
      root.prepend(h('div', { class: 'screen__top' },
        screen !== 'playtest' && control('検証のお題を選ぶ', () => this.go('playtest')),
        screen !== 'log' && control('検証の撮影記録', () => this.go('log')),
        control('検証を終了', () => app.go('top'))));
    }
    document.title = def.label ? `${def.label} — シャッター日和` : TITLE;
    window.scrollTo(0, 0);
    root.querySelector('[tabindex="-1"]')?.focus({ preventScroll: true });
  },

  /** セーブする（失敗したら知らせる） */
  save() {
    if (this.testing && app.testSession !== this) return false;
    const ok = (this.testSaveStore ?? store).save(this.state);
    if (!ok) toast('保存できませんでした（ブラウザの保存場所がいっぱいか、使えない設定です）', 'error');
    return ok;
  },

  /** 設定（文字の大きさ・動き）を画面に反映する */
  applySettings() {
    const st = this.state.settings;
    document.documentElement.dataset.motion = st.motion ?? 'auto';
    document.documentElement.dataset.text = st.text ?? 'normal';
  },
};

/** 検証画面の履歴を通常画面の履歴と区別する。 */
function toHash(name, params, testing) {
  if (name === 'top') return '';
  if (name === 'playtest') return '#playtest';
  return '#' + (testing ? 'playtest/' : '') + name + (params.id ? '/' + encodeURIComponent(params.id) : '');
}

function showRoute() {
  const [first, second, third] = location.hash.slice(1).split('/');
  const testing = first === 'playtest';
  const name = testing ? second || 'playtest' : first || 'top';
  const id = testing ? third : second;
  let params = {};
  try { if (id) params = { id: decodeURIComponent(id) }; } catch { /* Invalid URL. */ }

  if (!testing) {
    app.testSession = null;
    app.applySettings();
    app.render(name, params);
    return;
  }
  if (!app.testStore) {
    root.replaceChildren(h('section', { class: 'screen' },
      h('h1', { class: 'screen__title' }, '検証モード'),
      h('p', { class: 'notice' }, '作業版で No.99999 にログインすると使えます。'),
      h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => app.go('top') }, '← トップへ')));
    return;
  }
  if (!app.testSession) {
    const { state, error } = app.testStore.load();
    if (error) {
      root.replaceChildren(h('section', { class: 'screen' },
        h('p', { class: 'notice notice--error' }, error),
        h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => app.go('top') }, '← トップへ')));
      return;
    }
    const testState = state ?? createNewSave();
    if (!state) testState.settings = structuredClone(app.state.settings);
    app.testSession = Object.assign(Object.create(app), {
      state: testState, testing: true, testSaveStore: app.testStore, current: null,
    });
    app.testSession.applySettings();
  }
  app.testSession.render(name === 'top' ? 'playtest' : name, params);
}
// ------------------------------------------------------------
// 起動
// ------------------------------------------------------------
async function boot() {
  try {
    await loadData();
  } catch (e) {
    root.replaceChildren(h('p', { class: 'notice notice--error' }, `お題・解説・用語のデータを読めませんでした。再読み込みしてください。（${e.message}）`));
    return;
  }
  const { state, error } = loadOrCreate();
  if (error) {
    root.replaceChildren(h('p', { class: 'notice notice--error', role: 'alert' },
      error, ' 自動保存を停止しました。ブラウザの保存設定とアプリの更新を確認し、再読み込みしてください。'));
    return;
  }
  app.state = state;
  if (!/^#playtest(?:\/|$)/.test(location.hash)) {
    unlockCards(state, data.cards);
    recordVisit(app.state);
    app.save();
  }

  window.addEventListener('popstate', showRoute);
  showRoute();
  observePlaytestAccount(uid => {
    app.testSession = null;
    app.testStore = uid ? playtestStore(uid) : null;
    if (app.current === 'top' || /^#playtest(?:\/|$)/.test(location.hash)) showRoute();
  });

}

boot();

// 開発中に調べやすいように（本番の動きには使わない）
window.shutterbiyori = app;
