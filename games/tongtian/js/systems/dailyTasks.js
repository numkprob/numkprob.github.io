import { dayKey } from '../core/srs.js';

export const DEFAULT_REVIEW_GOAL = 20;
export const DECORATION_COST = 10;
export const validReviewGoal = value => Number.isSafeInteger(value) && value > 0;

const reviewCount = daily => daily.reviewed + daily.practiced + daily.seaReviewed;
const entryFor = (state, day) => state.dailyTasks[day] ?? {
  target: state.settings.reviewGoal, review: false, harvest: false,
};

// 回答・収穫と同じ書き込みで印を保存できるよう、元の記録は変更しない。
export function dailyTaskRecords(state, now) {
  const records = { ...state.dailyTasks };
  const day = dayKey(now);
  records[day] = entryFor(state, day);
  const daily = state.learning.daily;
  if (daily.day === day || Object.hasOwn(records, daily.day)) {
    const entry = entryFor(state, daily.day);
    records[daily.day] = {
      target: entry.target,
      review: entry.review || reviewCount(daily) >= entry.target,
      harvest: entry.harvest || daily.harvested,
    };
  }
  return records;
}

export function dailyTaskStatus(state, now) {
  const day = dayKey(now);
  const entry = entryFor(state, day);
  const marks = Object.values(state.dailyTasks).reduce(
    (total, record) => total + Number(record.review) + Number(record.harvest), 0);
  return {
    ...entry, marks, decorated: marks >= DECORATION_COST,
    answered: state.learning.daily.day === day ? reviewCount(state.learning.daily) : 0,
  };
}
