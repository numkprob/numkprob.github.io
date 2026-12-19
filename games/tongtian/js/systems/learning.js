import { creditSkill } from './level.js';
// ============================================================
// 学習の記録：竹简で学ぶ・復習で答える・その日の数
// 画面を持たない部品（セーブデータ state を書き換える）
// ============================================================

import { newRecord, review, practice, dayKey, isDue, isWeak, SKILLS } from '../core/srs.js';
import { shuffle } from '../core/pinyin.js';
import { selectReview } from '../core/reviewQueue.js';
import { addStat } from './achievements.js';
import { skillsOf } from '../core/data.js';

export const REVIEW_SESSION = 20;    // 1回の復习で出す数
export const AUDIO_SKILLS = new Set(['listening', 'tone', 'hear']);

/** その日の数（日付が変わっていたら 0 に戻す） */
export function today(state, now) {
  const d = state.learning.daily;
  const key = dayKey(now);
  if (d.day !== key) {
    d.day = key;
    d.newLearned = 0;
    d.reviewed = 0;
    d.practiced = 0;
    d.seaReviewed = 0;
    d.harvested = false;
  }
  return d;
}

export const isLessonLearned = (state, lessonId) => !!state.learning.lessons[lessonId];

/** 今日あと何語学べるか */
export function newRemaining(state, now) {
  return Math.max(0, state.settings.newPerDay - today(state, now).newLearned);
}

/**
 * 竹简の束を学べるか。
 * 物語で今必要な束（required）は、1日の上限を超えていても学べる（物語が止まらないように）。
 * 戻り値：{ ok, reason }
 */
export function canLearn(state, lesson, now, required = false) {
  if (isLessonLearned(state, lesson.id)) return { ok: false, reason: '学習済み' };
  if (required) return { ok: true, reason: '' };
  if (newRemaining(state, now) <= 0) return { ok: false, reason: '今日の新しい語はここまで' };
  return { ok: true, reason: '' };
}

/**
 * 竹简の束を学び終えたときの記録。
 * すべてのスキルに「覚えたばかり」の記録を作り、小テストの結果（tested）を反映する。
 * tested：[{ itemId, skill, correct, ms }]
 */
export function finishLesson(state, lesson, items, tested, now) {
  for (const id of lesson.items) {
    const item = items.get(id);
    state.srs[id] ??= {};
    for (const skill of skillsOf(item)) {
      state.srs[id][skill] ??= newRecord(now);
    }
  }
  for (const t of tested) {
    const rec = state.srs[t.itemId][t.skill];
    state.srs[t.itemId][t.skill] = creditSkill(rec, review(rec, { correct: t.correct, ms: t.ms, now }));
  }
  state.learning.lessons[lesson.id] = now;
  today(state, now).newLearned += lesson.items.length;
}

/** 復習で答えたときの記録 */
export function answerReview(state, itemId, skill, correct, ms, now) {
  const rec = state.srs[itemId]?.[skill];
  if (!rec) return null;
  const before = rec.stage;
  state.srs[itemId][skill] = creditSkill(rec, review(rec, { correct, ms, now }));
  state.srs[itemId][skill].reviewedAt = now;
  today(state, now).reviewed += 1;
  if (correct) addStat(state, 'correct');
  return { before, after: state.srs[itemId][skill].stage };
}

/**
 * 戦闘・封印の練習で答えたときの記録（srs.js の practice）。
 * 期限が来ていた問題は復習として数える。戻り値：答える前の段階
 */
export function answerPractice(state, itemId, skill, correct, ms, now, { countReview = true } = {}) {
  const rec = state.srs[itemId]?.[skill];
  if (!rec) return 0;
  if (countReview && rec.due <= now) today(state, now).reviewed += 1;
  state.srs[itemId][skill] = creditSkill(rec, practice(rec, { correct, ms, now }));
  if (correct) addStat(state, 'correct');
  return rec.stage;
}

/**
 * 今回の复习で出す列。
 * 期限が来た技能を項目ごとにまとめてから、最大20項目を選ぶ。
 */
export function reviewQueue(state, now, { audio = true, items, random = Math.random } = {}) {
  return selectReview(reviewGroups(state, audio, items, rec => isDue(rec, now)),
    now, REVIEW_SESSION, random);
}

