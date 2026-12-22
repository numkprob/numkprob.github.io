import { islandArt } from './islandArt.js';
import { sealSlots } from './sealSlots.js';
import { h, zh, playButton, confirmDialog, formatTime } from './dom.js';
import { speak } from '../core/audio.js';
import { stallEntrance } from './market-trial.js';
import { isMastered, SKILLS } from '../core/srs.js';
import { seaRoute, finishingQueue } from '../systems/seaRoute.js';
import { today } from '../systems/learning.js';
import { islands, words, skills, progress, plan, resume, answer, choicesFor, seals } from '../systems/cihai.js';

const button = (text, onclick, cls = '') => h('button', { class: 'btn ' + cls, onclick }, text);
const note = text => h('p', { class: 'field__hint' }, text);
const sound = text => playButton(() => speak(text), '例文を読み上げる');
const findWord = id => words.find(w => w.id === id);
const count = p => `習熟 ${p.mastered} / ${p.total}語`;
let refreshTimer;
const positions = new WeakMap();

function carousel(list, selected, route, stats, remember, open) {
  let index = list.indexOf(selected);
  const at = offset => list[(index + offset + list.length) % list.length];
  const view = h('div', { class: 'isle-view' });
  const caption = h('div', { class: 'isle-caption', 'aria-live': 'polite' });
  const enter = button('', () => open(at(0)), 'btn--primary');
  const arrow = (step, label) => h('button', { class: 'isle-arrow', 'aria-label': label,
    onclick: () => draw(step) }, step < 0 ? '‹' : '›');
  const nav = h('nav', { class: 'isles', 'aria-label': '词海の島', tabindex: '0',
    onkeydown: e => {
      if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      draw(e.key === 'ArrowLeft' ? -1 : 1);
    } }, view, h('div', { class: 'isle-row' }, arrow(-1,'前の島'), caption, arrow(1,'次の島')), enter);
  function draw(step) {
    index = (index + step + list.length) % list.length;
    const i = at(0);
    remember(i.id);
    const award = route.stops.find(a => a.id === i.id);
    const p = stats(i);
    view.replaceChildren(...[-1,0,1].map(offset => islandArt(at(offset).id)));
    if (step && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      view.children[1].animate([{ opacity: .5, transform: 'translateX(' + step*25 + '%)' }, {}], { duration: 230 });
    }
    caption.replaceChildren(h('small', {}, (index + 1) + ' / ' + list.length + '　' + i.pinyin),
      h('h2', {}, zh(i.name), '　' + i.label), sealSlots(award),
      h('small', {}, award.next ? ['銅','銀','金'][award.rank] + '印まであと' + (award.next - award.done) + '語' : '全語正解'),
      h('small', {}, '既習 ' + p.learned + '　' + count(p)));
    enter.textContent = i.name + 'で学ぶ　›';
  }
  let start;
  view.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return;
    view.setPointerCapture(e.pointerId);
    start = e;
  };
  view.onpointercancel = () => { start = null; };
  view.onpointerup = e => {
    if (start?.pointerId !== e.pointerId) return;
    const dx = e.clientX - start.clientX, dy = e.clientY - start.clientY;
    start = null;
    if (Math.abs(dx) > Math.max(36, Math.abs(dy) * 1.4)) draw(dx < 0 ? 1 : -1);
    else if (Math.hypot(dx, dy) < 8) {
      const x = (e.clientX - view.getBoundingClientRect().left) / view.clientWidth;
      if (x < .16 || x > .84) draw(x < .16 ? -1 : 1);
      else open(at(0));
    }
  };
  draw(0);
  return nav;
}


export function commitSea(game, next, answeredAt) {
  const s = game.state;
  const before = s.cihai;
  const daily = { ...s.learning.daily };
  const achievements = { ...s.achievements };
  s.cihai = next;
  if (answeredAt !== undefined) today(s, answeredAt).seaReviewed += 1;
  if (game.save({ retry: true })) return true;
  s.cihai = before;
  s.learning.daily = daily;
  s.achievements = achievements;
  return false;
}

