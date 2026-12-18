// ============================================================
// Branch Line のセーブデータ（設計書 4・6.2）
// 保存のしかたは共通部品（games/_shared/save.js）に任せ、ここでは「何を保存するか」だけを決める。
//
// 公開リポジトリなので、作者の環境の情報（計算機の名前など）はここに書かない。
// 自分の路線網（4.6）は、作者が自分で読み込ませたときだけ、このセーブの中（ブラウザの中）に入る。
// ============================================================

import { createSaveStore } from '../../../_shared/save.js';

export const SAVE_KEY = 'branchline.save';
export const SAVE_VERSION = 1;

/** 新しいゲームのセーブデータ */
export function createNewSave(now = Date.now()) {
  return {
    game: 'branchline',
    version: SAVE_VERSION,
    // 運行設計士（プレイヤー）。社員番号は見た目だけの番号で、誰かを特定するものではない
    player: { staffNo: '', joinedAt: now, visits: 0, lastVisit: 0 },
    // 章ごとの進み具合（段階2）。形は js/systems/progress.js の chapterRecord
    chapters: {},
    // 事故対応（段階2）。{ 問題ID: { cleared, best: 少ない手数, at, play: 途中の様子 } }
    incidents: {},
    // 用語カードの間隔反復の記録（段階2）。{ 用語ID: { meaning: { stage, due, hist }, command: {…} } }
    glossary: {},
    // 自分の路線網（段階4）。形は js/systems/netmap.js の ensureNet
    // start：{ 計算機: 最初に読み込んだもの（出発点。終章で比べる） }、latest：{ 計算機: 最後に読み込んだもの }
    // owner：自分の GitHub の名前、ignore：対象外にしたもの、plan：正本、roles：計算機ごとの役割
    netmap: { start: {}, latest: {}, owner: null, ignore: {}, plan: {}, roles: {} },
    // 運用ルール帳（段階2）。研究用と個人開発用の2冊。{ 項目ID: { choice, note } }
    rulebook: { research: {}, dev: {} },
    // 練習場（段階1）：画面の中の PC の中身（ファイル・リポジトリ・打ったコマンド）。まだ入っていなければ null
    // 形は js/git/shell.js の Sandbox.toJSON()
    practice: null,
    // 設定
    // sound.se：効果音の音量（0〜1）
    // motion：動きを減らすか。'auto'＝端末の設定に合わせる、'reduce'＝減らす、'full'＝減らさない
    settings: { sound: { se: 0.5 }, motion: 'auto' },
    createdAt: now,
    lastSaved: 0,
  };
}

// 版 N のデータを版 N+1 に直す関数を、ここに順番に足していく。
// 例：MIGRATIONS[1] = (d) => { d.player.title = ''; d.version = 2; return d; };
const MIGRATIONS = {};

export const store = makeStore(SAVE_KEY);
export const playtestStore = uid => makeStore('branchline.playtest.' + uid);

function makeStore(key) {
  return createSaveStore({
    key,
    version: SAVE_VERSION,
    game: 'branchline',
    gameName: 'Branch Line ',
    exportPrefix: 'BRANCHLINE-SAVE.',
    createNew: () => createNewSave(),
    migrations: MIGRATIONS,
  });
}

/** 社員番号を作る（例：BL-0427）。rand は 0〜1 を返す関数 */
export function makeStaffNo(rand = Math.random) {
  return `BL-${String(Math.floor(rand() * 10000)).padStart(4, '0')}`;
}

/** はじめからのセーブを作る */
export function startNewGame(now = Date.now(), rand = Math.random) {
  const s = createNewSave(now);
  s.player.staffNo = makeStaffNo(rand);
  return s;
}

/** 指令室に出勤した記録を付ける（回数と日時） */
export function recordVisit(state, now = Date.now()) {
  state.player.visits += 1;
  state.player.lastVisit = now;
  return state;
}
