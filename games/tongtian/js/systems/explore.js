// ============================================================
// 探索（マップ。設計書 5.5）
// 区域は部屋をつないだ地図。自由に歩くのではなく、つながった部屋を選んで進む。
// 部屋の種類：start（入口）、battle（戦闘）、chest（宝箱）、rest（休息所）、event（会話・出来事）、
//             seal（封印の扉。leadsTo の部屋へは開けるまで進めない）
//
// セーブ（state.explore）
//   { area, room, visited, cleared, opened, taken, seen, hp（null＝満タン）, run: { coins } }
// ============================================================

export function ensureExplore(state, area) {
  const ex = state.explore;
  if (ex.area !== area.id) {
    Object.assign(ex, { area: area.id, room: area.start, hp: null, run: { coins: 0 } });
  }
  ex.visited[area.start] = true;
  return ex;
}

export const roomOf = (area, id) => area.rooms.find((r) => r.id === id);

/** つながっている部屋（links は片方に書けばよい） */
export function neighbors(area, id) {
  const out = new Set(roomOf(area, id)?.links ?? []);
  for (const r of area.rooms) if (r.links?.includes(id)) out.add(r.id);
  return [...out];
}

/** 封印の部屋が通せんぼしている先か */
function blockedBySeal(state, area, from, to) {
  for (const [a, b] of [[from, to], [to, from]]) {
    const r = roomOf(area, a);
    if (r?.type === 'seal' && !state.explore.opened[r.id] && r.seal.leadsTo?.includes(b)) return r;
  }
  return null;
}

/**
 * 部屋へ移れるか。
 * - つながっていること
 * - 封印の先へは、開けるまで進めない
 * - まだ倒していない敵の部屋からは、来た道（訪れた部屋）へしか戻れない
 * 戻り値：{ ok, reason }
 */
export function canMove(state, area, to) {
  const from = state.explore.room;
  if (!neighbors(area, from).includes(to)) return { ok: false, reason: 'つながっていない' };
  const seal = blockedBySeal(state, area, from, to);
  if (seal) return { ok: false, reason: `${seal.name}が閉じている` };
  const here = roomOf(area, from);
  if (here.type === 'battle' && !state.explore.cleared[from] && !state.explore.visited[to]) {
    return { ok: false, reason: '敵を倒さないと先へ進めない' };
  }
  return { ok: true, reason: '' };
}

/** 部屋へ移る。戻り値：{ ok, reason, room, encounter（敵がいれば true）} */
export function moveTo(state, area, to) {
  const c = canMove(state, area, to);
  if (!c.ok) return c;
  state.explore.room = to;
  state.explore.visited[to] = true;
  const room = roomOf(area, to);
  return { ok: true, room, encounter: room.type === 'battle' && !state.explore.cleared[to] };
}

/** 地図に見せる部屋：訪れた部屋と、その隣 */
export function visibleRooms(state, area) {
  const seen = new Set();
  for (const id of Object.keys(state.explore.visited)) {
    if (!roomOf(area, id)) continue;
    seen.add(id);
    for (const n of neighbors(area, id)) seen.add(n);
  }
  return seen;
}

/** 報酬を受け取る（銅銭・道具・素材）。探索中に拾った銅銭も数えておく（負けたら半分失う） */
export function grant(state, reward = {}) {
  const coins = reward.coins ?? 0;
  state.inventory.coins += coins;
  state.explore.run.coins += coins;
  for (const [id, n] of Object.entries(reward.items ?? {})) state.inventory.items[id] = (state.inventory.items[id] ?? 0) + n;
  for (const [id, n] of Object.entries(reward.materials ?? {})) state.inventory.materials[id] = (state.inventory.materials[id] ?? 0) + n;
  return reward;
}

/** 宝箱を開ける（1回だけ） */
export function openChest(state, room) {
  if (state.explore.taken[room.id]) return null;
  state.explore.taken[room.id] = true;
  return grant(state, room.reward);
}

/** 出来事を見る（報酬は最初の1回だけ） */
export function seeEvent(state, room) {
  const first = !state.explore.seen[room.id];
  state.explore.seen[room.id] = true;
  return first ? grant(state, room.reward) : null;
}

/** 戦闘に勝った */
export function winBattle(state, room, reward) {
  const firstTime = !state.explore.cleared[room.id];
  state.explore.cleared[room.id] = true;
  grant(state, reward);
  return { firstTime };
}

/** 封印を開ける */
export function openSeal(state, room) {
  state.explore.opened[room.id] = true;
}

/** 負けた：拠点へ戻る。探索中に拾った銅銭の半分を失い、次は区域の入口から */
export function defeat(state, area) {
  const lost = Math.floor(state.explore.run.coins / 2);
  state.inventory.coins = Math.max(0, state.inventory.coins - lost);
  Object.assign(state.explore, { room: area.start, hp: null, run: { coins: 0 } });
  return { lost };
}

/** 自分で拠点へ戻る（体力は野営地で回復する。いた部屋は覚えておく） */
export function leave(state) {
  state.explore.hp = null;
  state.explore.run = { coins: 0 };
}
