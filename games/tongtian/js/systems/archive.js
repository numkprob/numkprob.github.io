import { skillsOf } from '../core/data.js';
import { isLessonLearned, orderReview, withoutAudioSkills } from './learning.js';

// 台本を進めず、保存済みの発言・選択だけを章順に拾う。
export function memories(s, data) {
  const stories = [];
  for (const id of data.chapterOrder) {
    const chapter = data.chapters[id];
    const threads = id === s.chat.chapter ? s.chat.threads : s.chat.past?.[id];
    if (!chapter || !threads) continue;
    for (const [tid, thread] of Object.entries(threads)) {
      const script = chapter.threads[tid];
      if (!script) continue;
      const log = thread.log.filter(e => script.nodes[e.n]);
      if (log.length) stories.push({ chapter, tid, log });
    }
  }
  const events = [];
  for (const area of data.areas.values()) {
    for (const event of area.objects) {
      if (event.type === 'event' && s.explore?.seen?.[event.id]) events.push({ area, event });
    }
  }
  return { stories, events };
}

// 単元練習は1項目1問。復習予定・正誤履歴・報酬には触れない。
export function unitQueue(s, data, id, audio, rand = Math.random) {
  const unit = data.lessonById.get(id);
  if (!unit || !isLessonLearned(s, id)) return [];
  const records = audio ? s.srs : withoutAudioSkills(s.srs);
  const queue = [];
  for (const itemId of new Set(unit.items)) {
    const item = data.items.get(itemId);
    if (!item) continue;
    const available = skillsOf(item).filter(k => records[itemId]?.[k]);
    const weak = available.filter(k => records[itemId][k].hist?.at(-1) === 0);
    const choices = weak.length ? weak : available;
    if (choices.length) queue.push({ itemId, skill: choices[Math.floor(rand() * choices.length)] });
  }
  return orderReview(queue, rand);
}
