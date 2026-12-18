// ============================================================
// IndexedDB（ブラウザの中のデータベース）の小さな部品（設計書 docs/climbtrack-design.md 5.1・5.3）
//
// - 投稿・課題・セッション・動画を、保存先（object store）ごとに分けて保存する
// - データベースには版番号（DB_VERSION）を持たせる。保存先を足すなど形を変えるときは、
//   版番号を1つ上げ、UPGRADES に「その版で作るもの」を書き足す（古い版の端末は開いたときに順に直る）
// - 保存場所を差し替えられる：ブラウザでは IndexedDB、Node のテストでは Map で作った偽物（メモリ）
//
// 使い方：
//   const db = await openDB();                 // ブラウザ（IndexedDB）
//   const db = await openDB({ memory: true }); // テスト用（メモリ。閉じると消える）
//   await db.put('posts', { id: 'p1', ... });
//   const post = await db.get('posts', 'p1');
//   const all = await db.getAll('posts');
// ============================================================

export const DB_NAME = 'climbtrack';
export const DB_VERSION = 4;

/**
 * 版ごとに作る保存先。keyPath：記録の中の「名前（id）」にあたる項目、indexes：あとで探すための索引
 * 版 2 を作るときは 2: [...] を足す（今ある保存先の索引を足すときは { name, indexes, existing: true }）。
 */
export const UPGRADES = {
  1: [
    { name: 'sessions', keyPath: 'id', indexes: [{ name: 'date', keyPath: 'date' }] },
    { name: 'problems', keyPath: 'id', indexes: [] },
    {
      name: 'posts', keyPath: 'id', indexes: [
        { name: 'sessionId', keyPath: 'sessionId' },
        { name: 'problemId', keyPath: 'problemId' },
        { name: 'createdAt', keyPath: 'createdAt' },
      ],
    },
    { name: 'videos', keyPath: 'id', indexes: [] },
  ],
  2: [
    { name: "wellness", keyPath: "id", indexes: [] },
    { name: "pain", keyPath: "id", indexes: [] },
  ],
  3: ["measurements","goals"].map(name=>({name,keyPath:"id",indexes:[]})),
  4: [{name:"favorites",keyPath:"id",indexes:[]}],
};

/** 今の版の保存先の名前の一覧 */
export const STORE_NAMES = storesAt(DB_VERSION).map((x) => x.name);

/**
 * 版 oldVersion から newVersion に上げるときの作業の一覧（版の小さい順）。
 * 例：0 → 1 なら、版1の保存先を全部作る。
 */
export function upgradeSteps(oldVersion, newVersion = DB_VERSION) {
  const steps = [];
  for (let v = oldVersion + 1; v <= newVersion; v += 1) {
    const list = UPGRADES[v];
    if (!list) throw new Error(`データベースの版 v${v} の作り方が見つかりません。`);
    for (const def of list) steps.push({ version: v, ...def });
  }
  return steps;
}

/** 版 version のときにある保存先（新しく作ったものだけを、作った順に） */
function storesAt(version) {
  return upgradeSteps(0, version).filter((x) => !x.existing);
}

/**
 * データベースを開く。
 * @param {object} [o]
 * @param {boolean} [o.memory]  true ならメモリの偽物を使う（テスト用）
 * @param {string} [o.name]     データベースの名前（テストやデモで分けるとき）
 * @param {IDBFactory} [o.indexedDB]  IndexedDB の入口（差し替え用。ふつうは省略）
 */
export async function openDB({ memory = false, name = DB_NAME, indexedDB = globalThis.indexedDB } = {}) {
  if (memory) return createMemoryDB(name);
  if (!indexedDB) throw new Error('このブラウザでは IndexedDB（記録の保存場所）が使えません。');
  return createIdbDB(await openIdb(indexedDB, name));
}

