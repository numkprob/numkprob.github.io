import {towerProgress} from './tower-progress.js';
import {SAVE_VERSION} from './games/tongtian/js/core/state.js';

function check(ok) {
  if (!ok) throw Error('Invalid progress');
}
function records(value) {
  check(value && typeof value === 'object' && !Array.isArray(value));
  return Object.values(value);
}

export function readCount(id, storage, detailed = false) {
  const key = { kaggle: 'firstvoyage.v1', issho: 'issho.plays.v1' }[id] ?? id + '.save';
  const raw = storage.getItem(key);
  if (raw === null) return detailed && id === 'tongtian' ? towerProgress(null) : 0;
  if (id === 'issho') {
    check(/^(0|[1-9]\d*)$/.test(raw) && Number.isSafeInteger(Number(raw)));
    return Number(raw);
  }
  const data = JSON.parse(raw);
  if (id === 'kaggle') {
    check(Array.isArray(data.done) && data.done.every(n => Number.isInteger(n) && n >= 0 && n < 8));
    return new Set(data.done).size;
  }
  if (id === 'tongtian') {
    check(Number.isInteger(data.version) && data.version >= 1 && data.version <= SAVE_VERSION);
    records(data.srs);
    const result = towerProgress(data);
    return detailed ? result : result.count;
  }
  check(data.game === id && (data.version === 1 || (id === 'shutterbiyori' && data.version === 2)));
  const branch = id === 'branchline';
  return records(branch ? data.chapters : data.themes)
    .filter(row => row[branch ? 'cleared' : 'done'] === true).length;
}

// 新規DBやストアを作らず、日付・メモ・写真も取得しない。
export async function sessionCount(factory) {
  if (!(await factory.databases()).some(db => db.name === 'climbtrack')) return 0;
  return new Promise((resolve, reject) => {
    const req = factory.open('climbtrack');
    req.onupgradeneeded = () => req.transaction.abort();
    req.onerror = req.onblocked = reject;
    req.onsuccess = () => {
      const db = req.result;
      try {
        const tx = db.transaction('sessions', 'readonly');
        const count = tx.objectStore('sessions').count();
        tx.oncomplete = () => resolve(count.result);
        tx.onabort = reject;
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}
