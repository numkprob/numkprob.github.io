// ============================================================
// 探索（2D のマス目の地図。設計書 5.5）
// 区域は tiles（1行の文字列ごとに1列のマス）でできた地図。上下左右に1マスずつ歩く。
//   '#' 壁、'.' 床、':' 甲骨の床、' ' 外（通れない）
// rooms：名前のついた広さのある所（x, y, w, h の四角）。入ると名前と説明が出る
// objects：地図の上のもの（1マス）
//   battle（敵。倒すまで通れない。ぶつかると戦闘）・chest（宝箱。ぶつかると開ける）・
//   rest（焚き火。ぶつかると休める）・seal（封印の扉。開けるまで通れない）・
//   event（出来事。上に乗ると起きる）・exit（上への階段。上に乗る）
//
// セーブ（state.explore）
//   { area, pos: {x, y}, face, fog: { 区域ID: '0'/'1' の列 }, cleared, opened, taken, seen,
//     hp（null＝満タン）, run: { coins } }
// ============================================================

import { isUnlocked } from './rinne.js';
import { teaRefill } from './rewards.js';
import { recordWin } from './dex.js';
import { addStat } from './achievements.js';

export const DIRS = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};

const LIGHT = 2; // 歩いたときに周りの何マスまで見えるか

export const width = (area) => Math.max(...area.tiles.map((r) => r.length));
export const height = (area) => area.tiles.length;

/** そのマスの字（地図の外は ' '） */
export const tileAt = (area, x, y) => area.tiles[y]?.[x] ?? ' ';

/** 壁か（壁と外は通れない） */
/** 歩けないマス：壁（#）・外（空白）・水（~） */
export const isWall = (ch) => ch === '#' || ch === ' ' || ch === '~';

export const objectOf = (area, id) => area.objects.find((o) => o.id === id);
/** 地図の上のものが今見えるか（needFlag：その物語のフラグが立つまでは現れない） */
export const isPresent = (state, o) => !o.needFlag || !state || !!state.story.flags[o.needFlag];
export const objectAt = (area, x, y, state = null) => area.objects.find((o) => o.x === x && o.y === y && isPresent(state, o)) ?? null;

/** そのマスがどの部屋か（部屋の外の通路なら null） */
export function roomAt(area, x, y) {
  return area.rooms.find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) ?? null;
}

/** 区域に入る（前と違う区域なら入口から）。見えたマスも用意する */
export function ensureExplore(state, area) {
  const ex = state.explore;
  if (ex.area !== area.id) {
    Object.assign(ex, { area: area.id, pos: null, face: 'up', hp: null, run: { coins: 0 } });
  }
  if (!ex.pos || isWall(tileAt(area, ex.pos.x, ex.pos.y))) ex.pos = { ...area.start };
  const size = width(area) * height(area);
  if ((ex.fog[area.id] ?? '').length !== size) ex.fog[area.id] = '0'.repeat(size);
  reveal(state, area, ex.pos.x, ex.pos.y);
  return ex;
}

/** 歩いた周りと、いる部屋（壁を含む）を見えるようにする */
export function reveal(state, area, x, y) {
  const w = width(area);
  const fog = state.explore.fog[area.id].split('');
  const mark = (cx, cy) => {
    if (cx < 0 || cy < 0 || cx >= w || cy >= height(area)) return;
    fog[cy * w + cx] = '1';
  };
  for (let dy = -LIGHT; dy <= LIGHT; dy++) for (let dx = -LIGHT; dx <= LIGHT; dx++) mark(x + dx, y + dy);
  const room = roomAt(area, x, y);
  if (room) {
    for (let cy = room.y - 1; cy <= room.y + room.h; cy++) for (let cx = room.x - 1; cx <= room.x + room.w; cx++) mark(cx, cy);
  }
  state.explore.fog[area.id] = fog.join('');
}

/** 見えたことがあるマスか */
export const isRevealed = (state, area, x, y) => state.explore.fog[area.id]?.[y * width(area) + x] === '1';

