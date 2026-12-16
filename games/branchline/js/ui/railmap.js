// ============================================================
// 路線図（コミットの図。設計書 2.2・4.2 の右）
//   駅＝コミット、札＝ブランチ、列車＝HEAD
//   古い駅が左、新しい駅が右。本線（main）がいちばん上の線。
//   札からも HEAD からもたどれず、運行記録（reflog）にだけ残る駅は、点線の「迷子の駅」で描く。
//
// layoutRail は画面に触らない計算だけ（テストできる）。renderRailmap が SVG を作る。
// ============================================================

import { h, s } from './dom.js';

const GX = 72;      // 駅と駅の横の間
const GY_MIN = 76;  // 線と線の縦の間（いちばん狭いとき）
const PAD_L = 40;
const PAD_R = 40;
const PILL_H = 18;
const PILL_STEP = PILL_H + 4;
const HASH_H = 30;  // 駅の下に駅番号（短いハッシュ）を書く場所

const LANE_COLORS = ['feature', 'hotfix', 'docs', 'remote'];

/** 文字の幅のおおよそ（札の長さを決める） */
function textWidth(text) {
  let w = 0;
  for (const ch of text) w += ch.charCodeAt(0) > 0xff ? 12 : 7.2;
  return w;
}

/**
 * 駅と線の位置を決める。
 * @param {Object} repo Sandbox.view().repo
 */
