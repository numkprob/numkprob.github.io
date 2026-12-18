import { h } from './dom.js';
import { playtestTargets } from '../core/playtest.js';

const groups = [
  ['chapters', '章'], ['maps', 'マップ'], ['events', 'イベント'], ['battles', '戦闘'],
];

export function playtestScreen(game) {
  const targets = playtestTargets(game.data);
  return h('section', { class: 'screen' },
    h('div', { class: 'screen__top' },
      h('button', { class: 'btn btn--ghost', onclick: () => game.go('title') }, '← タイトルへ')),
    h('h1', { class: 'screen__title', tabindex: '-1' }, '検証モード'),
    h('p', { class: 'notice' }, '開始地点を選ぶと、前回の検証セーブを上書きします。'),
    game.playtestSave?.state && h('button', { class: 'btn', onclick: () => game.resumePlaytest() }, '検証セーブを続ける'),
    game.playtestSave?.error && h('p', { class: 'notice notice--error' }, game.playtestSave.error),
    groups.map(([key, label]) => {
      const select = h('select', { class: 'field__input', id: 'playtest-' + key },
        targets[key].map((target, i) => h('option', { value: i }, target.label)));
      return h('section', { class: 'card-panel' },
        h('label', { class: 'field__label', for: select.id }, label), select,
        h('button', { class: 'btn btn--primary', disabled: !targets[key].length,
          onclick: () => game.startPlaytest(targets[key][Number(select.value)]) }, label + 'から開始'));
    }));
}