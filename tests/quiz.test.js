// 出題のテスト（npm test で実行）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeQuestion } from '../games/tongtian/js/systems/quiz.js';
import { skillsOf } from '../games/tongtian/js/core/data.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../games/tongtian/data/floor1/${f}`, import.meta.url), 'utf8'));
const words = load('vocab.json').map((it) => ({ ...it, kind: 'word' }));
const sylls = load('syllables.json').map((it) => ({ ...it, kind: 'syllable' }));
const all = [...sylls, ...words];

let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

test('すべての項目・スキルで、4択・正解が1つ・選択肢が重ならない問題が作れる', () => {
  for (const item of all) {
    for (const skill of skillsOf(item)) {
      for (let k = 0; k < 20; k++) {
        const q = makeQuestion(item, skill, { learned: all.slice(0, 6), all }, rand);
        assert.equal(q.choices.length, 4, `${item.hanzi}/${skill}`);
        const labels = q.choices.map((c) => c.label);
        assert.equal(new Set(labels).size, 4, `${item.hanzi}/${skill}: ${labels}`);
        assert.ok(q.answer >= 0 && q.answer < 4);
      }
    }
  }
});

test('正解の選択肢が正しい中身になっている', () => {
  const nihao = words.find((w) => w.hanzi === '你好');
  const pool = { learned: [], all };
  const m = makeQuestion(nihao, 'meaning', pool, rand);
  assert.equal(m.choices[m.answer].label, 'こんにちは');
  const w = makeQuestion(nihao, 'writing', pool, rand);
  assert.equal(w.choices[w.answer].label, '你好');
  const r = makeQuestion(nihao, 'reading', pool, rand);
  assert.equal(r.choices[r.answer].label, 'nǐ hǎo');
  const ma3 = sylls.find((s) => s.hanzi === '马');
  const t = makeQuestion(ma3, 'tone', pool, rand);
  assert.equal(t.choices[t.answer].tone, 3);
});

test('読みの問題は、声調だけ違う選択肢を優先する', () => {
  const zaijian = words.find((w) => w.hanzi === '再见');
  const q = makeQuestion(zaijian, 'reading', { learned: [], all }, rand);
  const strip = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s/g, '');
  for (const c of q.choices) assert.equal(strip(c.label), 'zaijian');
});

test('学んだ項目が3つ以上あれば、まちがいの選択肢は学んだ項目から出す', () => {
  const learned = words.slice(0, 5);
  const target = learned[0];
  const labels = new Set(learned.map((w) => w.hanzi));
  for (let k = 0; k < 20; k++) {
    const q = makeQuestion(target, 'writing', { learned, all }, rand);
    for (const c of q.choices) assert.ok(labels.has(c.label), c.label);
  }
});
