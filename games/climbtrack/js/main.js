import {daysAgo} from './systems/readiness.js';
import {localDate} from './ui/today.js';
import {createNewSettings} from './core/state.js';
import {observePlaytestAccount} from '../../_shared/playtest-account.js';
// ============================================================
// climbtrack の入口：画面の切り替え・設定・記録の保存場所（設計書 docs/climbtrack-design.md 3.1・5.1）
//
// 画面の名前は URL の # のあとに入れる（例：#settings）。タイムラインだけは # なし。
// こうしておくと、スマホの「戻る」で前の画面に戻れる。
// ============================================================

import { loadOrCreate, recordVisit, store } from './core/state.js';
import { openDB } from './core/db.js';
import { requestPersist } from './core/storage.js';
import { TABS, findTab } from './core/catalog.js';
import { journal } from './ui/journal.js';
import { settingsScreen } from './ui/settings.js';
import { tabIcon } from './ui/icons.js';
import { h, toast } from './ui/dom.js';

const TITLE = 'climbtrack — クライミングの記録';
const root = document.getElementById('app');
const tabsNav = document.getElementById('tabs');
const playtest = location.search === '?playtest';
let playtestAccount = null;
let playtestGeneration = 0;
let demoBanner;

const app = {
  demo: location.search === "?demo",
  state: null,     // 設定（localStorage）
  db: null,        // 記録の保存場所（IndexedDB）
  persisted: null, // 消されにくい保存のお願いの結果
  current: null,

  /** 画面を切り替える（URL の # も変える） */
  go(name) {
    const hash = name === 'timeline' ? '' : `#${name}`;
    if (location.hash !== hash) history.pushState(null, '', hash || location.pathname+location.search);
    this.render(name);
  },

  /** 画面を描く（URL は変えない） */
  render(name) {
    if (playtest && !playtestAccount) return;
    const tab = findTab(name.split('/')[0]) ?? findTab('timeline');
    this.current = tab.id;
    root.dataset.screen = tab.id;
    const screen = tab.id === "settings" ? settingsScreen(this) : journal(this, name);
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
    if(this.demo) return;
    if (this.settingsError) return toast(this.settingsError, "error");
    const ok = store.save(this.state);
    if (!ok) toast('設定を保存できませんでした（ブラウザの保存場所が使えない設定です）', 'error');
    return ok;
  },

  /** 設定（文字の大きさ）を画面に反映する */
  applySettings() {
    document.documentElement.dataset.text = this.state.settings.text ?? 'normal';
  },
};



/** 下のタブの帯を作る */
function buildTabs() {
  tabsNav.replaceChildren(...TABS.map((t) => {
    const a = h('a', {
      href: t.id === 'timeline' ? location.pathname + location.search : `#${t.id}`,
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
  const name = hash.replace(/^#/, '');
  return name || 'timeline';
}

/**
 * service worker（アプリのファイルを手元に覚えておく仕組み）を登録する。
 * 開発中（localhost）は、古いファイルが出続ける事故を避けるため登録しない（設計書 5.1）。

 */
function registerServiceWorker() {
  const local = ['localhost', '127.0.0.1', '[::1]', ''].includes(location.hostname);
  if (local || !('serviceWorker' in navigator) || location.protocol !== 'https:') return;
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('service worker を登録できませんでした', e));
}

// ------------------------------------------------------------
// 起動
// ------------------------------------------------------------
async function boot(current = () => true) {
  const { state, error, blocked } = app.demo ? {state:createNewSettings()} : loadOrCreate();
  app.settingsError = blocked;
  app.state = state;
  recordVisit(app.state);
  if (!error) app.save();
  app.applySettings();

  try {
    const db = await openDB({memory:app.demo});
    if (!current()) { db.close(); return; }
    app.db = db;
    if(app.demo) {
      const response = await fetch('data/demo.json');
      if (!response.ok) throw new Error('架空データを読み込めませんでした。');
      const data = await response.json();
      if (!current()) { db.close(); return; }
      for(const session of data.sessions) session.date=daysAgo(localDate(),session.offset);
      for(const p of data.posts) {
        const session=data.sessions.find(s=>s.id===p.sessionId);
        Object.assign(p,data.problems.find(x=>x.id===p.problemId),{id:p.id,createdAt:session.date+'T12:00:00Z'});
      }
      data.wellness[0].id=localDate();
      await db.replace(data);
      if (!current()) { db.close(); return; }
      const label = playtest ? '検証モード · 架空の記録 · 再読み込みでリセット ' : 'デモ · 架空の記録 ';
      demoBanner = h('aside',{class:'demo'},label,h('a',{href:playtest?'./#settings':'./'},'終了して戻る'));
      document.body.prepend(demoBanner);
    }
  } catch (e) {
    if (!current()) return;
    tabsNav.hidden = true;
    root.replaceChildren(h('p', { class: 'notice notice--error', role: 'alert' },
      `記録の保存場所（IndexedDB）を開けませんでした。${e.message}`, h('br'),
      'プライベートブラウズのときや、ブラウザの設定でサイトのデータを保存しないようにしているときは使えません。'));
    return;
  }

  tabsNav.hidden = false;
  buildTabs();

  app.render(fromHash(location.hash));

  if (error) {
    root.prepend(h('p', { class: 'notice notice--error', role: 'alert' },
      error, h('br'), blocked ?? '元の設定の写しを残し、一時的に初期設定で表示しています。文字サイズを選ぶと設定を保存できます。登攀記録はそのままです。'));
  }

  // 起動のたびに、消されにくい保存をお願いする（設計書 5.1）。結果は設定画面に出る
  if(!app.demo) app.persisted = await requestPersist();
  registerServiceWorker();
}

window.addEventListener('popstate', () => {
  if (app.db) app.render(fromHash(location.hash));
});

if (playtest) {
  const locked = () => {
    tabsNav.hidden = true;
    root.replaceChildren(h('section', { class:'screen' },
      h('h1', { class:'screen__title' }, '検証モード'),
      h('p', { class:'notice' }, '作業版のマイページで No.99999 にログインすると使えます。'),
      h('a', { class:'btn btn--ghost', href:'./#settings' }, '← 設定へ')));
  };
  locked();
  observePlaytestAccount(uid => {
    const generation = ++playtestGeneration;
    playtestAccount = uid;
    if (!uid) {
      app.db?.close();
      app.db = null;
      demoBanner?.remove();
      locked();
      return;
    }
    app.demo = true;
    void boot(() => generation === playtestGeneration);
  });
} else {
  const ready = boot();
  if (!app.demo) observePlaytestAccount(async uid => {
    app.canPlaytest = Boolean(uid);
    await ready;
    if (app.current === 'settings') app.render('settings');
  });
}

// 開発中に調べやすいように（本番の動きには使わない）
window.climbtrack = app;
