import { h } from './dom.js';
import { data } from '../core/data.js';
import { dueCards, choices, answerCard } from '../systems/cards.js';

const button = (text, onclick) => h('button', { class: 'btn btn--ghost btn--small', onclick }, text);

export function glossaryScreen(app) {
  const cards = data.cards;
  const records = app.state.glossary;
  const unlocked = cards.filter(c => records[c.id]);
  const due = dueCards(app.state, cards);
  const panel = h('section', { class: 'group quiz' });
  function ask(card) {
    const started = performance.now();
    const feedback = h('div', { role: 'status' });
    const buttons = choices(card, cards).map(option => button(option.answer, () => {
      const correct = card.id === option.id;
      answerCard(app.state, card.id, correct, performance.now() - started);
      app.save();
      for (const b of buttons) b.disabled = true;
      const remaining = dueCards(app.state, cards);
      const next = button(remaining.length ? '次のカードへ →' : '復習を終える', () => app.render('glossary'));
      feedback.replaceChildren(h('strong', {}, correct ? '正解です。' : 'もう一度覚えよう。'),
        h('p', {}, card.term + '　' + card.answer),
        h('p', {}, '次の復習　' + new Date(records[card.id].due).toLocaleString('ja-JP')),
        button('解説を読む', () => app.go('feature', { id: card.feature })), next);
      next.focus({ preventScroll: true });
    }));
    panel.replaceChildren(h('p', {}, 'この用語の意味は？'), h('h2', {}, card.term), ...buttons, feedback);
  }
  if (due.length) ask(due[0]);
  else if (unlocked.length) {
    const next = Math.min(...unlocked.map(c => records[c.id].due));
    panel.append('復習できました。次は ' + new Date(next).toLocaleString('ja-JP') + ' から。');
  } else {
    panel.append('お題に「やった！」を付けると、関連する用語が復習に加わります。',
      button('お題を選ぶ →', () => app.go('themes')));
  }
  return h('section', { class: 'screen' },
    button('← トップへ', () => app.go('top')),
    h('p', { class: 'kicker' }, 'Words'),
    h('h1', { class: 'screen__title', tabindex: '-1' }, '用語カード'),
    h('p', { class: 'lead' }, '復習に追加済み　' + unlocked.length + ' / ' + cards.length),
    panel,
    h('h2', { class: 'tlist__title' }, '用語を調べる'),
    cards.map(c => h('details', { class: 'word' },
      h('summary', {}, c.term), h('p', {}, c.answer),
      button('関連する解説', () => app.go('feature', { id: c.feature })))));
}
