import { FLOOR_GOALS } from '../systems/floorGuide.js';
import { seaRoute } from '../systems/seaRoute.js';
import { islands } from '../systems/cihai.js';
import { archipelagoArt } from './islandArt.js';
import { enterPlace, newPlaceBadge, pendingInvites } from './invitations.js';
import { isMarketOpen } from '../systems/market.js';
import { showFloorGuide } from './floorGuide.js';
import { noticeDot, noticePreview, NOTICE_TEXT } from './chat.js';
import { itemIcon } from './itemArt.js';
import { playerIcon } from './avatar.js';
// ============================================================
// 拠点（その層の野営地）
// デイリータスクと野営地のメニュー。
// ============================================================

import { h, zh, toast, formatTime } from './dom.js';
import { hasChineseVoice } from '../core/audio.js';
import { levelProgress } from '../systems/level.js';
import { levelRing } from './level.js';
import { canReview } from '../systems/learning.js';
import { dayKey } from '../core/srs.js';
import { dailyTaskStatus, DECORATION_COST } from '../systems/dailyTasks.js';
import { ensureThreads, chatNotices, explorationGuide, nodeOf, missingLessons, currentChapter, pendingGoals } from '../systems/chat.js';
import { backdrop } from './backdrops.js';
import { faceIcon } from './portraits.js';
import { CHARACTERS, joinedCompanions } from '../systems/companions.js';
import { anyOpen, isOpen, tickIdle } from '../systems/training.js';
import { availableCrops } from '../systems/toneFarm.js';

// 開放条件がある施設だけ ready を持つ。
const MENU = [
  { id: 'chat', zh: '传音', ja: 'チャット', art: 'letter' },
  { id: 'explore', zh: '探索', ja: 'マップと戦闘', art: 'compass' },
  { id: 'training', zh: '修行场', ja: '修行場', art: 'trainingTarget', ready: s => anyOpen(s) || isMarketOpen(s) },
  { id: 'review', zh: '复习', ja: '復習', art: 'zhuzhi' },
  { id: 'craft', zh: '作业台', ja: '装備を作る', art: 'hammer', ready: anyOpen },
  { id: 'items', zh: '行囊', ja: '装備・持ち物', art: 'satchel' },
  { id: 'dex', zh: '图鉴', ja: '図鑑', art: 'fieldBook' },
  { id: 'settings', zh: '设置', ja: '設定', art: 'settingsWheel' },
];

