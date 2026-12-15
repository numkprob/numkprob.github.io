// 公開するギャラリー（gallery/）の点検（設計書 4.3）。npm test で毎回実行する。
// 写真を足したら、コミットの前にこれが通ることを確かめる。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkGallery } from './check.js';
import { FIELDS } from '../../gallery/js/photos.js';

const GALLERY = fileURLToPath(new URL('../../gallery/', import.meta.url));
const themes = JSON.parse(readFileSync(new URL('../../games/shutterbiyori/data/themes.json', import.meta.url), 'utf8')).themes;

test('公開する画像に撮影情報（EXIF・GPS）がなく、photos.json に位置や時刻の項目がない', () => {
  const problems = checkGallery(GALLERY, { themeIds: new Set(themes.map((t) => t.id)) });
  assert.deepEqual(problems, []);
});

test('photos.json に書いてよい項目の一覧は、書き出しの道具とページで同じ', () => {
  const py = readFileSync(new URL('../../tools/photo-export.py', import.meta.url), 'utf8');
  const m = /^FIELDS = \[([^\]]+)\]/m.exec(py);
  assert.ok(m, 'photo-export.py に FIELDS がある');
  const pyFields = [...m[1].matchAll(/"([a-z]+)"/g)].map((x) => x[1]);
  assert.deepEqual(pyFields, FIELDS);
});
