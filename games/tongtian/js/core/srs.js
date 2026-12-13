// ============================================================
// 間隔反復（設計書 4.2・5.9）
// 学習項目の「スキル」ごとに段階 0〜6 を持ち、正解・不正解で次に出す時刻を決める。
// 将来ほかの方法（FSRS など）に変えられるよう、間隔の計算はこのファイルだけにまとめる。
//
// 1つの記録（rec）の形：{ stage: 0〜6, due: 次に出す時刻（ミリ秒）, hist: [1,0,1,…] }
// ============================================================

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

/** 段階ごとの間隔（段階0は「覚えたばかり」） */
export const INTERVALS = [10 * MIN, 10 * MIN, 1 * DAY, 3 * DAY, 7 * DAY, 16 * DAY, 35 * DAY];

export const MAX_STAGE = 6;
export const MASTERED_STAGE = 4;   // 段階4以上を「習熟」とする
export const FAST_MS = 3000;       // これより速い正解は「速い」
export const SLOW_MS = 8000;       // これより遅い正解は「迷った」
export const FAST_BONUS = 1.2;     // 速い正解は間隔を 1.2倍に
const HIST_LENGTH = 10;            // 正誤の記録は直近10回だけ残す

/** 学習項目のスキル（設計書 4.2 の表） */
export const SKILLS = {
  meaning: { name: '意味', desc: '字を見て意味が分かる' },
  writing: { name: '書き分け', desc: '意味から字を選べる' },
  listening: { name: '聞き取り', desc: '音を聞いて意味が分かる' },
  tone: { name: '声調', desc: '音を聞いて声調が分かる' },
  reading: { name: '読み', desc: '字を見てピンインが分かる' },
  hear: { name: '聞き分け', desc: '似た音を聞き分けて、ピンインが分かる' },
  order: { name: '語順', desc: '文を正しい順に並べられる' },
};

/** 竹简で覚えたばかりの記録（最初の復習は10分後） */
export function newRecord(now) {
  return { stage: 0, due: now + INTERVALS[0], hist: [] };
}

/**
 * 答えた結果で記録を更新する（元の記録は変えずに、新しい記録を返す）。
 * - 正解：段階が1上がる。速ければ間隔を少し延ばし、迷った（遅い）ときは延ばさない。
 * - 不正解：段階が2下がる（最低1）。
 * @param {object} rec 今の記録
 * @param {{correct:boolean, ms?:number, now:number}} answer
 */
export function review(rec, { correct, ms = SLOW_MS, now }) {
  const hist = [...(rec.hist ?? []), correct ? 1 : 0].slice(-HIST_LENGTH);
  if (!correct) {
    const stage = Math.max(1, rec.stage - 2);
    return { stage, due: now + INTERVALS[stage], hist };
  }
  const stage = Math.min(MAX_STAGE, rec.stage + 1);
  let interval = INTERVALS[stage];
  if (ms < FAST_MS) interval = Math.round(interval * FAST_BONUS);
  return { stage, due: now + interval, hist };
}

/**
 * 戦闘や封印の練習で答えたときの記録（戦闘＝復習。設計書 4.4）。
 * - 期限が来ていれば、ふつうの復習と同じ（review）。
 * - 期限前の正解は、正誤の記録だけ残す（短い間に何度も正解して段階が飛び上がらないように）。
 * - 期限前でも、間違えたら段階を下げる（苦手はすぐ復習に戻す）。
 */
export function practice(rec, { correct, ms = SLOW_MS, now }) {
  if (rec.due <= now || !correct) return review(rec, { correct, ms, now });
  return { ...rec, hist: [...(rec.hist ?? []), 1].slice(-HIST_LENGTH) };
}

/** 速さの分類（画面に出す用） */
export function speedOf(ms) {
  if (ms < FAST_MS) return 'fast';
  if (ms > SLOW_MS) return 'slow';
  return 'normal';
}

export const isMastered = (rec) => !!rec && rec.stage >= MASTERED_STAGE;
export const isDue = (rec, now) => !!rec && rec.due <= now;
/** 弱点メモ：最後に間違えた記録 */
export const isWeak = (rec) => !!rec && rec.hist?.length > 0 && rec.hist[rec.hist.length - 1] === 0;

/**
 * 今日の復習の列を作る。
 * srs：セーブの srs（{ 項目ID: { スキル: rec } }）
 * 並べ方：弱点メモ（最後に間違えたもの）が先、次に期限を長く過ぎているもの。
 * limit：この回に出す最大数
 */
export function buildQueue(srs, now, limit = Infinity) {
  const list = [];
  for (const [itemId, skills] of Object.entries(srs)) {
    for (const [skill, rec] of Object.entries(skills)) {
      if (isDue(rec, now)) list.push({ itemId, skill, rec });
    }
  }
  list.sort((a, b) => (isWeak(b.rec) - isWeak(a.rec)) || (a.rec.due - b.rec.due));
  return list.slice(0, limit);
}

/** 期限が来ている数 */
export function countDue(srs, now) {
  let n = 0;
  for (const skills of Object.values(srs)) {
    for (const rec of Object.values(skills)) if (isDue(rec, now)) n++;
  }
  return n;
}

/** 次に期限が来る時刻（なければ null） */
export function nextDue(srs) {
  let min = null;
  for (const skills of Object.values(srs)) {
    for (const rec of Object.values(skills)) if (min === null || rec.due < min) min = rec.due;
  }
  return min;
}

/** 習熟したスキルの数（プレイヤーのレベルに使う。設計書 4.5） */
export function countMastered(srs) {
  let n = 0;
  for (const skills of Object.values(srs)) {
    for (const rec of Object.values(skills)) if (isMastered(rec)) n++;
  }
  return n;
}

/** その日の区切り（端末の時刻で、日付が変わったら新しい日） */
export function dayKey(now) {
  const d = new Date(now);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
