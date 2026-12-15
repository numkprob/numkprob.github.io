// ============================================================
// climbtrack の入口：画面の切り替え・設定・記録の保存場所（設計書 docs/climbtrack-design.md 3.1・5.1）
//
// 画面の名前は URL の # のあとに入れる（例：#settings）。タイムラインだけは # なし。
// こうしておくと、スマホの「戻る」で前の画面に戻れる。
// ============================================================

import { loadOrCreate, recordVisit, store } from './core/state.js';
import { openDB } from './core/db.js';
import { requestPersist } from './core/storage.js';
import { TABS, findTab, CURRENT_STAGE } from './core/catalog.js';
import { soonScreen } from './ui/soon.js';
import { settingsScreen } from './ui/settings.js';
import { tabIcon } from './ui/icons.js';
import { h, toast } from './ui/dom.js';

const TITLE = 'climbtrack — クライミングの記録';
const root = document.getElementById('app');
const tabsNav = document.getElementById('tabs');

const app = {
  state: null,     // 設定（localStorage）
  db: null,        // 記録の保存場所（IndexedDB）
  persisted: null, // 消されにくい保存のお願いの結果
  current: null,

  /** 画面を切り替える（URL の # も変える） */
  go(name) {
    const hash = name === 'timeline' ? '' : `#${name}`;
    if (location.hash !== hash) history.pushState(null, '', hash || location.pathname);
    this.render(name);
  },

  /** 画面を描く（URL は変えない） */
  render(name) {
    const tab = findTab(name) ?? findTab('timeline');
    this.current = tab.id;
    root.dataset.screen = tab.id;
    const screen = tab.stage > CURRENT_STAGE ? soonScreen(this, tab) : renderers[tab.id](this, tab);
    root.replaceChildren(screen);
    document.title = tab.id === 'timeline' ? TITLE : `${tab.title} — climbtrack`;
    for (const a of tabsNav.querySelectorAll('a')) {
      if (a.dataset.tab === tab.id) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    window.scrollTo(0, 0);
    root.querySelector('[tabindex="-1"]')?.focus({ preventScroll: true });
  },

  /** 設定を保存する（失敗したら知らせる） */
  save() {
    const ok = store.save(this.state);
    if (!ok) toast('設定を保存できませんでした（ブラウザの保存場所が使えない設定です）', 'error');
    return ok;
  },

  /** 設定（文字の大きさ）を画面に反映する */
  applySettings() {
    document.documentElement.dataset.text = this.state.settings.text ?? 'normal';
  },
};

/** 中身を作ってある画面（それ以外は「準備中」） */
const renderers = {
  settings: settingsScreen,
};

/** 下のタブの帯を作る */
function buildTabs() {
  tabsNav.replaceChildren(...TABS.map((t) => {
    const a = h('a', {
      href: t.id === 'timeline' ? './' : `#${t.id}`,
      class: `tab${t.primary ? ' tab--primary' : ''}`,
      'data-tab': t.id,
    }, h('span', { class: 'tab__icon' }, tabIcon(t.icon)), h('span', { class: 'tab__label' }, t.label));
    a.addEventListener('click', (e) => {
      e.preventDefault();
      app.go(t.id);
    });
    return a;
  }));
}

function fromHash(hash) {
  const name = hash.replace(/^#/, '').split('/')[0];
  return name || 'timeline';
}

/**
 * service worker（アプリのファイルを手元に覚えておく仕組み）を登録する。
 * 開発中（localhost）は、古いファイルが出続ける事故を避けるため登録しない（設計書 5.1）。
 * 中身は段階1で作る。
 */
function registerServiceWorker() {
  const local = ['localhost', '127.0.0.1', '[::1]', ''].includes(location.hostname);
  if (local || !('serviceWorker' in navigator) || location.protocol !== 'https:') return;
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('service worker を登録できませんでした', e));
}

// ------------------------------------------------------------
// 起動
// ------------------------------------------------------------
async function boot() {
  const { state, error } = loadOrCreate();
  app.state = state;
  recordVisit(app.state);
  app.save();
  app.applySettings();

  try {
    app.db = await openDB();
  } catch (e) {
    tabsNav.hidden = true;
    root.replaceChildren(h('p', { class: 'notice notice--error', role: 'alert' },
      `記録の保存場所（IndexedDB）を開けませんでした。${e.message}`, h('br'),
      'プライベートブラウズのときや、ブラウザの設定でサイトのデータを保存しないようにしているときは使えません。'));
    return;
  }

  buildTabs();
  window.addEventListener('popstate', () => app.render(fromHash(location.hash)));
  app.render(fromHash(location.hash));

  if (error) {
    root.prepend(h('p', { class: 'notice notice--error', role: 'alert' },
      error, h('br'), '設定をはじめに戻しました（記録は別の場所にあるので、そのままです）。'));
  }

  // 起動のたびに、消されにくい保存をお願いする（設計書 5.1）。結果は設定画面に出る
  app.persisted = await requestPersist();
  registerServiceWorker();
}

boot();

// 開発中に調べやすいように（本番の動きには使わない）
window.climbtrack = app;
