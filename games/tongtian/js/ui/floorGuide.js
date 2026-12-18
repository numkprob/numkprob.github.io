import { h, zh } from './dom.js';
import { FLOOR_GOALS, HSK_WORDS, floorStats } from '../systems/floorGuide.js';

function coverage(game, stats) {
  const { word, hanzi, syllable, grammar, learned, mastered } = stats;
  const number = game.data.floor;
  return h('section', { class: 'guide-current' },
    h('div', { class: 'guide-current__title' },
      h('strong', {}, '第' + number + '層　', zh(FLOOR_GOALS[number - 1].name)),
      h('span', {}, '収録 ', h('b', {}, word), ' 語')),
    h('progress', { max: word || 1, value: learned, 'aria-label': '学習済みの語数' }),
    h('div', { class: 'guide-current__stats' }, '学習済み ' + learned + ' 語', h('span', {}, 'うち習熟 ' + mastered + ' 語')),
    h('small', {}, 'ほかに漢字 ' + hanzi + ' 字 ・ 発音 ' + syllable + ' 項目 ・ 文法 ' + grammar + ' 項目'));
}

function floors(current) {
  return h('section', { class: 'guide-floors' },
    h('p', { class: 'guide-note' }, '語数は累計目標です。第2層以降は構想段階です。'),
    h('div', { class: 'guide-row guide-label' }, h('span', {}, '層'), h('span', {}, '名称'), h('span', {}, '目標語数'), h('span', {}, 'HSK目標')),
    FLOOR_GOALS.map(g => h('details', { class: 'guide-floor', open: g.floor === current },
      h('summary', { class: 'guide-row', 'aria-current': g.floor === current ? 'step' : null },
        h('span', { class: 'guide-number' }, g.floor), zh(g.name),
        h('span', {}, '約' + g.words.toLocaleString() + '語'), h('span', {}, g.exam)),
      h('p', {}, h('strong', {}, '第' + g.floor + '幕　' + g.era), '　', g.topic))),
    h('p', { class: 'guide-note' }, '級と「前半・後半」はゲーム独自の学習目標です。合格や試験範囲の網羅を示すものではありません。'));
}

function exam(word) {
  return h('section', { class: 'guide-exam' },
    h('h3', {}, 'HSK 3.0 の語彙数'),
    h('p', { class: 'guide-note' }, '中国語の検定「HSK」の語数目安です。日本では2027年1月の試験から導入。'),
    HSK_WORDS.map((words, i) => h('div', { class: 'guide-scale' },
      h('strong', {}, (i + 1) + '級'),
      h('span', { 'aria-hidden': 'true' }, h('i', { style: 'width:' + 100 * words / HSK_WORDS.at(-1) + '%' })),
      h('span', {}, words.toLocaleString() + ' 語'))),
    h('p', { class: 'guide-note' }, '第1層の収録は' + word + '語。目標の約500語は2級の語数を参考にしています。収録語と試験の語彙表は一致するとは限りません。'),
    h('a', { href: 'https://www.hskj.jp/hsk3_index/', target: '_blank', rel: 'noopener noreferrer' }, 'HSK日本実施委員会の案内 ↗'));
}

export function showFloorGuide(game) {
  const stats = floorStats(game.state, game.data);
  const panels = [floors(game.state.player.floor), exam(stats.word)];
  function select(index) {
    panels.forEach((panel, i) => {
      panel.hidden = i !== index;
      switches[i].setAttribute('aria-pressed', String(i === index));
    });
    scroll.scrollTop = 0;
  }
  const switches = ['各層の目標', 'HSKの基準'].map((text, i) =>
    h('button', { type: 'button', onclick: () => select(i) }, text));
  const scroll = h('div', { class: 'guide-body' }, coverage(game, stats), panels);
  const dialog = h('dialog', { class: 'dialog floor-guide', 'aria-labelledby': 'guide-title' },
    h('div', { class: 'guide-head' },
      h('h2', { id: 'guide-title' }, '通天塔の学習目標'),
      h('button', { class: 'btn btn--ghost btn--small', autofocus: true, onclick: () => dialog.close() }, '閉じる')),
    h('div', { class: 'guide-switch' }, switches), scroll);
  select(0);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
}
