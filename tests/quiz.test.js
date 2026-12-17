// 出題のテスト（npm test で実行）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { solvePuzzle } from '../games/tongtian/js/systems/explore.js';
import { createNewSave } from '../games/tongtian/js/core/state.js';
import { makeQuestion, sameGrouping, shuffledEntries } from '../games/tongtian/js/systems/quiz.js';
import { skillsOf, buildItems } from '../games/tongtian/js/core/data.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../games/tongtian/data/floor1/${f}`, import.meta.url), 'utf8'));
const built = buildItems({ vocab: load('vocab.json'), syllables: load('syllables.json'), hanzi: load('hanzi.json'), grammar: load('grammar.json') });
const words = [...built.values()].filter((it) => it.kind === 'word');
const sylls = [...built.values()].filter((it) => it.kind === 'syllable');
const all = [...built.values()];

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

// ------------------------------------------------------------
// 段階3で足した問題の形
// ------------------------------------------------------------

test('2音節の声調：正しい組み合わせが1つ。3声＋3声と2声＋3声は同じ問題に並ばない', () => {
  const pair = { id: 'p33', kind: 'syllable', hanzi: '你好', pinyin: 'nǐ hǎo', pinyinNum: 'ni3 hao3', tones: [3, 3], meaning: ['こんにちは'] };
  const pair23 = { ...pair, id: 'p23', hanzi: '没有', pinyin: 'méi yǒu', pinyinNum: 'mei2 you3', tones: [2, 3] };
  for (let k = 0; k < 50; k++) {
    for (const it of [pair, pair23]) {
      const q = makeQuestion(it, 'tone', { learned: [], all: [] }, rand);
      assert.equal(q.choices.length, 4);
      assert.deepEqual(q.choices[q.answer].tones, it.tones);
      const keys = q.choices.map((c) => c.tones.join('-'));
      assert.equal(new Set(keys).size, 4);
      assert.ok(!(keys.includes('3-3') && keys.includes('2-3')), keys.join(' '));
    }
  }
});

test('聞き分け：まぎらわしい音（confuse）が選択肢に入る', () => {
  const zhi = { id: 'zhi', kind: 'syllable', hanzi: '知', pinyin: 'zhī', pinyinNum: 'zhi1', tone: 1, meaning: ['知る'], confuse: ['zi1', 'chi1', 'ci1'] };
  assert.ok(skillsOf(zhi).includes('hear'));
  const q = makeQuestion(zhi, 'hear', { learned: [], all: [] }, rand);
  assert.equal(q.choices[q.answer].label, 'zhī');
  assert.deepEqual(q.choices.map((c) => c.label).sort(), ['chī', 'cī', 'zhī', 'zī'].sort());
});

test('語順：正しい並びが1つ、まちがいは同じ語の並べ替え。答え合わせは練習文を見せる', () => {
  const g = built.get('f1-g-01');
  assert.deepEqual(skillsOf(g), ['order']);
  for (let k = 0; k < 30; k++) {
    const q = makeQuestion(g, 'order', { learned: [], all: [] }, rand);
    const drill = g.drills.find((d) => d.ja === q.prompt.text);
    assert.ok(drill);
    assert.equal(q.choices[q.answer].label, drill.tokens.join(' '));
    assert.equal(new Set(q.choices.map((c) => c.label)).size, 4);
    for (const c of q.choices) assert.deepEqual(c.label.split(' ').sort(), [...drill.tokens].sort());
    assert.equal(q.reveal.hanzi, drill.zh);
  }
});

test('漢字：意味と書き分けを鍛え、語と同じ字でも選択肢が重ならない', () => {
  const h = built.get('f1-h-0002');
  assert.deepEqual(skillsOf(h), ['meaning', 'writing']);
  const q = makeQuestion(h, 'writing', { learned: all, all }, rand);
  assert.equal(q.choices[q.answer].label, '好');
  assert.equal(new Set(q.choices.map((c) => c.label)).size, 4);
});

test('読みの選択肢は、正解と同じ区切り・大文字になる（形で答えが分からない）', () => {
  assert.equal(sameGrouping('xiè xiē', 'xièxie'), 'xièxiē');
  assert.equal(sameGrouping('bú kè qì', 'bù kèqi'), 'bú kèqì');
  assert.equal(sameGrouping('nǐ hǎo', 'nǐ hǎo'), 'nǐ hǎo');
  assert.equal(sameGrouping('zhòng guó', 'Zhōngguó'), 'Zhòngguó');
  for (const item of words.filter((w) => w.pinyin.includes(' ') || w.pinyinNum.includes(' '))) {
    const q = makeQuestion(item, 'reading', { learned: words, all }, rand);
    const shape = (p) => p.split(' ').length;
    for (const c of q.choices.filter((c) => c.label !== item.pinyin)) {
      if (c.label.replace(/\s/g, '').length === item.pinyin.replace(/\s/g, '').length) assert.equal(shape(c.label), shape(item.pinyin), `${item.hanzi}: ${c.label}`);
    }
  }
});

test('1音節の声調はどの位置でも正しい声調を採点する', () => {
  for (const tone of [1, 2, 3, 4]) {
    const positions = new Set();
    for (const n of [0, 1, 2, 3]) {
      const q = makeQuestion({ tone }, 'tone', {}, () => (n + 0.5) / 4);
      assert.equal(q.choices[q.answer].tone, tone);
      positions.add(q.answer);
    }
    assert.ok(positions.size > 1);
  }
});

test('探索の謎解きは表示順が変わっても元の答えで判定し、報酬は一度だけ', () => {
  const puzzles = load('map.json').areas.flatMap(a => a.objects).filter(o => o.choices);
  assert.ok(puzzles.length);
  for (const o of puzzles) {
    const original = [...o.choices];
    const positions = new Set();
    for (const a of [0, 1, 2]) for (const b of [0, 1]) {
      const draws = [a / 3, b / 2];
      const entries = shuffledEntries(o.choices, () => draws.shift());
      positions.add(entries.findIndex(([i]) => i === o.answer));
      const state = createNewSave();
      for (const [i, choice] of entries) {
        assert.equal(choice, original[i]);
        assert.equal(solvePuzzle(state, o, i).correct, i === o.answer);
      }
      assert.equal(state.explore.tries[o.id], 2);
      assert.equal(solvePuzzle(state, o, o.answer).reward, null);
    }
    assert.equal(positions.size, 3);
    assert.deepEqual(o.choices, original);
  }
});
