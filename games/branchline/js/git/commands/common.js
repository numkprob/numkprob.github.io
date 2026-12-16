// ============================================================
// Git のコマンドが共通で使う道具
// ============================================================

import { c } from '../ansi.js';
import { hashBlob } from '../objects.js';
import { splitLines, countChanges, unifiedHunks } from '../textdiff.js';
import {
  GitError, commitFiles, headCommit, currentBranch, headRef, branchNames, short, subject, worktreeHashes,
  remoteRefs, upstreamOf, aheadBehind, tagList,
} from '../repo.js';
import { relativePath } from '../fs.js';

// ------------------------------------------------------------
// 引数の読み取り
// ------------------------------------------------------------

/**
 * 引数をオプションと残りに分ける。
 * spec：{ 'm': 'value', 'a': 'flag', 'message': 'value', … }（- が1つか2つかは区別しない）
 * -am のようなまとめ書き、-m"msg"、--message=msg も読む。-- のあとはすべてパス。
 */
export function parseArgs(args, spec) {
  const opts = {};
  const rest = [];
  const paths = [];
  let afterDashes = false;
  const set = (name, value) => {
    if (spec[name] === 'list') (opts[name] ??= []).push(value);
    else opts[name] = value;
  };
  for (let k = 0; k < args.length; k++) {
    const a = args[k];
    if (afterDashes) { paths.push(a); continue; }
    if (a === '--') { afterDashes = true; continue; }
    if (a.startsWith('--') && a.length > 2) {
      const [name, val] = a.slice(2).split(/=(.*)/s);
      const kind = spec[name];
      if (!kind) throw new GitError(`error: unknown option \`${name}'`, 129);
      if (kind === 'flag') set(name, true);
      else if (val !== undefined) set(name, val);
      else if (k + 1 < args.length) set(name, args[++k]);
      else throw new GitError(`error: option \`${name}' requires a value`, 129);
    } else if (a.startsWith('-') && a.length > 1 && !/^-\d+$/.test(a)) {
      for (let p = 1; p < a.length; p++) {
        const name = a[p];
        const kind = spec[name];
        if (!kind) throw new GitError(`error: unknown switch \`${name}'`, 129);
        if (kind === 'flag') { set(name, true); continue; }
        const attached = a.slice(p + 1);
        if (attached) set(name, attached);
        else if (k + 1 < args.length) set(name, args[++k]);
        else throw new GitError(`error: switch \`${name}' requires a value`, 129);
        break;
      }
    } else {
      rest.push(a);
    }
  }
  return { opts, rest, paths, dashes: afterDashes };
}

