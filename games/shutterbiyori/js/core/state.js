// ============================================================
// シャッター日和のセーブデータ（設計書 docs/photo-design.md 3.4・5.1）
// 保存のしかたは共通部品（games/_shared/save.js）に任せ、ここでは「何を保存するか」だけを決める。
//
// 写真そのものや、写真に入っている位置情報（GPS）・撮影時刻はセーブに入れない（設計書 3.4）。
// ============================================================

import { createSaveStore } from '../../../_shared/save.js';

export const SAVE_KEY = 'shutterbiyori.save';
export const SAVE_VERSION = 2;

/** 新しいセーブデータ */
export function createNewSave(now = Date.now()) {
  return {
    game: 'shutterbiyori',
    version: SAVE_VERSION,
    // 使った記録（何回開いたか・最後に開いた日時）
    user: { startedAt: now, visits: 0, lastVisit: 0 },
    // 持っている機材（設計書 3.2）。lenses：レンズの ID の並び、format：撮る形式（画質モード）
    // 段階1では作者の機材（キットレンズ・RAW＋FINE）に決め打ち。ほかの機材を選べるようにするのは後の段階
    gear: { lenses: ['nikkor-z-dx-16-50'], format: 'raw+fine' },
    // お題の記録（段階1から）。{ お題ID: { done, at, note } }。形は js/systems/records.js
    themes: {},
    // 今日のお題（段階1から）。{ day：'2026-12-14' の形, id, skip：「別のお題」を押した回数 }。まだ選んでいなければ null
    today: null,
    // 加工の講座の進み具合（段階3から）。{ 回ID: { done, at } }
    lessons: {},
    // 用語カードの間隔反復の記録（段階4から）。形は games/_shared/srs.js
    glossary: {},
    // 設定
    // motion：動きを減らすか。'auto'＝端末の設定に合わせる、'reduce'＝減らす、'full'＝減らさない
    // text：文字の大きさ。'normal'＝ふつう、'large'＝大きい（外でスマホで読むとき用）
    settings: { motion: 'auto', text: 'normal' },
    createdAt: now,
    lastSaved: 0,
  };
}

// 版 N のデータを版 N+1 に直す関数を、ここに順番に足していく。
const MIGRATIONS = {
  1(data) {
    for (const record of Object.values(data.themes ?? {})) {
      if (record.photo) {
        record.photos = [record.photo];
        delete record.photo;
      }
    }
    return { ...data, version: 2 };
  },
};

export const store = makeStore(SAVE_KEY);
export const playtestStore = uid => makeStore('shutterbiyori.playtest.' + uid);

function makeStore(key) {
  return createSaveStore({
    key,
    version: SAVE_VERSION,
    game: 'shutterbiyori',
    gameName: 'シャッター日和',
    exportPrefix: 'SHUTTERBIYORI-SAVE.',
    createNew: () => createNewSave(),
    migrations: MIGRATIONS,
  });
}

/** 開いた記録を付ける（回数と日時） */
export function recordVisit(state, now = Date.now()) {
  state.user.visits += 1;
  state.user.lastVisit = now;
  return state;
}

/** セーブを読む。なければ新しく作る（シャッター日和にはタイトル画面がなく、開けばすぐ使える） */
export function loadOrCreate(now = Date.now()) {
  const { state, error } = store.load();
  return { state: state ?? createNewSave(now), error, isNew: !state };
}
