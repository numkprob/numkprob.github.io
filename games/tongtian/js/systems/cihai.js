import { isMastered, isWeak, isDue, newRecord, practice, review, MAX_STAGE } from '../core/srs.js';

// 後日談・輪回・習熟度には依存しない。解放状態は保存しない。
export const canOpenCihai = state => state?.story?.flags?.taotieDefeated === true;

export function checkBossRecord(state) {
  const flag = state.story.flags.taotieDefeated;
  const won = state.explore.cleared['a5-r08'] === true || state.rinne.round > 0;
  if ((flag !== undefined && typeof flag !== 'boolean') || (won && !canOpenCihai(state))) {
    throw new Error('饕餮の撃破記録を確認できません。');
  }
}

export const islands = [
  ['food', '食街', 'shíjiē', '食べ物と注文'],
  ['market', '集市', 'jíshì', '買い物'],
  ['home', '家园', 'jiāyuán', '暮らし'],
  ['school', '学堂', 'xuétáng', '学校'],
  ['station', '车站', 'chēzhàn', '交通'],
  ['garden', '花园', 'huāyuán', '自然'],
  ['clothes', '衣铺', 'yīpù', '衣服'],
  ['square', '广场', 'guǎngchǎng', '趣味'],
].map(([id, name, pinyin, label]) => ({ id, name, pinyin, label }));

// ①の例文を利用。選択肢の茶と米饭は第1層の既習語。
export const words = [{
  id: 'cihai-v-0001', island: 'food', grammar: 'f1-g-01',
  hanzi: '豆腐', meaning: 'とうふ', reading: 'dòufu',
  example: '这是豆腐。', ja: 'これは豆腐です。',
  alternatives: ['f1-w-0093', 'f1-w-0089'],
}];
export const skills = ['meaning', 'reading'];
export const emptyCihai = () => ({ records: {}, session: null });

export function checkCihai(data) {
  const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const validId = id => typeof id === 'string' && /^cihai-v-\d{4,}$/.test(id);
  const count = n => Number.isSafeInteger(n) && n >= 0;
  const requireValid = ok => { if (!ok) throw new Error('词海の学習記録を確認できません。'); };
  requireValid(object(data) && object(data.records));
  for (const [id, pair] of Object.entries(data.records)) {
    requireValid(validId(id) && object(pair) && Object.keys(pair).length > 0);
    for (const [skill, r] of Object.entries(pair)) {
      requireValid(skills.includes(skill) && object(r) && count(r.stage) && r.stage >= 1 && r.stage <= MAX_STAGE
        && count(r.due) && count(r.total) && r.total > 0 && count(r.correct) && r.correct <= r.total
        && Array.isArray(r.hist) && r.hist.length === Math.min(r.total, 10) && r.hist.every(x => x === 0 || x === 1));
      const recent = r.hist.reduce((sum, x) => sum + x, 0);
      requireValid(recent <= r.correct && r.hist.length - recent <= r.total - r.correct);
    }
  }
  const s = data.session;
  if (s === null) return;
  requireValid(object(s) && Array.isArray(s.queue) && count(s.index) && s.index < s.queue.length
    && s.queue.length <= 10 && ['new', 'review'].includes(s.mode)
    && s.queue.every(q => object(q) && validId(q.id) && skills.includes(q.skill))
    && new Set(s.queue.map(q => q.id)).size <= 5
    && new Set(s.queue.map(q => q.id + q.skill)).size === s.queue.length);
}

export function progress(list, records, now) {
  const rows = list.map(word => {
    const pair = records[word.id];
    const mastered = skills.every(k => isMastered(pair?.[k]));
    const due = pair ? skills.filter(k => !pair[k] || isDue(pair[k], now)) : [];
    const urgent = due.some(k => !pair[k] || isWeak(pair[k]));
    const time = Math.min(...due.map(k => pair[k]?.due ?? 0));
    return { word, pair, mastered, due, urgent, time };
  });
  const learned = rows.filter(r => r.pair).length;
  const mastered = rows.filter(r => r.mastered).length;
  const next = rows.reduce((min, r) => Math.min(min, ...Object.values(r.pair ?? {}).map(v => v.due)), Infinity);
  return { rows, learned, mastered, next, due: rows.filter(r => r.due.length).length, total: rows.length };
}

export function plan(rows, mode) {
  const fresh = mode === 'new';
  const selected = fresh ? rows.filter(r => !r.pair) : rows.filter(r => r.due.length)
    .sort((a, b) => b.urgent - a.urgent || a.time - b.time || a.word.id.localeCompare(b.word.id));
  return selected.slice(0, 5).flatMap(r =>
    (fresh ? skills : r.due).map(skill => ({ id: r.word.id, skill })));
}

export function resume(session, list) {
  if (!session) return null;
  const ids = new Set(list.map(w => w.id));
  const queue = session.queue.filter((q, i) => i < session.index || ids.has(q.id));
  return session.index < queue.length ? { ...session, queue } : null;
}

// 回答と次の位置をまとめ、保存できるまで元の状態には触れない。
export function answer(data, session, correct, ms, now) {
  const { queue, index } = session;
  const { id, skill } = queue[index];
  const pair = data.records[id] ?? {};
  const old = pair[skill];
  const opts = { correct, ms, now };
  const rec = old ? practice(old, opts) : review(newRecord(now), opts);
  rec.total = (old?.total ?? 0) + 1;
  rec.correct = (old?.correct ?? 0) + Number(correct);
  return {
    records: { ...data.records, [id]: { ...pair, [skill]: rec } },
    session: index + 1 < queue.length ? { ...session, index: index + 1 } : null,
  };
}
