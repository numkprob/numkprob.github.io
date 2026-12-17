import { FLOOR_GOALS } from '../systems/floorGuide.js';
import { canOpenCihai, hasSeaPass } from '../systems/cihai.js';
import { showFloorGuide } from './floorGuide.js';
import { noticeDot, noticePreview, NOTICE_TEXT } from './chat.js';
import { itemIcon } from './itemArt.js';
import { playerIcon } from './avatar.js';
// ============================================================
// 拠点（その層の野営地）
// 今日やること（復習・新しい語・未読・修行場の収穫）とメニュー。
// ============================================================

import { h, zh, toast, formatTime } from './dom.js';
import { hasChineseVoice } from '../core/audio.js';
import { levelProgress } from '../systems/level.js';
import { levelRing } from './level.js';
import { readingIds } from '../systems/quick.js';
import { today, newRemaining, reviewQueue, REVIEW_SESSION } from '../systems/learning.js';
import { ensureThreads, chatNotices, openScenes, currentChapter, pendingGoals } from '../systems/chat.js';
import { backdrop } from './backdrops.js';
import { faceIcon } from './portraits.js';
import { CHARACTERS, joinedCompanions } from '../systems/companions.js';
import { PLACES, PLACE_IDS, isOpen, anyOpen, tickIdle, totalStashCoins } from '../systems/training.js';

// 拠点のメニュー（設計書 4.1）。ready: true のものだけ押せる
const MENU = [
  { id: 'chat', zh: '传音', ja: 'チャット', ready: true },
  { id: 'explore', zh: '探索', ja: 'マップと戦闘', ready: true },
  { id: 'training', zh: '修行场', ja: '修行場', ready: (s) => anyOpen(s) },
  { id: 'learn', zh: '竹简', ja: '新しい語', ready: true },
  { id: 'review', zh: '复习', ja: '今日の復習', ready: true },
  { id: 'items', zh: '行囊', ja: '装備・持ち物', ready: true },
  { id: 'dex', zh: '图鉴', ja: '図鑑', ready: true },
  { id: 'settings', zh: '设置', ja: '設定', ready: true },
];

