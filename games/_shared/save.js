// ============================================================
// セーブの共通部品（ゲームどうしで使い回す）
// - ブラウザの localStorage（ブラウザの中にある小さな保存場所）に、ゲームごとの名前で保存する
// - セーブデータには版番号（version）を持たせ、形が変わったら変換（マイグレーション）してから読む
// - 書き出し・読み込み用に、セーブデータを1本の文字列にできる（パソコンとスマホの間で移すため）
// - 中身の形はゲームが決める。この部品は「どう保存するか」だけを受け持つ
//
// 使い方：
//   const store = createSaveStore({
//     key: 'mygame.save', version: 1, game: 'mygame', gameName: 'My Game',
//     exportPrefix: 'MYGAME-SAVE.', createNew: () => ({ ... }), migrations: {},
//   });
//   const { state, error } = store.load();
//   store.save(state);
//
// 通天塔（games/tongtian/js/core/state.js）の作りをもとに、ゲームに依存しない形にしたもの。
// 通天塔は作業が落ち着いてから、これに切り替える予定（Branch Line 設計書 6.1）。
// ============================================================

/**
 * ゲームごとのセーブの置き場を作る。
 * @param {object} o
 * @param {string} o.key           localStorage に保存するときの名前
 * @param {number} o.version       今のセーブデータの版
 * @param {() => object} o.createNew  新しいセーブデータを作る関数（version を含めること）
 * @param {Record<number, (d: object) => object>} [o.migrations]  版 N → N+1 の変換
 * @param {string} [o.game]        セーブデータの game の欄に入れる名前。あれば、違うゲームのデータを読まない
 * @param {string} [o.gameName]    人に見せるゲームの名前（エラーの文に使う）
 * @param {string} [o.exportPrefix] 書き出した文字列の先頭に付ける目印
 * @param {() => Storage} [o.storage] 保存場所を返す関数（テストで差し替える用。ふつうは省略）
 */
export function createSaveStore({
  key,
  version,
  createNew,
  migrations = {},
  game = null,
  gameName = 'このゲーム',
  exportPrefix = 'SAVE.',
  storage = () => globalThis.localStorage,
}) {
  const brokenKey = `${key}.broken`; // 読めなかったセーブの退避先

  /** 古い版のデータを今の版まで順に変換する */
  function migrate(data) {
    if (typeof data.version !== 'number') {
      throw new Error(`版番号がないため、${gameName}のセーブデータではないようです。`);
    }
    if (game && data.game !== game) {
      throw new Error(`${gameName}のセーブデータではないようです。`);
    }
    if (data.version > version) {
      throw new Error(`このセーブデータは新しい版（v${data.version}）のものです。ゲームを最新にしてから読み込んでください。`);
    }
    while (data.version < version) {
      const step = migrations[data.version];
      if (!step) throw new Error(`版 v${data.version} からの変換が見つかりません。`);
      data = step(data);
    }
    return data;
  }

  /** 文字列や JSON から読んだデータを、今の版の正しい形にする */
  function normalize(raw) {
    if (!isPlainObject(raw)) throw new Error('セーブデータの形が正しくありません。');
    return fillDefaults(migrate(raw), createNew());
  }

  /** セーブがあるかどうか */
  function has() {
    try {
      return storage().getItem(key) !== null;
    } catch {
      return false;
    }
  }

  /**
   * セーブを読む。
   * 戻り値：{ state, error }。セーブがなければ state は null。
   * 読めなかったときは元の文字列を退避先に移し、error に理由を入れる。
   */
  function load() {
    let text;
    try {
      text = storage().getItem(key);
    } catch {
      return { state: null, error: 'このブラウザでは保存場所（localStorage）が使えません。' };
    }
    if (text === null) return { state: null, error: null };
    try {
      return { state: normalize(JSON.parse(text)), error: null };
    } catch (e) {
      try { storage().setItem(brokenKey, text); } catch { /* 退避できなくても続ける */ }
      const reason = e instanceof SyntaxError ? 'データが壊れているか、途中で切れています。' : e.message;
      return { state: null, error: `セーブを読めませんでした：${reason}` };
    }
  }

  /** セーブする。成功したら true */
  function save(state) {
    state.lastSaved = Date.now();
    try {
      storage().setItem(key, JSON.stringify(state));
      if (typeof window!=='undefined') window.dispatchEvent(new Event('portfolio-save'));
      return true;
    } catch (e) {
      console.warn('セーブに失敗しました', e);
      return false;
    }
  }

  /** セーブを消す */
  function remove() {
    try { storage().removeItem(key); } catch { /* 何もしない */ }
  }

  /**
   * セーブデータを1本の文字列にする。
   * 中身は JSON を Base64（英数字だけの文字列）にしたもの。
   * 日本語も壊れないよう、UTF-8 のバイト列にしてから変換する。
   */
  function exportText(state) {
    const bytes = new TextEncoder().encode(JSON.stringify(state));
    let binary = '';
    for (const b of bytes) binary += String.fromCharCode(b);
    return exportPrefix + btoa(binary);
  }

  /** 書き出した文字列（または JSON そのもの）から、セーブデータを作る。失敗したら例外 */
  function importText(text) {
    const s = String(text ?? '').trim();
    if (!s) throw new Error('文字列が空です。');
    let raw;
    if (s.startsWith('{')) {
      try {
        raw = JSON.parse(s); // JSON をそのまま貼った場合も受け付ける
      } catch {
        throw new Error('JSON として読み取れませんでした。');
      }
    } else {
      const body = s.startsWith(exportPrefix) ? s.slice(exportPrefix.length) : s;
      try {
        const binary = atob(body.replace(/\s+/g, ''));
        const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
        raw = JSON.parse(new TextDecoder().decode(bytes));
      } catch {
        throw new Error('文字列を読み取れませんでした。最後まで正しくコピーできているか確かめてください。');
      }
    }
    return normalize(raw);
  }

  return { key, brokenKey, version, createNew, migrate, normalize, has, load, save, remove, exportText, importText };
}

// ------------------------------------------------------------
// 小さな道具
// ------------------------------------------------------------

/** 足りない項目を初期値で埋める（古いデータや手で直したデータでも動くように） */
export function fillDefaults(target, defaults) {
  for (const [k, value] of Object.entries(defaults)) {
    if (!(k in target)) {
      target[k] = structuredClone(value);
    } else if (isPlainObject(value) && isPlainObject(target[k])) {
      fillDefaults(target[k], value);
    }
  }
  return target;
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