export function mapScreen(game, { island, study, focus, reviewDue } = {}) {
  clearTimeout(refreshTimer);
  const route = seaRoute(game.state);
  if (!route) return button('野営地へ', () => game.go('base'));
  const data = game.state.cihai;
  const session = resume(data.session, words);
  const go = params => game.go('cihai', params);
  if (study && session) return exercise(game, session, go);
  const now = Date.now();
  const all = progress(words, data.records, now);
  if (reviewDue && !session && all.due) {
    const next = { queue: plan(all.rows, 'review', now), mode: 'review', index: 0 };
    if (commitSea(game, { ...data, session: next })) return exercise(game, next, go);
  }
  const available = islands.filter(i => words.some(w => w.island === i.id));
  const current = island ?? focus ?? positions.get(game.state) ??
    (session && findWord(session.queue[session.index].id).island) ?? route.next?.id;
  const selected = available.find(i => i.id === current) ?? available[0];
  const remember = id => positions.set(game.state, id);
  if (selected) remember(selected.id);
  const root = h('section', { class: 'screen cihai' },
    h('div', { class: 'screen__top' }, button('← 野営地へ', () => game.go('base'), 'btn--ghost btn--small')),
    h('h1', { class: 'screen__title', tabindex: '-1' }, zh('词海'), '　cíhǎi'),
    all.total > 0 && h('p', { class: 'sea-total' }, `学んだ ${all.learned}語　${count(all)}`));

  function launch(rows, mode, label, queue = plan(rows, mode, now), primary = false) {
    if (!queue.length) return null;
    const size = new Set(queue.map(q => q.id)).size;
    return button(`${label}　${size}語・${queue.length}問`, async () => {
      if (session && !await confirmDialog('回答済みの記録は残ります。残りの問題を終了しますか？',
        { ok: '新しい練習を始める' })) return;
      if (game.state.cihai !== data) return;
      if (commitSea(game, { ...data, session: { queue, mode, index: 0 } })) go({ study: true });
      else notice.textContent = '保存できませんでした。空き容量を確認して再試行してください。';
    }, primary && !session ? 'btn--primary' : '');
  }

  const notice = h('p', { role: 'status', class: 'field__hint' });
  const book = route.book;
  root.append(notice);
  if (session) {
    const w = findWord(session.queue[session.index].id);
    const name = available.find(i => i.id === w.island).name;
    root.append(button(`続きから　${name}　${session.index + 1}問目 / ${session.queue.length}問`,
      () => go({ study: true }), 'btn--primary'));
  }
  root.append(stallEntrance(() => go({ practice: true, island: selected?.id })));
  if (!selected) {

    return root;
  }
  if (!island && all.due) root.append(launch(all.rows, 'review', '今できる復習'));
  else if (!all.due && Number.isFinite(all.next)) {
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
  const stamp = id => route.stops.find(s => s.id === id);
  if (!island) {
    const nav = carousel(available, selected, route, stats, remember, i => go({ island: i.id }));
    root.append(nav, note('銅印 ' + route.bronze + '/8島で第2層へ　・　銀印 ' + route.silver + '/8島'));
    if (focus) queueMicrotask(() => nav.focus({ preventScroll: true }));
    if (route.ready) root.append(button('第2層へ上る', () => go({ entrance: true }), 'btn--primary'));
  }
  const bookView = h('details', { class: 'sea-book' },
    h('summary', {}, `印章帳　${book.total} / 24　・　${book.title}`),
    note('意味と読みでそれぞれ1回以上正解した語を数えます。各島で5語なら銅、15語なら銀、全語なら金。間違えても獲得した印章は残ります。'),
    h('div', { class: 'seal-book' }, book.stamps.map(s => h('div', {}, zh(s.name), sealSlots(s)))),
    ...route.stops.filter(s => s.charm).map(s => note(s.name + 'の護符　' + s.charm)),
    note('全島で銅を集めると「词海の旅人」、銀で「词海の案内人」、金で「八島の航海士」。'));
  if (!island) {
    root.append(bookView);
    return root;
  }
  const p = stats(selected);
  const award = stamp(selected.id);
  const finish = finishingQueue(data.records, selected.id, (award.next ?? award.done) - award.done);
  const grammar = [...new Set(p.rows.map(r => game.data.items.get(r.word.grammar).title))];
  const detail = h('section', { class: 'card-panel sea-detail' },
    button('← 地図へ', () => go({ focus: selected.id }), 'sea-back btn--ghost'),
    h('h2', { tabindex: '-1' }, zh(selected.name), '　', selected.label),
    sealSlots(award),
    h('p', {}, `学んだ ${p.learned} / ${p.total}語　${count(p)}`),
    note(`未学習 ${p.total - p.learned}語 ｜ 練習中 ${p.learned - p.mastered}語 ｜ 習熟 ${p.mastered}語`),
    note(award.next ? `意味・読みの両方に正解　${award.done}語 ｜ ${['銅','銀','金'][award.rank]}印まであと${award.next - award.done}語` : '金印獲得！ 全語で意味と読みに正解しました。'),
    award.charm && note('護符　' + award.charm),
    award.done >= route.target && route.next && button('次の島へ　' + route.next.name, () => go({ island: route.next.id }), 'btn--primary'),
    route.ready && button('第2層へ上る', () => go({ entrance: true })),
    launch(p.rows, 'review', '未正解の意味・読みを仕上げる', finish, award.done < route.target),
    launch(p.rows, 'new', '新しく学ぶ', undefined, !finish.length && award.done < route.target),
    available.length > 1 && launch(p.rows, 'review', '復習する'),
    available.length > 1 && !p.due && Number.isFinite(p.next) && p.next !== all.next &&
      note('この島の次の復習　' + formatTime(Math.ceil(p.next / 60000) * 60000)),
    note('使う文法　' + grammar.join('、')), wordList(p.rows));
  root.append(detail, bookView);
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
      h('li', {}, h('details', {},
        h('summary', {}, zh(word.hanzi), '　', word.reading, '　', word.meaning),
        zh(word.example), sound(word.example), h('p', {}, word.ja)),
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
    const labels = choicesFor(word, skill, data.records, game.data.items);
    const start = performance.now();
    const status = h('div', { role: 'status' });
    const choices = labels.map(label => button(label, () => {
      if (game.state.cihai !== data) return;
      const correct = label === word[skill];
      const before = seals(data.records);
      const now = Date.now();
      const next = answer(data, session, correct, performance.now() - start, now);
      if (!commitSea(game, next, mode === 'review' ? now : undefined)) {
        status.textContent = '保存できませんでした。空き容量を確認して同じ問題をもう一度お試しください。';
        return;
      }
      choices.forEach(b => { b.disabled = true; });
      const route = seaRoute(game.state);
      const earned = route.stops.find(s => s.id === word.island);
      const newIsland = earned.rank === 1 && !before.stamps.find(s => s.id === word.island).rank;
      let nextLabel = '結果を見る';
      let destination = { island: word.island };
      if (next.session) {
        nextLabel = '次へ';
        destination = { study: true };
      } else if (newIsland && route.ready) {
        nextLabel = '第2層へ上る';
        destination = { entrance: true };
      } else if (earned.done >= 5 && !route.ready) {
        nextLabel = '次の島へ　' + route.next.name;
        destination = { island: route.next.id };
      }
      const onward = button(nextLabel, () => go(destination), 'btn--primary');
      status.replaceChildren(h('strong', {}, correct ? '正解！' : '正解は「' + word[skill] + '」'),
        h('p', {}, word.reading, '　', word.meaning), example(), onward);
      const after = route.book;
      if (newIsland) {
        onward.before(h('p', {}, (before.total ? '' : '通行証を手に入れた！ ') + route.progress),
          h('p', {}, '護符「' + earned.charm + '」を獲得。' +
            (route.ready ? '八つの印がそろい、階段が開いた！' : '第2層でこの島の言葉が筆の力を戻す。')));
      }
      if (correct && !newIsland && earned.done < 5 && !next.records[id][skill === 'meaning' ? 'reading' : 'meaning']?.correct) {
        onward.before(note(skill === 'meaning' ? '意味 ✓　読みも正解すると1語です。' : '読み ✓　意味も正解すると1語です。'));
      }
      if (earned.rank > before.stamps.find(s => s.id === word.island).rank) {
        const stamp = after.stamps.find(s => s.id === word.island);
        status.prepend(sealSlots(earned, true));
        onward.before(h('strong', { class: 'earned' }, stamp.name + 'の' + stamp.medal + '印を獲得！',
          before.title !== after.title && '　新しい称号「' + after.title + '」'));
      }
      onward.focus();
    }));
    panel.replaceChildren(h('h2', { tabindex: '-1' }, SKILLS[skill].name + 'を選ぼう'),
      h('p', { class: 'cihai-line' }, zh(word.hanzi)), ...choices, status);
    panel.querySelector('h2').focus();
  }
}
