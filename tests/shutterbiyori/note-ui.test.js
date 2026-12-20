import test from 'node:test';
import assert from 'node:assert/strict';
import { themeBody } from '../../games/shutterbiyori/js/ui/themes.js';
import { data } from '../../games/shutterbiyori/js/core/data.js';
import { createNewSave } from '../../games/shutterbiyori/js/core/state.js';

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.events = {}; }
  append(child) { this.children.push(child); }
  addEventListener(type, fn) { this.events[type] = fn; }
  setAttribute(name, value) { this[name] = name === 'hidden' || value; }
  focus() { this.focused = true; }
  all() { return [this, ...this.children.flatMap(child => child.all())]; }
}

test('メモの初回・上書き失敗を通知し、再試行後のみ達成とカードを確定する', t => {
  const box = new Element('div');
  const dom = {
    createElement: tag => new Element(tag),
    createTextNode: text => new Element(text),
    getElementById: () => box,
  };
  for (const [name, value] of Object.entries({ Node: Element, document: dom, setTimeout: () => {} })) {
    const prior = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => { if (prior) Object.defineProperty(globalThis, name, prior); else delete globalThis[name]; });
  }
  const prior = data.cards;
  data.cards = [{ id: 'c', themes: ['x'] }];
  t.after(() => { data.cards = prior; });
  const theme = { id: 'x', title: '試験', steps: [], hints: [], related: [] };
  for (const old of [undefined, '', '以前']) {
    let ok = false, renders = 0;
    const app = { state: createNewSave(), testing: true,
      save() { return ok; }, render() { renders++; } };
    if (old !== undefined) app.state.themes.x = { note: old, done: old === '以前' };
    const before = structuredClone(app.state);
    const nodes = themeBody(app, theme).all();
    const note = nodes.find(n => n.tag === 'textarea');
    const retry = nodes.find(n => n.tag === 'button' && n.hidden);
    const done = nodes.find(n => n.className?.includes('stamp-btn'));
    box.children = [];
    note.value = '変更';
    note.events.change();
    assert.deepEqual(app.state, before);
    assert.equal(note.value, '変更');
    assert.equal(retry.hidden, false);
    done.events.click();
    assert.equal(retry.focused, true);
    assert.equal(box.children.length, 0);
    ok = true;
    retry.events.click();
    assert.equal(retry.hidden, true);
    assert.equal(box.children.length, 1);
    assert.equal(app.state.themes.x.note, '変更');
    const saved = structuredClone(app.state);
    ok = false;
    done.events.click();
    assert.deepEqual(app.state, saved);
    assert.equal(renders, 0);
    assert.equal(box.children.length, 1);
    ok = true;
    done.events.click();
    assert.equal(app.state.themes.x.done, old !== '以前');
    assert.equal(Boolean(app.state.glossary.c), old !== '以前');
    assert.equal(renders, 1);
  }
});
