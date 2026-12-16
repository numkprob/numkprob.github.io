import { h, zh, playButton, confirmDialog, formatTime } from './dom.js';
import { speak } from '../core/audio.js';
import { isMastered, SKILLS } from '../core/srs.js';
import { islands, words, skills, progress, plan, resume, answer } from '../systems/cihai.js';

const button = (text, onclick, cls = '') => h('button', { class: 'btn ' + cls, onclick }, text);
const note = text => h('p', { class: 'field__hint' }, text);
const sound = text => playButton(() => speak(text), '例文を読み上げる');
const findWord = id => words.find(w => w.id === id);
const count = p => `習熟 ${p.mastered} / ${p.total}語`;
let refreshTimer;

function commit(game, next) {
  const before = game.state.cihai;
  game.state.cihai = next;
  if (game.save({ retry: true })) return true;
  game.state.cihai = before;
  return false;
}

export function mapScreen(game, { island, study, focus } = {}) {
  clearTimeout(refreshTimer);
  const data = game.state.cihai;
  const session = resume(data.session, words);
  const go = params => game.go('cihai', params);
  if (study && session) return exercise(game, session, go);
  const now = Date.now();
  const all = progress(words, data.records, now);
  const available = islands.filter(i => words.some(w => w.island === i.id));
  const selected = available.find(i => i.id === island) ?? available[0];
  const root = h('section', { class: 'screen cihai' },
    h('div', { class: 'screen__top' }, button('← 野営地へ', () => game.go('base'), 'btn--ghost btn--small')),
    h('h1', { class: 'screen__title', tabindex: '-1' }, zh('词海'), '　cíhǎi'),
    all.total > 0 && h('p', { class: 'sea-total' }, `学んだ ${all.learned}語　${count(all)}`));

  function launch(rows, mode, label) {
    const queue = plan(rows, mode);
    if (!queue.length) return null;
    const size = new Set(queue.map(q => q.id)).size;
    return button(`${label}　${size}語・${queue.length}問`, async () => {
      if (session && !await confirmDialog('回答済みの記録は残ります。残りの問題を終了しますか？',
        { ok: '新しい練習を始める' })) return;
      if (commit(game, { ...data, session: { queue, mode, index: 0 } })) go({ study: true });
    }, 'btn--primary');
  }

  if (session) {
    const w = findWord(session.queue[session.index].id);
    const name = available.find(i => i.id === w.island).name;
    root.append(button(`続きから　${name}　${session.index + 1}問目 / ${session.queue.length}問`,
      () => go({ study: true }), 'btn--primary'));
  }
  const trial = button('お試しの1問（記録なし）', () => go({ practice: true }), 'btn--ghost');
  if (!selected) {
    root.append(trial);
    return root;
  }
  if (all.due) root.append(launch(all.rows, 'review', '今できる復習'));
  else if (Number.isFinite(all.next)) {
    root.append(note('次の復習　' + formatTime(Math.ceil(all.next / 60000) * 60000)));
    // 地図を開いたまま最初の期限を迎えたときにも復習を選べるようにする。
    const refresh = () => {
      if (!root.isConnected) return;
      if (document.querySelector('dialog[open]')) refreshTimer = setTimeout(refresh, 1000);
      else go({ island });
    };
    const delay = all.next - now;
    refreshTimer = setTimeout(refresh, Math.min(delay + 1, 2147483647));
  }

  const stats = i => progress(words.filter(w => w.island === i.id), data.records, now);
  const tiles = available.map(i => {
    const p = stats(i);
    const tile = button([zh(i.name), h('small', {}, i.pinyin), h('strong', {}, i.label),
      h('progress', { max: p.total, value: p.mastered, 'aria-label': i.label + 'の習熟度' }),
      h('small', {}, count(p) + (p.due ? `　復習 ${p.due}語` : ''))],
      () => go({ island: i.id }), 'sea-island sea-' + i.id);
    tile.setAttribute('aria-pressed', String(i === selected));
    if (i.id === focus) queueMicrotask(() => tile.focus());
    return tile;
  });
  const p = stats(selected);
  const grammar = [...new Set(p.rows.map(r => game.data.items.get(r.word.grammar).title))];
  const detail = h('section', { class: 'card-panel sea-detail' },
    button('← 地図へ', () => go({ focus: selected.id }), 'sea-back btn--ghost'),
    h('h2', { tabindex: '-1' }, zh(selected.name), '　', selected.label),
    h('p', {}, `学んだ ${p.learned} / ${p.total}語　${count(p)}`),
    note(`未学習 ${p.total - p.learned}語 ｜ 練習中 ${p.learned - p.mastered}語 ｜ 習熟 ${p.mastered}語`),
    available.length > 1 && launch(p.rows, 'review', '復習する'), launch(p.rows, 'new', '新しく学ぶ'),
    available.length > 1 && !p.due && Number.isFinite(p.next) && p.next !== all.next &&
      note('この島の次の復習　' + formatTime(Math.ceil(p.next / 60000) * 60000)),
    note('使う文法　' + grammar.join('、')), wordList(p.rows));
  root.append(h('div', { class: 'cihai-grid sea-grid' + (island ? ' sea-open' : '') },
    h('nav', { class: 'sea-chart', 'aria-label': '分野マップ' }, tiles), detail),
    note('意味と読みが両方とも段階4に届くと習熟です。本編の成績には影響しません。'), trial);
  if (island) queueMicrotask(() => detail.querySelector('h2').focus());
  return root;
}