export function baseScreen(game, params = {}) {
  const s = game.state;
  if (!s) {
    // セーブがないのに拠点へ来たときはタイトルへ戻す
    queueMicrotask(() => game.go('title'));
    return h('div');
  }
  const floor = FLOOR_GOALS[s.player.floor - 1];
  game.save(); // 拠点に来たら保存しておく

  const now = Date.now();
  const chapter = currentChapter(s, game.data);
  if (chapter) ensureThreads(s, chapter);
  const dueNow = reviewQueue(s, now, { audio: hasChineseVoice() }).length;
  const daily = today(s, now);
  const notices = chatNotices(s, chapter);
  const first = notices[0];
  const openChat = id => game.go('chat', { thread: id });
  const campFriend = id => {
    const face = faceIcon(id, { face: 'smile', cls: 'camp__friend' });
    const notice = notices.find(n => n.id === id);
    if (!notice) return face;
    const label = CHARACTERS[id].name + '・' + NOTICE_TEXT[notice.kind];
    return h('button', { class: 'camp-contact', title: label, 'aria-label': label, onclick: () => openChat(id) },
      face, noticeDot(notice.kind));
  };
  tickIdle(s, game.data, now);
  const invitation = PLACE_IDS.find(id => isOpen(s, id) && !s.minigames[id]?.openedAt);
  const stashCoins = totalStashCoins(s);
  const badges = { review: dueNow, learn: newRemaining(s, now) > 0 && daily.newLearned === 0 ? 1 : 0 };

  const savedLabel = h('span', {}, game.pauseAutosave ? '未保存・保存を再試行してください' : `最終保存 ${formatTime(s.lastSaved)}`);
  const scenes = openScenes(s, chapter);
  const friends = joinedCompanions(s);
  const progress = levelProgress(s);
  const goals = pendingGoals(s, chapter);
  const quickCount = Math.min(3, readingIds(s, game.data.items).length);
  const primary = { class: 'btn btn--primary', style: 'width:100%;min-height:48px' };

  return h('section', { class: 'screen base' },
    h('header', { class: 'camp' },
      backdrop('camp', 'camp__bg'),
      h('div', { class: 'hud' },
        levelRing(progress),
        h('button', {
          type: 'button', class: 'hud__avatar', 'aria-label': '設定でアイコンを変更',
          onclick: () => game.go('settings'),
        }, playerIcon(s.player.avatar)),
        h('button', { class: 'hud__who', title: '各層の学習目標とHSK', 'aria-haspopup': 'dialog', onclick: () => showFloorGuide(game) },
          h('span', { class: 'hud__name', title: s.player.name }, s.player.name),
          h('span', { class: 'hud__floor' }, '第' + s.player.floor + '層 ', zh(floor?.name ?? ''), ' ›'),
        ),
        h('div', { class: 'hud__coins', title: '铜钱（銅銭）' },
          h('span', { class: 'hud__coin-label' }, itemIcon('coins'), zh('铜钱')), h('strong', {}, s.inventory.coins.toLocaleString()),
        ),
      ),
      h('div', { class: 'camp__friends' }, friends.map(campFriend)),
      h('h1', { class: 'camp__title', tabindex: '-1' }, '野営地'),
    ),
    canOpenCihai(s) && !hasSeaPass(s) && h('div', { class: 'story card-panel' },
      h('p', {}, '饕餮の先へ。词海の一つの島で5語の意味と読みに正解し、第2層の通行証を手に入れよう。'),
      h('button', { ...primary, onclick: () => game.go('cihai') }, '词海へ出航する')),
    scenes.length > 0 && h('div', { class: 'story card-panel' },
      h('p', {}, '物語の続きがある。'),
      h('button', { ...primary, onclick: () => game.go('scene', { thread: scenes[0] }) },
        `${CHARACTERS[scenes[0]]?.name ?? ''}と話す`)),
    goals.length > 0 && h('div', { class: 'story card-panel' },
      h('p', {}, h('strong', {}, 'いまの目標　'), goals[0].text),
      h('button', { ...(scenes.length ? { class: 'btn btn--ghost' } : primary), onclick: () => game.go('explore') }, '探索へ')),
    !scenes.length && !goals.length && h('button', {
      ...primary, onclick: () => first ? openChat(first.id) : game.go(dueNow ? 'review' : 'explore')
    }, first ? '届いた伝音を読む →' : dueNow ? '今日の復習を始める →' : '塔を探索する →'),
    invitation && h('button', { class: 'btn', onclick: () => game.go('training') },
      faceIcon(PLACES[invitation].owner, { cls: 'avatar--small', face: 'smile' }),
      CHARACTERS[PLACES[invitation].owner].name + 'と' + PLACES[invitation].ja + 'を始めよう ›'),
    params.welcome && chapter?.number === 0 && h('p', { class: 'lead' }, 'ようこそ、' + s.player.name + '。ここは塔の第1層にある野営地。まずは仲間を探そう。'),
    first ? h('div', { class: 'camp-inbox' }, notices.map(({ id, kind }) =>
      h('button', { class: 'camp-message', onclick: () => openChat(id) },
        h('span', { class: 'camp-message__face' }, faceIcon(id, { fallback: CHARACTERS[id] }), noticeDot(kind)),
        zh(CHARACTERS[id]?.name ?? chapter.threads[id].name, 'camp-message__name'),
        h('span', { class: 'camp-message__status' }, noticePreview(s, chapter, id, kind)),
        h('span', { 'aria-hidden': 'true' }, '›'))))
      : h('p', { class: 'lead' }, '焚き火のそばで一息つく。今日は何をしよう？'),

    // 今日やること（設計書 4.1）
    h('div', { class: 'today card-panel' },
      h('h2', { class: 'today__title' }, '今日やること'),
      quickCount > 0 && h('button', { class: 'btn btn--ghost btn--small', onclick: () => game.go('review', { quick: true }) },
        'ピンイン ' + quickCount + '問だけ · 自主練習'),
      h('ul', { class: 'today__list' },
        todayItem('復習', dueNow >= REVIEW_SESSION ? `${dueNow}件以上` : `${dueNow}件`, () => game.go('review')),
        todayItem('新しい語', `${daily.newLearned} / ${s.settings.newPerDay}`, () => game.go('learn')),
        todayItem('チャット', first ? noticeDot(first.kind) : '—', () => game.go('chat')),
        anyOpen(s)
          ? todayItem('修行場の収穫', stashCoins === null ? '未訪問' : `铜钱 ${stashCoins}`, () => game.go('training'))
          : todayItem('修行場の収穫', '—'),
      ),
      h('p', { class: 'today__note' }, `今日の復習 ${daily.reviewed}問。${anyOpen(s) ? '' : '修行場は、仲間が加わると開きます。'}`),
    ),

    // メニュー
    h('nav', { class: 'menu', 'aria-label': '拠点のメニュー' },
      MENU.map(entry => {
        const m = entry.id === 'review' && anyOpen(s)
          ? { id: 'craft', zh: '作业台', ja: '装備を作る', ready: true } : entry;
        const ready = typeof m.ready === 'function' ? m.ready(s) : m.ready;
        return h('button', {
        class: 'menu__item',
        disabled: !ready,
        onclick: () => ready && game.go(m.id),
      },
        zh(m.zh, 'menu__zh'),
        h('span', { class: 'menu__ja' }, m.ja),
        !ready && h('span', { class: 'menu__soon' }, typeof m.ready === 'function' ? 'まだ' : '準備中'),
        m.id === 'chat' && first && noticeDot(first.kind),
        badges[m.id] > 0 && h('span', { class: 'menu__badge', 'aria-label': `${badges[m.id]}件` }, m.id === 'learn' ? '新' : String(badges[m.id])),
      );
      }),
    ),

    h('div', { class: 'base-extras' },
      h('button', { class: 'btn archive-link', onclick: () => game.go('archive') },
        zh('回忆录'), '　回想・単元復習　›'),
      canOpenCihai(s) && h('button', { class: 'btn', onclick: () => game.go('cihai') },
        zh('词海'), hasSeaPass(s) ? '　第2層の通行証 ✓　›' : '　新しい単語を学ぶ　›')),

    h('footer', { class: 'base__foot' },
      h('button', { class: 'btn btn--ghost btn--small', onclick: () => game.go('title') }, 'タイトルへ'),
      savedLabel,
      h('button', {
        class: 'btn btn--small',
        onclick: () => {
          if (game.save({ retry: true })) {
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
