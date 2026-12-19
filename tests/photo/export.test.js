// tools/photo-export.py の点検（設計書 4.2・4.3・5.4）。
// GPS・撮影時刻・製造番号・作者名・色の情報を入れた小さな JPEG をその場で作り、
// 書き出した WebP と photos.json に、それらが一切残らないことを確かめる。
// Python と Pillow がない PC では飛ばす。
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkGallery } from './check.js';

const TOOL = fileURLToPath(new URL('../../tools/photo-export.py', import.meta.url));
const MAKE = fileURLToPath(new URL('./make_gps_jpeg.py', import.meta.url));
const ENV = { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' };

const py = (args) => spawnSync('python', args, { encoding: 'utf8', env: ENV });
const hasPillow = py(['-c', 'from PIL import features; assert features.check("webp")']).status === 0;
const skip = hasPillow ? false : 'Python と Pillow（WebP 対応）がないので飛ばす';

let dir; let src; let out;
const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const photosOf = () => JSON.parse(readFileSync(join(out, 'data', 'photos.json'), 'utf8')).photos;

// 元の JPEG に入れた、表に出てはいけない文字（make_gps_jpeg.py と同じ）
const SECRETS = ['TEST AUTHOR NAME', 'TEST COPYRIGHT', '9876543', '15:30', '2026:12:14', '2026-12-14', 'NIKON CORPORATION'];

before(() => {
  if (skip) return;
  dir = mkdtempSync(join(tmpdir(), 'photo-export-test-'));
  src = join(dir, 'src');
  out = join(dir, 'gallery');
});
after(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

test('テスト用の JPEG には GPS・製造番号・作者名・色の情報が本当に入っている（前提）', { skip }, () => {
  // 縦に構えて撮った小さい写真（向き 6）と、横の大きい写真
  for (const [name, w, h, o] of [['DSC_0001.JPG', 300, 200, 6], ['DSC_0002.JPG', 2400, 1600, 1]]) {
    const r = py([MAKE, join(src, name), String(w), String(h), String(o)]);
    assert.equal(r.status, 0, r.stderr);
    const info = JSON.parse(r.stdout);
    assert.deepEqual([info.hasGps, info.hasSerial, info.hasArtist, info.hasIcc], [true, true, true, true]);
  }
});

test('書き出した WebP に撮影情報がなく、photos.json は表示用の設定と年月だけ', { skip }, () => {
  const before1 = sha(join(src, 'DSC_0001.JPG'));
  const r = py([TOOL, src, '--out', out]);
  assert.equal(r.status, 0, r.stderr + r.stdout);

  assert.deepEqual(checkGallery(out), []);
  assert.equal(sha(join(src, 'DSC_0001.JPG')), before1, '元の JPEG は書き換えない');

  const photos = photosOf();
  assert.equal(photos.length, 2);
  const p1 = photos.find((p) => p.h === 300);
  assert.ok(p1, '縦の写真は縦のまま（向きを直してから書き出す）');
  assert.equal(p1.w, 200);
  const p2 = photos.find((p) => p.w === 2000);
  assert.ok(p2, '大きい写真は長い辺 2000px に縮める');
  assert.equal(p2.h, 1333);
  assert.deepEqual(
    { month: p2.month, camera: p2.camera, lens: p2.lens, f: p2.f, shutter: p2.shutter, iso: p2.iso, focal: p2.focal },
    { month: '2026-12', camera: 'Z fc', lens: 'NIKKOR Z DX 16-50mm f/3.5-6.3 VR', f: 6.3, shutter: '1/250', iso: 400, focal: 50 },
  );
  assert.deepEqual(
    { title: p2.title, note: p2.note, theme: p2.theme, tags: p2.tags, recipe: p2.recipe },
    { title: '', note: '', theme: null, tags: [], recipe: null },
    '題名・ひとこと・お題・タグは空欄で入れる',
  );

  // GPS の値・時刻・製造番号・作者名が、どこにも出ていない
  const json = readFileSync(join(out, 'data', 'photos.json'), 'latin1');
  for (const s of SECRETS) assert.ok(!json.includes(s), `photos.json に「${s}」がない`);
  for (const name of readdirSync(join(out, 'img'))) {
    const bytes = readFileSync(join(out, 'img', name)).toString('latin1');
    for (const s of SECRETS) assert.ok(!bytes.includes(s), `${name} に「${s}」がない`);
  }
});

test('同じ写真を2回入れない。作り直しても作者が書いた題名は残る', { skip }, () => {
  const again = py([TOOL, src, '--out', out]);
  assert.equal(again.status, 0, again.stderr);
  assert.equal(photosOf().length, 2);
  assert.match(again.stdout, /もう入っています/);

  // 作者が題名とタグを書き足したあとで、画像を作り直す
  const file = join(out, 'data', 'photos.json');
  const doc = JSON.parse(readFileSync(file, 'utf8'));
  doc.photos[0].title = 'テストの題名';
  doc.photos[0].tags = ['冬'];
  writeFileSync(file, JSON.stringify(doc, null, 2));
  const re = py([TOOL, src, '--out', out, '--replace']);
  assert.equal(re.status, 0, re.stderr);
  const photos = photosOf();
  assert.equal(photos.length, 2);
  assert.equal(photos.find((p) => p.id === doc.photos[0].id).title, 'テストの題名');
  assert.deepEqual(photos.find((p) => p.id === doc.photos[0].id).tags, ['冬']);
  assert.deepEqual(checkGallery(out), []);
});

test('加工前は比較用の画像として登録し、調整値と原本を残す', { skip }, () => {
  const clean = join(src, 'DSC_0002.JPG');
  const before = join(src, 'DSC_0001.JPG');
  const originalHash = sha(before);
  const file = join(out, 'data', 'photos.json');
  const doc = JSON.parse(readFileSync(file, 'utf8'));
  const photo = doc.photos.find((p) => p.w === 2000);
  photo.recipe = { steps: [['露出補正', '+0.3 EV']] };
  writeFileSync(file, JSON.stringify(doc));

  const result = py([TOOL, clean, '--before', before, '--replace', '--out', out]);
  assert.equal(result.status, 0, result.stderr);
  const registered = photosOf().find((p) => p.id === photo.id);
  assert.deepEqual(registered.recipe, { steps: photo.recipe.steps, before: { w: 200, h: 300 } });
  assert.equal(photosOf().length, 2);
  assert.equal(sha(before), originalHash);
  assert.deepEqual(checkGallery(out), []);

  const path = join(out, 'img', photo.id + '-before.webp');
  rmSync(path);
  assert.ok(checkGallery(out).some((problem) => problem.includes(photo.id + '-before.webp')));
  const repeat = py([TOOL, clean, '--before', before, '--replace', '--out', out]);
  assert.equal(repeat.status, 0, repeat.stderr);
  assert.deepEqual(checkGallery(out), []);
});


test('点検は、撮影情報が残った WebP と位置の項目を見つけられる（点検そのものの確認）', { skip }, () => {
  // Pillow でわざと EXIF 付きの WebP を作り、photos.json に GPS の項目を足す
  const doc = JSON.parse(readFileSync(join(out, 'data', 'photos.json'), 'utf8'));
  const id = doc.photos[0].id;
  const bad = join(out, 'img', `${id}-s.webp`);
  const r = py(['-c', [
    'import sys', 'from PIL import Image',
    'src, dest = sys.argv[1], sys.argv[2]',
    'im = Image.open(src); im.save(dest, "WEBP", exif=im.info["exif"])',
  ].join('\n'), join(src, 'DSC_0002.JPG'), bad]);
  assert.equal(r.status, 0, r.stderr);
  doc.photos[0].gpsLatitude = 35.6;
  writeFileSync(join(out, 'data', 'photos.json'), JSON.stringify(doc, null, 2));
  const problems = checkGallery(out).join('\n');
  assert.match(problems, /撮影情報などが残っています（EXIF）/);
  assert.match(problems, /位置・時刻などの項目「gpsLatitude」/);
});