// ------------------------------------------------------------
// 日時と名前
// ------------------------------------------------------------

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Sun Dec 13 12:00:00 2026 +0900"（git log の Date: の形） */
export function formatGitDate(sig) {
  const d = new Date((sig.time + sig.tz * 60) * 1000);
  const p = (n) => String(n).padStart(2, '0');
  const sign = sig.tz < 0 ? '-' : '+';
  const a = Math.abs(sig.tz);
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} ${d.getUTCFullYear()} ${sign}${p(Math.floor(a / 60))}${p(a % 60)}`;
}

// ------------------------------------------------------------
// 札の表示（decoration）：(HEAD -> main, feature)
// ------------------------------------------------------------

export function decoration(repo, hash, { color = true } = {}) {
  const items = [];
  const cur = currentBranch(repo);
  const head = headCommit(repo);
  const y = color ? c.yellow : (t) => t;
  const cy = color ? c.boldCyan : (t) => t;
  const gr = color ? c.boldGreen : (t) => t;
  if (head === hash) items.push(cur && repo.refs[headRef(repo)] === hash ? `${cy('HEAD')}${y(' -> ')}${gr(cur)}` : cy('HEAD'));
  // タグ（記念の銘板）
  const yb = color ? c.boldYellow : (t) => t;
  for (const t of tagList(repo)) if (t.hash === hash) items.push(yb(`tag: ${t.name}`));
  for (const b of branchNames(repo)) {
    if (b === cur && head === hash) continue;
    if (repo.refs[`refs/heads/${b}`] === hash) items.push(gr(b));
  }
  // 追跡ブランチ（本社の札の写し）は赤。origin/HEAD は本社の既定のブランチと同じ駅に
  const rd = color ? c.boldRed : (t) => t;
  for (const r of remoteRefs(repo)) {
    if (r.hash !== hash) continue;
    items.push(rd(r.name));
    if (repo.remoteHead?.[r.remote] === r.branch) items.push(rd(`${r.remote}/HEAD`));
  }
  if (!items.length) return '';
  return `${y(' (')}${items.join(y(', '))}${y(')')}`;
}

// ------------------------------------------------------------
// 差分の表示
// ------------------------------------------------------------

/**
 * 2つの { path: blob } を比べて、変わったファイルの一覧を返す
 * @returns {{ path, from, to }[]}（from・to は blob のハッシュか null）
 */
export function changedPaths(a, b) {
  const paths = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  return paths.filter((p) => a[p] !== b[p]).map((p) => ({ path: p, from: a[p] ?? null, to: b[p] ?? null }));
}

/**
 * diff を色つきの行にする。
 * blobText(hash) で中身を引く（作業フォルダの中身は先に blob として保存しておく）
 */
export function formatDiff(changes, blobText) {
  const out = [];
  for (const { path, from, to } of changes) {
    const oldText = from ? blobText(from) : '';
    const newText = to ? blobText(to) : '';
    out.push(c.bold(`diff --git a/${path} b/${path}`));
    if (!from) out.push(c.bold('new file mode 100644'));
    if (!to) out.push(c.bold('deleted file mode 100644'));
    out.push(c.bold(`index ${from ? short(from) : '0000000'}..${to ? short(to) : '0000000'}${from && to ? ' 100644' : ''}`));
    const hunks = unifiedHunks(oldText, newText);
    if (hunks.length) {
      out.push(c.bold(`--- ${from ? `a/${path}` : '/dev/null'}`));
      out.push(c.bold(`+++ ${to ? `b/${path}` : '/dev/null'}`));
      for (const line of hunks) {
        if (line.startsWith('@@')) out.push(c.cyan(line));
        else if (line.startsWith('+')) out.push(c.green(line));
        else if (line.startsWith('-')) out.push(c.red(line));
        else out.push(line);
      }
    }
  }
  return out;
}

/** 変更の数の一覧（diffstat）。withFiles が false なら最後のまとめの行だけ */
export function formatStat(changes, blobText, { withFiles = true } = {}) {
  const rows = changes.map(({ path, from, to }) => ({
    path, ...countChanges(from ? blobText(from) : '', to ? blobText(to) : ''),
  }));
  const out = [];
  if (withFiles && rows.length) {
    const nameW = Math.max(...rows.map((r) => r.path.length));
    const numW = Math.max(...rows.map((r) => String(r.add + r.del).length));
    const maxN = Math.max(...rows.map((r) => r.add + r.del));
    const scale = maxN > 40 ? 40 / maxN : 1;
    for (const r of rows) {
      const plus = Math.round(r.add * scale);
      const minus = Math.round(r.del * scale);
      const bar = `${c.green('+'.repeat(plus))}${c.red('-'.repeat(minus))}`;
      out.push(` ${r.path.padEnd(nameW)} | ${String(r.add + r.del).padStart(numW)}${plus + minus ? ` ${bar}` : ''}`);
    }
  }
  const add = rows.reduce((n, r) => n + r.add, 0);
  const del = rows.reduce((n, r) => n + r.del, 0);
  const parts = [`${rows.length} file${rows.length === 1 ? '' : 's'} changed`];
  if (add || !del) parts.push(`${add} insertion${add === 1 ? '' : 's'}(+)`);
  if (del || !add) parts.push(`${del} deletion${del === 1 ? '' : 's'}(-)`);
  out.push(` ${parts.join(', ')}`);
  return out;
}

/** 新しくできたファイル・消えたファイルの行（create mode 100644 a.txt） */
export function formatModes(changes) {
  const out = [];
  for (const ch of changes) {
    if (!ch.from) out.push(` create mode 100644 ${ch.path}`);
    else if (!ch.to) out.push(` delete mode 100644 ${ch.path}`);
  }
  return out;
}

export function blobReader(repo) {
  return (hash) => repo.objects[hash]?.content ?? '';
}

// ------------------------------------------------------------
// 作業フォルダとインデックスを、あるコミットの形にする
// ------------------------------------------------------------

/**
 * 作業フォルダの中身のハッシュを計算し、{ path: hash } を返す。
 * 中身は temp（Map）に入れておき、diff で引けるようにする（リポジトリには保存しない）
 */
export async function hashFiles(files, temp) {
  const out = {};
  for (const [p, content] of Object.entries(files)) {
    const h = await hashBlob(content);
    temp.set(h, content);
    out[p] = h;
  }
  return out;
}

/**
 * HEAD の tree から target の tree に乗り換えてよいか確かめ、乗り換える（switch・checkout・早送りの merge）。
 * 変わるファイルにまだコミットしていない変更があれば、GitError を投げる（何も変えない）。
 * @returns {string[]} 乗り換えたあとも残っている変更（"M\ta.txt"）
 */
export async function switchTree(ctx, repo, target, { action = 'checkout', force = false } = {}) {
  const files = ctx.files(repo);
  const wt = await worktreeHashes(files);
  const cur = commitFiles(repo, headCommit(repo));
  const tgt = commitFiles(repo, target);
  const paths = [...new Set([...Object.keys(cur), ...Object.keys(tgt)])].sort();

  const dirty = [];
  const untracked = [];
  for (const p of paths) {
    if (cur[p] === tgt[p]) continue;
    const idx = repo.index[p];
    if (force) continue;
    if (!(p in cur)) {
      if (idx !== undefined && idx !== tgt[p]) dirty.push(p);
      else if (idx === undefined && wt[p] !== undefined && wt[p] !== tgt[p]) untracked.push(p);
    } else {
      const changed = idx !== cur[p] || wt[p] !== idx;
      if (changed && !(idx === tgt[p] && wt[p] === tgt[p])) dirty.push(p);
    }
  }
  if (dirty.length) {
    throw new GitError([
      `error: Your local changes to the following files would be overwritten by ${action}:`,
      ...dirty.map((p) => `\t${p}`),
      `Please commit your changes or stash them before you ${action === 'checkout' ? 'switch branches' : action}.`,
      'Aborting',
    ], 1);
  }
  if (untracked.length) {
    throw new GitError([
      `error: The following untracked working tree files would be overwritten by ${action}:`,
      ...untracked.map((p) => `\t${p}`),
      `Please move or remove them before you ${action === 'checkout' ? 'switch branches' : action}.`,
      'Aborting',
    ], 1);
  }

  for (const p of paths) {
    if (cur[p] === tgt[p] && !force) continue;
    setPath(ctx, repo, p, tgt[p] ?? null);
  }
  if (force) {
    repo.conflicts = {};
    // インデックスにだけある（HEAD にない）ファイルは、ステージから外す
    for (const p of Object.keys(repo.index)) if (!(p in tgt)) delete repo.index[p];
  }
  return localChanges(ctx, repo, tgt);
}

/** インデックスと作業フォルダの1つのファイルを blob の中身にする（null なら消す） */
export function setPath(ctx, repo, path, hash) {
  if (hash) {
    repo.index[path] = hash;
    ctx.writeFile(repo, path, repo.objects[hash].content);
  } else {
    delete repo.index[path];
    ctx.removeFile(repo, path);
  }
}

/** 乗り換えたあとに残っている変更の一覧（本物の checkout が出す "M\ta.txt"） */
async function localChanges(ctx, repo, tgt) {
  const wt = await worktreeHashes(ctx.files(repo));
  const out = [];
  const paths = [...new Set([...Object.keys(tgt), ...Object.keys(repo.index)])].sort();
  for (const p of paths) {
    const idx = repo.index[p];
    if (idx === undefined) out.push(`D\t${p}`);
    else if (tgt[p] === undefined) out.push(`A\t${p}`);
    else if (idx !== tgt[p] || wt[p] !== idx) out.push(`${wt[p] === undefined ? 'D' : 'M'}\t${p}`);
  }
  return out;
}

// ------------------------------------------------------------
// git status の長い表示
// ------------------------------------------------------------

export function statusLines(repo, st, cwdRel, { forCommit = false } = {}) {
  const out = [];
  const rel = (p) => relativePath(cwdRel, p);
  const branch = currentBranch(repo);
  const head = headCommit(repo);
  const seq = repo.sequencer;
  if (seq?.kind === 'rebase') {
    out.push(`rebase in progress; onto ${short(seq.onto)}`);
    out.push(`You are currently rebasing branch '${seq.headName ?? 'HEAD'}' on '${short(seq.onto)}'.`);
    if (Object.keys(repo.conflicts).length) out.push('  (fix conflicts and then run "git rebase --continue")');
    else out.push('  (all conflicts fixed: run "git rebase --continue")');
    out.push('  (use "git rebase --skip" to skip this patch)', '  (use "git rebase --abort" to check out the original branch)', '');
  } else {
    if (branch) out.push(`On branch ${branch}`);
    else out.push(c.red(`HEAD detached at ${short(head)}`));
    out.push(...trackingLines(repo));
  }
  if (seq?.kind === 'cherry-pick' && seq.current) {
    out.push(`You are currently cherry-picking commit ${short(seq.current)}.`);
    if (Object.keys(repo.conflicts).length) out.push('  (fix conflicts and run "git cherry-pick --continue")');
    else out.push('  (all conflicts fixed: run "git cherry-pick --continue")');
    out.push('  (use "git cherry-pick --skip" to skip this patch)', '  (use "git cherry-pick --abort" to cancel the cherry-pick operation)', '');
  }
  if (repo.bisect) {
    out.push(`You are currently bisecting, started from branch '${repo.bisect.startName ?? 'HEAD'}'.`, '  (use "git bisect reset" to get back to the original branch)', '');
  }

  if (!head) out.push('', 'No commits yet', '');

  if (repo.mergeHead) {
    if (st.unmerged.length) {
      out.push('You have unmerged paths.', '  (fix conflicts and run "git commit")', '  (use "git merge --abort" to abort the merge)', '');
    } else {
      out.push('All conflicts fixed but you are still merging.', '  (use "git commit" to conclude merge)', '');
    }
  }

  const label = (kind, w) => `${kind}:`.padEnd(w);
  if (st.staged.length) {
    out.push('Changes to be committed:');
    out.push(head ? '  (use "git restore --staged <file>..." to unstage)' : '  (use "git rm --cached <file>..." to unstage)');
    for (const e of st.staged) out.push(c.green(`\t${label(e.kind, 12)}${rel(e.path)}`));
    out.push('');
  }
  if (st.unmerged.length) {
    out.push('Unmerged paths:', '  (use "git add <file>..." to mark resolution)');
    for (const e of st.unmerged) out.push(c.red(`\t${label(e.kind, 17)}${rel(e.path)}`));
    out.push('');
  }
  if (st.unstaged.length) {
    const del = st.unstaged.some((e) => e.kind === 'deleted');
    out.push('Changes not staged for commit:');
    out.push(`  (use "git ${del ? 'add/rm' : 'add'} <file>..." to update what will be committed)`);
    out.push('  (use "git restore <file>..." to discard changes in working directory)');
    for (const e of st.unstaged) out.push(c.red(`\t${label(e.kind, 12)}${rel(e.path)}`));
    out.push('');
  }
  const untracked = groupUntracked(repo, st.untracked);
  if (untracked.length) {
    out.push('Untracked files:', '  (use "git add <file>..." to include in what will be committed)');
    for (const p of untracked) out.push(c.red(`\t${rel(p)}`));
    out.push('');
  }

  if (!st.staged.length && !(repo.mergeHead && !st.unmerged.length)) {
    if (st.unstaged.length || st.unmerged.length) out.push('no changes added to commit (use "git add" and/or "git commit -a")');
    else if (untracked.length) out.push('nothing added to commit but untracked files present (use "git add" to track)');
    else if (!head && !forCommit) out.push('nothing to commit (create/copy files and use "git add" to track)');
    else if (!head) out.push('nothing to commit (create/copy files and use "git add" to track)');
    else out.push('nothing to commit, working tree clean');
  }
  while (out.length && out[out.length - 1] === '') out.pop();
  return out;
}

/** 上流（追跡ブランチ）と比べた進み・遅れ（git status の2行目） */
export function trackingLines(repo) {
  const up = upstreamOf(repo, currentBranch(repo));
  const head = headCommit(repo);
  if (!up || !head) return [];
  const theirs = repo.refs[up.ref];
  if (!theirs) {
    return [`Your branch is based on '${up.name}', but the upstream is gone.`, '  (use "git branch --unset-upstream" to fixup)', ''];
  }
  const { ahead, behind } = aheadBehind(repo, head, theirs);
  const s = (n) => (n === 1 ? '' : 's');
  if (!ahead && !behind) return [`Your branch is up to date with '${up.name}'.`, ''];
  if (ahead && !behind) return [`Your branch is ahead of '${up.name}' by ${ahead} commit${s(ahead)}.`, '  (use "git push" to publish your local commits)', ''];
  if (!ahead) return [`Your branch is behind '${up.name}' by ${behind} commit${s(behind)}, and can be fast-forwarded.`, '  (use "git pull" to update your local branch)', ''];
  return [
    `Your branch and '${up.name}' have diverged,`,
    `and have ${ahead} and ${behind} different commits each, respectively.`,
    '  (use "git pull" if you want to integrate the remote branch with yours)',
    '',
  ];
}

/** git status -sb と git branch -vv の [ahead 1, behind 2] */
export function trackingShort(repo, branch) {
  const up = upstreamOf(repo, branch);
  const tip = repo.refs[`refs/heads/${branch}`];
  if (!up) return null;
  const theirs = repo.refs[up.ref];
  if (!theirs) return { name: up.name, text: 'gone' };
  if (!tip) return { name: up.name, text: '' };
  const { ahead, behind } = aheadBehind(repo, tip, theirs);
  return { name: up.name, text: [ahead ? `ahead ${ahead}` : '', behind ? `behind ${behind}` : ''].filter(Boolean).join(', ') };
}

/** 追跡していないファイルを、まるごと追跡していないフォルダは "dir/" にまとめる */
export function groupUntracked(repo, paths) {
  const tracked = Object.keys(repo.index).concat(Object.keys(repo.conflicts));
  const out = new Set();
  for (const p of paths) {
    const parts = p.split('/');
    let shown = p;
    for (let k = 1; k < parts.length; k++) {
      const dir = `${parts.slice(0, k).join('/')}/`;
      if (!tracked.some((t) => t.startsWith(dir))) { shown = dir; break; }
    }
    out.add(shown);
  }
  return [...out];
}

/** コミットの1行の説明（HEAD is now at …） */
export function oneLine(repo, hash) {
  return `${short(hash)} ${subject(repo.objects[hash].message)}`;
}

export { splitLines };
