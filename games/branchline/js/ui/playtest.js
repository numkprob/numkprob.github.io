import { DATA } from '../core/data.js';
import { PLAYABLE, clearChapter } from '../systems/progress.js';
import { enterScene } from './chapter.js';
import { enterIncident } from './incidents.js';
import { h } from './dom.js';

export function prepareProgress(state, chapterId) {
  const now = Date.now();
  for (const id of PLAYABLE.slice(0, PLAYABLE.indexOf(chapterId))) {
    clearChapter(state, DATA.chapters[id], DATA.glossary.terms, now);
  }
}

export function playtestScreen(game) {
  const select = (id, entries) => h('select', { id, class: 'field__input' },
    entries.map(([value, label]) => h('option', { value }, label)));
  const chapters = select('test-chapter', PLAYABLE.map(id => {
    const chapter = DATA.chapters[id];
    return [id, chapter.no + '章「' + chapter.name + '」'];
  }));
  const scenes = select('test-scene', []);
  function updateScenes() {
    scenes.replaceChildren(...DATA.chapters[chapters.value].scenes.map((scene, index) =>
      h('option', { value: index }, (index + 1) + '．' + scene.title)));
  }
  chapters.addEventListener('change', updateScenes);
  updateScenes();
  const incidents = select('test-incident', DATA.incidents.incidents.map(inc => [inc.id, inc.title]));
  return h('section', { class: 'screen' },
    h('div', { class: 'screen__top' },
      h('button', { class: 'btn btn--ghost', onclick: () => game.go('title') }, '← タイトルへ')),
    h('h1', { class: 'screen__title', tabindex: '-1' }, '検証モード'),
    game.testSave?.state && h('button', { class: 'btn', onclick: () => game.resumePlaytest() }, '検証セーブを続ける'),
    game.testSave?.error && h('p', { class: 'notice notice--error' }, game.testSave.error),
    h('p', { class: 'notice' }, '開始地点を選ぶと、前回の検証セーブを上書きします。'),
    h('div', { class: 'settings__groups' },
      h('section', { class: 'group card-panel' },
        h('h2', {}, '章と場面'),
        h('label', { class: 'field__label', for: chapters.id }, '章'), chapters,
        h('label', { class: 'field__label', for: scenes.id }, '場面'), scenes,
        h('button', { class: 'btn btn--primary', onclick: () => {
          const id = chapters.value;
          const index = Number(scenes.value);
          game.startPlaytest(id, session => enterScene(session, id, index));
        } }, 'この場面から開始')),
      h('section', { class: 'group card-panel' },
        h('h2', {}, '事故対応'),
        h('label', { class: 'field__label', for: incidents.id }, '問題'), incidents,
        h('button', { class: 'btn btn--primary', onclick: () => {
          const inc = DATA.incidents.incidents.find(entry => entry.id === incidents.value);
          game.startPlaytest(inc.ch, session => enterIncident(session, inc.id));
        } }, 'この事故から開始'))));
}