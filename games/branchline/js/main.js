// ============================================================
// Branch Line の入口：画面の切り替えとセーブ（設計書 4.1）
// タイトル → 指令室（拠点） → 各メニュー
// ============================================================

import { store, playtestStore, recordVisit, startNewGame } from './core/state.js';
import { playtestScreen, prepareProgress } from './ui/playtest.js';
import { observePlaytestAccount } from '../../_shared/playtest-account.js';
import { sfx } from './core/sfx.js';
import { titleScreen } from './ui/title.js';
import { hqScreen } from './ui/hq.js';
import { soonScreen } from './ui/soon.js';
import { settingsScreen } from './ui/settings.js';
import { practiceScreen } from './ui/practice.js';
import { chaptersScreen } from './ui/chapters.js';
import { chapterScreen } from './ui/chapter.js';
import { incidentsScreen, incidentScreen } from './ui/incidents.js';
import { glossaryScreen } from './ui/glossary.js';
import { rulebookScreen } from './ui/rulebook.js';
import { netviewScreen } from './ui/netview.js';
import { loadData } from './core/data.js';
import { toast, h } from './ui/dom.js';

const SCREENS = {
  title: { render: titleScreen, label: null },
  playtest: { render: playtestScreen, label: '検証モード' },
  hq: { render: hqScreen, label: '指令室', needsSave: true },
  soon: { render: soonScreen, label: '準備中', needsSave: true },
  settings: { render: settingsScreen, label: '設定' },
  practice: { render: practiceScreen, label: '練習場', needsSave: true, wide: true },
  chapters: { render: chaptersScreen, label: '章を選ぶ', needsSave: true },
  chapter: { render: chapterScreen, label: '章', needsSave: true, wide: true },
  incidents: { render: incidentsScreen, label: '事故対応', needsSave: true },
  incident: { render: incidentScreen, label: '事故対応', needsSave: true, wide: true },
  glossary: { render: glossaryScreen, label: '用語カード', needsSave: true },
  rulebook: { render: rulebookScreen, label: '運用ルール帳', needsSave: true },
  netmap: { render: netviewScreen, label: '自分の路線網', needsSave: true },
};

const app = document.getElementById('app');

const game = {
  state: null,      // セーブデータ（はじめる前は null）
  loadError: null,  // セーブを読めなかったときの理由
  current: null,    // 今の画面
  previous: null,   // ひとつ前の画面（設定から戻る先に使う）

  /** 画面を切り替える */
  go(name, params = {}, { keepPrevious = false } = {}) {
    // 検証中の非同期処理が終わっても、通常画面を切り替えない。
    if (this.testing && game.testSession !== this) return;
    let screen = SCREENS[name] ? name : 'title';
    if (screen === 'title' && (this.testing || this.testSession)) return game.leavePlaytest('title');
    if (screen === 'playtest') {
      if (!this.testStore) screen = 'title';
      else this.testSave = this.testStore.load();
    }
    if (SCREENS[screen].needsSave && !this.state) screen = 'title';
    if (!keepPrevious) this.previous = this.current;
    this.current = screen;

    const def = SCREENS[screen];
    app.dataset.screen = screen;
    if (def.wide) app.dataset.wide = ''; // ターミナルと路線図のある画面は横に広く使う（CSS）
    else delete app.dataset.wide;
    app.replaceChildren(def.render(this, params));
    if (this.testing) {
      app.prepend(h('div', { class: 'screen__top' },
        h('span', {}, '検証プレイ'),
        h('button', { class: 'btn btn--ghost btn--small', onclick: () => game.leavePlaytest('playtest') },
          '開始地点の選択へ')));
    }
    document.title = def.label ? `${def.label} — Branch Line` : 'Branch Line — Git と GitHub を学ぶ路線図のゲーム';
    window.scrollTo(0, 0);
    app.querySelector('[tabindex="-1"]')?.focus({ preventScroll: true });
  },

  /** セーブする（失敗したら知らせる） */
  save() {
    if (!this.state || (this.testing && game.testSession !== this)) return false;
    const ok = (this.testSaveStore ?? store).save(this.state);
    if (!ok) toast('セーブできませんでした（ブラウザの保存場所がいっぱいか、使えない設定です）', 'error');
    return ok;
  },

  async startPlaytest(chapter, launch) {
    if (!this.testStore || this.current !== 'playtest' || this.testSession) return;
    const state = startNewGame();
    if (this.state) state.settings = structuredClone(this.state.settings);
    prepareProgress(state, chapter);
    const session = this.createPlaytest(state);
    try {
      await launch(session);
    } catch {
      if (this.testSession !== session) return;
      this.leavePlaytest('playtest');
      toast('開始地点を準備できませんでした。', 'error');
    }
  },

  createPlaytest(state) {
    const session = Object.assign(Object.create(this), {
      state, testing: true, testSaveStore: this.testStore, loadError: null,
      current: null, previous: null,
    });
    this.testSession = session;
    session.applySettings();
    return session;
  },

  resumePlaytest() {
    if (this.testStore && this.testSave?.state && !this.testSession && this.current === 'playtest') {
      this.createPlaytest(this.testSave.state).go('hq');
    }
  },

  leavePlaytest(screen) {
    this.testSession = null;
    this.applySettings();
    this.go(screen);
  },

  /** 設定（音量・動き）を画面に反映する */
  applySettings() {
    const st = this.state?.settings;
    document.documentElement.dataset.motion = st?.motion ?? 'auto';
    sfx.setVolume(st?.sound?.se ?? 0.5);
  },

  /** 指令室に入る（出勤の記録を付けて保存する） */
  enterHQ() {
    recordVisit(this.state);
    this.save();
    sfx.play('depart');
    this.go('hq');
  },
};

// ------------------------------------------------------------
// 起動
// ------------------------------------------------------------
async function boot() {
  try {
    await loadData();
  } catch (e) {
    app.replaceChildren(h('p', { class: 'notice notice--error' }, `ゲームのデータを読めませんでした。再読み込みしてください。（${e.message}）`));
    return;
  }
  const { state, error } = store.load();
  game.state = state;
  game.loadError = error;
  game.applySettings();

  // ブラウザは、利用者が一度押すまで音を出させないので、最初の操作で音を使えるようにする
  const unlock = () => { sfx.unlock(); };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });

  // ボタンを押したときの音（戻るボタンは別の音）
  app.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || btn.disabled) return;
    sfx.play(btn.textContent.trim().startsWith('←') ? 'back' : 'select');
  });

  game.go('title');
  let openPlaytest = location.search === '?playtest';
  observePlaytestAccount(uid => {
    game.testStore = uid ? playtestStore(uid) : null;
    if (!uid && (game.testSession || game.current === 'playtest')) game.leavePlaytest('title');
    else if (game.current === 'title' && !game.testSession) {
      game.go(uid && openPlaytest ? 'playtest' : 'title');
      if (uid) openPlaytest = false;
    }
  });
}

boot();

// 開発中に調べやすいように（本番の動きには使わない）
window.branchline = game;
