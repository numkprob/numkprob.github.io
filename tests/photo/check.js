// 公開する写真の点検（設計書 4.3・5.4）。public.test.js と export.test.js から使う。
// gallery/img/ の WebP に撮影情報（EXIF・XMP・色の情報）が残っていないこと、
// photos.json に位置・時刻・製造番号・作者名の項目がないことを、機械的に確かめる。
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { FIELDS, hasBeforeImage, isRecipeStep } from '../../gallery/js/photos.js';

/** WebP の中で、画像のほかにあってはいけない部分 */
export const META_CHUNKS = ['EXIF', 'XMP ', 'ICCP'];

/** 見つかってはいけない項目の名前（位置・時刻・製造番号・作者名など） */
export const FORBIDDEN_KEY = /gps|lat|lon|geo|locat|place|date|time|serial|artist|author|owner|copyright|maker/i;

/** WebP（RIFF）を読み、部分の名前と画像の大きさを返す */
export function inspectWebp(buf) {
  if (buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WEBP') {
    throw new Error('WebP ではありません');
  }
  const chunks = [];
  let width = null; let height = null;
  let pos = 12;
  while (pos + 8 <= buf.length) {
    const name = buf.toString('latin1', pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    const d = pos + 8;
    chunks.push(name);
    if (name === 'VP8X') {
      width = 1 + buf.readUIntLE(d + 4, 3);
      height = 1 + buf.readUIntLE(d + 7, 3);
    } else if (name === 'VP8 ' && width === null) {
      width = buf.readUInt16LE(d + 6) & 0x3fff;
      height = buf.readUInt16LE(d + 8) & 0x3fff;
    } else if (name === 'VP8L' && width === null) {
      const bits = buf.readUInt32LE(d + 1);
      width = 1 + (bits & 0x3fff);
      height = 1 + ((bits >> 14) & 0x3fff);
    }
    pos = d + size + (size & 1);
  }
  const text = buf.toString('latin1');
  return {
    chunks, width, height,
    hasExifMarker: text.includes('Exif\0\0'),
    hasXmp: text.includes('<x:xmpmeta') || text.includes('ns.adobe.com/xap'),
  };
}

/** 入れ子の中まで、項目の名前を全部集める */
function allKeys(v, out = []) {
  if (Array.isArray(v)) v.forEach((x) => allKeys(x, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { out.push(k); allKeys(x, out); }
  return out;
}

/**
 * ギャラリーのフォルダ（gallery/ か、テストで書き出した先）を点検し、問題の一覧を返す。
 * themeIds を渡すと、お題の参照切れも見る。
 */
export function checkGallery(dir, { themeIds = null } = {}) {
  const problems = [];
  const doc = JSON.parse(readFileSync(join(dir, 'data', 'photos.json'), 'utf8'));
  const photos = doc.photos;
  if (!Array.isArray(photos)) return ['photos.json に photos の並びがありません'];

  for (const k of allKeys(doc)) if (FORBIDDEN_KEY.test(k)) problems.push(`photos.json に位置・時刻などの項目「${k}」があります`);

  const ids = new Set();
  const beforeIds = new Set();
  for (const p of photos) {
    const at = `写真 ${p.id}`;
    for (const k of Object.keys(p)) if (!FIELDS.includes(k)) problems.push(`${at}：決めていない項目「${k}」があります`);
    if (!/^\d{4}-\d{2}-[0-9a-f]{6}$/.test(p.id ?? '')) problems.push(`${at}：ID の形が違います`);
    if (ids.has(p.id)) problems.push(`${at}：同じ写真が2回入っています`);
    ids.add(p.id);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(p.month ?? '')) problems.push(`${at}：撮影の年月（month）は「年-月」まで`);
    for (const [k, v] of Object.entries(p)) {
      if (k === 'id') continue; // ID は「年-月-6桁」の形を上で確かめている
      if (typeof v === 'string' && /\d{4}[:\-/]\d{1,2}[:\-/]\d{1,2}|\d{1,2}:\d{2}:\d{2}/.test(v)) {
        problems.push(`${at}：${k} に日付か時刻が入っています`);
      }
    }
    if (!Array.isArray(p.tags) || p.tags.some((t) => typeof t !== 'string' || !t)) problems.push(`${at}：tags は文字の並び`);
    if (p.theme !== null && themeIds && !themeIds.has(p.theme)) problems.push(`${at}：お題 ${p.theme} がシャッター日和にありません`);
    const recipe = p.recipe;
    const images = [['l', 2000, p], ['s', 600]];
    if (recipe !== undefined && recipe !== null) {
      if (typeof recipe !== 'object' || Array.isArray(recipe) || Object.keys(recipe).some((key) => !['before', 'steps'].includes(key))) {
        problems.push(`${at}：recipe は steps と before を登録できます`);
      } else {
        if (recipe.steps !== undefined && (!Array.isArray(recipe.steps) || !recipe.steps.every(isRecipeStep))) {
          problems.push(`${at}：加工レシピの各行は項目名と値の組にしてください`);
        }
        if (recipe.before !== undefined) {
          if (!hasBeforeImage(recipe.before) || Object.keys(recipe.before).some((key) => !['w', 'h'].includes(key))) {
            problems.push(`${at}：加工前画像の w・h が正しくありません`);
          } else {
            images.push(['before', 2000, recipe.before]);
            beforeIds.add(p.id);
          }
        }
      }
    }
    for (const [size, max, dimensions] of images) {
      const file = join(dir, 'img', `${p.id}-${size}.webp`);
      if (!existsSync(file)) { problems.push(`${at}：${p.id}-${size}.webp がありません`); continue; }
      const info = inspectWebp(readFileSync(file));
      const left = info.chunks.filter((c) => META_CHUNKS.includes(c));
      if (left.length) problems.push(`${p.id}-${size}.webp に撮影情報などが残っています（${left.join(', ')}）`);
      if (info.hasExifMarker || info.hasXmp) problems.push(`${p.id}-${size}.webp の中に EXIF か XMP の印があります`);
      if (Math.max(info.width, info.height) > max) problems.push(`${p.id}-${size}.webp が大きすぎます（長い辺 ${max}px まで）`);
      if (dimensions && (info.width !== dimensions.w || info.height !== dimensions.h)) {
        problems.push(`${at}：w・h が ${size} の画像と合いません`);
      }
    }
  }

  // img/ には、photos.json にある写真の WebP だけを置く（元の JPEG や消し忘れを置かない）
  const imgDir = join(dir, 'img');
  if (existsSync(imgDir)) {
    for (const name of readdirSync(imgDir)) {
      if (name.startsWith('.')) continue;
      const m = /^(.+)-(l|s|before)\.webp$/.exec(name);
      if (!m) problems.push(`img/${name}：WebP の写真のほかは置かない`);
      else if (!(m[2] === 'before' ? beforeIds : ids).has(m[1])) problems.push(`img/${name}：photos.json にない写真です`);
    }
  }
  return problems;
}
