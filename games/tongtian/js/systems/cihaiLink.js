import { answer, canOpenCihai, choicesFor, progress, resume, skills, words } from './cihai.js';
import { isDue, isWeak } from '../core/srs.js';

export function reviewLink(state, now) {
  if (!canOpenCihai(state)) return null;
  const { records, session } = state.cihai;
  const p = progress(words, records, now);
  const unfinished = resume(session, words);
  if (unfinished) return { label: '続きから', params: { study: true } };
  if (p.due) return { label: '復習 ' + p.due + '語', params: { reviewDue: true } };
  return null;
}

// 言灵の任意の別枠。未回答の種類や、中断中の問題の先取りを防ぐ。
export function battlePick(state, opts, previous, now, history = []) {
  if (!canOpenCihai(state) || opts?.typing || opts?.question) return null;
  const { records, session } = state.cihai;
  const reserved = session?.queue.slice(session.index) ?? [];
  const candidates = [];
  for (const word of words) for (const skill of skills) {
    const rec = records[word.id]?.[skill];
    if (!rec || reserved.some(q => q.id === word.id && q.skill === skill)) continue;
    const due = isDue(rec, now);
    candidates.push({ word, skill, due, weak: isWeak(rec), time: rec.due });
  }
  // 期限の来た語の中で、直近の表記と問題形式を避ける。1語しかなければ再出題できる。
  const recent = c => history.findLastIndex(h => h.hanzi === c.word.hanzi);
  const repeat = c => Number(c.skill === history.at(-1)?.skill);
  return candidates.sort((a, b) => b.due - a.due ||
    recent(a) - recent(b) ||
    Number(a.word.id === previous) - Number(b.word.id === previous) ||
    b.weak - a.weak || repeat(a) - repeat(b) || a.time - b.time)[0] ?? null;
}

export function battleQuestion(pick, records, items) {
  const { word, skill } = pick;
  const labels = choicesFor(word, skill, records, items);
  return {
    skill, prompt: { kind: 'hanzi', text: word.hanzi },
    choices: labels.map(label => ({ label, kind: skill === 'reading' ? 'pinyin' : 'ja' })),
    answer: labels.indexOf(word[skill]),
    reveal: { hanzi: word.hanzi, pinyin: word.reading, ja: word.meaning },
  };
}

export function battleAnswer(state, pick, correct, ms, now) {
  const { word: { id }, skill } = pick;
  const data = state.cihai;
  const stage = data.records[id][skill].stage;
  const single = { queue: [{ id, skill }], index: 0 };
  data.records = answer(data, single, correct, ms, now).records;
  return stage;
}
