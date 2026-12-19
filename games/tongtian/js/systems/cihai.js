import { isMastered, isDue, newRecord, practice, review, MAX_STAGE } from '../core/srs.js';
import { shuffle } from '../core/pinyin.js';
import { selectReview } from '../core/reviewQueue.js';
import { moreWords } from './cihaiWords.js';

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

// 先頭は保存に使う固定番号。並べ替えても変更しない。末尾2つは第1層の選択肢。
const foodWords = [
  [1, '豆腐', 'とうふ', 'dòufu', '01', '这是豆腐。', 'これは豆腐です。', 93, 89],
  [2, '鸡蛋', '卵', 'jīdàn', '09', '我喜欢吃鸡蛋。', '私は卵を食べるのが好きです。', 91, 95],
  [3, '面包', 'パン', 'miànbāo', '07', '早上我想吃面包。', '朝はパンを食べたいです。', 90, 91],
  [4, '粥', 'おかゆ', 'zhōu', '06', '我要一碗粥。', 'おかゆを一杯ください。', 89, 90],
  [5, '牛奶', '牛乳', 'niúnǎi', '04', '你喝牛奶吗？', '牛乳を飲みますか？', 93, 94],
  [6, '牛肉', '牛肉', 'niúròu', '08', '有牛肉吗？', '牛肉はありますか？', 100, 92],
  [7, '鸡肉', '鶏肉', 'jīròu', '09', '我喜欢吃鸡肉。', '私は鶏肉を食べるのが好きです。', 91, 100],
  [8, '猪肉', '豚肉', 'zhūròu', '01', '这是猪肉吗？', 'これは豚肉ですか？', 92, 100],
  [9, '鱼', '魚', 'yú', '07', '今天我想吃鱼。', '今日は魚を食べたいです。', 100, 89],
  [10, '虾', 'エビ', 'xiā', '15', '虾多少钱一斤？', 'エビは一斤いくらですか？', 92, 95],
  [11, '炒饭', 'チャーハン', 'chǎofàn', '06', '我要一碗炒饭。', 'チャーハンを一杯ください。', 89, 90],
  [12, '汤', 'スープ', 'tāng', '07', '我想喝汤。', 'スープを飲みたいです。', 93, 94],
  [13, '火锅', '火鍋', 'huǒguō', '04', '我们一起吃火锅吗？', '一緒に火鍋を食べますか？', 100, 92],
  [14, '馒头', '具なしの蒸しパン', 'mántou', '06', '我要两个馒头。', '蒸しパンを2つください。', 91, 92],
  [15, '豆浆', '豆乳', 'dòujiāng', '09', '你喜欢喝豆浆吗？', '豆乳を飲むのは好きですか？', 94, 93],
  [16, '香蕉', 'バナナ', 'xiāngjiāo', '15', '香蕉多少钱一斤？', 'バナナは一斤いくらですか？', 95, 91],
  [17, '西瓜', 'スイカ', 'xīguā', '17', '这西瓜太好吃了！', 'このスイカ、とてもおいしい！', 95, 92],
  [18, '草莓', 'イチゴ', 'cǎoméi', '07', '我想买草莓。', 'イチゴを買いたいです。', 95, 91],
  [19, '葡萄', 'ブドウ', 'pútao', '09', '妹妹喜欢吃葡萄。', '妹はブドウを食べるのが好きです。', 95, 90],
  [20, '梨', 'ナシ', 'lí', '06', '我买了三个梨。', 'ナシを3つ買いました。', 95, 92],
  [21, '咖啡', 'コーヒー', 'kāfēi', '06', '我要一杯咖啡。', 'コーヒーを一杯ください。', 93, 94],
  [22, '果汁', '果物のジュース', 'guǒzhī', '08', '有果汁吗？', 'ジュースはありますか？', 94, 93],
  [23, '奶茶', 'ミルクティー', 'nǎichá', '15', '一杯奶茶多少钱？', 'ミルクティーは一杯いくらですか？', 93, 94],
  [24, '蛋糕', 'ケーキ', 'dàngāo', '07', '我想买一个蛋糕。', 'ケーキを1つ買いたいです。', 91, 95],
  [25, '冰淇淋', 'アイスクリーム', 'bīngqílín', '09', '你喜欢吃冰淇淋吗？', 'アイスクリームは好きですか？', 95, 92],
].map(([number, hanzi, meaning, reading, grammar, example, ja, a, b]) => ({
  id: 'cihai-v-' + String(number).padStart(4, '0'), island: 'food', grammar: 'f1-g-' + grammar,
  hanzi, meaning, reading, example, ja,
  alternatives: [a, b].map(n => 'f1-w-' + String(n).padStart(4, '0')),
}));
export const words = [...foodWords, ...moreWords];
export const skills = ['meaning', 'reading'];

