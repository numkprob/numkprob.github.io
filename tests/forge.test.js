// 通天塔：漢字錬成工房（設計書 5.7 B、段階4-4）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNewSave } from '../games/tongtian/js/core/state.js';
import { buildItems } from '../games/tongtian/js/core/data.js';
import { newRecord } from '../games/tongtian/js/core/srs.js';
import {
  forgeOf, learnedGlyphs, formOf, LAST_FORM, refineSkill, refineQuestion, answerRefine, restart, suggestGlyph,
  findByParts, partShelf, compose, radicalsOf, radicalQuestion, learnRadical, radicalReady, partsQuestion,
  masteredGlyphs, buyUpgrade, COMPLETE_REWARD,
} from '../games/tongtian/js/systems/glyphForge.js';
import { ratesOf } from '../games/tongtian/js/systems/training.js';

const floor = (f) => JSON.parse(readFileSync(new URL(`../games/tongtian/data/floor1/${f}`, import.meta.url), 'utf8'));
const items = buildItems({ vocab: floor('vocab.json'), syllables: floor('syllables.json'), hanzi: floor('hanzi.json'), grammar: floor('grammar.json') });
const data = { items, forge: floor('forge.json') };
const T0 = Date.UTC(2026, 11, 14, 3);
const DAY = 86400000;
const rand = () => 0.42;
const id = (ch) => [...items.values()].find((x) => x.kind === 'hanzi' && x.hanzi === ch).id;

function learnedSave() {
  const s = createNewSave();
  s.story.flags.gumoJoined = true;
  for (const it of items.values()) if (it.kind === 'hanzi') s.srs[it.id] = { meaning: newRecord(T0), writing: newRecord(T0) };
  return s;
}

test('学んだ字だけが棚に並ぶ', () => {
  const s = createNewSave();
  assert.equal(learnedGlyphs(s, data).length, 0);
  s.srs[id('好')] = { meaning: newRecord(T0), writing: newRecord(T0) };
  assert.deepEqual(learnedGlyphs(s, data).map((g) => g.hanzi), ['好']);
});

test('錬成：正解で一段進み、簡体字まで行くと墨锭・甲骨片と铜钱', () => {
  const s = learnedSave();
  const hao = id('好');
  assert.equal(refineSkill(s, hao), 'meaning');
  assert.equal(answerRefine(s, hao, { correct: false, ms: 2000, skill: 'meaning', now: T0 }).advanced, false);
  assert.equal(formOf(s, hao), 0);
  let coins = 0;
  let last;
  for (let i = 0; i < LAST_FORM; i++) {
    const skill = refineSkill(s, hao);
    last = answerRefine(s, hao, { correct: true, ms: 2000, skill, now: T0 });
    coins += last.coins;
  }
  assert.equal(last.completed, true);
  assert.equal(formOf(s, hao), LAST_FORM);
  assert.equal(s.inventory.materials.moDing, COMPLETE_REWARD.materials.moDing);
  assert.equal(s.inventory.materials.jiaguPian, COMPLETE_REWARD.materials.jiaguPian);
  assert.equal(s.inventory.coins, coins + COMPLETE_REWARD.coins);
  assert.equal(forgeOf(s).completed, 1);
  // 意味・書き分けの答えは、その字の記録に入る（読みは入らない）
  assert.equal(s.srs[hao].meaning.hist.length, 3);
  assert.equal(s.srs[hao].writing.hist.length, 2);
  assert.equal(restart(s, hao), true);
  assert.equal(formOf(s, hao), 0);
});

test('錬成の問題は段階に合わせて意味・書き分け・読み', () => {
  const s = learnedSave();
  const g = items.get(id('明'));
  const pool = { learned: [...items.values()], all: [...items.values()] };
  assert.equal(refineQuestion(s, g, pool, rand).skill, 'meaning');
  forgeOf(s).forms[g.id] = 2;
  const q = refineQuestion(s, g, pool, rand);
  assert.equal(q.skill, 'reading');
  assert.equal(q.choices[q.answer].label, 'míng');
});

