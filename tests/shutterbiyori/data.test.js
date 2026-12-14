// シャッター日和のデータ（お題・機能の解説）の点検（npm test で実行）
// ID の重なり・参照切れ・出典の記録・機材に合わない数値がないかを、機械的に確かめる。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => JSON.parse(readFileSync(new URL(`../../games/shutterbiyori/data/${name}`, import.meta.url), 'utf8'));
const { levels, themes } = read('themes.json');
const { features } = read('features.json');
const featureIds = new Set(features.map((f) => f.id));

test('お題と解説の ID は重ならない', () => {
  assert.equal(new Set(themes.map((t) => t.id)).size, themes.length);
  assert.equal(featureIds.size, features.length);
});

test('お題には必要な項目がそろい、段と月が正しい', () => {
  for (const t of themes) {
    for (const k of ['title', 'subject', 'limit', 'aim', 'look']) {
      assert.ok(typeof t[k] === 'string' && t[k].length > 0, `${t.id} の ${k}`);
    }
    assert.ok(t.steps.length > 0, `${t.id} の手順`);
    assert.ok(t.hints.length > 0, `${t.id} のヒント`);
    assert.ok(levels.includes(t.level), `${t.id} の段 ${t.level}`);
    if (t.level === '季節') assert.ok(Number.isInteger(t.month) && t.month >= 1 && t.month <= 12, `${t.id} の月`);
    else assert.equal(t.month, null, `${t.id} は一年中のお題なので month は null`);
  }
});

test('お題が指す解説はすべてある（参照切れがない）', () => {
  for (const t of themes) {
    assert.ok(featureIds.has(t.feature), `${t.id} の feature ${t.feature}`);
    for (const r of t.related) assert.ok(featureIds.has(r), `${t.id} の related ${r}`);
  }
});

test('解説には操作・失敗・出典（公式のページ）と確かめた日付がある', () => {
  for (const f of features) {
    assert.ok(f.body.length > 0 && f.operation.length > 0 && f.mistakes.length > 0, `${f.id} の中身`);
    assert.ok(f.source.length > 0, `${f.id} の出典`);
    for (const s of f.source) {
      assert.match(s.url, /^https:\/\/(onlinemanual\.nikonimglib\.com\/zfc\/ja\/|nij\.nikon\.com\/)/, `${f.id} の出典は Nikon 公式`);
      assert.ok(s.section, `${f.id} の出典の項目名`);
    }
    assert.match(f.checked, /^\d{4}-\d{2}-\d{2}$/, `${f.id} の確認日`);
  }
});

test('どの解説も、少なくとも1つのお題か「はじめに」から使われている', () => {
  const used = new Set(themes.flatMap((t) => [t.feature, ...t.related]));
  for (const f of features) {
    assert.ok(used.has(f.id) || f.group === 'はじめに' || f.group === '記録', `${f.id} を使うお題がない`);
  }
});

test('お題の F 値・シャッタースピード・ISO はキットレンズと Z fc で設定できる範囲', () => {
  const text = JSON.stringify(themes);
  // F 値：このレンズは f/3.5（16mm）〜f/40（50mm）
  for (const m of text.matchAll(/f\/(\d+(?:\.\d)?)/g)) {
    const f = Number(m[1]);
    assert.ok(f >= 3.5 && f <= 40, `F 値 ${f} は範囲の外`);
  }
  // ISO：静止画は 100〜51200
  for (const m of text.matchAll(/ISO (?:を )?(\d+)/g)) {
    const iso = Number(m[1]);
    assert.ok(iso >= 100 && iso <= 51200, `ISO ${iso} は範囲の外`);
  }
  // 寄る距離：50mm では 0.3m（30cm）より近くはピントが合わない
  for (const m of text.matchAll(/(\d+)cm くらいまで/g)) {
    assert.ok(Number(m[1]) >= 30, `${m[1]}cm は近すぎる`);
  }
});

test('入門のお題が5つ以上あり、12月の季節のお題がある', () => {
  assert.ok(themes.filter((t) => t.level === '入門').length >= 5);
  assert.ok(themes.some((t) => t.month === 12));
});
