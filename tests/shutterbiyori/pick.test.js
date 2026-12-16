// シャッター日和の「今日のお題」とお題の記録のテスト（npm test で実行）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dayKey, candidates, pickTheme, ensureToday, nextToday } from '../../games/shutterbiyori/js/systems/pick.js';
import { recordOf, setDone, setNote, doneCount, NOTE_MAX } from '../../games/shutterbiyori/js/systems/records.js';
import { createNewSave } from '../../games/shutterbiyori/js/core/state.js';

const d = JSON.parse(readFileSync(new URL('../../games/shutterbiyori/data/themes.json', import.meta.url), 'utf8'));
const DEC = new Date(2026, 11, 14, 9, 0).getTime(); // 2026年12月14日（端末の時刻）
const JUN = new Date(2027, 5, 1, 9, 0).getTime();
const byId = (id) => d.themes.find((t) => t.id === id);

test('日付の区切りは端末の日付', () => {
  assert.equal(dayKey(DEC), '2026-12-14');
  assert.equal(dayKey(new Date(2026, 11, 14, 23, 59).getTime()), '2026-12-14');
  assert.equal(dayKey(new Date(2026, 11, 15, 0, 1).getTime()), '2026-12-15');
});

test('はじめは、入門のお題と今月の季節のお題だけが候補', () => {
  const c = candidates(d.themes, d.levels, {}, 12);
  assert.ok(c.length > 0);
  for (const t of c) assert.ok(t.level === '入門' || t.month === 12, t.id);
  assert.ok(c.some((t) => t.month === 12));
});

test('ほかの月の季節のお題は出ない', () => {
  const c = candidates(d.themes, d.levels, {}, 6);
  assert.ok(c.some(t => t.month === 6));
  for (const t of c) assert.ok(t.month === null || t.month === 6, t.id);
});

test('入門を全部やると、基本のお題が候補になる。全部やったら全部からもう一度', () => {
  const records = {};
  for (const t of d.themes) if (t.level === '入門' || t.month === 6) records[t.id] = { done: true };
  const c = candidates(d.themes, d.levels, records, 6);
  assert.ok(c.length > 0);
  for (const t of c) assert.equal(t.level, '基本', t.id);

  for (const t of d.themes) records[t.id] = { done: true };
  const all = candidates(d.themes, d.levels, records, 6);
  assert.equal(all.length, d.themes.filter((t) => t.month === null || t.month === 6).length);
});

test('同じ日なら同じお題、やったお題は選ばれない', () => {
  const a = pickTheme({ themes: d.themes, levels: d.levels, records: {}, now: DEC });
  const b = pickTheme({ themes: d.themes, levels: d.levels, records: {}, now: DEC + 3600_000 });
  assert.equal(a, b);
  const c = pickTheme({ themes: d.themes, levels: d.levels, records: { [a]: { done: true } }, now: DEC });
  assert.notEqual(c, a);
});

test('今日のお題はセーブに残り、その日のうちは「やった」を付けても変わらない', () => {
  const s = createNewSave(DEC);
  const id = ensureToday(s, d, DEC);
  assert.deepEqual(s.today, { day: '2026-12-14', id, skip: 0 });
  setDone(s, id, true, DEC);
  assert.equal(ensureToday(s, d, DEC + 60_000), id);
  // 次の日は選び直す（やったお題は避ける）
  const next = ensureToday(s, d, DEC + 86_400_000);
  assert.equal(s.today.day, '2026-12-15');
  assert.notEqual(next, id);
});

test('「別のお題」で、今と違うお題になる', () => {
  const s = createNewSave(DEC);
  const first = ensureToday(s, d, DEC);
  const second = nextToday(s, d, DEC);
  assert.notEqual(second, first);
  assert.equal(s.today.skip, 1);
  assert.ok(byId(second));
});

test('やった印とメモ', () => {
  const s = createNewSave(DEC);
  assert.deepEqual(recordOf(s, 't01'), { done: false, at: 0, note: '' });
  setNote(s, 't01', '背景が遠いとよくぼけた');
  setDone(s, 't01', true, DEC);
  assert.deepEqual(s.themes.t01, { done: true, at: DEC, note: '背景が遠いとよくぼけた' });
  setDone(s, 't01', false, DEC);
  assert.equal(s.themes.t01.done, false);
  assert.equal(s.themes.t01.note, '背景が遠いとよくぼけた', '印を外してもメモは残る');
  setNote(s, 't02', 'あ'.repeat(NOTE_MAX + 50));
  assert.equal(s.themes.t02.note.length, NOTE_MAX);
  setDone(s, 't03', true, DEC);
  assert.equal(doneCount(s, d.themes), 1);
});

test('毎月2題以上あり、基本を終えると応用と当月の季節だけが出る', () => {
  const records = {};
  for (const t of d.themes) if (['入門', '基本'].includes(t.level)) records[t.id] = { done: true };
  for (let m = 1; m <= 12; m++) {
    const pool = candidates(d.themes, d.levels, records, m);
    assert.ok(pool.filter(t => t.month === m).length >= 2);
    assert.ok(pool.some(t => t.level === '応用'));
    assert.ok(pool.every(t => t.level === '応用' || t.month === m));
  }
});
