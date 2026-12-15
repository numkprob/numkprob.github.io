// ============================================================
// climbtrack の設定（小さな値）。保存のしかたは共通部品（games/_shared/save.js）に任せる。
// 記録（投稿・課題・セッション・動画）は ここには入れず、IndexedDB（js/core/db.js）に入れる（設計書 5.1）。
// ============================================================

import { createSaveStore } from '../../../_shared/save.js';

export const SETTINGS_KEY = 'climbtrack.settings';
export const SETTINGS_VERSION = 1;

/** 文字の大きさの選び方 */
export const TEXT_SIZES = [
  { value: 'normal', label: 'ふつう' },
  { value: 'large', label: '大きい' },
  { value: 'xlarge', label: 'とても大きい' },
];

/** 新しい設定 */
export function createNewSettings(now = Date.now()) {
  return {
    game: 'climbtrack',
    version: SETTINGS_VERSION,
    // 使った記録（何回開いたか・最後に開いた日時）
    user: { startedAt: now, visits: 0, lastVisit: 0 },
    // 設定
    // text：文字の大きさ。'normal'・'large'・'xlarge'（ジムで手が疲れていても読めるように）
    settings: { text: 'normal' },
    createdAt: now,
    lastSaved: 0,
  };
}

// 版 N のデータを版 N+1 に直す関数を、ここに順番に足していく。
const MIGRATIONS = {};

export const store = createSaveStore({
  key: SETTINGS_KEY,
  version: SETTINGS_VERSION,
  game: 'climbtrack',
  gameName: 'climbtrack',
  exportPrefix: 'CLIMBTRACK-SETTINGS.',
  createNew: () => createNewSettings(),
  migrations: MIGRATIONS,
});

/** 開いた記録を付ける */
export function recordVisit(state, now = Date.now()) {
  state.user.visits += 1;
  state.user.lastVisit = now;
  return state;
}

/** 設定を読む。なければ新しく作る */
export function loadOrCreate(now = Date.now()) {
  const { state, error } = store.load();
  return { state: state ?? createNewSettings(now), error, isNew: !state };
}

/** 書き出したファイルの設定のうち、知っている値だけを今の設定に入れる（変な値は無視する） */
export function mergeSettings(state, incoming = {}) {
  if (TEXT_SIZES.some((t) => t.value === incoming.text)) state.settings.text = incoming.text;
  return state;
}
