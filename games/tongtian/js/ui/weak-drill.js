import { shuffle } from '../core/pinyin.js';
import { h } from './dom.js';
import { isWeak, SKILLS } from '../core/srs.js';
import { AUDIO_SKILLS, learnedItems } from '../systems/learning.js';
import { makeQuestion } from '../systems/quiz.js';
import { questionView } from './quizview.js';

export function skillGroups(state, items, audio) {
  const groups = new Map();
  for (const item of learnedItems(state, items)) {
    for (const [skill, record] of Object.entries(state.srs[item.id])) {
      if (!Object.hasOwn(SKILLS, skill) || !record || (skill === 'reading' && !(item.pinyinNum && item.hanzi)) || (!audio && AUDIO_SKILLS.has(skill))) continue;
      if (!groups.has(skill)) groups.set(skill, []);
      groups.get(skill).push(item);
    }
  }
  return groups;
}

export function weakDrill(game, audio, onBack) {
  const { state, data } = game;
  const groups = skillGroups(state, data.items, audio);
  const pool = { learned: learnedItems(state, data.items), all: [...data.items.values()] };
  const panel = h('section', { class: 'screen review' });
  const back = (label, action) => h('button', { class: 'btn btn--ghost', type: 'button', onclick: action }, label);
  function draw(title, exit, ...body) {
    const heading = h('h1', { class: 'screen__title', tabindex: '-1' }, title);
    panel.replaceChildren(h('div', { class: 'screen__top' }, exit), heading, ...body);
    if (panel.isConnected) heading.focus();
  }
  function skillList() {
    const cards = [];
    for (const skill of ['reading', ...Object.keys(SKILLS).filter(k => k !== 'reading')]) {
      const words = groups.get(skill);
      if (!words?.length) continue;
      const weak = words.filter(item => isWeak(state.srs[item.id][skill]));
      const rest = words.filter(item => !isWeak(state.srs[item.id][skill]));
      const count = Math.min(words.length, skill === 'reading' ? 3 : 5);
      cards.push(h('button', {
        type: 'button', class: 'btn skill-card',
        onclick: () => start(skill, [...shuffle(weak), ...shuffle(rest)].slice(0, count)),
      },
        h('strong', {}, h('span', {class:'skill-seal','aria-hidden':'true'}, {reading:'音',meaning:'意',writing:'字',listening:'听',tone:'调',hear:'辨',order:'序'}[skill]), nameOf(skill)),
        h('small', {}, count + '問  ›'),
        h('span', {}, SKILLS[skill].desc)));
    }
    draw('技能別練習', back('← 元の復習へ', onBack),
      cards.length ? h('div', {class:'skill-list'}, cards)
        : h('p', { class: 'notice' }, '練習できる語がありません。竹简で語を学ぶと、練習できる技能が増えます。'));
  }
  function nameOf(skill) {
    return skill === 'reading' ? 'ピンイン（読み）' : SKILLS[skill].name;
  }
  function start(skill, items) {
    let index = 0;
    const missed = [];
    const exit = () => back('← 技能の一覧へ', skillList);
    function next() {
      const item = items[index];
      if (!item) {
        draw('自主練習の結果', exit(),
          h('p', { class: 'result__big' }, (items.length - missed.length) + ' / ' + items.length + ' 正解'),
          missed.length > 0 && h('button', { class: 'btn btn--primary', type: 'button',
            onclick: () => start(skill, missed) }, '残った誤答だけ再練習（' + missed.length + '問）'),
          back('元の復習へ', onBack));
        return;
      }
      draw(nameOf(skill) + 'の練習', exit(),
        h('p', { class: 'learn__step' }, (index + 1) + ' / ' + items.length),
        questionView(makeQuestion(item, skill, pool), item, {
          showPinyin: state.settings.showPinyin,
          extra: correct => h('p', {}, SKILLS[skill].desc + (correct ? 'か確認できました。' : 'よう、選んだ答えと正しい答えを比べましょう。')),
          onAnswer: correct => { if (!correct) missed.push(item); },
          onNext: () => { index++; next(); },
          nextLabel: index + 1 === items.length ? '結果を見る' : '次へ',
        }));
    }
    next();
  }
  skillList();
  return panel;
}
