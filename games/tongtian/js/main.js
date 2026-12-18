import { playerLevel } from './systems/level.js';
import { showLevelUp, showJoining, showAffinityGain } from './ui/level.js';
import { inventoryCounts, gains } from './systems/rewards.js';
import { showRewards } from './ui/rewards.js';
import { joinedCompanions } from './systems/companions.js';
const party = new WeakMap();
const levels = new WeakMap();
const inventories = new WeakMap();
// ============================================================
// ゲームの入口：画面の切り替えと自動セーブ
// 画面の流れ（設計書 4.1）：タイトル → 拠点 → 各機能
// ============================================================

import { loadGame, saveGame } from './core/state.js';
import { preparePlaytest } from './core/playtest.js';
import { playtestScreen } from './ui/playtest.js';
import { observeAccount } from '../../../account.js';
import { supportsSync, mountSync } from './core/cloud-sync.js';
import { titleScreen } from './ui/title.js';
import { newGameScreen } from './ui/newgame.js';
import { baseScreen } from './ui/base.js';
import { settingsScreen } from './ui/settings.js';
import { learnScreen } from './ui/learn.js';
import { reviewScreen } from './ui/review.js';
import { archiveScreen } from './ui/archive.js';
import { cihaiScreen } from './ui/cihai.js';
import { canOpenCihai } from './systems/cihai.js';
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
import { h, toast } from './ui/dom.js';
import { reviewLink } from './systems/cihaiLink.js';