function reviewGroups(state, audio, items, include) {
  return Object.entries(state.srs).filter(([id]) => !items || items.has(id))
    .map(([itemId, skills]) => Object.entries(skills)
      .filter(([skill, rec]) => Object.hasOwn(SKILLS, skill) && (audio || !AUDIO_SKILLS.has(skill)) && include(rec))
      .map(([skill, rec]) => ({ itemId, skill, rec })))
    .filter(group => group.length);
}

export function canReview(state, items, audio) {
  return reviewGroups(state, audio, items, Boolean).length > 0;
}

export function createReviewSession(state, now, options = {}) {
  const { audio = true, items, random = Math.random } = options;
  const due = orderReview(reviewQueue(state, now, options), random);
  const groups = due.length ? [] : reviewGroups(state, audio, items, Boolean);
  const queue = due.length ? due : shuffle(groups, random).slice(0, REVIEW_SESSION)
    .map(group => group[Math.floor(random() * group.length)]);
  if (!queue.length) return null;
  return { mode: due.length ? 'review' : 'practice',
    queue: queue.map(({ itemId, skill }) => ({ itemId, skill })), answers: {} };
}

/** 同じ問題への再送は無視し、追加練習では間隔反復と正解実績を動かさない。 */
export function answerReviewSession(state, session, index, correct, ms, now) {
  if (state.learning.reviewSession !== session || Object.hasOwn(session.answers, index)) return false;
  const entry = session.queue[index];
  const rec = entry && state.srs[entry.itemId]?.[entry.skill];
  if (!rec) return false;
  if (session.mode === 'review' && isDue(rec, now)) {
    answerReview(state, entry.itemId, entry.skill, correct, ms, now);
  } else {
    today(state, now).practiced += 1;
  }
  session.answers[index] = correct;
  return true;
}

export function validReviewSession(session, srs) {
  if (session === null) return true;
  if (!session || !['review', 'practice'].includes(session.mode)) return false;
  const { queue, answers } = session;
  return Array.isArray(queue) && queue.length > 0 && queue.length <= REVIEW_SESSION
    && queue.every(q => q && typeof q.itemId === 'string' && Object.hasOwn(SKILLS, q.skill)
      && Object.hasOwn(srs, q.itemId) && !!srs[q.itemId]?.[q.skill])
    && new Set(queue.map(q => q.itemId)).size === queue.length
    && answers && typeof answers === 'object' && !Array.isArray(answers)
    && Object.entries(answers).every(([i, correct]) => /^(0|[1-9]\d*)$/.test(i)
      && Number(i) < queue.length && typeof correct === 'boolean');
}

/**
 * 選定済みの最大20問を、復習開始時に一度だけ並べ替える。
 * 同じ語の別スキルはなるべく2問空け、前回誤答は抽選の重みを2倍にする。
 */
export function orderReview(queue, random = Math.random) {
  const remaining = [...queue];
  const ordered = [];
  const counts = new Map();
  for (const { itemId } of queue) counts.set(itemId, (counts.get(itemId) ?? 0) + 1);

  while (remaining.length) {
    const last = ordered.at(-1)?.itemId;
    const earlier = ordered.at(-2)?.itemId;
    // 半数を超えた語を先に出さないと、終盤にその語だけが残ってしまう。
    const urgent = remaining.find(q => counts.get(q.itemId) * 2 > remaining.length);
    const different = remaining.filter(q => q.itemId !== last);
    let candidates = different.length ? different : remaining;
    if (urgent && urgent.itemId !== last) {
      candidates = candidates.filter(q => q.itemId === urgent.itemId);
    } else {
      const spaced = candidates.filter(q => q.itemId !== earlier);
      if (spaced.length) candidates = spaced;
    }
    const tickets = candidates.flatMap(q => isWeak(q.rec) ? [q, q] : [q]);
    const chosen = tickets[Math.floor(random() * tickets.length)];
    ordered.push(chosen);
    counts.set(chosen.itemId, counts.get(chosen.itemId) - 1);
    remaining.splice(remaining.indexOf(chosen), 1);
  }
  return ordered;
}

export function withoutAudioSkills(srs) {
  const out = {};
  for (const [id, skills] of Object.entries(srs)) {
    out[id] = Object.fromEntries(Object.entries(skills).filter(([s]) => !AUDIO_SKILLS.has(s)));
  }
  return out;
}

/** 学んだ項目の一覧（選択肢に使う） */
export function learnedItems(state, items) {
  return Object.keys(state.srs).map((id) => items.get(id)).filter(Boolean);
}
