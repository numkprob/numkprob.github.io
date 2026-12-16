// ============================================================
// シャッター日和の入口：画面の切り替えとセーブ（設計書 docs/photo-design.md 3.1）
// トップ → 各メニュー
//
// スマホのブラウザの「戻る」で前の画面に戻れるよう、画面の名前を URL の # のあとに入れる
// （例：#settings、#theme/t01、#feature/aperture）。
// ============================================================

import { store, loadOrCreate, recordVisit } from './core/state.js';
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
    const hash = toHash(name, params);
    if (location.hash !== hash) {
      history.pushState(null, '', hash || location.pathname);
    }
    this.render(name, params);
  },

  /** 画面を描く（URL は変えない） */
  render(name, params = {}) {
    const screen = SCREENS[name] ? name : 'top';
    this.current = screen;
    const def = SCREENS[screen];
    root.dataset.screen = screen;
    root.replaceChildren(def.render(this, params));
    document.title = def.label ? `${def.label} — シャッター日和` : TITLE;
    window.scrollTo(0, 0);
    root.querySelector('[tabindex="-1"]')?.focus({ preventScroll: true });
  },

  /** セーブする（失敗したら知らせる） */
  save() {
    const ok = store.save(this.state);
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

/** 画面の名前と引数を # の形にする */
function toHash(name, params) {
  if (name === 'top') return '';
  return params.id ? `#${name}/${params.id}` : `#${name}`;
}

/** # の形から画面の名前と引数を読む */
function fromHash(hash) {
  const [name, id] = hash.replace(/^#/, '').split('/');
  if (!name) return { name: 'top', params: {} };
  return { name, params: id ? { id: decodeURIComponent(id) } : {} };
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
  app.state = state;
  unlockCards(state, data.cards);
  recordVisit(app.state);
  app.save();
  app.applySettings();

  window.addEventListener('popstate', () => {
    const { name, params } = fromHash(location.hash);
    app.render(name, params);
  });

  const { name, params } = fromHash(location.hash);
  app.render(name, params);

  if (error) {
    // 読めなかったセーブは共通部品が shutterbiyori.save.broken に退避している
    root.prepend(h('p', { class: 'notice notice--error', role: 'alert' },
      error, h('br'), '新しい記録で始めました。読めなかったデータは消さずに別の場所（shutterbiyori.save.broken）に残してあります。'));
  }
}

boot();

// 開発中に調べやすいように（本番の動きには使わない）
window.shutterbiyori = app;