/**
 * そのマスに入れるか。入れないときは理由を返す。
 * 戻り値：null（通れる）／{ kind: 'wall' }／{ kind: 'enemy'|'seal'|'chest'|'rest', obj }
 */
export function blocker(state, area, x, y) {
  if (isWall(tileAt(area, x, y))) return { kind: 'wall' };
  const obj = objectAt(area, x, y, state);
  if (!obj) return null;
  if (obj.type === 'battle' && !state.explore.cleared[obj.id]) return { kind: 'enemy', obj };
  if (obj.type === 'seal' && !state.explore.opened[obj.id]) return { kind: 'seal', obj };
  if (obj.type === 'chest' || obj.type === 'rest' || obj.type === 'puzzle' || obj.type === 'shop') return { kind: obj.type, obj };
  return null;
}

/**
 * 1マス歩く。
 * 戻り値：
 *   { result: 'wall' }                        … 壁にぶつかった
 *   { result: 'encounter', obj }              … 敵にぶつかった（戦闘へ）
 *   { result: 'bump', obj }                   … 宝箱・焚き火・封印にぶつかった
 *   { result: 'moved', obj, room, newRoom }   … 歩いた。obj は乗ったもの、newRoom は入った部屋（変わったときだけ）
 */
export function step(state, area, dir) {
  const d = DIRS[dir];
  const ex = state.explore;
  ex.face = dir;
  const x = ex.pos.x + d.dx;
  const y = ex.pos.y + d.dy;
  const b = blocker(state, area, x, y);
  if (b?.kind === 'wall') return { result: 'wall' };
  if (b?.kind === 'enemy') return { result: 'encounter', obj: b.obj };
  if (b) return { result: 'bump', obj: b.obj };
  const before = roomAt(area, ex.pos.x, ex.pos.y);
  ex.pos = { x, y };
  reveal(state, area, x, y);
  const room = roomAt(area, x, y);
  return { result: 'moved', obj: objectAt(area, x, y, state), room, newRoom: room && room !== before ? room : null };
}

/** 向いている先のマス */
export function facing(state) {
  const d = DIRS[state.explore.face] ?? DIRS.up;
  return { x: state.explore.pos.x + d.dx, y: state.explore.pos.y + d.dy };
}

/**
 * 入口からたどり着けるマス（検証とテスト用）。
 * 宝箱・焚き火には着けば十分（その先へは進まない）。
 * state を渡すと、まだ倒していない敵・開けていない封印の先へは進まない。渡さなければ全部通れるものとして数える。
 */
export function reachable(area, state = null) {
  const w = width(area);
  const seen = new Set([`${area.start.x},${area.start.y}`]);
  const queue = [area.start];
  while (queue.length) {
    const p = queue.shift();
    for (const d of Object.values(DIRS)) {
      const x = p.x + d.dx;
      const y = p.y + d.dy;
      const key = `${x},${y}`;
      if (seen.has(key) || x < 0 || y < 0 || x >= w || y >= height(area)) continue;
      if (isWall(tileAt(area, x, y))) continue;
      seen.add(key);
      const obj = objectAt(area, x, y, state);
      if (obj && (obj.type === 'chest' || obj.type === 'rest' || obj.type === 'puzzle' || obj.type === 'shop')) continue;
      if (state && blocker(state, area, x, y)) continue;
      queue.push({ x, y });
    }
  }
  return seen;
}

/** 報酬を受け取る（銅銭・道具・素材）。探索中に拾った銅銭も数えておく（負けたら半分失う） */
export function grant(state, reward = {}) {
  // 教材側の報酬は共有されるので変更せず、受け取れた分だけを画面に渡す。
  if (reward.items?.tea) {
    const tea = teaRefill(state.inventory.items.tea ?? 0, reward.items.tea);
    if (tea < reward.items.tea) {
      const items = { ...reward.items };
      if (tea) items.tea = tea;
      else delete items.tea;
      reward = { ...reward, items, teaLimited: true };
    }
  }
  const coins = reward.coins ?? 0;
  state.inventory.coins += coins;
  state.explore.run.coins += coins;
  for (const [id, n] of Object.entries(reward.items ?? {})) state.inventory.items[id] = (state.inventory.items[id] ?? 0) + n;
  for (const [id, n] of Object.entries(reward.materials ?? {})) state.inventory.materials[id] = (state.inventory.materials[id] ?? 0) + n;
  return reward;
}

