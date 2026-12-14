// ============================================================
// 今日のお題の選び方（設計書 3.1）
// - 今月に出せるお題（一年中のもの＋今月の季節のもの）から選ぶ
// - まだやっていないものを先に。一年中のものは、やっていないものが残っている一番下の段（入門 → 基本）から
// - 同じ日なら同じお題（日付から決まる）。「別のお題」で次の候補へ進む
// - 一度決めたら、その日のうちは「やった」を付けても変わらない（セーブの today に残す）
// ============================================================

/** 日付を '2026-12-14' の形にする（端末の日付で区切る） */
export function dayKey(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 文字列から決まった数を作る（同じ日付なら同じ数） */
function hashDay(day) {
  let h = 2166136261;
  for (const c of day) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/**
 * 今日の候補の並びを作る。
 * @param {object[]} themes  お題の一覧
 * @param {string[]} levels  段の順（例：['入門', '基本', '季節']）
 * @param {Record<string, {done?: boolean}>} records  お題の記録
 * @param {number} month  今の月（1〜12）
 */
export function candidates(themes, levels, records, month) {
  const usable = themes.filter((t) => t.month === null || t.month === month);
  const notDone = usable.filter((t) => !records[t.id]?.done);
  if (notDone.length === 0) return usable; // 全部やったら、全部からもう一度

  const seasonal = notDone.filter((t) => t.month !== null);
  const yearRound = notDone.filter((t) => t.month === null);
  const lowest = levels.find((lv) => yearRound.some((t) => t.level === lv));
  const sameLevel = yearRound.filter((t) => t.level === lowest);
  return [...seasonal, ...sameLevel];
}

/**
 * 今日のお題を選ぶ。
 * @param {{themes: object[], levels: string[], records: object, now: number, skip?: number, avoid?: string|null}} o
 *   skip：「別のお題」を押した回数、avoid：今出ているお題（別のお題を出すときに避ける）
 * @returns {string|null} お題の ID
 */
export function pickTheme({ themes, levels, records, now, skip = 0, avoid = null }) {
  const day = dayKey(now);
  const month = new Date(now).getMonth() + 1;
  let pool = candidates(themes, levels, records, month);
  if (avoid && pool.length > 1) pool = pool.filter((t) => t.id !== avoid);
  if (pool.length === 0) return null;
  return pool[(hashDay(day) + skip) % pool.length].id;
}

/**
 * セーブの today を今日のものにして、お題の ID を返す。日付が変わっていたら選び直す。
 * @param {object} state  セーブデータ
 * @param {{themes: object[], levels: string[]}} d  お題のデータ
 */
export function ensureToday(state, d, now = Date.now()) {
  const day = dayKey(now);
  const t = state.today;
  if (t && t.day === day && d.themes.some((x) => x.id === t.id)) return t.id;
  const id = pickTheme({ themes: d.themes, levels: d.levels, records: state.themes, now });
  state.today = { day, id, skip: 0 };
  return id;
}

/** 「別のお題」：今日のお題を、今と違うものに替える */
export function nextToday(state, d, now = Date.now()) {
  const current = ensureToday(state, d, now);
  const skip = (state.today.skip ?? 0) + 1;
  const id = pickTheme({ themes: d.themes, levels: d.levels, records: state.themes, now, skip, avoid: current });
  state.today = { day: dayKey(now), id, skip };
  return id;
}
