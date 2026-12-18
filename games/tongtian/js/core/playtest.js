import { createNewSave } from './state.js';
import { ensureThreads, isScene } from '../systems/chat.js';
import { blocker, DIRS, ensureExplore } from '../systems/explore.js';
import { finishLesson, answerPractice } from '../systems/learning.js';
import { addAffinity, joinedCompanions } from '../systems/companions.js';

const firstChapter = [1, 3, 4, 5, 8];
const chaptersByArea = [0, 0, 0, 1, 2, 3, 3, 3, 4, 4];

export function playtestTargets(data) {
  const areas = [...data.areas.values()];
  const chapters = [];
  const maps = [];
  const events = [];
  const battles = [];
  data.chapterOrder.forEach((id, index) => {
    const chapter = data.chapters[id];
    const area = areas[chaptersByArea[index]];
    const thread = (chapter.open ?? Object.keys(chapter.threads))[0];
    chapters.push({ label: chapter.title, index, area, thread });
    for (const [tid, entry] of Object.entries(chapter.threads)) {
      events.push({ label: chapter.title + ' ／ ' + (entry.name ?? tid), index, area, thread: tid });
    }
  });
  areas.forEach((area, areaIndex) => {
    const index = firstChapter[areaIndex];
    maps.push({ label: area.name, index, area });
    for (const object of area.objects) {
      if (object.type === 'event') {
        events.push({ label: area.name + ' ／ ' + object.name,
          index: object.needFlag === 'chapter6Done' ? 7 : index, area, object });
      }
      if (object.type === 'battle') {
        const enemy = data.enemies.get(object.enemy);
        battles.push({ label: area.name + ' ／ ' + enemy.ja + '（' + object.id + '）',
          index: object.needFlag === 'xiaoyangVoice' ? 7 : index, area, object });
      }
    }
  });
  return { chapters, maps, events, battles };
}

export function preparePlaytest(data, { index, area, thread, object }, settings, now = Date.now()) {
  const state = createNewSave();
  state.player.name = '検証';
  if (settings) state.settings = structuredClone(settings);
  state.story.chapter = index;
  const flags = state.story.flags;
  const learned = new Set();
  for (const id of data.chapterOrder.slice(0, index)) {
    flags[id + 'Done'] = true;
    for (const script of Object.values(data.chapters[id].threads)) {
      for (const node of Object.values(script.nodes)) {
        if (node.flag) flags[node.flag] = true;
        for (const lesson of node.requires ?? []) learned.add(lesson);
        state.inventory.coins += node.reward?.coins ?? 0;
      }
    }
  }
  if (object?.needFlag) flags[object.needFlag] = true;
  for (const id of learned) {
    const lesson = data.lessonById.get(id);
    if (lesson) finishLesson(state, lesson, data.items, [], now);
  }
  // 先行する章で学んだ項目から、進行度に応じた数の初正解を用意する。
  for (const [item, skills] of Object.entries(state.srs).slice(0, index * 10)) {
    const skill = Object.keys(skills)[0];
    answerPractice(state, item, skill, true, 3000, now);
  }
  for (const id of joinedCompanions(state)) addAffinity(state, id, index >= 8 ? 25 : index * 3);
  if (index >= 8) {
    state.minigames.toneFarm.trials = { fourTones: true, pairs: true };
    state.minigames.glyphForge.trials = { parts: true };
  }
  if (index > 8) {
    const boss = area.objects.find(entry => entry.flag === 'taotieDefeated');
    if (boss) {
      flags.taotieDefeated = true;
      state.explore.cleared[boss.id] = true;
    }
  }
  state.learning.daily.newLearned = 0;
  state.inventory.items.tea += Math.floor(index / 2);
  for (const id of [index >= 4 ? 'qingtongbi' : index >= 1 ? 'zhubi' : null,
    index >= 3 ? 'shiyan' : null, index >= 5 ? 'songyanmo' : null, index >= 7 ? 'xuanzhi' : null]) {
    const item = data.equipment.get(id);
    if (item) {
      state.inventory.equipment.push(id);
      state.inventory.equipped[item.slot] = id;
    }
  }

  // 過去の区域を通過した状態を作り、現在の区域の敵・宝箱は残す。
  for (const previous of data.areas.values()) {
    if (previous === area) break;
    for (const entry of previous.objects) {
      if (entry.flag) flags[entry.flag] = true;
      if (entry.type === 'battle') state.explore.cleared[entry.id] = true;
      if (entry.type === 'seal') state.explore.opened[entry.id] = true;
      if (entry.type === 'event') state.explore.seen[entry.id] = true;
    }
  }
  const ex = ensureExplore(state, area);
  if (object?.type === 'battle') {
    const approach = Object.values(DIRS).map(({ dx, dy }) => ({ x: object.x + dx, y: object.y + dy }))
      .find(({ x, y }) => !blocker(state, area, x, y));
    if (approach) ex.pos = approach;
    ensureExplore(state, area);
    return { state, screen: 'battle', params: { roomId: object.id } };
  }
  if (object?.type === 'event') {
    ex.pos = { x: object.x, y: object.y };
    ensureExplore(state, area);
    return { state, screen: 'explore', params: { playtestEvent: object.id } };
  }
  if (thread) {
    const chapter = data.chapters[data.chapterOrder[index]];
    ensureThreads(state, chapter);
    state.chat.threads[thread] ??= { log: [], at: chapter.threads[thread].start,
      awaiting: null, unread: true, done: false };
    return { state, screen: isScene(chapter, thread) ? 'scene' : 'chat', params: { thread } };
  }
  return { state, screen: 'explore', params: {} };
}