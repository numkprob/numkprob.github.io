// ============================================================
// 章のデータの文を画面の部品にする
//   文の中の `コード` と **太字** を読む。
//   本文（body）の1つ1つ：文字列＝段落、{ table: { head, rows } }、{ note }、{ code }、{ list }
// ============================================================

import { h } from './dom.js';

/** `コード` と **太字** を部品にする */
export function rich(text) {
  const out = [];
  const re = /`([^`]+)`|\*\*([^*]+)\*\*/g;
  let last = 0;
  for (const m of String(text).matchAll(re)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(m[1] !== undefined ? h('code', {}, m[1]) : h('strong', {}, m[2]));
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function renderBody(items = []) {
  return items.map((item) => {
    if (typeof item === 'string') return h('p', { class: 'body__p' }, rich(item));
    if (item.table) {
      return h('div', { class: 'body__table' },
        h('table', {},
          item.table.head ? h('thead', {}, h('tr', {}, item.table.head.map((c) => h('th', {}, rich(c))))) : null,
          h('tbody', {}, item.table.rows.map((r) => h('tr', {}, r.map((c, k) => (k === 0 ? h('th', { scope: 'row' }, rich(c)) : h('td', {}, rich(c))))))),
        ));
    }
    if (item.note) return h('p', { class: 'body__note' }, rich(item.note));
    if (item.code) return h('pre', { class: 'body__code mono' }, item.code);
    if (item.list) return h('ul', { class: 'body__list' }, item.list.map((l) => h('li', {}, rich(l))));
    return null;
  });
}
