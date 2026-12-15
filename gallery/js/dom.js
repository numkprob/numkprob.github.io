// ============================================================
// 画面づくりの小さな道具（ギャラリーの分。ほかの作品のファイルに頼らない）
// ============================================================

/** 要素を作る：h('a', { href: '#', class: 'x', onclick }, '文字', 子の要素, …) */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

/** photos.json を読む（url は読むページから見た場所） */
export async function loadPhotos(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`写真の一覧を読めませんでした（${res.status}）`);
  const doc = await res.json();
  return Array.isArray(doc.photos) ? doc.photos : [];
}
