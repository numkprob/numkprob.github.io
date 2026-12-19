// ============================================================
// ギャラリー：一覧と1枚の画面（設計書 docs/photo-design.md 4.1）
//   #            … 一覧
//   #tag/<タグ>  … タグで絞り込んだ一覧
//   #photo/<id>  … 1枚の画面（左右の矢印・キーボード・スワイプで前後へ）
// ============================================================

import { h, loadPhotos } from './dom.js';
import {
  sortPhotos, allTags, filterByTag, neighbors, formatMonth, settingsRows,
  themeHref, imgSrc, altText, parseHash, isRecipeStep, hasBeforeImage,
} from './photos.js';

const root = document.getElementById('app');
const TITLE = document.title;

const app = {
  photos: [],          // 新しい順に並べた全部の写真
  tag: null,           // 一覧で選んでいるタグ（1枚の画面の前後の移動もこの中で）
  lastId: null,        // 最後に開いた写真（一覧に戻ったとき、そこまでスクロールする）
  themes: null,        // シャッター日和のお題の題名（id → 題名）。読めなければ空
};

// ------------------------------------------------------------
// 一覧
// ------------------------------------------------------------
function listView(tag) {
  app.tag = tag;
  const shown = filterByTag(app.photos, tag);
  document.title = tag ? `${tag} — ${TITLE}` : TITLE;

  const head = h('header', { class: 'g-head' },
    h('h1', { class: 'g-head__title', tabindex: '-1' }, 'Gallery'),
    h('p', { class: 'g-head__lead' },
      'Nikon Z fc で撮って、自分で仕上げた写真。撮影練習アプリ',
      h('a', { href: '../games/shutterbiyori/' }, 'シャッター日和'),
      'のお題から撮ったものが多い。'));

  if (!app.photos.length) {
    return h('section', { class: 'g-list' }, head,
      h('div', { class: 'g-empty' },
        h('p', { class: 'g-empty__big' }, 'まだ写真がありません'),
        h('p', {}, 'シャッター日和のお題で撮って仕上げた写真が、ここに並びます。'),
        h('a', { class: 'g-btn', href: '../games/shutterbiyori/' }, '今日のお題を見る ', h('span', { 'aria-hidden': 'true' }, '→'))));
  }

  const tags = allTags(app.photos);
  const chips = tags.length ? h('nav', { class: 'g-tags', 'aria-label': 'タグで絞り込む' },
    h('a', { href: '#', class: 'g-chip', 'aria-current': tag ? null : 'true' }, 'すべて', h('span', {}, app.photos.length)),
    tags.map(({ tag: t, n }) => h('a', {
      href: `#tag/${encodeURIComponent(t)}`, class: 'g-chip', 'aria-current': t === tag ? 'true' : null,
    }, t, h('span', {}, n)))) : null;

  const grid = h('ul', { class: 'g-grid', tabindex: '0', 'aria-label': '写真一覧' }, shown.map((p) => h('li', {},
    h('a', { class: 'g-tile', href: `#photo/${encodeURIComponent(p.id)}`, 'data-id': p.id },
      h('img', {
        src: imgSrc(p, 's'), alt: altText(p), loading: 'lazy', decoding: 'async',
        width: p.w, height: p.h,
      }),
      h('span', { class: 'g-tile__cap' }, p.title || '無題', h('small', {}, formatMonth(p.month)))))));

  return h('section', { class: 'g-list' }, head, chips,
    h('p', { class: 'g-count' }, tag ? `「${tag}」の写真 ${shown.length} 枚` : `${shown.length} 枚`),
    shown.length ? grid : h('p', { class: 'g-none' }, 'このタグの写真はありません。'));
}

// ------------------------------------------------------------
// 1枚の画面
// ------------------------------------------------------------
function photoView(id) {
  const p = app.photos.find((x) => x.id === id);
  if (!p) {
    document.title = TITLE;
    return h('section', { class: 'g-list' },
      h('p', { class: 'g-none', tabindex: '-1' }, 'この写真は見つかりませんでした。'),
      h('a', { class: 'g-btn', href: '#' }, '← 一覧へ'));
  }
  app.lastId = id;
  // タグで絞り込んだ一覧から来たときは、その中で前後へ（その写真がタグに入っていなければ全部の中で）
  let list = filterByTag(app.photos, app.tag);
  if (!list.some((x) => x.id === id)) { app.tag = null; list = app.photos; }
  const { index, prev, next } = neighbors(list, id);
  document.title = `${p.title || '無題'} — ${TITLE}`;
  const backHref = app.tag ? `#tag/${encodeURIComponent(app.tag)}` : '#';

  const arrow = (target, dir) => target
    ? h('a', {
      class: `g-arrow g-arrow--${dir}`, href: `#photo/${encodeURIComponent(target.id)}`,
      'aria-label': dir === 'prev' ? '前の写真' : '次の写真', onclick: (e) => { e.preventDefault(); step(target.id); },
    }, dir === 'prev' ? '←' : '→')
    : h('span', { class: `g-arrow g-arrow--${dir} g-arrow--off`, 'aria-hidden': 'true' }, dir === 'prev' ? '←' : '→');

  const theme = p.theme ? h('p', { class: 'g-theme' },
    h('span', { class: 'g-label' }, 'お題'),
    h('a', { href: themeHref(p.theme) }, themeTitle(p.theme), h('span', { 'aria-hidden': 'true' }, ' ↗'))) : null;

  const frame = h('figure', { class: 'g-frame' },
    h('img', { src: imgSrc(p, 'l'), alt: altText(p), width: p.w, height: p.h, decoding: 'async' }),
    arrow(prev, 'prev'), arrow(next, 'next'));
  swipe(frame, () => prev && step(prev.id), () => next && step(next.id));

  return h('article', { class: 'g-photo' },
    h('div', { class: 'g-photo__bar' },
      h('a', { class: 'g-back', href: backHref }, '← 一覧へ'),
      h('span', { class: 'g-pos' }, `${index + 1} / ${list.length}`)),
    frame,
    h('div', { class: 'g-info' },
      h('div', { class: 'g-info__text' },
        h('h1', { class: 'g-info__title', tabindex: '-1' }, p.title || '無題'),
        p.note ? h('p', { class: 'g-info__note' }, p.note) : null,
        theme,
        (p.tags ?? []).length ? h('ul', { class: 'g-info__tags', 'aria-label': 'タグ' },
          p.tags.map((t) => h('li', {}, h('a', { href: `#tag/${encodeURIComponent(t)}` }, t)))) : null),
      h('dl', { class: 'g-settings', 'aria-label': '撮影の設定' },
        settingsRows(p).map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]))),
    processingView(p),
    h('p', { class: 'g-hint' }, '← → キーかスワイプで前後の写真へ'));
}

