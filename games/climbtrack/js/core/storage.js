// ============================================================
// 保存の状態：使っている容量と「消されにくい保存」（設計書 docs/climbtrack-design.md 3.8・5.1）
//
// - navigator.storage.estimate()：このサイトが使っている量（usage）と、使ってよい量の目安（quota）
// - navigator.storage.persist()：「容量が足りなくなっても、このサイトのデータは消さないで」とブラウザにお願いする。
//   許すかどうかはブラウザが決める（iPhone ではホーム画面に追加しているかどうか、など）
//
// navigator は差し替えられるようにしてある（Node のテスト用）。
// ============================================================

/**
 * 保存の状態を調べる。
 * 戻り値：{ supported, usage, quota, persisted }（調べられない値は null）
 */
export async function storageStatus(nav = globalThis.navigator) {
  const st = nav?.storage;
  const out = { supported: Boolean(st?.estimate), usage: null, quota: null, persisted: null };
  if (st?.estimate) {
    try {
      const e = await st.estimate();
      out.usage = typeof e.usage === 'number' ? e.usage : null;
      out.quota = typeof e.quota === 'number' ? e.quota : null;
    } catch { /* 調べられなくても続ける */ }
  }
  if (st?.persisted) {
    try { out.persisted = await st.persisted(); } catch { /* 同上 */ }
  }
  return out;
}

/**
 * 消されにくい保存をお願いする。もう許されていればお願いしない。
 * 戻り値：true（許された）／false（許されなかった）／null（このブラウザにはその仕組みがない）
 */
export async function requestPersist(nav = globalThis.navigator) {
  const st = nav?.storage;
  if (!st?.persist) return null;
  try {
    if (st.persisted && await st.persisted()) return true;
    return await st.persist();
  } catch {
    return false;
  }
}

/** バイト数を「12.3 MB」のような読みやすい形にする */
export function formatBytes(n) {
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = n;
  let i = 0;
  while (v >= 1000 && i < units.length - 1) { v /= 1000; i += 1; }
  const digits = i === 0 || v >= 100 ? 0 : 1;
  return `${v.toFixed(digits)} ${units[i]}`;
}

/** 使っている割合（0〜100、小数1桁）。わからなければ null */
export function usagePercent(usage, quota) {
  if (typeof usage !== 'number' || typeof quota !== 'number' || quota <= 0) return null;
  return Math.round((usage / quota) * 1000) / 10;
}

/** 消されにくい保存の結果を、人に見せる文にする */
export function persistLabel(persisted) {
  if (persisted === true) return '許可されています（容量が足りなくなっても消されにくい）';
  if (persisted === false) return 'まだ許可されていません';
  return 'このブラウザでは調べられません';
}
