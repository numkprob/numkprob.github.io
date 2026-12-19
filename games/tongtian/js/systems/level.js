import { isMastered } from '../core/srs.js';

// 復習段階と独立した到達記録。期限前に同じ問題を繰り返しても加算しない。
export function creditSkill(previous, next) {
  if (previous?.reviewedAt !== undefined) next.reviewedAt = previous.reviewedAt;
  if (previous?.everCorrect || next.hist?.includes(1) || next.stage >= 2) next.everCorrect = true;
  if (previous?.everMastered || isMastered(next)) next.everMastered = true;
  return next;
}

export function levelProgress(state) {
  let correct = 0, mastered = 0;
  for (const skills of Object.values(state.srs)) {
    for (const rec of Object.values(skills)) {
      if (rec.everCorrect || rec.stage >= 2 || rec.hist?.includes(1)) correct++;
      if (rec.everMastered || isMastered(rec)) mastered++;
    }
  }
  if (correct < 5) return { level: 1, earned: correct, need: 5, goal: '初正解' };
  if (correct < 20) return { level: 2, earned: correct - 5, need: 15, goal: '初正解' };
  return { level: 3 + Math.floor(mastered / 20), earned: mastered % 20, need: 20, goal: '初習熟' };
}

export const playerLevel = state => levelProgress(state).level;