function wordList(rows) {
  const list = h('ul', { class: 'sea-list' });
  const filters = { 'すべて': () => true, '復習': r => r.due.length, '練習中': r => r.pair && !r.mastered, '習熟': r => r.mastered };
  const select = h('select', { class: 'field__input', 'aria-label': '語の絞り込み', onchange: draw },
    Object.keys(filters).map(label => h('option', {}, label)));
  function draw() {
    const visible = rows.filter(filters[select.value]);
    list.replaceChildren(...visible.map(({ word, pair }) =>
      h('li', {}, zh(word.hanzi), '　', word.reading, '　', word.meaning,
        note(pair ? skills.map(k => SKILLS[k].name + (isMastered(pair[k]) ? ' ✓' :
          pair[k] ? ' 段階' + pair[k].stage : ' 未回答')).join('　') : '未学習'))));
    if (!visible.length) list.append(h('li', {}, '該当する語はありません。'));
  }
  draw();
  return h('div', {}, select, list);
}

function exercise(game, session, go) {
  const { queue, index, mode } = session;
  const { id, skill } = queue[index];
  const word = findWord(id);
  const data = game.state.cihai;
  const panel = h('div', { class: 'card-panel' });
  const root = h('section', { class: 'screen cihai' },
    button('← 词海へ', () => go({ focus: word.island }), 'btn--ghost'),
    h('h1', { class: 'screen__title', tabindex: '-1' }, `${SKILLS[skill].name}　${index + 1} / ${queue.length}問`), panel);
  const example = () => h('div', {}, zh(word.example), sound(word.example), h('p', {}, word.ja));
  if (mode === 'new' && !data.records[id]) {
    panel.append(h('h2', {}, '新しい単語'), h('p', { class: 'cihai-line' }, zh(word.hanzi)),
      h('p', {}, word.reading, '　', word.meaning), example(), button('問題へ', ask, 'btn--primary'));
  } else ask();
  return root;

  function ask() {
    const labels = word.alternatives.map(key => {
      const other = game.data.items.get(key);
      return skill === 'reading' ? other.pinyin : other.meaning[0];
    });
    labels.splice(Math.floor(Math.random() * (labels.length + 1)), 0, word[skill]);
    const start = performance.now();
    const status = h('div', { role: 'status' });
    const choices = labels.map(label => button(label, () => {
      if (game.state.cihai !== data) return;
      const correct = label === word[skill];
      const next = answer(data, session, correct, performance.now() - start, Date.now());
      if (!commit(game, next)) {
        status.textContent = '保存できませんでした。空き容量を確認して同じ問題をもう一度お試しください。';
        return;
      }
      choices.forEach(b => { b.disabled = true; });
      const onward = button(next.session ? '次へ' : '結果を見る', () =>
        go(next.session ? { study: true } : { island: word.island }), 'btn--primary');
      status.replaceChildren(h('strong', {}, correct ? '正解！' : '正解は「' + word[skill] + '」'),
        h('p', {}, word.reading, '　', word.meaning), example(), onward);
      onward.focus();
    }));
    panel.replaceChildren(h('h2', { tabindex: '-1' }, SKILLS[skill].name + 'を選ぼう'),
      h('p', { class: 'cihai-line' }, zh(word.hanzi)), ...choices, status);
    panel.querySelector('h2').focus();
  }
}
