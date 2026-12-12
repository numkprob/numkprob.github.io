// ============================================================
// ゲームの入口：画面の切り替えと自動セーブ
// 画面の流れ（設計書 4.1）：タイトル → 拠点 → 各機能
// ============================================================

import { loadGame, saveGame } from './core/state.js';
import { titleScreen } from './ui/title.js';
import { newGameScreen } from './ui/newgame.js';
import { baseScreen } from './ui/base.js';
import { settingsScreen } from './ui/settings.js';
import { learnScreen } from './ui/learn.js';
import { reviewScreen } from './ui/review.js';
import { chatScreen } from './ui/chat.js';
import { exploreScreen } from './ui/explore.js';
import { battleScreen } from './ui/battle.js';
import { loadFloor } from './core/data.js';
import { useSettings } from './core/audio.js';

const SCREENS = {
  title: titleScreen,
  newgame: newGameScreen,
  base: baseScreen,
  settings: settingsScreen,
  learn: learnScreen,
  review: reviewScreen,
  chat: chatScreen,
  explore: exploreScreen,
  battle: battleScreen,
};

const AUTOSAVE_MS = 60 * 1000; // 1分ごとに自動保存（設計書 4.11）

/** ゲーム全体で共有するもの。各画面にはこれが渡される */
const game = {
  state: null,        // 遊んでいるセーブデータ（タイトル画面ではまだ null のことがある）
  data: null,         // 層のデータ（語彙・竹简・台本）
  loadError: null,    // 起動時にセーブを読めなかったときの理由
  current: null,      // 今の画面の名前
  previous: null,     // 一つ前の画面の名前（設定から戻るため）

  /** 画面を切り替える */
  go(name, params = {}) {
    const render = SCREENS[name];
    if (!render) throw new Error(`画面 ${name} はありません`);
    this.previous = this.current;
    this.current = name;
    if (this.state) useSettings(this.state.settings); // 読み上げの声と速さ
    const app = document.getElementById('app');
    app.replaceChildren(render(this, params));
    app.dataset.screen = name;
    window.scrollTo(0, 0);
    // 画面の見出しに読み上げソフトのフォーカスを移す
    app.querySelector('h1, h2')?.focus?.({ preventScroll: true });
  },

  /** 今の状態を保存する（行動のたびに呼ぶ）。成功したら true */
  save() {
    if (!this.state) return false;
    return saveGame(this.state);
  },
};

// 1分ごとと、タブを閉じる・隠すときに自動保存
setInterval(() => game.save(), AUTOSAVE_MS);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') game.save();
});

// 起動：データとセーブを読んでから、タイトル画面を出す
try {
  game.data = await loadFloor(1);
} catch (e) {
  document.getElementById('app').replaceChildren(Object.assign(document.createElement('p'), {
    className: 'notice notice--error',
    textContent: `ゲームのデータを読めませんでした：${e.message}`,
  }));
  throw e;
}
const { state, error } = loadGame();
game.state = state;
game.loadError = error;
game.go('title');

// 開発中に、ブラウザの開発者ツールから中身を確かめられるように
window.tongtian = game;