const SCREENS = {
  title: titleScreen,
  playtest: playtestScreen,
  newgame: newGameScreen,
  base: baseScreen,
  settings: settingsScreen,
  learn: learnScreen,
  review(game, params) {
    const screen = reviewScreen(game, params);
    const link = !params.unitId && !params.quick && reviewLink(game.state, Date.now());
    if (!link) return screen;
    return h('div', { class: 'screen' },
      h('button', { class: 'btn', onclick: () => game.go('cihai', link.params) },
        '词海　' + link.label + '　›'), screen);
  },
  archive: archiveScreen,
  cihai: cihaiScreen,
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
  cihai: 'camp',
  title: 'scene', newgame: 'scene', scene: 'scene',
  base: 'camp', archive: 'camp', chat: 'camp', learn: 'camp', review: 'camp', training: 'camp', farm: 'camp', forge: 'camp', craft: 'camp', market: 'camp', items: 'camp', dex: 'camp',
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

  startPlaytest(target) {
    if (!this.playtestAccount || this.current !== 'playtest') return;
    const { state, screen, params } = preparePlaytest(this.data, target, this.state?.settings);
    this.enterPlaytest(state, screen, params);
  },

  resumePlaytest() {
    if (!this.playtestAccount || this.current !== 'playtest' || !this.playtestSave?.state) return;
    this.enterPlaytest(this.playtestSave.state, 'base');
  },

  enterPlaytest(state, screen, params) {
    this.playtestKey = this.playtestAccount;
    this.state = state;
    this.pauseAutosave = false;
    this.go(screen, params);
    this.save();
  },

  /** 画面を切り替える */
  go(name, params = {}) {
    if (name === 'playtest' && !this.playtestAccount) name = 'title';
    if (name === 'title' && this.playtestKey) {
      this.playtestKey = null;
      loadTitleSave();
    }
    if (name === 'playtest') this.playtestSave = loadGame(this.playtestAccount);
    if (name === 'cihai' && !canOpenCihai(this.state)) name = this.state ? 'base' : 'title';
    const render = SCREENS[name];
    if (!render) throw new Error(`画面 ${name} はありません`);
    this.previous = this.current;
    this.current = name;
    if (name === 'title') {
      this.startedFromTitle = false;
      this.cloudSync?.title();
    }
    if (this.state) {
      if (!levels.has(this.state)) {
        levels.set(this.state, playerLevel(this.state));
        party.set(this.state, joinedCompanions(this.state));
        inventories.set(this.state, inventoryCounts(this.state.inventory));
      }
      useSettings(this.state.settings); // 読み上げの声と速さ
      setPlayerName(this.state.player.name); // 台本の {me}
      setVolumes(this.state.settings.sound);
    }
    stopSpeaking();
    if (BGM_OF[name]) playBgm(BGM_OF[name]);
    const app = document.getElementById('app');
    app.replaceChildren(render(this, params));
    if (this.playtestKey) {
      app.prepend(h('div', { class: 'screen__top' },
        h('span', {}, '検証プレイ'),
        h('button', { class: 'btn btn--ghost btn--small', onclick: () => {
          this.save();
          this.go('title');
          if (this.playtestAccount) this.go('playtest');
        } }, '開始地点の選択へ')));
    }
    app.dataset.screen = name;
    window.scrollTo(0, 0);
    // 画面の見出しに読み上げソフトのフォーカスを移す
    app.querySelector('h1, h2')?.focus?.({ preventScroll: true });
  },

  /** 今の状態を保存する（行動のたびに呼ぶ）。成功したら true */
  save({ retry = false, affinity } = {}) {
    if (this.current === 'playtest') return false;
    if (!this.state || this.externalSave || (this.pauseAutosave && !retry)) return false;
    const got = this.data ? checkAchievements(this.state, this.data) : [];
    if (!saveGame(this.state, this.playtestKey ?? undefined)) {
      this.pauseAutosave = true;
      toast('未保存です。空き容量を確認してから保存し直してください。');
      return false;
    }
    this.pauseAutosave = false;
    if (!this.playtestKey) this.cloudSync?.saved();
    const level = playerLevel(this.state);
    const previousLevel = levels.get(this.state);
    const leveledUp = level > previousLevel;
    levels.set(this.state, level);
    const counts = inventoryCounts(this.state.inventory);
    const rewards = gains(inventories.get(this.state), counts);
    inventories.set(this.state, counts);
    // 店番は1問ずつ中断せず、終了時に合計を出す。
    const dialog = this.current !== 'market' && showRewards(this.data, rewards, this.state.inventory.equipped);
    // 入手画面の裏で昇級や実績のお知らせが消えないようにする。
    const members = joinedCompanions(this.state);
    const newcomers = members.filter(id => !party.get(this.state)?.includes(id));
    party.set(this.state, members);
    const announce = () => {
      if (leveledUp) showLevelUp(level, previousLevel);
      if (affinity?.result) showAffinityGain(affinity);
      for (const id of newcomers) {
        sfx('win');
        showJoining(id, this.state.settings);
      }
      if (got.length === 1) toast('🏅 実績「' + got[0].name + '」を取った！');
      if (got.length > 1) toast('🏅 実績を ' + got.length + ' 個取った！（図鑑の「実績」で見られる）');
    };
    if (dialog) dialog.addEventListener('close', announce, { once: true });
    else announce();
    return true;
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
function loadTitleSave() {
  const {state,error,original}=loadGame();
  game.originalSave=original;
  game.state=state;
  game.loadError=error;
  game.pauseAutosave=Boolean(error);
}
loadTitleSave();
if (supportsSync(location)) {
  game.cloudSync=mountSync({
    canRestore:()=>game.current==='title' && !game.startedFromTitle && !game.loadError && !game.externalSave,
    reload:()=>{
      loadTitleSave();
      game.go('title');
    },
    onExternalSave:()=>{
      if (game.current==='title' && !game.startedFromTitle) {
        loadTitleSave();
        game.go('title');
      } else if (!game.externalSave) {
        game.externalSave=true;
        game.cloudSync.external();
        toast('別のタブでセーブが更新されたため保存を停止しました。');
      }
    }
  });
}
game.go('title');

if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
  observeAccount(async (user, app, active) => {
    game.playtestAccount = null;
    if (game.playtestKey || game.current === 'playtest' || game.current === 'title') game.go('title');
    if (!user?.emailVerified) return;
    try {
      const sdk = await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore-lite.js');
      if (!active()) return;
      const record = (await sdk.getDoc(sdk.doc(sdk.getFirestore(app), 'members', user.uid))).data();
      if (!active() || record?.number !== 99999) return;
      game.playtestAccount = 'tongtian.playtest.' + user.uid;
      if (game.current === 'title' && !game.leavingTitle && !game.startedFromTitle) game.go('title');
    } catch {
      // 通信に失敗した場合も通常プレイは続けられる。
    }
  }).catch(() => {});
}

// 開発中に、ブラウザの開発者ツールから中身を確かめられるように
window.tongtian = game;