// 正解の累計から印章を復元する。誤答で段階が下がっても失わない。
export function seals(records) {
  const stamps = islands.map(island => {
    const list = words.filter(w => w.island === island.id);
    const done = list.filter(w => skills.every(k => records[w.id]?.[k]?.correct > 0)).length;
    const targets = [5, 15, list.length];
    const rank = targets.filter(n => done >= n).length;
    return { ...island, done, rank, next: targets[rank], medal: ['', '銅', '銀', '金'][rank] };
  });
  const total = stamps.reduce((sum, stamp) => sum + stamp.rank, 0);
  const title = ['旅の始まり', '词海の旅人', '词海の案内人', '八島の航海士'][Math.min(...stamps.map(s => s.rank))];
  return { stamps, total, title };
}

// 既に触れた同じ島の語を優先し、足りないときは第1層の既習語で補う。
export function choicesFor(word, skill, records, items) {
  const learned = words.filter(w => w.island === word.island && w.id !== word.id && records[w.id]);
  const fallback = word.alternatives.map(id => {
    const other = items.get(id);
    return skill === 'reading' ? other.pinyin : other.meaning[0];
  });
  const pool = [...new Set([...shuffle(learned.map(w => w[skill])), ...shuffle(fallback)])];
  return shuffle([word[skill], ...pool.filter(label => label !== word[skill]).slice(0, 2)]);
}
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
    return { word, pair, mastered, due };
  });
  const learned = rows.filter(r => r.pair).length;
  const mastered = rows.filter(r => r.mastered).length;
  const next = rows.reduce((min, r) => Math.min(min, ...Object.values(r.pair ?? {}).map(v => v.due)), Infinity);
  return { rows, learned, mastered, next, due: rows.filter(r => r.due.length).length, total: rows.length };
}

export function plan(rows, mode, now, random = Math.random) {
  if (mode === 'new') {
    const ids = rows.filter(r => !r.pair).slice(0, 5).map(r => r.word.id);
    const readings = shuffle(ids, random);
    if (ids.length > 1 && readings[0] === ids.at(-1)) readings.push(readings.shift());
    if (ids.length > 2 && readings.every((id, i) => id === ids[i])) {
      [readings[0], readings[1]] = [readings[1], readings[0]];
    }
    return [...ids.map(id => ({ id, skill: 'meaning' })),
      ...readings.map(id => ({ id, skill: 'reading' }))];
  }
  const groups = rows.filter(r => r.due.length).map(r => r.due.map(skill =>
    ({ id: r.word.id, skill, rec: r.pair[skill] ?? { due: 0, hist: [0] } })));
  return selectReview(groups, now, 5, random).map(({ id, skill }) => ({ id, skill }));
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
  const reviewedAt = session.mode === 'review' ? now : old?.reviewedAt;
  if (reviewedAt !== undefined) rec.reviewedAt = reviewedAt;
  rec.total = (old?.total ?? 0) + 1;
  rec.correct = (old?.correct ?? 0) + Number(correct);
  return {
    records: { ...data.records, [id]: { ...pair, [skill]: rec } },
    session: index + 1 < queue.length ? { ...session, index: index + 1 } : null,
  };
}

// 所持品を増減せず、旧セーブでも同じ条件で判定する。
export function hasSeaPass(state) {
  return canOpenCihai(state) && seals(state.cihai.records).total > 0;
}