export function layoutRail(repo) {
  const commits = repo.commits;
  const idx = new Map(commits.map((c, i) => [c.hash, i]));
  const byHash = new Map(commits.map((c) => [c.hash, c]));
  const children = new Map();
  for (const c of commits) {
    for (const p of c.parents) if (byHash.has(p)) (children.get(p) ?? children.set(p, []).get(p)).push(c.hash);
  }

  // ---- 線（lane）を割り当てる：札の先から、最初の親をたどれるところまでを1本の線にする ----
  const laneOf = new Map();
  const lanes = []; // { name, color, intervals: [[s, e]] }
  const names = repo.branches.map((b) => b.name);
  const trunk = names.includes('main') ? 'main' : names.includes('master') ? 'master' : repo.head.branch ?? names[0] ?? null;

  const claim = (tip, name, kind) => {
    if (!tip || laneOf.has(tip) || !byHash.has(tip)) return;
    const chain = [];
    let h0 = tip;
    while (h0 && byHash.has(h0) && !laneOf.has(h0)) { chain.push(h0); h0 = byHash.get(h0).parents[0]; }
    const oldest = idx.get(chain[chain.length - 1]);
    const start = laneOf.has(h0) ? idx.get(h0) : oldest;
    let end = idx.get(tip);
    for (const x of chain) for (const ch of children.get(x) ?? []) end = Math.max(end, idx.get(ch));

    let li = -1;
    if (kind === 'trunk') li = lanes.length ? -1 : 0;
    if (li < 0) {
      for (let k = 1; k < lanes.length; k++) {
        if (lanes[k].intervals.every(([a, b]) => start > b || end < a)) { li = k; break; }
      }
    }
    if (li < 0 || li >= lanes.length) {
      if (kind !== 'trunk' && lanes.length === 0) lanes.push({ name: null, color: 'main', intervals: [] }); // 本線の場所は空けておく
      li = lanes.length;
      let color;
      if (kind === 'trunk') color = 'main';
      else if (kind === 'lost') color = 'lost';
      else if (kind === 'remote') color = 'remote';
      else if (!name) color = 'muted';
      else color = LANE_COLORS[(lanes.filter((l) => LANE_COLORS.includes(l.color)).length) % LANE_COLORS.length];
      lanes.push({ name, color, intervals: [] });
    }
    lanes[li].intervals.push([start, end]);
    if (!lanes[li].name && name) lanes[li].name = name;
    for (const x of chain) laneOf.set(x, li);
  };

  const branchTip = (n) => repo.branches.find((b) => b.name === n)?.hash;
  if (trunk) claim(branchTip(trunk), trunk, 'trunk');
  if (repo.head.branch && repo.head.branch !== trunk) claim(branchTip(repo.head.branch), repo.head.branch, 'branch');
  [...repo.branches]
    .filter((b) => b.name !== trunk && b.name !== repo.head.branch)
    .sort((a, b) => (idx.get(b.hash) ?? 0) - (idx.get(a.hash) ?? 0))
    .forEach((b) => claim(b.hash, b.name, 'branch'));
  // 追跡ブランチ（本社の札の写し）：fetch しただけの駅にも線を割り当てる
  for (const r of repo.remotes ?? []) claim(r.hash, r.name, 'remote');
  // タグ（記念の銘板）だけが付いた駅にも線を割り当てる（札を消しても、銘板があれば残る）
  for (const t of repo.tags ?? []) claim(t.hash, null, 'tag');
  if (repo.head.detached) claim(repo.head.hash, null, 'detached');
  if (repo.mergeHead) claim(repo.mergeHead, null, 'merge');
  for (const c of [...commits].reverse()) if (!c.lost) claim(c.hash, null, 'other');
  for (const c of [...commits].reverse()) if (c.lost) claim(c.hash, null, 'lost');
  if (!lanes.length) lanes.push({ name: trunk, color: 'main', intervals: [] });

  const X = (i) => PAD_L + i * GX;

  // ---- 札（ブランチ）と列車（HEAD）の印を集める ----
  // 本線（いちばん上の線）の札は駅の上に、ほかの線の札は駅の下に積む（分かれる線路と重ならないように）
  const labelsOf = commits.map((c) => {
    const labels = [];
    const here = repo.branches.filter((b) => b.hash === c.hash);
    for (const b of here.filter((b) => b.name !== repo.head.branch)) labels.push({ kind: 'branch', text: b.name });
    const cur = here.find((b) => b.name === repo.head.branch);
    if (cur) labels.push({ kind: 'branch', text: cur.name, current: true });
    for (const r of (repo.remotes ?? []).filter((x) => x.hash === c.hash)) labels.push({ kind: 'remote', text: r.name });
    for (const t of (repo.tags ?? []).filter((x) => x.hash === c.hash)) labels.push({ kind: 'tag', text: `◆ ${t.name}` });
    if (repo.head.hash === c.hash) labels.push({ kind: repo.head.detached ? 'detached' : 'head', text: repo.head.detached ? 'HEAD（札なし）' : 'HEAD' });
    if (repo.mergeHead === c.hash) labels.push({ kind: 'merging', text: 'MERGE_HEAD' });
    return labels;
  });
  const ghostWanted = !!repo.pending;
  const headLane = repo.head.hash && laneOf.has(repo.head.hash) ? laneOf.get(repo.head.hash) : 0;
  const ghostLabels = ghostWanted && !repo.head.hash ? [{ kind: 'head', text: 'HEAD' }] : [];

  // 札を段（row）に割り振る：左の駅から順に、となりの札と重ならない段を探す
  const rowEnd = lanes.map(() => []);   // 線ごと・段ごとに、使った右端
  const rowOf = new Map();              // 札 → 段
  const assign = (lane, cx, labels) => {
    for (const l of labels) size(l, cx);
    const ends = rowEnd[lane];
    let r = 0;
    while (!labels.every((l, j) => (ends[r + j] ?? -Infinity) + 6 <= l.x)) r++;
    labels.forEach((l, j) => { ends[r + j] = l.x + l.w; rowOf.set(l, r + j); });
  };
  commits.forEach((c, i) => assign(laneOf.get(c.hash) ?? 0, X(i), labelsOf[i]));
  if (ghostLabels.length) assign(0, X(commits.length), ghostLabels);
  const stack = rowEnd.map((ends) => ends.length);

  // 線の高さ：上の札の分・下の駅番号と札の分を空ける
  const laneY = [];
  let yy = 18 + stack[0] * PILL_STEP + 16;
  for (let k = 0; k < lanes.length; k++) {
    laneY.push(yy);
    const below = HASH_H + (k === 0 ? 0 : stack[k] * PILL_STEP + 8);
    yy += Math.max(GY_MIN, below + 40);
  }
  const Y = (lane) => laneY[lane];
  const last = lanes.length - 1;
  const height = Y(last) + HASH_H + (last === 0 ? 0 : stack[last] * PILL_STEP) + 14;
  // 段から縦の位置へ：本線は駅の上へ積み上げ、ほかの線は駅の下へ積み下げる
  const rowY = (lane, r) => (lane === 0 ? Y(0) - 16 - PILL_H - r * PILL_STEP : Y(lane) + HASH_H + 2 + r * PILL_STEP);

  // ---- 駅 ----
  const nodes = commits.map((c, i) => {
    const lane = laneOf.get(c.hash) ?? 0;
    const here = repo.branches.filter((b) => b.hash === c.hash);
    const labels = labelsOf[i];
    for (const l of labels) l.y = rowY(lane, rowOf.get(l));
    return {
      hash: c.hash, short: c.hash.slice(0, 7), subject: c.subject, parents: c.parents, x: X(i), y: Y(lane), lane,
      color: lanes[lane].color, lost: c.lost, merge: c.parents.length > 1, labels,
      isHead: repo.head.hash === c.hash, branches: here.map((b) => b.name),
    };
  });
  const nodeOf = new Map(nodes.map((n) => [n.hash, n]));

  // ---- 線路 ----
  const edges = [];
  for (const n of nodes) {
    n.parents.forEach((p, k) => {
      const parent = nodeOf.get(p);
      if (!parent) return;
      const { x: px, y: py } = parent;
      const { x: cx, y: cy } = n;
      const B = Math.min(GX * 0.85, cx - px);
      let d;
      let color;
      if (py === cy) { d = `M${px} ${py}H${cx}`; color = n.color; }
      else if (k === 0) {
        // 分かれる線：親の駅のすぐ先で曲がる
        d = `M${px} ${py}C${px + B * 0.5} ${py} ${px + B * 0.5} ${cy} ${px + B} ${cy}H${cx}`;
        color = n.color;
      } else {
        // 合流する線：子の駅（合流駅）の手前で曲がる
        d = `M${px} ${py}H${cx - B}C${cx - B * 0.5} ${py} ${cx - B * 0.5} ${cy} ${cx} ${cy}`;
        color = parent.color;
      }
      edges.push({ d, color, lost: n.lost || parent.lost, merge: k > 0 });
    });
  }

  // ---- 工事中の駅（ステージに載せた変更があるとき、次に建つ駅） ----
  let ghost = null;
  if (ghostWanted) {
    const headNode = repo.head.hash ? nodeOf.get(repo.head.hash) : null;
    ghost = { x: X(commits.length), y: Y(headLane), from: headNode ? { x: headNode.x, y: headNode.y } : null, merging: !!repo.mergeHead };
    if (ghostLabels.length) {
      for (const l of ghostLabels) l.y = rowY(0, rowOf.get(l));
      ghost.labels = ghostLabels;
    }
  }

  const count = commits.length + (ghost ? 1 : 0);
  const minX = Math.min(0, ...nodes.flatMap((n) => n.labels.map((l) => l.x - 4)));
  return {
    nodes, edges, ghost, lanes,
    width: Math.max(PAD_L + PAD_R + Math.max(0, count - 1) * GX, 200) - minX,
    height,
    offsetX: -minX,
  };
}

