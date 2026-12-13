// ============================================================
// ゲームのデータ（章・事故対応・用語カード・運用ルール帳）を読み込む（設計書 6.2）
// 小さな JSON なので、起動のときに全部読んでおく。
// ============================================================

import { PLAYABLE } from '../systems/progress.js';

const BASE = new URL('../../data/', import.meta.url);

export const DATA = {
  chapters: {},     // { ch0: {…}, … }
  incidents: null,  // { intro, incidents: […] }
  glossary: null,   // { intro, terms: […] }
  rules: null,      // { intro, books: […], rules: […] }
};

async function get(path) {
  const res = await fetch(new URL(path, BASE));
  if (!res.ok) throw new Error(`${path} を読めませんでした（${res.status}）`);
  return res.json();
}

export async function loadData() {
  const [chapters, incidents, glossary, rules] = await Promise.all([
    Promise.all(PLAYABLE.map((id) => get(`chapters/${id}.json`))),
    get('incidents.json'),
    get('glossary.json'),
    get('rules.json'),
  ]);
  for (const ch of chapters) DATA.chapters[ch.id] = ch;
  DATA.incidents = incidents;
  DATA.glossary = glossary;
  DATA.rules = rules;
  return DATA;
}