// ------------------------------------------------------------
// どちらの保存場所でも同じ形で使えるようにする部分
// 中身の作り方（backend）だけが違う
// ------------------------------------------------------------
function wrap(name, backend) {
  const check = (store) => {
    if (!STORE_NAMES.includes(store)) throw new Error(`保存先「${store}」はありません。`);
  };
  async function written(result) {
    const value=await result;
    if (name===DB_NAME && backend.kind==='indexeddb' && typeof window!=='undefined') {
      window.dispatchEvent(new Event('portfolio-save'));
    }
    return value;
  }
  return {
    name,
    version: DB_VERSION,
    storeNames: [...STORE_NAMES],
    kind: backend.kind,
    /** 1件読む。なければ undefined */
    async get(store, id) { check(store); return backend.get(store, id); },
    /** 全部読む（id の順） */
    async getAll(store) { check(store); return backend.getAll(store); },
    /** 1件書く（同じ id があれば上書き） */
    async put(store, record) {
      check(store);
      if (!record || typeof record !== 'object' || record.id === undefined || record.id === null || record.id === '') {
        throw new Error(`保存先「${store}」に書く記録には id が要ります。`);
      }
      return written(backend.put(store, record));
    },
    /** 1件消す */
    /** 投稿と、その投稿だけで使う動画をまとめて削除する。 */
    async deletePost(id) { return written(backend.deletePost(id)); },
    async delete(store, id) { check(store); return written(backend.delete(store, id)); },
    /** 件数 */
    async count(store) { check(store); return backend.count(store); },
    /** 1つの保存先を空にする */
    async clear(store) { check(store); return written(backend.clear(store)); },
    /** 投稿に必要な行だけを一括更新。 */
    async saveRecords(data) {
      for (const [store, row] of Object.entries(data)) {
        check(store);
        if (!row.id) throw new Error("ID が必要です");
      }
      return written(backend.saveRecords(data));
    },
    /**
     * いくつかの保存先を、まとめて中身ごと入れ替える（読み込みで使う）。
     * 全部うまくいくか、何も変わらないかのどちらかになる（途中で失敗したら元のまま）。
     * @param {Record<string, object[]>} data  { 保存先の名前: 記録の配列 }
     */
    async replace(data) {
      for (const [store, records] of Object.entries(data)) {
        check(store);
        if (!Array.isArray(records)) throw new Error(`「${store}」の中身が配列ではありません。`);
        for (const r of records) {
          if (!r || typeof r !== 'object' || r.id === undefined || r.id === null || r.id === '') {
            throw new Error(`「${store}」に id のない記録があります。`);
          }
        }
      }
      return written(backend.replace(data));
    },
    /** 各保存先の件数 { posts: 3, ... } */
    async counts() {
      const out = {};
      for (const s of STORE_NAMES) out[s] = await backend.count(s);
      return out;
    },
    /** 閉じる */
    close() { backend.close(); },
  };
}

// ------------------------------------------------------------
// メモリの偽物（Node のテスト用）
// IndexedDB と同じく、書いた記録・読んだ記録は写し（structuredClone）にする。
// こうしておくと、読んだあとに中身を書き換えても保存されたものは変わらない（本物と同じ動き）。
// ------------------------------------------------------------
export function createMemoryDB(name = DB_NAME) {
  const stores = new Map(STORE_NAMES.map((s) => [s, new Map()]));
  const clone = (v) => structuredClone(v);
  const sorted = (m) => [...m.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, v]) => clone(v));
  return wrap(name, {
    kind: 'memory',
    get: (s, id) => clone(stores.get(s).get(id)),
    getAll: (s) => sorted(stores.get(s)),
    put: (s, r) => { stores.get(s).set(r.id, clone(r)); return r.id; },
    deletePost(id) {
      const posts = stores.get('posts');
      const videoId = posts.get(id)?.videoId;
      posts.delete(id);
      if (videoId && ![...posts.values()].some(p => p.videoId === videoId)) {
        stores.get('videos').delete(videoId);
      }
    },
    delete: (s, id) => { stores.get(s).delete(id); },
    count: (s) => stores.get(s).size,
    clear: (s) => { stores.get(s).clear(); },
    saveRecords: (data) => {
      for (const [s, row] of Object.entries(clone(data))) stores.get(s).set(row.id, row);
    },
    replace: (data) => {
      const copied = Object.entries(data).map(([s, list]) => [s, new Map(list.map((r) => [r.id, clone(r)]))]);
      for (const [s, m] of copied) stores.set(s, m);
    },
    close: () => {},
  });
}

