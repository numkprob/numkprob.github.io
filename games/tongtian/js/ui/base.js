// ============================================================
// 拠点（その層の野営地）
// 今日やること（復習・新しい語・未読・修行場の収穫）とメニュー。行囊・図鑑は後の段階。
// ============================================================

import { h, zh, toast, formatTime } from './dom.js';
import { hasChineseVoice } from '../core/audio.js';
import { countMastered } from '../core/srs.js';
import { today, newRemaining, reviewQueue, REVIEW_SESSION } from '../systems/learning.js';
import { ensureThreads, unreadCount, openScenes, currentChapter, pendingGoals } from '../systems/chat.js';
import { backdrop } from './backdrops.js';
import { faceIcon } from './portraits.js';
import { CHARACTERS, joinedCompanions } from '../systems/companions.js';
import { anyOpen, tickIdle, totalStashCoins } from '../systems/training.js';

/** プレイヤーのレベル：習熟したスキル 20 ごとに +1（設計書 4.5・5.9） */
export const playerLevel = (state) => 1 + Math.floor(countMastered(state.srs) / 20);

// 層の名前（設計書 3章）。層を足したらここにも足す
const FLOORS = {
  1: { zh: '甲骨之层', ja: '甲骨の層' },
};

// 拠点のメニュー（設計書 4.1）。ready: true のものだけ押せる
const MENU = [
  { id: 'chat', zh: '传音', ja: 'チャット', ready: true },
  { id: 'explore', zh: '探索', ja: 'マップと戦闘', ready: true },
  { id: 'training', zh: '修行场', ja: '修行場', ready: (s) => anyOpen(s) },
  { id: 'learn', zh: '竹简', ja: '新しい語', ready: true },
  { id: 'review', zh: '复习', ja: '今日の復習', ready: true },
  { id: 'items', zh: '行囊', ja: '装備・持ち物', ready: false },
  { id: 'dex', zh: '图鉴', ja: '図鑑', ready: false },
  { id: 'settings', zh: '设置', ja: '設定', ready: true },
];

export function baseScreen(game, params = {}) {
  const s = game.state;
  if (!s) {
    // セーブがないのに拠点へ来たときはタイトルへ戻す
    queueMicrotask(() => game.go('title'));
    return h('div');
  }
  const floor = FLOORS[s.player.floor] ?? { zh: `第${s.player.floor}层`, ja: '' };
  game.save(); // 拠点に来たら保存しておく

  const now = Date.now();
  const chapter = currentChapter(s, game.data);
  if (chapter) ensureThreads(s, chapter);
  const dueNow = reviewQueue(s, now, { audio: hasChineseVoice() }).length;
  const daily = today(s, now);
  const unread = unreadCount(s, chapter);
  tickIdle(s, game.data, now);
  const stashCoins = totalStashCoins(s);
  const badges = { chat: unread, review: dueNow, learn: newRemaining(s, now) > 0 && daily.newLearned === 0 ? 1 : 0 };

  const savedLabel = h('span', {}, `最終保存 ${formatTime(s.lastSaved)}`);
  const scenes = openScenes(s, chapter);
  const friends = joinedCompanions(s);
  const goals = pendingGoals(s, chapter);

  return h('section', { class: 'screen base' },
    // 上の帯：名前・層・お金
    h('header', { class: 'hud' },
      h('div', { class: 'hud__who' },
        h('span', { class: 'hud__name' }, s.player.name),
        h('span', { class: 'hud__floor' }, `Lv${playerLevel(s)}・第${s.player.floor}層 `, zh(floor.zh)),
      ),
      h('div', { class: 'hud__coins', title: '铜钱（銅銭）' },
        zh('铜钱', 'hud__coin-label'), h('strong', {}, s.inventory.coins.toLocaleString()),
      ),
    ),

    // 野営地の背景（焚き火とテント）。仲間の顔を焚き火のまわりに
    h('div', { class: 'camp' },
      backdrop('camp', 'camp__bg'),
      h('div', { class: 'camp__friends' }, friends.map((id) => faceIcon(id, { face: 'smile', cls: 'camp__friend' }))),
      h('h1', { class: 'camp__title', tabindex: '-1' }, '野営地'),
    ),
    scenes.length > 0 && h('div', { class: 'story card-panel' },
      h('p', {}, '物語の続きがある。'),
      h('button', { class: 'btn btn--primary', onclick: () => game.go('scene', { thread: scenes[0] }) },
        `${CHARACTERS[scenes[0]]?.name ?? ''}と話す`)),
    goals.length > 0 && h('div', { class: 'story card-panel' },
      h('p', {}, h('strong', {}, 'いまの目標　'), goals[0].text),
      h('button', { class: 'btn btn--primary', onclick: () => game.go('explore') }, '探索へ')),
    params.welcome
      ? h('p', { class: 'lead' }, `ようこそ、${s.player.name}。ここは塔の第1層にある野営地。言葉の通じないこの塔で、まずは仲間を探そう。……传音に、誰かからメッセージが届いている。`)
      : h('p', { class: 'lead' }, '焚き火のそばで一息つく。今日は何をしよう？'),

    // 今日やること（設計書 4.1）
    h('div', { class: 'today card-panel' },
      h('h2', { class: 'today__title' }, '今日やること'),
      h('ul', { class: 'today__list' },
        todayItem('復習', dueNow >= REVIEW_SESSION ? `${dueNow}件以上` : `${dueNow}件`, () => game.go('review')),
        todayItem('新しい語', `${daily.newLearned} / ${s.settings.newPerDay}`, () => game.go('learn')),
        todayItem('新しいチャット', `${unread}件`, () => game.go('chat')),
        anyOpen(s)
          ? todayItem('修行場の収穫', stashCoins === null ? '未訪問' : `铜钱 ${stashCoins}`, () => game.go('training'))
          : todayItem('修行場の収穫', '—'),
      ),
      h('p', { class: 'today__note' }, `今日の復習 ${daily.reviewed}問。${anyOpen(s) ? '' : '修行場は、仲間が加わると開きます。'}`),
    ),

    // メニュー
    h('nav', { class: 'menu', 'aria-label': '拠点のメニュー' },
      MENU.map((m) => {
        const ready = typeof m.ready === 'function' ? m.ready(s) : m.ready;
        return h('button', {
        class: 'menu__item',
        disabled: !ready,
        onclick: () => ready && game.go(m.id),
      },
        zh(m.zh, 'menu__zh'),
        h('span', { class: 'menu__ja' }, m.ja),
        !ready && h('span', { class: 'menu__soon' }, typeof m.ready === 'function' ? 'まだ' : '準備中'),
        badges[m.id] > 0 && h('span', { class: 'menu__badge', 'aria-label': `${badges[m.id]}件` }, m.id === 'learn' ? '新' : String(badges[m.id])),
      );
      }),
    ),

    h('footer', { class: 'base__foot' },
      h('button', { class: 'btn btn--ghost btn--small', onclick: () => game.go('title') }, 'タイトルへ'),
      savedLabel,
      h('button', {
        class: 'btn btn--small',
        onclick: () => {
          if (game.save()) {
            savedLabel.textContent = `最終保存 ${formatTime(s.lastSaved)}`;
            toast('保存しました');
          } else {
            toast('保存できませんでした');
          }
        },
      }, '保存'),
    ),
  );
}

function todayItem(label, value, onClick) {
  const inner = [h('span', {}, label), h('strong', {}, value)];
  return h('li', {}, onClick ? h('button', { class: 'today__btn', onclick: onClick }, ...inner) : h('div', { class: 'today__btn' }, ...inner));
}
