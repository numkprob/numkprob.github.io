// ============================================================
// 行ごとの差分（diff）と、3方向の合流（merge）の計算
// 行は「改行まで」を1行として扱う（最後の行に改行がないことも表せる）。
// ============================================================

/** 文字列を行に分ける。各行は改行を含む（最後の行だけ改行がないことがある） */
export function splitLines(text) {
  if (!text) return [];
  return text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
}

/**
 * 2つの行の並びで、同じものとして対応する行の組 [[i, j], …] を返す（最長共通部分列）。
 * 頭と尻の同じ部分を先に除いてから、表を埋めて求める。
 */
export function matchLines(a, b) {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }

  const pairs = [];
  for (let i = 0; i < start; i++) pairs.push([i, i]);

  const n = endA - start;
  const m = endB - start;
  if (n > 0 && m > 0 && n * m <= 4_000_000) {
    // L[i][j] = a[start+i..] と b[start+j..] の共通部分列の長さ
    const L = new Int32Array((n + 1) * (m + 1));
    const at = (i, j) => i * (m + 1) + j;
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        L[at(i, j)] = a[start + i] === b[start + j]
          ? L[at(i + 1, j + 1)] + 1
          : Math.max(L[at(i + 1, j)], L[at(i, j + 1)]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (a[start + i] === b[start + j]) { pairs.push([start + i, start + j]); i++; j++; }
      else if (L[at(i + 1, j)] >= L[at(i, j + 1)]) i++;
      else j++;
    }
  }

  for (let k = 0; k < a.length - endA; k++) pairs.push([endA + k, endB + k]);
  return pairs;
}

/**
 * 差分の操作の並び：{ op: ' ' | '-' | '+', line, a, b }（a・b は元と先の行番号、0 から）
 * 変わった所では、消した行を先に、足した行を後に並べる（本物の diff と同じ）。
 */
export function diffLines(a, b) {
  const ops = [];
  let i = 0;
  let j = 0;
  for (const [pi, pj] of [...matchLines(a, b), [a.length, b.length]]) {
    while (i < pi) { ops.push({ op: '-', line: a[i], a: i, b: j }); i++; }
    while (j < pj) { ops.push({ op: '+', line: b[j], a: i, b: j }); j++; }
    if (pi < a.length) { ops.push({ op: ' ', line: a[pi], a: pi, b: pj }); i++; j++; }
  }
  return ops;
}

/** 足した行と消した行の数 */
export function countChanges(oldText, newText) {
  let add = 0;
  let del = 0;
  for (const o of diffLines(splitLines(oldText), splitLines(newText))) {
    if (o.op === '+') add++;
    else if (o.op === '-') del++;
  }
  return { add, del };
}

/**
 * unified 形式のかたまり（hunk）の行を返す。前後の文脈は3行。
 * 返す行は色を付ける前の文字列。'@@ … @@'・' 行'・'-行'・'+行'・'\ No newline at end of file'
 */
export function unifiedHunks(oldText, newText, context = 3) {
  const a = splitLines(oldText);
  const b = splitLines(newText);
  const ops = diffLines(a, b);
  const changed = ops.map((o, k) => (o.op !== ' ' ? k : -1)).filter((k) => k >= 0);
  if (changed.length === 0) return [];

  // 近い変更どうしをまとめる
  const groups = [];
  let g = { from: Math.max(0, changed[0] - context), to: Math.min(ops.length - 1, changed[0] + context) };
  for (const k of changed.slice(1)) {
    if (k - context <= g.to + 1) g.to = Math.min(ops.length - 1, k + context);
    else { groups.push(g); g = { from: Math.max(0, k - context), to: Math.min(ops.length - 1, k + context) }; }
  }
  groups.push(g);

  const out = [];
  for (const { from, to } of groups) {
    const part = ops.slice(from, to + 1);
    const oldCount = part.filter((o) => o.op !== '+').length;
    const newCount = part.filter((o) => o.op !== '-').length;
    const oldStart = oldCount === 0 ? part[0].a : part[0].a + 1;
    const newStart = newCount === 0 ? part[0].b : part[0].b + 1;
    const range = (s, n) => (n === 1 ? `${s}` : `${s},${n}`);
    out.push(`@@ -${range(oldStart, oldCount)} +${range(newStart, newCount)} @@`);
    for (const o of part) {
      const body = o.line.endsWith('\n') ? o.line.slice(0, -1) : o.line;
      out.push(o.op + body);
      if (!o.line.endsWith('\n')) out.push('\\ No newline at end of file');
    }
  }
  return out;
}

// ------------------------------------------------------------
// 3方向の合流（diff3）
// ------------------------------------------------------------

/**
 * 共通の祖先 base と、こちら ours・あちら theirs の中身を行ごとに合わせる。
 * 両方が同じ場所を別々に変えていたら、衝突の印（<<<<<<< ======= >>>>>>>）を入れる。
 * @returns {{ text: string, conflicts: number }}
 */
export function merge3(baseText, oursText, theirsText, { ours = 'HEAD', theirs = 'theirs' } = {}) {
  const base = splitLines(baseText);
  const a = splitLines(oursText);
  const b = splitLines(theirsText);
  // base の行番号 → こちら・あちらの行番号
  const toA = new Map(matchLines(base, a));
  const toB = new Map(matchLines(base, b));

  const out = [];
  let conflicts = 0;
  let ia = 0; // こちら
  let io = 0; // base
  let ib = 0; // あちら
  const same = (x, y) => x.length === y.length && x.every((l, k) => l === y[k]);
  const withNewline = (lines) => {
    if (lines.length && !lines[lines.length - 1].endsWith('\n')) return [...lines.slice(0, -1), `${lines[lines.length - 1]}\n`];
    return lines;
  };

  const flush = (oEnd, aEnd, bEnd) => {
    const o = base.slice(io, oEnd);
    const x = a.slice(ia, aEnd);
    const y = b.slice(ib, bEnd);
    if (same(x, o)) out.push(...y);
    else if (same(y, o)) out.push(...x);
    else if (same(x, y)) out.push(...x);
    else {
      conflicts++;
      out.push(`<<<<<<< ${ours}\n`, ...withNewline(x), '=======\n', ...withNewline(y), `>>>>>>> ${theirs}\n`);
    }
    io = oEnd; ia = aEnd; ib = bEnd;
  };

  while (true) {
    // 次に「3つとも同じ」行（安定した行）を探す
    let k = io;
    while (k < base.length && !(toA.has(k) && toB.has(k) && toA.get(k) >= ia && toB.get(k) >= ib)) k++;
    if (k >= base.length) {
      if (io < base.length || ia < a.length || ib < b.length) flush(base.length, a.length, b.length);
      break;
    }
    if (k > io || toA.get(k) > ia || toB.get(k) > ib) flush(k, toA.get(k), toB.get(k));
    out.push(a[ia]);
    io++; ia++; ib++;
  }
  return { text: out.join(''), conflicts };
}
