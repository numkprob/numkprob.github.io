import { newRecord, practice, isDue } from '../../../_shared/srs.js';

export function unlockCards(state, cards, now = Date.now()) {
  state.glossary ??= {};
  for (const card of cards) {
    if (card.themes.some(id => state.themes[id]?.done)) {
      state.glossary[card.id] ??= { ...newRecord(now), due: now };
    }
  }
}

export function dueCards(state, cards, now = Date.now()) {
  return cards.filter(c => isDue(state.glossary[c.id], now))
    .sort((a, b) => state.glossary[a.id].due - state.glossary[b.id].due);
}

export function answerCard(state, id, correct, ms, now = Date.now()) {
  state.glossary[id] = practice(state.glossary[id], { correct, ms, now });
}

function shuffle(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function choices(card, cards) {
  return shuffle([card, ...shuffle(cards.filter(c => c.id !== card.id)).slice(0, 3)]);
}