test('合成：部品の組み合わせ（順番は問わない）で字ができ、初めてなら褒美', () => {
  const s = learnedSave();
  assert.equal(findByParts(s, data, ['子', '女']).hanzi, '好');
  assert.equal(findByParts(s, data, ['⺍', '冖', '子']).hanzi, '学');
  assert.equal(findByParts(s, data, ['女', '月']), null);
  assert.ok(partShelf(s, data).includes('讠'));
  const r = compose(s, data, ['月', '日'], T0);
  assert.deepEqual([r.ok, r.first, r.glyph.hanzi], [true, true, '明']);
  assert.equal(s.inventory.materials.moDing, 1);
  assert.equal(compose(s, data, ['日', '月'], T0).first, false);
  assert.equal(s.inventory.materials.moDing, 1, '2回目は褒美なし');
  assert.equal(compose(s, data, ['日', '女'], T0).ok, false);
});

test('部品の紹介：学ぶと、その部品を持つ字がまとめて一段進む。部品ごとに1日1回', () => {
  const s = learnedSave();
  const list = radicalsOf(s, data);
  const ri = list.find((r) => r.part === '日');
  assert.deepEqual(ri.glyphs.map((g) => g.hanzi).sort(), ['时', '早', '明', '星', '晚'].sort());
  assert.ok(list.every((r) => r.glyphs.length >= 2));
  const q = radicalQuestion(ri, [...items.values()].filter((x) => x.kind === 'hanzi'), rand);
  assert.ok(items.get(q.choices[q.answer].id).parts.includes('日'));
  assert.equal(q.choices.filter((c) => items.get(c.id).parts.includes('日')).length, 1);
  const r = learnRadical(s, data, '日', T0);
  assert.equal(r.first, true);
  assert.equal(r.advanced.length, 5);
  assert.equal(formOf(s, id('明')), 1);
  assert.equal(radicalReady(s, '日', T0 + 1000), false);
  assert.equal(learnRadical(s, data, '日', T0 + 1000).ok, false);
  assert.equal(learnRadical(s, data, '日', T0 + DAY).ok, true);
  assert.equal(formOf(s, id('明')), 2);
});

test('部品の問題：答えの字と、同じ部品を持つまぎらわしい字', () => {
  const g = items.get(id('他'));
  const q = partsQuestion(g, [...items.values()].filter((x) => x.kind === 'hanzi'), rand);
  assert.equal(q.prompt.text, '亻 ＋ 也 ＝ ？');
  assert.equal(q.choices[q.answer].label, '他');
  assert.ok(q.choices.some((c) => c.label === '她' || c.label === '你'), '同じ部品の字がまぎれている');
});

test('おまかせは期限の来た字を先に。意味を習熟した字が放置収益の元', () => {
  const s = learnedSave();
  for (const r of Object.values(s.srs)) { r.meaning = { stage: 2, due: T0 + 1e9, hist: [1] }; r.writing = { ...r.meaning }; }
  s.srs[id('星')].meaning.due = T0 - 1;
  assert.equal(suggestGlyph(s, data, T0, rand).hanzi, '星');
  assert.equal(masteredGlyphs(s, data), 0);
  s.srs[id('星')].meaning = { stage: 4, due: T0 + 1e9, hist: [1] };
  s.srs[id('明')].meaning = { stage: 5, due: T0 + 1e9, hist: [1] };
  assert.equal(masteredGlyphs(s, data), 2);
  assert.equal(ratesOf(s, data, 'glyphForge').count, 2);
});

test('炉を強くすると、1問の铜钱が増える', () => {
  const s = learnedSave();
  s.inventory.coins = 100;
  assert.equal(buyUpgrade(s, 'furnace').ok, true);
  assert.equal(s.inventory.coins, 0);
  assert.equal(answerRefine(s, id('好'), { correct: true, ms: 2000, skill: 'meaning', now: T0 }).coins, 3);
});
