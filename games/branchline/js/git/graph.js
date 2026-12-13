// ============================================================
// git log --graph の線（文字で描く路線図）
// 本物の Git の描き方をまねた、小さな版。列（column）ごとに、次に出てくるコミットを覚えておく。
// ============================================================

/**
 * コミットを並べる（子が親より先。枝は枝でまとめて出す。本物の --graph と同じ考え方）
 * @param {Object} repo
 * @param {string[]} tips 出発点のコミット
 */
export function topoOrder(repo, tips) {
  const reach = new Set();
  const stack = [...tips];
  while (stack.length) {
    const h = stack.pop();
    if (!h || reach.has(h) || !repo.objects[h]) continue;
    reach.add(h);
    stack.push(...repo.objects[h].parents);
  }
  // まだ出していない子の数
  const pending = new Map([...reach].map((h) => [h, 0]));
  for (const h of reach) for (const p of repo.objects[h].parents) if (pending.has(p)) pending.set(p, pending.get(p) + 1);

  const newer = (x, y) => repo.order[x] - repo.order[y];
  // 子のいないものから。新しいものが最後（＝最初に取り出す）
  const ready = [...reach].filter((h) => pending.get(h) === 0).sort(newer);
  const out = [];
  while (ready.length) {
    const h = ready.pop();
    out.push(h);
    for (const p of repo.objects[h].parents) {
      if (!pending.has(p)) continue;
      pending.set(p, pending.get(p) - 1);
      if (pending.get(p) === 0) ready.push(p);
    }
  }
  return out;
}

/**
 * 並べたコミットに線を付ける。
 * @returns {{ hash: string, prefix: string, after: string[], cont: string }[]}
 *   prefix：コミットの行の頭（* を含む）、after：そのあとに入る線だけの行、cont：続きの行の頭
 */
export function drawGraph(repo, order) {
  let cols = [];
  const rows = [];
  for (const hash of order) {
    let i = cols.indexOf(hash);
    if (i < 0) { cols.push(hash); i = cols.length - 1; }
    const parents = repo.objects[hash].parents;
    const before = cols.length;

    const next = [...cols.slice(0, i), ...parents, ...cols.slice(i + 1)];
    const width = Math.max(before, next.length);
    const prefix = pad(cols.map((_, k) => (k === i ? '*' : '|')).join(' '), width);
    const after = [];

    if (parents.length > 1) {
      // 合流駅：線が右に分かれる |\
      const cells = [];
      for (let k = 0; k < before; k++) {
        cells[k * 2] = '|';
        if (k === i) cells[k * 2 + 1] = '\\';
        else if (k > i) { cells[k * 2] = ' '; cells[k * 2 + 1] = '\\'; }
      }
      after.push(pad(toLine(cells), width));
    }
    cols = next;

    // 同じコミットを待つ列が2つあれば、まとめる |/
    let collapsed = true;
    while (collapsed) {
      collapsed = false;
      for (let j = cols.length - 1; j > 0; j--) {
        const k = cols.indexOf(cols[j]);
        if (k < j) {
          after.push(pad(collapseLine(cols.length, k, j), width));
          cols.splice(j, 1);
          collapsed = true;
          break;
        }
      }
    }
    if (parents.length === 0 && i < cols.length) {
      // 始発駅（親がない）で、右にまだ列があれば左へ詰める
      const cells = [];
      for (let k = 0; k < before; k++) {
        if (k < i) cells[k * 2] = '|';
        else if (k > i) cells[k * 2 - 1] = '/';
      }
      after.push(pad(toLine(cells), width));
    }

    rows.push({ hash, prefix, after, cont: pad(cols.map(() => '|').join(' '), width) });
  }
  return rows;
}

function pad(text, cols) {
  return text.padEnd(cols * 2, ' ');
}

function toLine(cells) {
  let s = '';
  for (let k = 0; k < cells.length; k++) s += cells[k] ?? ' ';
  return s;
}

/** 列 j を列 k にまとめる線（|/ や |_|/） */
function collapseLine(n, k, j) {
  const cells = [];
  for (let c = 0; c < n; c++) {
    if (c < j) cells[c * 2] = '|';
    else if (c === j) cells[c * 2 - 1] = '/';
    else cells[c * 2 - 1] = '/';
  }
  for (let p = k * 2 + 1; p < j * 2 - 1; p++) if (!cells[p] || cells[p] === ' ') cells[p] = '_';
  return toLine(cells);
}
