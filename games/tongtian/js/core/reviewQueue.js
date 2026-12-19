import { shuffle } from './pinyin.js';
import { isWeak } from './srs.js';

const HOUR = 60 * 60 * 1000;

// 同じ語では復習した時刻の古い技能を優先し、別の技能にも順番を回す。
// 語どうしでは期限超過の長さを優先し、同じ時間帯なら弱点を先に出す。
export function selectReview(groups, now, limit, random) {
  const overdue = q => Math.floor(Math.max(0, now - q.rec.due) / HOUR);
  const priority = (a, b) => overdue(b) - overdue(a) || Number(isWeak(b.rec)) - Number(isWeak(a.rec));
  const first = groups.map(group => shuffle(group, random).sort((a, b) =>
    (a.rec.reviewedAt ?? -1) - (b.rec.reviewedAt ?? -1) || priority(a, b))[0]);
  return shuffle(first, random).sort(priority).slice(0, limit);
}
