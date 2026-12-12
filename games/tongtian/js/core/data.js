// ============================================================
// ゲームのデータ（語彙・音節・竹简・台本）の読み込み
// data/floorN/ の JSON を読んで、ID で引ける形にする
// ============================================================

/** 項目の種類ごとに、鍛えるスキル（設計書 4.2） */
export const SKILLS_BY_KIND = {
  syllable: ['tone', 'reading'],
  word: ['meaning', 'writing', 'listening', 'reading'],
};

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} を読めませんでした（${res.status}）`);
  return res.json();
}

/**
 * 層のデータを読む。
 * 戻り値：{ items: Map(ID→項目), lessons: [束], lessonById: Map, chapters: { chapter0: 台本 } }
 */
export async function loadFloor(n) {
  const base = `data/floor${n}/`;
  const [vocab, syllables, lessons, chapter0] = await Promise.all([
    getJson(base + 'vocab.json'),
    getJson(base + 'syllables.json'),
    getJson(base + 'lessons.json'),
    getJson(base + 'dialogues/chapter0.json'),
  ]);
  const items = new Map();
  for (const it of syllables) items.set(it.id, { ...it, kind: 'syllable' });
  for (const it of vocab) items.set(it.id, { ...it, kind: 'word' });
  return {
    floor: n,
    items,
    lessons,
    lessonById: new Map(lessons.map((l) => [l.id, l])),
    chapters: { [chapter0.id]: chapter0 },
  };
}

/** 項目のスキルの一覧 */
export function skillsOf(item) {
  return SKILLS_BY_KIND[item.kind] ?? [];
}

/** 意味の短い表示（最初の2つまで） */
export function meaningLabel(item) {
  return item.meaning.slice(0, 2).join('、');
}
