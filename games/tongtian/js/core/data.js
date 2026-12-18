// ============================================================
// ゲームのデータ（語彙・音節・竹简・台本）の読み込み
// data/floorN/ の JSON を読んで、ID で引ける形にする
// ============================================================

/**
 * 項目の種類ごとに、鍛えるスキル（設計書 4.2）
 * syllable：音節（1音節、または tones を持つ2音節の声調の組み合わせ）
 * word：語・表現　hanzi：漢字1字　grammar：文法（語順）
 */
export const SKILLS_BY_KIND = {
  syllable: ['tone', 'reading'],
  word: ['meaning', 'writing', 'listening', 'reading'],
  hanzi: ['meaning', 'writing'],
  grammar: ['order'],
};

/** 項目の種類の名前（画面に出す） */
export const KIND_LABELS = { syllable: '音', word: '語', hanzi: '字', grammar: '文法' };

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} を読めませんでした（${res.status}）`);
  return res.json();
}

export function actTitle(floor, title, chapterNumber) {
  const local = chapterNumber ? title.replace(/^第[0-9]+章/, '第' + chapterNumber + '章') : title;
  return '第' + floor + '幕 ' + local;
}

/**
 * 層のデータを読む。floor.json に、その層の章（台本のファイル）の順番を書いておく。
 * 戻り値：{ items: Map(ID→項目), lessons: [束], lessonById: Map, chapters: { chapter0: 台本 }, chapterOrder,
 *          enemies: Map, areas: Map（区域）, itemDefs（道具・素材の名前）, farm（声調ファームの作物）, skills（技：ID→データ）}
 */
export async function loadFloor(n) {
  const base = `data/floor${n}/`;
  const floor = await getJson(base + 'floor.json');
  const [vocab, syllables, hanzi, grammar, lessons, enemies, map, itemDefs, farm, forge, market, achievements, skills, equipment, companions, ...chapterList] = await Promise.all([
    getJson(base + 'vocab.json'),
    getJson(base + 'syllables.json'),
    getJson(base + 'hanzi.json'),
    getJson(base + 'grammar.json'),
    getJson(base + 'lessons.json'),
    getJson(base + 'enemies.json'),
    getJson(base + 'map.json'),
    getJson(base + 'items.json'),
    getJson(base + 'farm.json'),
    getJson(base + 'forge.json'),
    getJson(base + 'market.json'),
    getJson(base + 'achievements.json'),
    getJson('data/common/skills.json'),
    getJson('data/common/equipment.json'),
    getJson('data/common/companions.json'),
    ...floor.chapters.map((id) => getJson(`${base}dialogues/${id}.json`)),
  ]);
  // 保存用の章番号とIDは変えず、序章・後日談を除く章の表示番号を幕ごとに振る。
  let chapterNumber = 0;
  for (const chapter of chapterList) {
    const number = /^第[0-9]+章/.test(chapter.title) ? ++chapterNumber : undefined;
    chapter.title = actTitle(n, chapter.title, number);
  }
  return {
    floor: n,
    items: buildItems({ vocab, syllables, hanzi, grammar }),
    lessons,
    lessonById: new Map(lessons.map((l) => [l.id, l])),
    chapters: Object.fromEntries(chapterList.map((c) => [c.id, c])),
    chapterOrder: floor.chapters,
    enemies: new Map(enemies.map((e) => [e.id, e])),
    areas: new Map(map.areas.map((a) => [a.id, a])),
    firstArea: map.areas[0].id,
    itemDefs,
    farm, // 声調ファームだけの作物（farm.json）
    forge, // 漢字錬成工房の部品の紹介（forge.json）
    market, // 市場の店番の品物と注文の形（market.json）
    achievements: achievements.map(a => a.group === 'story' ? {
      ...a, name: actTitle(n, a.name), desc: a.desc.replace(/^(序章|第\d+章|後日談)/, part => actTitle(n, part))
    } : a), // 実績（achievements.json）
    skills: Object.fromEntries(skills.map((sk) => [sk.id, sk])),
    equipment: new Map(equipment.map((e) => [e.id, e])),
    companions, // 仲間のプロフィール（図鑑）
  };
}

/**
 * 種類ごとのデータを、ID で引ける1つの Map にまとめる（kind を付ける）。
 * 文法は画面に出すときの字・読み・意味（hanzi・pinyin・meaning）を、最初の例文から作る。
 */
export function buildItems({ vocab = [], syllables = [], hanzi = [], grammar = [] }) {
  const items = new Map();
  for (const it of syllables) items.set(it.id, { ...it, kind: 'syllable' });
  for (const it of vocab) items.set(it.id, { ...it, kind: 'word' });
  for (const it of hanzi) items.set(it.id, { ...it, kind: 'hanzi' });
  for (const it of grammar) {
    const ex = it.examples?.[0] ?? {};
    items.set(it.id, { ...it, kind: 'grammar', hanzi: ex.zh ?? it.pattern, pinyin: ex.pinyin ?? '', meaning: [it.title] });
  }
  return items;
}

/** 項目のスキルの一覧 */
export function skillsOf(item) {
  const base = SKILLS_BY_KIND[item.kind] ?? [];
  // 似た音の聞き分け（confuse を持つ音節）は「聞き分け」も鍛える
  return item.kind === 'syllable' && item.confuse?.length ? [...base, 'hear'] : base;
}

/** 意味の短い表示（最初の2つまで） */
export function meaningLabel(item) {
  return item.meaning.slice(0, 2).join('、');
}