/** 札の大きさを決め、駅の真上（真下）の真ん中に置く（縦の位置はあとで決める） */
function size(l, cx) {
  l.w = textWidth(l.text) + (l.kind === 'head' || l.kind === 'detached' ? 34 : 14);
  l.x = cx - l.w / 2;
}

// ------------------------------------------------------------
// 描く
// ------------------------------------------------------------

/**
 * @param {Object} view Sandbox.view() の結果
 * @param {{ seen?: Set<string>, onPick?: (node) => void }} o
 */
export function renderRailmap(view, { seen = new Set(), selected = null, onPick } = {}) {
  const repo = view.repo;
  if (repo?.hub === true && !repo.commits.length) {
    return h('div', { class: 'rail-empty' },
      h('p', {}, `本社の路線網（${repo.rootDisplay}）はまだ空です。`),
      h('p', {}, '手元で ', h('span', { class: 'mono' }, 'git push -u origin main'), ' を打つと、駅が届いてここに出ます。'));
  }
  if (!repo) {
    return h('div', { class: 'rail-empty' },
      h('p', {}, 'まだ路線網（リポジトリ）がありません。'),
      h('p', { class: 'mono' }, 'git init'),
      h('p', {}, 'で台帳（.git）を作ると、ここに路線図が出ます。'));
  }
  if (!repo.commits.length && !repo.pending) {
    return h('div', { class: 'rail-empty' },
      h('p', {}, `台帳はできました（${repo.rootDisplay}）。まだ駅（コミット）がありません。`),
      h('p', {}, 'ファイルを作って ', h('span', { class: 'mono' }, 'git add'), ' でホーム（ステージ）に載せ、', h('span', { class: 'mono' }, 'git commit -m "…"'), ' で最初の駅を建てましょう。'));
  }

  const L = layoutRail(repo);
  const ox = L.offsetX;
  const svg = s('svg', {
    class: 'railmap__svg', width: L.width, height: L.height, viewBox: `${-ox} 0 ${L.width} ${L.height}`,
    role: 'img', 'aria-label': summary(repo),
  });

  // 線路
  for (const e of L.edges) {
    svg.append(s('path', { d: e.d, class: `railmap__edge c-${e.color}${e.lost ? ' is-lost' : ''}` }));
  }
  if (L.ghost?.from) {
    svg.append(s('path', { d: `M${L.ghost.from.x} ${L.ghost.from.y}H${L.ghost.x}`, class: 'railmap__edge is-ghost' }));
  }

  // 駅
  for (const n of L.nodes) {
    const isNew = !seen.has(n.hash);
    const g = s('g', {
      class: `railmap__stn c-${n.color}${n.lost ? ' is-lost' : ''}${n.isHead ? ' is-head' : ''}${isNew && seen.size ? ' is-new' : ''}${selected === n.hash ? ' is-selected' : ''}`,
      tabindex: '0', role: 'button',
      'aria-label': `駅 ${n.short}「${n.subject}」${n.merge ? '（合流駅）' : ''}${n.lost ? '（迷子の駅）' : ''}`,
    },
      s('title', {}, `${n.short} ${n.subject}${n.lost ? '\n札からも HEAD からもたどれない駅（git reflog で見つかる）' : ''}`),
      n.merge ? s('circle', { cx: n.x, cy: n.y, r: 13, class: 'railmap__ring' }) : null,
      s('circle', { cx: n.x, cy: n.y, r: 9, class: 'railmap__dot' }),
      s('text', { x: n.x, y: n.y + 26, 'text-anchor': 'middle', class: 'railmap__hash' }, n.short),
    );
    const pick = () => onPick?.(n);
    g.addEventListener('click', pick);
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    svg.append(g);
    for (const l of n.labels) svg.append(pill(l, n.color));
  }

  // 工事中の駅
  if (L.ghost) {
    svg.append(s('g', { class: 'railmap__ghost' },
      s('title', {}, 'ステージに載せた変更。git commit でここに駅が建つ'),
      s('circle', { cx: L.ghost.x, cy: L.ghost.y, r: 9 }),
      s('text', { x: L.ghost.x, y: L.ghost.y + 26, 'text-anchor': 'middle' }, L.ghost.merging ? '合流中' : '工事中'),
    ));
    for (const l of L.ghost.labels ?? []) svg.append(pill(l, 'main'));
  }

  for (const n of L.nodes) seen.add(n.hash);
  return svg;
}

