// ============================================================
// data/ の JSON を読み込む（お題・機能の解説）
// ============================================================

export const data = {
  levels: [],
  cards: [],
  themes: [],
  features: [],
  themeById: new Map(),
  featureById: new Map(),
};

/** JSON を読み込んで data に入れる（起動のときに1回） */
export async function loadData() {
  const [t, f, g] = await Promise.all([
    fetchJson('../../data/themes.json'),
    fetchJson('../../data/features.json'),
    fetchJson('../../data/glossary.json'),
  ]);
  data.cards = g.cards;
  setData(t, f);
}

/** 読み込んだ中身を data に入れる（テストからも使う） */
export function setData(themesJson, featuresJson) {
  data.levels = themesJson.levels;
  data.themes = themesJson.themes;
  data.features = featuresJson.features;
  data.themeById = new Map(data.themes.map((x) => [x.id, x]));
  data.featureById = new Map(data.features.map((x) => [x.id, x]));
}

async function fetchJson(rel) {
  const url = new URL(rel, import.meta.url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url.pathname} を読めませんでした（${res.status}）`);
  return res.json();
}
