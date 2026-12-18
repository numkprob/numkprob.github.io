import { readCount } from './progress.js';
import { openIdb } from './games/climbtrack/js/core/db.js';
import { BACKUP_STORES, BACKUP_FORMAT, parseBackup } from './games/climbtrack/js/core/backup.js';
import { migrate } from './games/tongtian/js/core/state.js';

export const titles = {
  tongtian:'通天塔', branchline:'Branch Line', shutterbiyori:'シャッター日和',
  climbtrack:'climbtrack', kaggle:'First Voyage', issho:'せーので、どっち？'
};
const keys = { kaggle:'firstvoyage.v1', issho:'issho.plays.v1' };
const key = id => keys[id] ?? id + '.save';
export function check(ok) {
  if (!ok) throw Error('invalid or changed save');
}

export function describe(id, raw) {
  if (raw === null) return '記録なし';
  check(Object.hasOwn(titles,id) && typeof raw === 'string' && raw.length > 0);
  const value = JSON.parse(raw, (k,v) => {
    check(!['__proto__','constructor','prototype'].includes(k));
    check(typeof v !== 'string' || !/data:\s*(image|video)\/|^blob:/i.test(v));
    return v;
  });
  if (id === 'climbtrack') {
    check(value.format === BACKUP_FORMAT && BACKUP_STORES.every(s => Array.isArray(value.stores[s])));
    const {stores} = parseBackup(raw);
    check(stores.problems.every(r => !('wall' in r)) && stores.posts.every(r => !('videoId' in r)));
    return stores.sessions.length + '回の練習・投稿' + stores.posts.length + '件';
  }
  const n = readCount(id,{getItem:() => raw});
  if (id === 'tongtian') {
    check(value.player && typeof value.player === 'object' && !Array.isArray(value.player));
    migrate(value);
    return '通天塔の実績 ' + n + '件';
  }
  if (id === 'kaggle') {
    check(Array.isArray(value.notes) && value.notes.every(Array.isArray) && Array.isArray(value.draft));
    return n + 'ステップ・メモ' + value.notes.length + '件';
  }
  return n + ({branchline:'章クリア',shutterbiyori:'題達成',issho:'回プレイ'})[id];
}

// Only the portable projection is backed up. Keep the device's media links by ID.
export function portable(stores) {
  if (!BACKUP_STORES.some(s => stores[s].length)) return null;
  const copy = structuredClone(Object.fromEntries(BACKUP_STORES.map(s => [s,stores[s]])));
  for (const row of copy.problems) delete row.wall;
  for (const row of copy.posts) delete row.videoId;
  return JSON.stringify({app:'climbtrack',format:BACKUP_FORMAT,stores:copy});
}

export function withMedia(current, raw) {
  describe('climbtrack',raw);
  const incoming = parseBackup(raw).stores;
  for (const [store,field] of [['problems','wall'],['posts','videoId']]) {
    const byId = new Map(incoming[store].map(r => [r.id,r]));
    for (const row of current[store]) {
      if (!row[field]) continue;
      if (!byId.has(row.id)) throw Error('media');
      byId.get(row.id)[field] = row[field];
    }
  }
  return incoming;
}

// Read every store in one transaction. Recheck before replacing any rows.
async function climb(apply) {
  const db = await openIdb(indexedDB);
  try {
    return await new Promise((resolve,reject) => {
      const tx = db.transaction(BACKUP_STORES,apply ? 'readwrite' : 'readonly');
      const stores = {};
      let raw, failure;
      tx.oncomplete = () => resolve(raw);
      tx.onabort = () => reject(failure || tx.error);
      for (const name of BACKUP_STORES) {
        const request = tx.objectStore(name).getAll();
        request.onsuccess = () => {
          stores[name] = request.result;
          if (Object.keys(stores).length !== BACKUP_STORES.length) return;
          try {
            raw = portable(stores);
            if (!apply) return;
            const next = apply(stores,raw);
            for (const s of BACKUP_STORES) {
              const target = tx.objectStore(s);
              target.clear();
              for (const row of next[s]) target.add(row);
            }
          } catch (e) {
            failure = e;
            tx.abort();
          }
        };
      }
    });
  } finally { db.close(); }
}

export function readLocal(id) {
  return id === 'climbtrack' ? climb() : localStorage.getItem(key(id));
}

export const undoKey = (uid,id) => 'save.undo.v1.' + uid + '.' + id;

export async function restore(uid,id,expected,raw,active) {
  check(raw !== null);
  describe(id,raw);
  const slot = undoKey(uid,id);
  let previous, written;
  function backup(current) {
    check(active() && current === expected);
    if (current !== null && current !== raw) {
      previous = localStorage.getItem(slot);
      localStorage.setItem(slot,current);
      written = current;
    }
  }
  try {
    if (id === 'climbtrack') return await climb((stores,current) => {
      const next = withMedia(stores,raw);
      backup(current);
      return next;
    });
    backup(readLocal(id));
    localStorage.setItem(key(id),raw);
  } catch (error) {
    // A quota error or an aborted database transaction must not consume undo.
    if (written && previous !== null && localStorage.getItem(slot) === written) {
      localStorage.setItem(slot,previous);
    }
    throw error;
  }
}