/** 宝箱を開ける（1回だけ） */
export function openChest(state, obj) {
  if (state.explore.taken[obj.id]) return null;
  state.explore.taken[obj.id] = true;
  return grant(state, obj.reward);
}

/** 出来事を見る（報酬は最初の1回だけ）。flag があれば物語のフラグを立てる */
export function seeEvent(state, obj) {
  const first = !state.explore.seen[obj.id];
  state.explore.seen[obj.id] = true;
  if (obj.flag) state.story.flags[obj.flag] = true;
  return first ? grant(state, obj.reward) : null;
}

/**
 * 謎解き（中国語の看板などを読んで答える）。正解すると flag が立ち、報酬は最初の1回だけ。
 * 戻り値：{ correct, tries（まちがえた回数）, reward（初めて解いたときだけ） }
 */
export function solvePuzzle(state, obj, index) {
  const ex = state.explore;
  ex.solved ??= {};
  ex.tries ??= {};
  if (index !== obj.answer) {
    ex.tries[obj.id] = (ex.tries[obj.id] ?? 0) + 1;
    return { correct: false, tries: ex.tries[obj.id], reward: null };
  }
  const first = !ex.solved[obj.id];
  ex.solved[obj.id] = true;
  if (obj.flag) state.story.flags[obj.flag] = true;
  return { correct: true, tries: ex.tries[obj.id] ?? 0, reward: first ? grant(state, obj.reward) : null };
}

/**
 * 階段で別の区域へ移る（obj.to の区域の obj.arrive に立つ）。体力と探索中の銅銭はそのまま。
 */
export function travel(state, obj, toArea) {
  Object.assign(state.explore, { area: toArea.id, pos: { ...(obj.arrive ?? toArea.start) }, face: obj.arriveFace ?? 'up' });
}

// 未出現の物も含め、着地点には何も置かない。
export const FIRST_FLOOR = ['a1', 'a2', 'a3', 'a4', 'a5'];

export function rideLift(state, areas, destination) {
  const from = state.explore.area;
  if (!isUnlocked(state) || !FIRST_FLOOR.includes(from) ||
      !FIRST_FLOOR.includes(destination) || destination === from) return false;
  const area = areas.get(destination);
  if (!area?.start || area.id !== destination) return false;
  const { x, y } = area.start;
  if (tileAt(area, x, y) !== '.' || objectAt(area, x, y)) return false;
  travel(state, {}, area);
  ensureExplore(state, area);
  return true;
}

/** 戦闘に勝った（flag があれば物語のフラグを立てる。中ボスなど） */
export function winBattle(state, obj, reward) {
  const firstTime = !state.explore.cleared[obj.id];
  state.explore.cleared[obj.id] = true;
  if (obj.flag) state.story.flags[obj.flag] = true;
  if (obj.enemy) recordWin(state, obj.enemy);
  grant(state, reward);
  return { firstTime };
}

/** 封印を開ける */
export function openSeal(state, obj) {
  state.explore.opened[obj.id] = true;
  if (obj.flag) state.story.flags[obj.flag] = true;
}

/** 負けた：拠点へ戻る。探索中に拾った銅銭の半分を失い、次は区域の入口から */
export function defeat(state, area) {
  const lost = Math.floor(state.explore.run.coins / 2);
  addStat(state, 'defeats');
  state.inventory.coins = Math.max(0, state.inventory.coins - lost);
  Object.assign(state.explore, { pos: { ...area.start }, face: 'up', hp: null, run: { coins: 0 } });
  return { lost };
}

/** 自分で拠点へ戻る（体力は野営地で回復する。いた場所は覚えておく） */
export function leave(state) {
  state.explore.hp = null;
  state.explore.run = { coins: 0 };
}
