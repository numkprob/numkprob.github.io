// ============================================================
// 放置収益（設計書 4.9）
// 修行場は、遊んでいない間も生産する。生産量は修行場ごとの習熟数に応じて増え、上限があり、
// たまるのは 8時間ぶんまで。たまった分は「収穫箱」（stash）に入り、受け取ると持ち物に移る。
// 画面を持たない計算だけの部品（tests/idle.test.js で確かめる）。
// ============================================================

const HOUR = 60 * 60 * 1000;
export const IDLE_CAP_HOURS = 8;

/** 収穫箱の初期値。last：最後に数えた時刻（0＝まだ開いていない）、hours：箱にたまっている時間 */
export const newIdle = () => ({ last: 0, hours: 0, coins: 0, materials: {} });

/**
 * 前に数えたときから今までの分を、収穫箱に足す。
 * rates：1時間あたりの量 { coins, materials: { id: 量 } }（習熟した数から作る）
 * 箱にたまる時間は 8時間まで。8時間を超えた分は捨てる（取りに来ると、また数え始める）。
 * 戻り値：今回足した時間（時間単位）
 */
export function accrue(idle, now, rates) {
  if (!idle.last) { idle.last = now; return 0; } // 初めて開いたときは数え始めるだけ
  // 旧セーブでは習熟ゼロのまま空箱が満杯になることがある。端数を含む箱はそのまま残す。
  if (!idle.coins && !Object.values(idle.materials).some(n => n > 0)) idle.hours = 0;
  if (now <= idle.last) return 0;
  const elapsed = (now - idle.last) / HOUR;
  idle.last = now;
  if (!rates.coins && !Object.values(rates.materials ?? {}).some(v => v > 0)) return 0;
  const add = Math.min(elapsed, Math.max(0, IDLE_CAP_HOURS - idle.hours));
  if (add <= 0) return 0;
  idle.hours += add;
  idle.coins += add * (rates.coins ?? 0);
  for (const [id, perHour] of Object.entries(rates.materials ?? {})) {
    idle.materials[id] = (idle.materials[id] ?? 0) + add * perHour;
  }
  return add;
}

/** 収穫箱にある、受け取れる量（整数に切り捨て） */
export function stashOf(idle) {
  const materials = {};
  for (const [id, n] of Object.entries(idle.materials)) if (Math.floor(n) > 0) materials[id] = Math.floor(n);
  return { coins: Math.floor(idle.coins), materials, hours: idle.hours, full: idle.hours >= IDLE_CAP_HOURS };
}

/** 箱が空か（受け取れるものがないか） */
export const isEmpty = (idle) => {
  const s = stashOf(idle);
  return s.coins === 0 && Object.keys(s.materials).length === 0;
};

/**
 * 収穫箱を受け取って、持ち物に入れる。端数は箱に残す。箱の時間は 0 に戻す。
 * 戻り値：受け取った量 { coins, materials }
 */
export function collect(state, idle) {
  const got = stashOf(idle);
  state.inventory.coins += got.coins;
  idle.coins -= got.coins;
  for (const [id, n] of Object.entries(got.materials)) {
    state.inventory.materials[id] = (state.inventory.materials[id] ?? 0) + n;
    idle.materials[id] -= n;
  }
  idle.hours = 0;
  return { coins: got.coins, materials: got.materials };
}
