// ギャラリーの並べ方・絞り込み・表示の文字（gallery/js/photos.js）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sortPhotos, allTags, filterByTag, neighbors, formatMonth, settingsRows, settingsLine,
  themeHref, imgSrc, altText, parseHash,
} from '../../gallery/js/photos.js';

const P = (id, month, tags = [], extra = {}) => ({ id, month, tags, title: '', ...extra });

test('新しい年月が先。同じ年月の中は photos.json の順のまま', () => {
  const list = [P('a', '2026-11'), P('b', '2026-12'), P('c', '2026-11'), P('d', '2026-12'), P('e', '2027-01')];
  assert.deepEqual(sortPhotos(list).map((p) => p.id), ['e', 'b', 'd', 'a', 'c']);
});

test('タグは多い順に並び、タグで絞り込める', () => {
  const list = [P('a', '2026-12', ['冬', '空']), P('b', '2026-12', ['冬']), P('c', '2026-12', ['花'])];
  assert.deepEqual(allTags(list), [{ tag: '冬', n: 2 }, { tag: '花', n: 1 }, { tag: '空', n: 1 }].sort((x, y) => y.n - x.n || x.tag.localeCompare(y.tag, 'ja')));
  assert.deepEqual(filterByTag(list, '冬').map((p) => p.id), ['a', 'b']);
  assert.equal(filterByTag(list, null).length, 3);
});

test('前後の写真：端では null', () => {
  const list = [P('a', '2026-12'), P('b', '2026-12'), P('c', '2026-12')];
  assert.deepEqual(neighbors(list, 'b'), { index: 1, prev: list[0], next: list[2] });
  assert.equal(neighbors(list, 'a').prev, null);
  assert.equal(neighbors(list, 'c').next, null);
  assert.equal(neighbors(list, 'x').index, -1);
});

test('撮影日は年月まで', () => {
  assert.equal(formatMonth('2026-12'), '2026年12月');
  assert.equal(formatMonth('2027-04'), '2027年4月');
  assert.equal(formatMonth('2026-12-14'), '');
});

test('撮影の設定は読めた項目だけ出す', () => {
  const p = P('a', '2026-12', [], { camera: 'Z fc', lens: '', f: 6.3, shutter: '1/250', iso: 400, focal: 50 });
  assert.deepEqual(settingsRows(p), [
    ['カメラ', 'Z fc'], ['絞り', 'f/6.3'], ['シャッタースピード', '1/250 秒'], ['ISO 感度', 'ISO 400'],
    ['焦点距離', '50mm'], ['撮影', '2026年12月'],
  ]);
  assert.equal(settingsLine(p), 'f/6.3 · 1/250 · ISO 400');
});

test('お題へのリンク・画像の場所・読み上げの文・URL の #', () => {
  assert.equal(themeHref('t01'), '../games/shutterbiyori/#theme/t01');
  assert.equal(imgSrc({ id: '2026-12-abc123' }, 's'), 'img/2026-12-abc123-s.webp');
  assert.equal(imgSrc({ id: '2026-12-abc123' }, 'l', 'gallery/'), 'gallery/img/2026-12-abc123-l.webp');
  assert.equal(altText(P('a', '2026-12')), '無題の写真（2026年12月）');
  assert.equal(altText(P('a', '2026-12', [], { title: '冬の朝' })), '冬の朝（2026年12月）');
  assert.deepEqual(parseHash(''), { view: 'list', tag: null });
  assert.deepEqual(parseHash(`#tag/${encodeURIComponent('冬')}`), { view: 'list', tag: '冬' });
  assert.deepEqual(parseHash('#photo/2026-12-abc123'), { view: 'photo', id: '2026-12-abc123' });
  assert.deepEqual(parseHash('#photo/'), { view: 'list', tag: null });
});