// 探索の通知と同じ順で、今の章から直接進める行き先をひとつ選ぶ。
export function campAction(s, data, chapter) {
  const sea = seaRoute(s);
  const voyage = sea && { screen: 'cihai', title: sea.title, note: sea.note, params: sea.params };
  if (voyage && chapter?.id === 'epilogue') return voyage;
  const guide = explorationGuide(s, chapter);
  if (guide) {
    const { id, kind, scene } = guide;
    const name = CHARACTERS[id]?.name ?? chapter.threads[id].name;
    const screen = scene ? 'scene' : 'chat';
    const params = { thread: id };
    if (kind === 'lesson') {
      const node = nodeOf(chapter, id, s.chat.threads[id].at);
      const [lessonId] = missingLessons(s, node);
      const lesson = data.lessonById.get(lessonId);
      if (lesson) return {
        screen: 'learn', params: { lessonId, returnTo: screen, returnParams: params },
        title: '「' + lesson.title + '」を学ぶ', note: name + 'との会話に必要な竹简', id,
      };
    }
    const title = scene ? name + 'と話す' : kind === 'reply' ? name + 'に返信する'
      : kind === 'new' ? name + 'の伝音を読む' : name + 'との会話を続ける';
    return { screen, params, title, id, kind };
  }
  const [goal] = pendingGoals(s, chapter);
  if (goal) {
    const node = nodeOf(chapter, goal.thread, s.chat.threads[goal.thread].at);
    if (node.needFlags?.includes('a4DoorOpen') && !s.inventory.equipment.includes('qingtongbi')) {
      return { screen: 'craft', params: { door: true }, title: '青铜笔の作り方を見る', note: node.ja, hint: goal.text };
    }
    return { screen: 'explore', title: '探索へ', note: node.ja, hint: goal.text };
  }
  return voyage ?? { screen: 'explore', title: '塔を探索する' };
}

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
  const sea = seaRoute(s);

  const savedLabel = h('span', {}, game.pauseAutosave ? '未保存・保存を再試行してください' : `最終保存 ${formatTime(s.lastSaved)}`);
  const action = campAction(s, game.data, chapter);
  const otherNotices = notices.filter(n => n.id !== action.id);
  const friends = joinedCompanions(s);
  const progress = levelProgress(s);
  const trainingNew = pendingInvites(s).length > 0;
  const farmOpen = isOpen(s, 'toneFarm');
  const farm = s.minigames.toneFarm;
  const farmReady = farmOpen && (farm?.plots?.some(p => p.crop) ||
    ((!farm?.openedAt || s.inventory.materials.yinZhong > 0) && availableCrops(s, game.data).length > 0));
  const reviewReady = canReview(s, game.data.items, hasChineseVoice()) ||
    (sea && Object.keys(s.cihai.records).length > 0);
  const reviewDot = taskDot();
  const farmDot = taskDot();
  const lantern = h('span', { class: 'camp__lantern', role: 'img', 'aria-label': '竹葉の灯籠' },
    h('span', { class: 'camp__lantern-body', 'aria-hidden': 'true' }));
  const tasks = h('section', { class: 'today card-panel', id: 'camp-tasks', 'aria-label': '今日の達成状況', hidden: true });
  const dailyProgress = h('small', { class: 'camp-feature__status' });
  const dailyCard = h('button', {
    type: 'button', class: 'camp-feature camp-feature--daily', 'aria-expanded': 'false', 'aria-controls': tasks.id,
    onclick: () => {
      tasks.hidden = !tasks.hidden;
      dailyCard.setAttribute('aria-expanded', String(!tasks.hidden));
    },
  }, itemIcon('taskLedger'), h('strong', {}, 'デイリータスク'), dailyProgress);
  const seaCard = h('button', {
    type: 'button', class: 'camp-feature camp-feature--sea', disabled: !sea, onclick: () => game.go('cihai'),
  }, archipelagoArt(islands), zh('词海', 'camp-feature__title'),
    h('small', { class: 'camp-feature__status' }, sea?.progress ?? '第1層ボス撃破で解放'));

  const root = h('section', { class: 'screen base' },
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
      lantern,
    ),
    h('section', { class: 'camp-next', 'aria-label': '次の目標' },
      h('div', { class: 'camp-next__head' },
        action.id && faceIcon(action.id, { cls: 'avatar--small' }),
        h('div', {},
          h('small', {}, action.screen === 'cihai' ? '第1層 ✓ → 词海 ' + sea.bronze + '/8島 → 第2層' : chapter?.title ?? '次の目標'),
          action.note && h('p', {}, action.note),
          action.kind === 'new' && h('p', {}, noticePreview(s, chapter, action.id, action.kind)))),
      action.hint && action.hint !== action.note && h('details', {},
        h('summary', {}, '場所と進め方'), h('p', {}, action.hint)),
      h('button', { class: 'btn btn--primary', onclick: () => game.go(action.screen, action.params ?? {}) }, action.title + ' ›')),
    h('nav', { class: 'menu', 'aria-label': '拠点のメニュー' },
      MENU.map(m => {
        const ready = m.ready ? m.ready(s) : true;
        return h('button', {
          type: 'button', class: 'menu__item', disabled: !ready, onclick: () => game.go(m.id),
        },
        itemIcon(m.art), zh(m.zh, 'menu__zh'),
        h('span', { class: 'menu__ja' }, ' ' + m.ja + (ready ? '' : '・未解放')),
        m.id === 'chat' && first && noticeDot(first.kind),
        m.id === 'review' && reviewDot,
        m.id === 'training' && farmDot,
        m.id === 'training' && trainingNew && newPlaceBadge());
      })),
    h('div', { class: 'camp-features' }, dailyCard, seaCard, tasks),
    params.welcome && chapter?.number === 0 && h('p', { class: 'lead' }, 'ようこそ、' + s.player.name + '。ここは塔の第1層にある野営地。まずは仲間を探そう。'),
    otherNotices.length > 0 && h('div', { class: 'camp-inbox' }, otherNotices.map(({ id, kind }) =>
      h('button', { class: 'camp-message', onclick: () => openChat(id) },
        h('span', { class: 'camp-message__face' }, faceIcon(id, { fallback: CHARACTERS[id] }), noticeDot(kind)),
        zh(CHARACTERS[id]?.name ?? chapter.threads[id].name, 'camp-message__name'),
        h('span', { class: 'camp-message__status' }, noticePreview(s, chapter, id, kind)),
        h('span', { 'aria-hidden': 'true' }, '›')))),

    h('footer', { class: 'base__foot' },
      h('button', { class: 'btn btn--ghost btn--small', onclick: () => game.go('title') }, 'タイトルへ'),
      savedLabel,
      h('button', {
        class: 'btn btn--small',
        onclick: () => {
          if (game.save({ retry: true })) {
            savedLabel.textContent = `最終保存 ${formatTime(s.lastSaved)}`;
            renderTasks(Date.now());
            toast('保存しました');
          } else {
            toast('保存できませんでした');
          }
        },
      }, '保存'),
    ),
  );

  function renderTasks(at) {
    const d = dailyTaskStatus(s, at);
    reviewDot.hidden = !reviewReady || d.review;
    farmDot.hidden = !farmReady || d.harvest;
    lantern.hidden = !d.decorated;
    dailyProgress.textContent = `今日 ${Number(d.review) + Number(d.harvest)} / 2達成`;
    tasks.replaceChildren(
      h('ul', { class: 'today__list' },
        todayItem('復習', `${d.answered} / ${d.target}問`, d.review, () => game.go('review')),
        todayItem('畑の収穫', farmOpen ? (d.harvest ? '1 / 1回' : '0 / 1回') : '未解放', d.harvest,
          farmOpen ? () => enterPlace(game, 'toneFarm') : null)),
      h('p', { class: 'today__note', role: 'status' },
        `印 累計 ${d.marks}個 · ${d.decorated ? '竹葉の灯籠を飾りました' : `累計${DECORATION_COST}個で竹葉の灯籠が解放`}`),
    );
  }
  renderTasks(now);
  refreshTasksAtMidnight(root, now, () => {
    game.save();
    renderTasks(Date.now());
  });
  return root;
}

function todayItem(label, value, done, onClick) {
  const inner = [h('span', {}, label),
    h('strong', { class: done ? 'today__done' : '' }, done && h('span', { 'aria-label': '達成済み' }, '✓ '), value)];
  return h('li', {}, onClick ? h('button', { class: 'today__btn', onclick: onClick }, ...inner) : h('div', { class: 'today__btn' }, ...inner));
}

const taskDot = () => h('span', { class: 'chat-dot task-dot', 'aria-label': '今日のタスクが未達成' });

let dailyRefreshTimer;
function refreshTasksAtMidnight(root, now, refresh) {
  clearTimeout(dailyRefreshTimer);
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  dailyRefreshTimer = setTimeout(() => {
    if (!root.isConnected) return;
    const at = Date.now();
    if (dayKey(at) !== dayKey(now)) refresh();
    refreshTasksAtMidnight(root, at, refresh);
  }, midnight.getTime() - now);
  dailyRefreshTimer.unref?.();
}