// ------------------------------------------------------------
// 本物の IndexedDB
// IndexedDB は「お願い（request）を出して、終わったら知らせが来る」形なので、Promise に包んで使う。
// ------------------------------------------------------------
export function openIdb(indexedDB, name = DB_NAME) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, DB_VERSION);
    // 版が上がったとき（初めて開いたときも 0 → 1 として来る）：足りない保存先を作る
    req.onupgradeneeded = (e) => {
      const db = req.result;
      const tx = req.transaction;
      for (const step of upgradeSteps(e.oldVersion, DB_VERSION)) {
        const os = step.existing ? tx.objectStore(step.name) : db.createObjectStore(step.name, { keyPath: step.keyPath });
        for (const ix of step.indexes ?? []) {
          if (!os.indexNames.contains(ix.name)) os.createIndex(ix.name, ix.keyPath, { unique: false });
        }
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // 別のタブで新しい版のアプリが開かれたら、そちらの作業を止めないよう閉じる
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error ?? new Error('記録の保存場所を開けませんでした。'));
    req.onblocked = () => reject(new Error('ほかのタブで climbtrack が開いているため、記録の保存場所を新しくできません。ほかのタブを閉じてから開き直してください。'));
  });
}

function createIdbDB(idb) {
  /** 1つの作業（transaction）を行い、終わるのを待つ */
  const run = (storeNames, mode, fn) => new Promise((resolve, reject) => {
    const tx = idb.transaction(storeNames, mode);
    let result;
    const out = fn(tx, (v) => { result = v; });
    if (out !== undefined) result = out;
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('保存を取り消しました。'));
  });
  const ask = (req, set) => { req.onsuccess = () => set(req.result); };

  return wrap(idb.name, {
    kind: 'indexeddb',
    get: (s, id) => run([s], 'readonly', (tx, set) => ask(tx.objectStore(s).get(id), set)),
    getAll: (s) => run([s], 'readonly', (tx, set) => ask(tx.objectStore(s).getAll(), set)),
    put: (s, r) => run([s], 'readwrite', (tx, set) => ask(tx.objectStore(s).put(r), set)),
    deletePost: id => run(['posts', 'videos'], 'readwrite', tx => {
      const posts = tx.objectStore('posts');
      ask(posts.get(id), post => {
        if (!post) return;
        posts.delete(id);
        if (!post.videoId) return;
        // 同じトランザクションで削除後の参照を調べる。動画本体は読み込まない。
        const request = posts.openCursor();
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) tx.objectStore('videos').delete(post.videoId);
          else if (cursor.value.videoId !== post.videoId) cursor.continue();
        };
      });
    }),
    delete: (s, id) => run([s], 'readwrite', (tx) => { tx.objectStore(s).delete(id); }),
    count: (s) => run([s], 'readonly', (tx, set) => ask(tx.objectStore(s).count(), set)),
    clear: (s) => run([s], 'readwrite', (tx) => { tx.objectStore(s).clear(); }),
    saveRecords: (data) => run(Object.keys(data), "readwrite", (tx) => {
      try {
        for (const [s, row] of Object.entries(data)) tx.objectStore(s).put(row);
      } catch (error) {
        tx.abort();
        throw error;
      }
    }),
    replace: (data) => run(Object.keys(data), 'readwrite', (tx) => {
      for (const [s, list] of Object.entries(data)) {
        const os = tx.objectStore(s);
        os.clear();
        for (const r of list) os.put(r);
      }
    }),
    close: () => idb.close(),
  });
}
