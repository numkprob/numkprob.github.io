import { creditSkill } from '../systems/level.js';
import { checkBossRecord, checkCihai, emptyCihai } from '../systems/cihai.js';
import { validReviewSession } from '../systems/learning.js';
import { dailyTaskRecords, DEFAULT_REVIEW_GOAL, validReviewGoal } from '../systems/dailyTasks.js';
// ============================================================
// 状態とセーブ（設計書 4.11・6.3）
// - ブラウザの localStorage（ブラウザの中にある小さな保存場所）に保存する
// - セーブデータには版番号（version）を持たせ、形が変わったら変換してから読む
// - 書き出し・読み込み用に、セーブデータを1本の文字列にできる
// ============================================================

export const SAVE_KEY = 'tongtian.save';
export const BROKEN_KEY = 'tongtian.save.broken'; // 読めなかったセーブの退避先
export const SAVE_VERSION = 6;
const EXPORT_PREFIX = 'TONGTIAN-SAVE.'; // 書き出した文字列の目印

/** 新しいゲームのセーブデータ（設計書 6.3 の形） */
export function createNewSave() {
  return {
    version: SAVE_VERSION,
    cihai: emptyCihai(),
    player: { name: '', zhName: '', floor: 1, avatar: 'sora' },
    srs: {},
    companions: {},
    inventory: { coins: 0, materials: {}, equipment: [], equipped: {}, items: { tea: 3 } },
    // 探索：区域・いるマス・倒した敵・開けた封印・取った宝箱・見た出来事・体力
    // pos：いるマス（null＝区域の入口）、face：向き、fog：見えたマス（区域ごとに '0'/'1' の列）
    explore: { area: '', pos: null, face: 'up', fog: {}, cleared: {}, opened: {}, taken: {}, seen: {}, solved: {}, tries: {}, hp: null, run: { coins: 0 } },
    minigames: { toneFarm: {}, glyphForge: {} },
    story: { chapter: 0, flags: {} },
    // 記録（図鑑・実績）：wins＝敵ごとに倒した回数、correct＝正解の合計、bestCombo＝連撃ゲージの最高、combos＝合体技、defeats＝負け、gifts＝贈り物
    stats: { wins: {}, correct: 0, bestCombo: 0, combos: 0, defeats: 0, gifts: 0 },
    // 取った実績（ID → 時刻）
    achievements: {},
    // 輪回（systems/rinne.js）：越えた輪の数・悟り・輪ごとの最速・縛りで勝った回数
    rinne: { round: 0, wu: 0, best: {}, wins: { listen: 0, half: 0, type: 0 } },
    // 竹简で学んだ束（束ID → 学んだ時刻）と、その日の数（新しい語・復習）
    learning: { lessons: {}, reviewSession: null,
      daily: { day: '', newLearned: 0, reviewed: 0, practiced: 0, seaReviewed: 0, harvested: false } },
    dailyTasks: {},
    // 传音：スレッドごとの進み具合（log：表示済みのノード、at：次に進むノード、awaiting：選択肢待ち）
    chat: { threads: {} },
    // sound：音量（0〜1）。autoVoice：場面のせりふを自動で読む。jaVoice：日本語のせりふも読む
    settings: {
      newPerDay: 15, reviewGoal: DEFAULT_REVIEW_GOAL, voice: null, rate: 1.0, showPinyin: true, showJa: true,
      sound: { bgm: 0.4, se: 0.6, voice: 1.0 }, autoVoice: true, jaVoice: true,
      castVoice: {}, // 人物ごとに選んだ声 { xiaoyang: { zh: voiceURI, ja: voiceURI } }。なければ自動
    },
    createdAt: Date.now(),
    lastSaved: 0,
  };
}

// ------------------------------------------------------------
// 変換（マイグレーション）
// 版 N のデータを版 N+1 に直す関数を、ここに順番に足していく。
// 例：MIGRATIONS[1] = (d) => { d.player.title = ''; d.version = 2; return d; };
// ------------------------------------------------------------
const MIGRATIONS = {
  5(data) {
    return { ...data, version: 6 };
  },
  4(data) {
    return { ...data, version: 5 };
  },
  3(data) {
    return { cihai: emptyCihai(), ...data, version: 4 };
  },
  2(data) {
    if (!isPlainObject(data.player) || !isPlainObject(data.srs)) throw new Error('学習記録を変換できません。');
    const srs = structuredClone(data.srs);
    for (const skills of Object.values(srs)) {
      if (!isPlainObject(skills)) throw new Error('スキルの記録を変換できません。');
      for (const rec of Object.values(skills)) {
        if (!isPlainObject(rec) || !Number.isInteger(rec.stage) || rec.stage < 0 || rec.stage > 6) {
          throw new Error('学習段階を変換できません。');
        }
        creditSkill(null, rec);
      }
    }
    return { ...data, srs, version: 3 };
  },
  1(data) {
    if (!isPlainObject(data.player) || typeof data.player.name !== 'string'
        || !Number.isInteger(data.player.floor) || data.player.floor < 1) {
      throw new Error('主人公の情報を確認できないため、変換を中止しました。');
    }
    return { ...data, player: { ...data.player, avatar: 'sora' }, version: 2 };
  },
};

