// ============================================================
// お題の記録：やった印とメモ（設計書 3.4）
// 形：state.themes[お題ID] = { done, at, note, photos?: { values, status }[] }
// ============================================================

export const NOTE_MAX = 400; // メモの長さの上限（文字）

/** お題の記録を返す（なければ空の記録） */
export function recordOf(state, id) {
  return state.themes[id] ?? { done: false, at: 0, note: '' };
}

/** やった印を付ける・外す */
export function setDone(state, id, done, now = Date.now()) {
  const r = { ...recordOf(state, id), done: !!done, at: done ? now : 0 };
  state.themes[id] = r;
  return r;
}

/** メモを書く（長すぎる分は切る。空にしたら消す） */
export function setNote(state, id, note) {
  const text = String(note ?? '').slice(0, NOTE_MAX);
  const r = { ...recordOf(state, id), note: text };
  state.themes[id] = r;
  return r;
}

/** やったお題の数 */
export function doneCount(state, themes) {
  return themes.filter((t) => state.themes[t.id]?.done).length;
}
