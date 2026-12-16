import {validFavorite} from '../systems/gyms.js';
import {validRecord} from '../systems/metrics.js';
// ============================================================
// 記録の書き出し・読み込み（設計書 docs/climbtrack-design.md 3.8）
//
// - 記録（セッション・課題・投稿）と設定を、1つの JSON ファイルにする
// - 動画は大きいので書き出しに入れない。元の動画は iPhone のカメラロールに残す前提（段階1）
// - ファイルの形にも版番号（BACKUP_FORMAT）を付ける。形を変えたら版を上げ、
//   古い版のファイルを今の形に直す関数を MIGRATIONS に足す
//
// ここは画面やファイルの操作をせず、「データ ⇔ 文字列」の変換だけを受け持つ（テストしやすくするため）。
// ============================================================

import { STORE_NAMES } from './db.js';

export const BACKUP_APP = 'climbtrack';
export const BACKUP_FORMAT = 5;
/** 書き出しに入れる保存先（動画は入れない） */
export const BACKUP_STORES = STORE_NAMES.filter((s) => s !== 'videos');

/** 版 N のファイルを版 N+1 に直す関数 */
const MIGRATIONS = {1: data=>({...data,format:2}), 2: data=>({...data,format:3}), 3: data=>({...data,format:4}), 4: data=>({...data,format:5})};

function validWall(wall){
  return wall && typeof wall.photo==='string' && /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(wall.photo) &&
    Array.isArray(wall.marks) && wall.marks.every(m=>m && ['スタート','ゴール','手','足'].includes(m.kind) &&
      [m.x,m.y].every(v=>Number.isFinite(v)&&v>=0&&v<=1));
}

/**
 * 書き出す。db の記録と設定から、JSON の文字列を作る。
 * @param {object} db  openDB() で開いたもの
 * @param {object} [settings]  設定（文字の大きさなど）
 * @param {number} [now]
 */
export async function exportBackup(db, settings = {}, now = Date.now()) {
  const stores = {};
  for (const s of BACKUP_STORES) stores[s] = await db.getAll(s);
  const data = {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    dbVersion: db.version,
    exportedAt: new Date(now).toISOString(),
    settings: structuredClone(settings),
    stores,
  };
  return JSON.stringify(data, null, 2);
}

/**
 * 読み込んだ文字列を調べて、今の形のデータにする。失敗したら、理由を書いた例外を出す。
 * 戻り値：{ settings, stores, counts, exportedAt }
 */
export function parseBackup(text) {
  const s = String(text ?? '').trim();
  if (!s) throw new Error('ファイルが空です。');
  let raw;
  try {
    raw = JSON.parse(s);
  } catch {
    throw new Error('ファイルを読み取れませんでした。climbtrack で書き出したファイル（.json）を選んでください。');
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('ファイルの形が正しくありません。');
  if (raw.app !== BACKUP_APP) throw new Error('climbtrack の記録のファイルではないようです。');
  if (typeof raw.format !== 'number') throw new Error('ファイルの版番号がありません。');
  if (raw.format > BACKUP_FORMAT) {
    throw new Error(`このファイルは新しい版（v${raw.format}）のアプリで書き出されています。アプリを最新にしてから読み込んでください。`);
  }
  let data = raw;
  while (data.format < BACKUP_FORMAT) {
    const step = MIGRATIONS[data.format];
    if (!step) throw new Error(`ファイルの版 v${data.format} からの変換が見つかりません。`);
    data = step(data);
  }

  const stores = {};
  const counts = {};
  const given = data.stores && typeof data.stores === 'object' ? data.stores : {};
  for (const name of Object.keys(given)) {
    if (!BACKUP_STORES.includes(name)) throw new Error(`知らない記録の種類「${name}」が入っています。`);
  }
  for (const name of BACKUP_STORES) {
    const list = given[name] ?? [];
    if (name==='favorites' && Array.isArray(list) && !list.every(validFavorite)) throw new Error('お気に入りの形式が正しくありません。');
    if (['goals','measurements'].includes(name) && Array.isArray(list) && list.some(r=>!validRecord(name,r))) throw new Error('能力測定・目標の形式が正しくありません。');
    if (name === 'pain' && Array.isArray(list) && list.some(day =>
      !Array.isArray(day?.items) || day.items.some(p => !p || typeof p.site !== 'string' ||
        typeof p.kind !== 'string' || !Number.isInteger(p.score) || p.score < 0 || p.score > 10))) {
      throw new Error('痛みの記録の形式が正しくありません。');
    }
    if (!Array.isArray(list)) throw new Error(`「${name}」の中身が正しくありません。`);
    const ids = new Set();
    for (const r of list) {
      if (!r || typeof r !== 'object' || Array.isArray(r) || typeof r.id !== 'string' || !r.id) {
        throw new Error(`「${name}」に id のない記録があります。`);
      }
      if (name==='problems' && 'wall' in r && !validWall(r.wall)) throw new Error('課題カードの写真または印が不正です。');
      if (ids.has(r.id)) throw new Error(`「${name}」に同じ id（${r.id}）の記録が2つあります。`);
      ids.add(r.id);
    }
    stores[name] = list;
    counts[name] = list.length;
  }
  const settings = data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings) ? data.settings : {};
  return { settings, stores, counts, exportedAt: data.exportedAt ?? null };
}

/**
 * 読み込んだデータで、db の記録を入れ替える（動画はそのまま残す）。
 * 全部入れ替わるか、何も変わらないかのどちらか。
 */
export async function applyBackup(db, parsed) {
  await db.replace(parsed.stores);
}

/** 書き出すファイルの名前（climbtrack-20261214.json） */
export function backupFileName(now = Date.now()) {
  const d = new Date(now);
  const p = (n) => String(n).padStart(2, '0');
  return `climbtrack-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.json`;
}