/** 古い版のデータを今の版まで順に変換する */
export function migrate(data) {
  if (typeof data.version !== 'number') {
    throw new Error('版番号がないため、通天塔のセーブデータではないようです。');
  }
  if (data.version > SAVE_VERSION) {
    throw new Error(`このセーブデータは新しい版（v${data.version}）のものです。ゲームを最新にしてから読み込んでください。`);
  }
  while (data.version < SAVE_VERSION) {
    const step = MIGRATIONS[data.version];
    if (!step) throw new Error(`版 v${data.version} からの変換が見つかりません。`);
    data = step(data);
  }
  return data;
}

/** 足りない項目を初期値で埋める（古いデータや手で直したデータでも動くように） */
function fillDefaults(target, defaults) {
  for (const [key, value] of Object.entries(defaults)) {
    if (!(key in target)) {
      target[key] = structuredClone(value);
    } else if (isPlainObject(value) && isPlainObject(target[key])) {
      fillDefaults(target[key], value);
    }
  }
  return target;
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/** 文字列や JSON から読んだデータを、今の版の正しい形にする */
function normalize(raw) {
  if (!isPlainObject(raw)) throw new Error('セーブデータの形が正しくありません。');
  const data = migrate(raw);
  checkCihai(data.cihai);
  const state = fillDefaults(data, createNewSave());
  if (!validReviewGoal(state.settings.reviewGoal)) state.settings.reviewGoal = DEFAULT_REVIEW_GOAL;
  if (!isPlainObject(state.dailyTasks) || Object.entries(state.dailyTasks).some(([day, entry]) =>
    !/^\d{4}-\d{2}-\d{2}$/.test(day) || !validReviewGoal(entry?.target)
    || typeof entry.review !== 'boolean' || typeof entry.harvest !== 'boolean')) {
    throw new Error('デイリータスクの記録を確認できません。');
  }
  state.learning.daily.harvested = state.learning.daily.harvested === true;
  if (!validReviewSession(state.learning.reviewSession, state.srs)) {
    throw new Error('途中の復習記録を確認できません。');
  }
  checkBossRecord(state);
  return state;
}

// ------------------------------------------------------------
// localStorage への保存と読み込み
// ------------------------------------------------------------

/** セーブがあるかどうか */
export function hasSave() {
  try {
    return localStorage.getItem(SAVE_KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * セーブを読む。
 * 戻り値：{ state, error }。セーブがなければ state は null。
 * 読めなかったときは元の文字列を BROKEN_KEY に退避し、error に理由を入れる。
 */
export function loadGame(key = SAVE_KEY) {
  let text;
  try {
    text = localStorage.getItem(key);
  } catch {
    return { state: null, error: 'このブラウザでは保存場所（localStorage）が使えません。' };
  }
  if (text === null) return { state: null, error: null };
  try {
    return { state: normalize(JSON.parse(text)), error: null };
  } catch (e) {
    try { localStorage.setItem(key === SAVE_KEY ? BROKEN_KEY : key + '.broken', text); } catch { /* 退避できなくても続ける */ }
    const reason = e instanceof SyntaxError ? 'データが壊れているか、途中で切れています。' : e.message;
    return { state: null, original: text, error: `セーブを読めませんでした：${reason}` };
  }
}

/** セーブする。成功したら true */
export function saveGame(state, key = SAVE_KEY, now = Date.now()) {
  try {
    const dailyTasks = dailyTaskRecords(state, now);
    localStorage.setItem(key, JSON.stringify({ ...state, dailyTasks, lastSaved: now }));
    state.dailyTasks = dailyTasks;
    state.lastSaved = now;
    return true;
  } catch (e) {
    console.warn('セーブに失敗しました', e);
    return false;
  }
}

/** セーブを消す */
export function deleteSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* 何もしない */ }
}

// ------------------------------------------------------------
// 書き出し・読み込み（パソコンとスマホの間で移すため）
// 中身は JSON を Base64（英数字だけの文字列）にしたもの。
// 日本語の名前も壊れないよう、UTF-8 のバイト列にしてから変換する。
// ------------------------------------------------------------

/** セーブデータを1本の文字列にする */
export function exportSave(state) {
  const json = JSON.stringify(state);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return EXPORT_PREFIX + btoa(binary);
}

/** 書き出した文字列（または JSON そのもの）から、セーブデータを作る。失敗したら例外 */
export function importSave(text) {
  const s = text.trim();
  if (!s) throw new Error('文字列が空です。');
  let raw;
  if (s.startsWith('{')) {
    raw = JSON.parse(s); // JSON をそのまま貼った場合も受け付ける
  } else {
    const body = s.startsWith(EXPORT_PREFIX) ? s.slice(EXPORT_PREFIX.length) : s;
    let json;
    try {
      const binary = atob(body.replace(/\s+/g, ''));
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      json = new TextDecoder().decode(bytes);
      raw = JSON.parse(json);
    } catch {
      throw new Error('文字列を読み取れませんでした。最後まで正しくコピーできているか確かめてください。');
    }
  }
  return normalize(raw);
}
