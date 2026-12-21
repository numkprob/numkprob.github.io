import test from 'node:test';
import assert from 'node:assert/strict';
import { memories, unitQueue } from '../games/tongtian/js/systems/archive.js';
import { createNewSave } from '../games/tongtian/js/core/state.js';
import { reviewScreen } from '../games/tongtian/js/ui/review.js';

test('回想は過去と現在の発言・選んだ返信・既見の出来事限定。進行や報酬は不変', () => {
  const s = createNewSave();
  const script = { threads: { a: { nodes: { start: {}, unread: {} } } } };
  const area = { objects: ['seen', 'hidden'].map(id => ({ id, type: 'event' })) };
  const data = { chapterOrder: ['old', 'now', 'later'], chapters: { old: script, now: script, later: script }, areas: [area] };
  assert.deepEqual(memories(s, data), { stories: [], events: [] });
  s.chat = { chapter: 'now', past: { old: { a: { log: [{ n: 'start' }, { n: 'start', c: 1 }] } } },
    threads: { a: { log: [{ n: 'start' }], unread: true, at: 'unread' } } };
  s.explore.seen = { seen: true };
  const before = structuredClone(s);
  const { stories, events } = memories(s, data);
  assert.deepEqual(stories.map(x => x.log), [[{ n: 'start' }, { n: 'start', c: 1 }], [{ n: 'start' }]]);
  assert.deepEqual(events.map(x => x.event.id), ['seen']);
  assert.deepEqual(s, before);
});

test('単元復習は学習済みのみ。音声の有無と誤答に対応し、同じ項目は1問、予定変更なし', () => {
  const s = createNewSave();
  const data = { lessonById: new Map([['u', { items: ['a','b','a'] }]]),
    items: new Map([['a', { kind: 'word' }], ['b', { kind: 'grammar' }]]) };
  s.srs = { a: { meaning: { hist: [1] }, listening: { hist: [0] } }, b: { order: { hist: [] } } };
  assert.deepEqual(unitQueue(s, data, 'u', true), []);
  s.learning.lessons.u = 100;
  const before = structuredClone(s);
  for (const audio of [true, false]) {
    const q = unitQueue(s, data, 'u', audio, () => 0);
    assert.equal(q.length, 2);
    assert.equal(q.find(x => x.itemId === 'a').skill, audio ? 'listening' : 'meaning');
    assert.equal(q.find(x => x.itemId === 'b').skill, 'order');
  }
  assert.deepEqual(s, before);
});

test('復習の補助メニューから戻ると、途中の復習も全問回答後の結果も同じセットに戻る', t => {
  // 画面遷移に必要なボタンとテキストだけを扱う。
  class Element {
    constructor(tag, text = '') {
      this.tag = tag;
      this.text = text;
      this.children = [];
      this.attributes = {};
    }
    append(...nodes) { this.children.push(...nodes.map(n => n instanceof Element ? n : new Element('', String(n)))); }
    replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
    setAttribute(key, value) { this.attributes[key] = value; }
    addEventListener(name, fn) { this[name] = fn; }
    get textContent() { return this.text + this.children.map(n => n.textContent).join(''); }
    *walk() {
      yield this;
      for (const child of this.children) yield* child.walk();
    }
    get childNodes() { return this.children; }
    focus() {}
    querySelector(selector) {
      return [...this.walk()].find(n => selector === '[data-weak-drill]' ? 'data-weak-drill' in n.attributes : n.tag === selector) ?? null;
    }
    querySelectorAll() { return []; }
  }
  globalThis.Node = Element;
  globalThis.document = { createElement: tag => new Element(tag), createTextNode: text => new Element('', text) };
  t.after(() => { delete globalThis.document; delete globalThis.Node; });

  const state = createNewSave();
  const words = [
    { id: 'a', kind: 'word', hanzi: '茶', pinyin: 'chá', pinyinNum: 'cha2', meaning: ['お茶'] },
    { id: 'b', kind: 'word', hanzi: '水', pinyin: 'shuǐ', pinyinNum: 'shui3', meaning: ['水'] },
  ];
  const lesson = { id: 'unit', title: '飲み物', zhTitle: '饮料', items: ['a', 'b'] };
  const data = { chapters: {}, items: new Map(words.map(w => [w.id, w])),
    lessons: [lesson], lessonById: new Map([[lesson.id, lesson]]) };
  let screen;
  const game = { state, data, go(name, params) {
    assert.equal(name, 'review');
    screen = reviewScreen(game, params);
  }, save: () => assert.fail('自主練習の開始・終了で保存が発生') };
  const press = label => {
    const button = [...screen.walk()].find(n => n.tag === 'button' && n.textContent.startsWith(label));
    assert.ok(button, label);
    button.click();
  };
  game.go('review');
  assert.match(screen.textContent, /まずは竹简/);
  assert.doesNotMatch(screen.textContent, /ピンイン練習/);
  press('技能別練習');
  assert.match(screen.textContent, /練習できる語がありません/);
  press('← 元の復習へ');
  assert.equal(state.learning.reviewSession, null);
  for (const { id } of words) state.srs[id] = { reading: { due: 0, hist: [1], stage: 1 } };
  state.learning.lessons.unit = 100;
  const session = state.learning.reviewSession = { mode: 'review',
    queue: words.map(({ id }) => ({ itemId: id, skill: 'reading' })), answers: { 0: true } };
  const before = structuredClone(state);
  game.go('review');
  press('単元別練習');
  press('练飲み物');
  assert.match(screen.textContent, /自主練習・飲み物/);
  assert.doesNotMatch(screen.textContent, /false|undefined|null/);
  press('← 単元一覧へ');
  press('← 通常復習へ');
  assert.match(screen.textContent, /2 \/ 2/);
  assert.deepEqual(state, before);

  session.answers[1] = false;
  game.go('review', { resumeReview: true });
  press('技能別練習');
  assert.doesNotMatch(screen.textContent, /苦手|優先|既習から出題|復習予定|習熟度|報酬/);
  press('音ピンイン（読み）');
  assert.match(screen.textContent, /ピンイン（読み）の練習/);
  press('← 技能の一覧へ');
  press('← 元の復習へ');
  assert.match(screen.textContent, /1 \/ 2 正解/);
  assert.equal(state.learning.reviewSession, session);
});
