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
import { useSettings, stopSpeaking } from './core/audio.js';
import { setPlayerName } from './systems/chat.js';
import { unlock, setVolumes, playBgm, sfx } from './core/sound.js';
import { sceneScreen } from './ui/scene.js';
import { trainingScreen } from './ui/training.js';
import { farmScreen } from './ui/farm.js';
import { forgeScreen } from './ui/forge.js';
import { craftScreen } from './ui/craft.js';
import { marketScreen } from './ui/market.js';
import { itemsScreen } from './ui/items.js';
import { dexScreen } from './ui/dex.js';
import { checkAchievements } from './systems/achievements.js';
import { toast } from './ui/dom.js';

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
  scene: sceneScreen,
  training: trainingScreen,
  farm: farmScreen,
  forge: forgeScreen,
  craft: craftScreen,
  market: marketScreen,
  items: itemsScreen,
  dex: dexScreen,
};

// 画面ごとの音楽（設定画面は今の曲のまま）
const BGM_OF = {
  title: 'scene', newgame: 'scene', scene: 'scene',
  base: 'camp', chat: 'camp', learn: 'camp', review: 'camp', training: 'camp', farm: 'camp', forge: 'camp', craft: 'camp', market: 'camp', items: 'camp', dex: 'camp',
  explore: 'explore', battle: 'battle',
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
    if (this.state) {
      useSettings(this.state.settings); // 読み上げの声と速さ
      setPlayerName(this.state.player.name); // 台本の {me}
      setVolumes(this.state.settings.sound);
    }
    stopSpeaking();
    if (BGM_OF[name]) playBgm(BGM_OF[name]);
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
    // 実績：条件を満たしたものを取り、お知らせを出す
    if (this.data) {
      const got = checkAchievements(this.state, this.data);
      if (got.length > 2) toast(`🏅 実績を ${got.length} 個取った！（図鑑の「実績」で見られる）`);
      else for (const a of got) toast(`🏅 実績「${a.name}」を取った！`);
    }
    return saveGame(this.state);
  },
};

// ブラウザは、利用者が一度押すまで音を出させない。最初の操作で音を出せるようにする
for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, unlock, { capture: true });
// ボタンを押したときの小さな音（場面の会話枠など、自分で音を鳴らす所は data-sfx="none"）
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b && !b.disabled && !b.closest('[data-sfx="none"]')) sfx('select');
}, { capture: true });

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