/** 札（ブランチ）と列車（HEAD）の印 */
function pill(l, color) {
  const g = s('g', { class: `railmap__pill is-${l.kind}${l.current ? ' is-current' : ''} c-${color}` });
  g.append(s('rect', { x: l.x, y: l.y, width: l.w, height: PILL_H, rx: l.kind === 'branch' ? 4 : 9 }));
  let tx = l.x + 7;
  if (l.kind === 'head' || l.kind === 'detached') {
    // 小さな列車：車体と窓
    const ty = l.y + 4;
    g.append(s('rect', { x: l.x + 7, y: ty, width: 20, height: 10, rx: 3, class: 'railmap__train' }));
    g.append(s('rect', { x: l.x + 10, y: ty + 2.5, width: 4, height: 3.5, class: 'railmap__window' }));
    g.append(s('rect', { x: l.x + 16, y: ty + 2.5, width: 4, height: 3.5, class: 'railmap__window' }));
    tx = l.x + 31;
  }
  g.append(s('text', { x: tx, y: l.y + 13 }, l.text));
  return g;
}

/** 読み上げ用の説明 */
function summary(repo) {
  if (repo.hub === true) return `本社の路線図（${repo.rootDisplay}）。駅 ${repo.commits.length} 個。札：${repo.branches.map((b) => b.name).join('、') || 'なし'}。`;
  const n = repo.commits.filter((c) => !c.lost).length;
  const lost = repo.commits.length - n;
  const head = repo.head.detached ? `HEAD は札なしで駅 ${repo.head.hash?.slice(0, 7)} に` : `HEAD は ${repo.head.branch} に乗っている`;
  const tags = (repo.tags ?? []).length ? `銘板（タグ）：${repo.tags.map((t) => t.name).join('、')}。` : '';
  return `路線図。駅 ${n} 個${lost ? `、迷子の駅 ${lost} 個` : ''}。札：${repo.branches.map((b) => b.name).join('、') || 'なし'}。${tags}${head}。`;
}
