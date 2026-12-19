// ============================================================
// ポートフォリオのトップの Gallery の区切り：全写真を新しい順に並べる（設計書 6章）
// ============================================================

import { h, loadPhotos } from './dom.js';
import { sortPhotos, altText, formatMonth, imgSrc } from './photos.js';

const box = document.getElementById('gallery-latest');

async function show() {
  if (!box) return;
  let photos;
  try {
    photos = sortPhotos(await loadPhotos('gallery/data/photos.json'));
  } catch {
    return; // 読めなければGallery へのリンクだけを残す
  }
  if (!photos.length) {
    box.replaceChildren(h('p', { class: 'latest__empty' },
      'まだ写真はありません。撮影練習アプリのお題で撮った写真が、ここに並びます。'));
    return;
  }
  box.replaceChildren(h('ul', { class: 'latest', tabindex: '0', 'aria-label': '写真一覧' }, photos.map((p) => h('li', {},
    h('a', { class: 'latest__item', href: `gallery/#photo/${encodeURIComponent(p.id)}` },
      h('img', { src: imgSrc(p, 's', 'gallery/'), alt: altText(p), loading: 'lazy', decoding: 'async', width: p.w, height: p.h }),
      h('span', { class: 'latest__cap' }, p.title || '無題', ' ', h('small', {}, formatMonth(p.month))))))));
}

show();
