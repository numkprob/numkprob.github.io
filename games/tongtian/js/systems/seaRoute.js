import { canOpenCihai, resume, seals, skills, words } from './cihai.js';

// 後から島が増えても、取得済みの第2層への資格は変えない。
const CHARMS = {
  food: '湯気の小碗', market: '結び紐の巾着', home: '家の鍵', school: '竹簡のしおり',
  station: '渡し舟の札', garden: '竹の葉', clothes: '刺繍の花', square: '小さな鈴',
};

const missing = (records, word) => skills.filter(key => !records[word.id]?.[key]?.correct);

// 期限によらず未正解の技能だけ。新しい語は通常の「新しく学ぶ」に回す。
export function finishingQueue(records, island, limit = 5) {
  return words.filter(w => w.island === island && records[w.id])
    .map(w => ({ id: w.id, left: missing(records, w).sort((a, b) =>
      (records[w.id][a]?.reviewedAt ?? -1) - (records[w.id][b]?.reviewedAt ?? -1)) }))
    .filter(row => row.left.length)
    .sort((a, b) => a.left.length - b.left.length)
    .slice(0, Math.min(5, limit))
    .map(row => ({ id: row.id, skill: row.left[0] }));
}

export function seaRoute(state) {
  if (!canOpenCihai(state)) return null;
  const { records, session } = state.cihai;
  const book = seals(records);
  const stops = Object.entries(CHARMS).map(([id, charm]) => {
    const stamp = book.stamps.find(s => s.id === id);
    return { ...stamp, id, charm: stamp?.rank ? charm : null, done: stamp?.done ?? 0 };
  });
  const bronze = stops.filter(s => s.done >= 5).length;
  const silver = stops.filter(s => s.done >= 15).length;
  const ready = bronze === stops.length;
  const target = ready ? 15 : 5;
  const pending = resume(session, words);
  const active = pending && words.find(w => w.id === pending.queue[pending.index].id)?.island;
  const started = new Set(words.filter(w => records[w.id]).map(w => w.island));
  const next = stops.filter(s => s.done < target)
    .sort((a, b) => b.done - a.done || Number(started.has(b.id)) - Number(started.has(a.id)))[0];
  const current = stops.find(s => s.id === active);
  const progress = '通行証　' + bronze + '/' + stops.length + '島';
  const note = ready ? '八つの印がそろった。階段の上から、鐘の音が聞こえる。'
    : current ? current.name + 'の練習が途中です。続きから始めよう。'
    : !Object.keys(records).length ? '八つの島で銅印を集めよう。まずは食街で5語の意味と読みを覚えよう。'
    : next.name + 'の銅印まであと' + (5 - next.done) + '語。意味と読みの両方に正解しよう。';
  const title = ready ? '第2層へ上る' : current ? current.name + 'の続きをする'
    : Object.keys(records).length ? next.name + 'へ進む' : '词海の地図を見る';
  const params = ready ? { entrance: true } : current ? { study: true }
    : Object.keys(records).length ? { island: next.id } : {};
  return { book, stops, bronze, silver, ready, target, next, progress, title, note, params };
}

// 第8章の物語条件は別途必要。これは語彙の条件だけを判定する。
export const hasBossVocabulary = state => seaRoute(state)?.silver === Object.keys(CHARMS).length;
