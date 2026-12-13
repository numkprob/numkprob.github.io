// ============================================================
// 間隔反復（忘れかけたころに出し直す復習のしかた）の共通部品
// 通天塔の games/tongtian/js/core/srs.js から、ゲームに依存しない部分を写したもの（Branch Line 段階2）。
// 何を覚えるか（スキルの種類など）は各ゲームが決める。通天塔は作業が落ち着いてから、こちらに切り替える。
//
// 1つの記録（rec）の形：{ stage: 0〜6, due: 次に出す時刻（ミリ秒）, hist: [1,0,1,…] }
// 記録の集まり（srs）の形：{ 項目ID: { スキル: rec } }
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

/** 覚えたばかりの記録（最初の復習は10分後） */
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
 * 期限の前に練習したときの記録。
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
/** 弱点：最後に間違えた記録 */
export const isWeak = (rec) => !!rec && rec.hist?.length > 0 && rec.hist[rec.hist.length - 1] === 0;

/**
 * 復習の列を作る。
 * 並べ方：弱点（最後に間違えたもの）が先、次に期限を長く過ぎているもの。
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

/** 習熟した記録の数 */
export function countMastered(srs) {
  let n = 0;
  for (const skills of Object.values(srs)) {
    for (const rec of Object.values(skills)) if (isMastered(rec)) n++;
  }
  return n;
}
