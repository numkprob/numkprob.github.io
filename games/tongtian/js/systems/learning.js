// ============================================================
// 学習の記録：竹简で学ぶ・復習で答える・その日の数
// 画面を持たない部品（セーブデータ state を書き換える）
// ============================================================

import { newRecord, review, practice, dayKey, buildQueue } from '../core/srs.js';
import { addStat } from './achievements.js';
import { skillsOf } from '../core/data.js';

export const REVIEW_DAILY_CAP = 150; // 1日の復習の上限（設計書 4.2）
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
    state.srs[t.itemId][t.skill] = review(state.srs[t.itemId][t.skill], { correct: t.correct, ms: t.ms, now });
  }
  state.learning.lessons[lesson.id] = now;
  today(state, now).newLearned += lesson.items.length;
}

/** 復習で答えたときの記録 */
export function answerReview(state, itemId, skill, correct, ms, now) {
  const rec = state.srs[itemId]?.[skill];
  if (!rec) return null;
  const before = rec.stage;
  state.srs[itemId][skill] = review(rec, { correct, ms, now });
  today(state, now).reviewed += 1;
  if (correct) addStat(state, 'correct');
  return { before, after: state.srs[itemId][skill].stage };
}

/**
 * 戦闘・封印の練習で答えたときの記録（srs.js の practice）。
 * 期限が来ていた問題は復習として数える。戻り値：答える前の段階
 */
export function answerPractice(state, itemId, skill, correct, ms, now) {
  const rec = state.srs[itemId]?.[skill];
  if (!rec) return 0;
  if (rec.due <= now) today(state, now).reviewed += 1;
  state.srs[itemId][skill] = practice(rec, { correct, ms, now });
  if (correct) addStat(state, 'correct');
  return rec.stage;
}

/**
 * 今回の复习で出す列。
 * 1日の上限から今日の分を引いた数と、1回の数の小さいほうまで。
 * 音声がない環境では、聞き取り・声調の問題を外す。
 */
export function reviewQueue(state, now, { audio = true } = {}) {
  const left = Math.max(0, REVIEW_DAILY_CAP - today(state, now).reviewed);
  const srs = audio ? state.srs : withoutAudioSkills(state.srs);
  return buildQueue(srs, now, Math.min(REVIEW_SESSION, left));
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
