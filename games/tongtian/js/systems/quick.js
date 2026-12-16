import { shuffle } from '../core/pinyin.js';

// 既習の読みだけで行う自主練習。復習期限と報酬には触れない。
export function readingIds(state, items) {
  return Object.keys(state.srs).filter(id =>
    state.srs[id]?.reading && items.get(id)?.pinyinNum && items.get(id).hanzi);
}

export function quickReadings(state, items, random = Math.random) {
  return shuffle(readingIds(state, items), random).slice(0, 3).map(itemId => ({ itemId, skill: 'reading' }));
}
