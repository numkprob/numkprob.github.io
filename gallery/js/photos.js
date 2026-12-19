// ============================================================
// ギャラリーの写真の並べ方・絞り込み・表示の文字（設計書 docs/photo-design.md 4.1）
// 画面（DOM）には触らない。npm test から直接試せるようにしてある。
// ============================================================

/** photos.json の1枚に書いてよい項目（tools/photo-export.py の FIELDS と同じ） */
export const FIELDS = ['id', 'title', 'note', 'month', 'camera', 'lens', 'f', 'shutter', 'iso', 'focal',
  'theme', 'tags', 'recipe', 'w', 'h'];

/** 新しい年月が先。同じ年月の中は photos.json の並び順のまま */
export function sortPhotos(photos) {
  return photos
    .map((p, i) => [p, i])
    .sort((a, b) => (a[0].month === b[0].month ? a[1] - b[1] : a[0].month < b[0].month ? 1 : -1))
    .map(([p]) => p);
}

/** タグと枚数の一覧（多い順、同じ数なら名前の順） */
export function allTags(photos) {
  const count = new Map();
  for (const p of photos) for (const t of p.tags ?? []) count.set(t, (count.get(t) ?? 0) + 1);
  return [...count].map(([tag, n]) => ({ tag, n }))
    .sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag, 'ja'));
}

/** タグで絞り込む（タグがなければ全部） */
export function filterByTag(photos, tag) {
  return tag ? photos.filter((p) => (p.tags ?? []).includes(tag)) : photos;
}

/** 並びの中の位置と、前（新しい側）・次（古い側）の写真 */
export function neighbors(photos, id) {
  const index = photos.findIndex((p) => p.id === id);
  if (index < 0) return { index: -1, prev: null, next: null };
  return { index, prev: photos[index - 1] ?? null, next: photos[index + 1] ?? null };
}

/** '2026-12' → '2026年12月'（日付と時刻は出さない） */
export function formatMonth(month) {
  const m = /^(\d{4})-(\d{2})$/.exec(month ?? '');
  return m ? `${m[1]}年${Number(m[2])}月` : '';
}

/** 撮影の設定を [見出し, 値] の並びにする（読めなかった項目は出さない） */
export function settingsRows(p) {
  const rows = [
    ['カメラ', p.camera || null],
    ['レンズ', p.lens || null],
    ['絞り', p.f ? `f/${p.f}` : null],
    ['シャッタースピード', p.shutter ? `${p.shutter} 秒` : null],
    ['ISO 感度', p.iso ? `ISO ${p.iso}` : null],
    ['焦点距離', p.focal ? `${p.focal}mm` : null],
    ['撮影', formatMonth(p.month) || null],
  ];
  return rows.filter(([, v]) => v);
}

/** 一覧などに出す短い設定：f/6.3 · 1/250 · ISO 400 */
export function settingsLine(p) {
  return [p.f && `f/${p.f}`, p.shutter, p.iso && `ISO ${p.iso}`].filter(Boolean).join(' · ');
}

/** シャッター日和のお題へのリンク（ギャラリーの index.html から見た場所） */
export function themeHref(themeId) {
  return `../games/shutterbiyori/#theme/${encodeURIComponent(themeId)}`;
}

/** 画像の場所（base は photos.json を読んだページから見たギャラリーのフォルダ） */
export function imgSrc(p, size, base = '') {
  return `${base}img/${p.id}-${size}.webp`;
}

export function isRecipeStep(step) {
  return Array.isArray(step) && step.length === 2
    && step.every((value) => typeof value === 'string' && value.trim());
}

export function hasBeforeImage(before) {
  return [before?.w, before?.h].every((n) => Number.isInteger(n) && n > 0 && n <= 2000);
}

/** 読み上げ用の説明 */
export function altText(p) {
  const when = formatMonth(p.month);
  return p.title ? `${p.title}（${when}）` : `無題の写真（${when}）`;
}

/** URL の # を読む：'' → 一覧、'#tag/冬' → 冬で絞り込み、'#photo/<id>' → 1枚 */
export function parseHash(hash) {
  const [kind, ...rest] = (hash ?? '').replace(/^#/, '').split('/');
  const arg = rest.length ? decodeURIComponent(rest.join('/')) : null;
  if (kind === 'photo' && arg) return { view: 'photo', id: arg };
  if (kind === 'tag' && arg) return { view: 'list', tag: arg };
  return { view: 'list', tag: null };
}