function processingView(photo) {
  const recipe = photo.recipe;
  const steps = Array.isArray(recipe?.steps) ? recipe.steps.filter(isRecipeStep) : [];
  const before = recipe?.before;
  const comparison = hasBeforeImage(before);
  if (!steps.length && !comparison) return null;

  const panel = (label, size, image) => h('figure', {},
    h('img', {
      src: imgSrc(photo, size), alt: label + 'の写真', width: image.w, height: image.h,
      loading: 'lazy', decoding: 'async',
    }),
    h('figcaption', {}, label));

  return h('div', { class: 'g-processing' },
    comparison ? h('section', { 'aria-labelledby': 'g-comparison-title' },
      h('h2', { id: 'g-comparison-title' }, '加工前後の比較'),
      h('div', { class: 'g-comparison' }, panel('加工前', 'before', before), panel('加工後', 'l', photo))) : null,
    steps.length ? h('section', { 'aria-labelledby': 'g-recipe-title' },
      h('h2', { id: 'g-recipe-title' }, '加工レシピ'),
      h('dl', { class: 'g-settings g-recipe' },
        steps.map(([name, value]) => [h('dt', {}, name), h('dd', {}, value)]))) : null);
}

/** お題の題名（シャッター日和のデータから。読めなければ ID のまま） */
function themeTitle(id) {
  const t = app.themes?.get(id);
  return t ? `${t}（シャッター日和）` : `お題 ${id}（シャッター日和）`;
}

/** 前後の写真へ。「戻る」で一覧に戻れるよう、履歴は積まずに置き換える */
function step(id) {
  history.replaceState(null, '', `#photo/${encodeURIComponent(id)}`);
  render();
}

/** 左右に指でなぞったら前後へ */
function swipe(el, onRight, onLeft) {
  let x0 = null; let y0 = null;
  el.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    const dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) (dx > 0 ? onRight : onLeft)();
  });
}

/** 隣の写真の大きい画像を先に読んでおく（めくったときにすぐ出るように） */
function preload(id) {
  const list = filterByTag(app.photos, app.tag);
  const { prev, next } = neighbors(list, id);
  for (const p of [prev, next]) if (p) new Image().src = imgSrc(p, 'l');
}

// ------------------------------------------------------------
// 画面の切り替え
// ------------------------------------------------------------
function render() {
  const route = parseHash(location.hash);
  const wasPhoto = root.dataset.view === 'photo';
  root.dataset.view = route.view;
  if (route.view === 'photo') {
    root.replaceChildren(photoView(route.id));
    window.scrollTo(0, 0);
    root.querySelector('[tabindex="-1"]')?.focus({ preventScroll: true });
    preload(route.id);
    return;
  }
  root.replaceChildren(listView(route.tag));
  const tile = wasPhoto && app.lastId ? root.querySelector(`[data-id="${CSS.escape(app.lastId)}"]`) : null;
  if (tile) {
    tile.scrollIntoView({ block: 'center' });
    tile.focus({ preventScroll: true });
  } else {
    window.scrollTo(0, 0);
  }
}

document.addEventListener('keydown', (e) => {
  if (root.dataset.view !== 'photo' || e.altKey || e.ctrlKey || e.metaKey) return;
  const key = { ArrowLeft: 'prev', ArrowRight: 'next', Escape: 'back' }[e.key];
  if (!key) return;
  if (key === 'back') { root.querySelector('.g-back')?.click(); return; }
  const link = root.querySelector(`a.g-arrow--${key}`);
  if (link) { e.preventDefault(); link.click(); }
});

async function boot() {
  try {
    app.photos = sortPhotos(await loadPhotos('data/photos.json'));
  } catch (e) {
    root.replaceChildren(h('p', { class: 'g-none' }, `写真の一覧を読めませんでした。再読み込みしてください。（${e.message}）`));
    return;
  }
  // お題の題名はおまけ。読めなくても写真は見せる
  try {
    const res = await fetch('../games/shutterbiyori/data/themes.json');
    if (res.ok) app.themes = new Map((await res.json()).themes.map((t) => [t.id, t.title]));
  } catch { /* 題名なしで ID を出す */ }
  window.addEventListener('hashchange', render);
  render();
}

boot();
