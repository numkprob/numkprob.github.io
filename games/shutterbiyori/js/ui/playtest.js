import { h } from './dom.js';
import { data } from '../core/data.js';

export function playtestScreen(app) {
  const select = h('select', { id: 'playtest-theme', class: 'field__text' },
    data.levels.map(level => h('optgroup', { label: level },
      data.themes.filter(theme => theme.level === level).map(theme =>
        h('option', { value: theme.id }, (theme.month ? theme.month + '月 ／ ' : '') + theme.title)))));
  return h('section', { class: 'screen' },
    h('h1', { class: 'screen__title', tabindex: '-1' }, '検証モード'),
    h('div', { class: 'field' },
      h('label', { class: 'field__label', for: select.id }, 'お題'),
      select),
    h('button', { type: 'button', class: 'btn btn--primary', disabled: !data.themes.length,
      onclick: () => app.go('theme', { id: select.value }) }, '架空の撮影記録で試す'));
}