import { h } from './dom.js';
import { lessons } from '../../data/lessons.js';
import { compare } from './compare.js';

const button = (label, onclick) => h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick }, label);
const heading = title => h('h1', { class: 'screen__title', tabindex: '-1' }, title);
const visit = (app, id) => () => app.go('lesson', { id });

export function lessonsScreen(app) {
  const done = lessons.filter(l => app.state.lessons[l.id]?.done).length;
  return h('section', { class: 'screen' },
    button('← トップへ', () => app.go('top')),
    h('p', { class: 'kicker' }, 'NX Studio  /  Windows'),
    heading('加工の講座'),
    h('p', { class: 'lead' }, '1枚の写真を選び、最後に加工前と見比べましょう。'),
    h('h2', { class: 'tlist__title' }, '実習済み　' + done + ' / 6'),
    h('ol', { class: 'tlist__items' }, lessons.map(l => h('li', {},
      h('button', { class: 'titem', onclick: visit(app, l.id) },
        h('span', { class: 'titem__title' }, '第' + l.id + '回　' + l.title),
        app.state.lessons[l.id]?.done && '済')))));
}

export function lessonScreen(app, { id }) {
  const l = lessons.find(item => item.id === id);
  const back = button('← 講座の一覧', () => app.go('lessons'));
  if (!l) return h('section', { class: 'screen' }, back, heading('この回は見つかりません'));
  const records = app.state.lessons;
  const label = () => records[id]?.done ? '済の印を外す' : '実習を済にする';
  const mark = button(label(), () => {
    records[id] = { done: !records[id]?.done, at: Date.now() };
    app.save();
    mark.textContent = label();
  });
  const next = lessons[Number(id) + 1];
  return h('section', { class: 'screen lesson' }, back,
    h('p', { class: 'kicker' }, '第' + id + '回　/　NX Studio 1.11.0'),
    heading(l.title),
    h('small', {}, 'Windows 版・公式資料確認 2026-12-15（実機確認前）'),
    l.warning && h('p', { class: 'notice' }, h('strong', {}, l.warning)),
    h('ol', {}, l.steps.map(step => h('li', {}, step))),
    id === '1' && button('第5回の書き出し手順へ', visit(app, '5')),
    id === '5' && compare(),
    h('p', { class: 'source' }, h('a', { href: l.source, target: '_blank', rel: 'noopener' },
      l.sourceLabel ?? (id === '1' ? 'ニコン公式ダウンロード' : 'ニコン公式の解説')), ' ／ ',
      l.related && [h('a', { href: l.related[1], target: '_blank', rel: 'noopener' }, l.related[0]), ' ／ '],
      h('a', { href: 'https://nikonimglib.com/nxstdo/onlinehelp/ja/', target: '_blank', rel: 'noopener' }, 'NX Studio ヘルプ')),
    h('div', { class: 'lesson-nav' }, mark,
      next ? button('第' + next.id + '回へ →', visit(app, next.id)) : button('一覧へ戻る', () => app.go('lessons'))));
}
