// ============================================================
// 取り消し：restore・reset・revert（2章）
// ============================================================

import {
  GitError, headCommit, resolveRev, commitFiles, moveHead, short, worktreeHashes, subject, currentBranch,
  writeIndexTree,
} from '../repo.js';
import { putBlob, putCommit } from '../objects.js';
import { merge3 } from '../textdiff.js';
import {
  parseArgs, setPath, oneLine, changedPaths, formatStat, formatModes, blobReader,
} from './common.js';

// ------------------------------------------------------------
// git restore
//   git restore <file>             … 作業フォルダをステージの中身に戻す（add していない変更を捨てる）
//   git restore --staged <file>    … ステージを HEAD の中身に戻す（add を取り消す。作業フォルダはそのまま）
//   git restore --source=<commit>  … 戻す元をコミットにする
// ------------------------------------------------------------
export async function restore(ctx, args) {
  const repo = ctx.needRepo();
  const { opts, rest, paths } = parseArgs(args, {
    staged: 'flag', S: 'flag', worktree: 'flag', W: 'flag', source: 'value', s: 'value',
  });
  const specs = [...rest, ...paths];
  if (!specs.length) throw new GitError('fatal: you must specify path(s) to restore', 128);
  const staged = opts.staged || opts.S;
  const worktree = opts.worktree || opts.W || !staged;
  const sourceSpec = opts.source ?? opts.s;

  let source;
  if (sourceSpec) {
    const h = resolveRev(repo, sourceSpec);
    if (!h) throw new GitError(`fatal: could not resolve ${sourceSpec}`, 128);
    source = commitFiles(repo, h);
  } else if (staged) {
    source = commitFiles(repo, headCommit(repo));
  } else {
    source = repo.index;
  }

  const files = ctx.files(repo);
  for (const s of specs) {
    const r = ctx.repoPath(s);
    const inside = (p) => r === '' || p === r || p.startsWith(`${r}/`);
    const candidates = new Set([...Object.keys(source), ...Object.keys(repo.index), ...Object.keys(repo.conflicts)]);
    if (worktree && !staged) for (const p of Object.keys(files)) if (p in repo.index || p in source) candidates.add(p);
    const hits = [...candidates].filter(inside).sort();
    if (!hits.length) throw new GitError(`error: pathspec '${s}' did not match any file(s) known to git`, 1);
    if (!staged && !sourceSpec) {
      const unmerged = hits.find((p) => repo.conflicts[p]);
      if (unmerged) throw new GitError(`error: path '${unmerged}' is unmerged`, 1);
    }
    for (const p of hits) {
      const hash = source[p] ?? null;
      if (staged) {
        if (hash) repo.index[p] = hash;
        else delete repo.index[p];
        delete repo.conflicts[p];
      }
      if (worktree) {
        if (hash) ctx.writeFile(repo, p, repo.objects[hash].content);
        else if (sourceSpec || staged) ctx.removeFile(repo, p);
      }
    }
  }
  return 0;
}

// ------------------------------------------------------------
// git reset
//   git reset --soft <commit>   … HEAD（と札）だけを動かす
//   git reset [--mixed] <commit> … ＋ステージもそのコミットの形にする
//   git reset --hard <commit>   … ＋作業フォルダもそのコミットの形にする（変更が消える）
//   git reset <file>            … そのファイルの add を取り消す
// ------------------------------------------------------------
export async function reset(ctx, args) {
  const repo = ctx.needRepo();
  const { opts, rest, paths, dashes } = parseArgs(args, { soft: 'flag', mixed: 'flag', hard: 'flag', q: 'flag' });
  const modes = ['soft', 'mixed', 'hard'].filter((m) => opts[m]);
  if (modes.length > 1) throw new GitError('fatal: options --soft, --mixed and --hard cannot be used together', 128);
  const mode = modes[0] ?? 'mixed';

  // 最初の引数がコミットとして読めなければ、ファイルの指定とみなす
  let spec = 'HEAD';
  let files = [...paths];
  if (rest.length) {
    if (resolveRev(repo, rest[0]) || (rest[0] === 'HEAD' && !headCommit(repo))) { spec = rest[0]; files = [...rest.slice(1), ...paths]; }
    else if (!dashes && !ctx.pathExists(rest[0]) && !isTrackedPath(ctx, repo, rest[0])) {
      throw new GitError([
        `fatal: ambiguous argument '${rest[0]}': unknown revision or path not in the working tree.`,
        "Use '--' to separate paths from revisions, like this:",
        "'git <command> [<revision>...] -- [<file>...]'",
      ], 128);
    } else files = [...rest, ...paths];
  }

  const head = headCommit(repo);
  const target = head || spec !== 'HEAD' ? resolveRev(repo, spec) : null;

  // ファイルだけ：ステージのそのファイルを、指定のコミットの中身に戻す
  if (files.length) {
    if (mode !== 'mixed') throw new GitError(`fatal: Cannot do ${mode} reset with paths.`, 128);
    const tree = commitFiles(repo, target);
    for (const s of files) {
      const r = ctx.repoPath(s);
      const inside = (p) => r === '' || p === r || p.startsWith(`${r}/`);
      for (const p of [...new Set([...Object.keys(repo.index), ...Object.keys(tree), ...Object.keys(repo.conflicts)])].filter(inside)) {
        if (tree[p]) repo.index[p] = tree[p];
        else delete repo.index[p];
        delete repo.conflicts[p];
      }
    }
    if (!opts.q) await unstagedReport(ctx, repo);
    return 0;
  }

  if (mode === 'soft' && repo.mergeHead) throw new GitError('fatal: Cannot do a soft reset in the middle of a merge.', 128);
  if (!target && head) throw new GitError(`fatal: ambiguous argument '${spec}': unknown revision or path not in the working tree.`, 128);

  const tree = commitFiles(repo, target);
  if (mode === 'hard') {
    const all = new Set([...Object.keys(repo.index), ...Object.keys(repo.conflicts), ...Object.keys(tree)]);
    for (const p of all) setPath(ctx, repo, p, tree[p] ?? null);
  } else if (mode === 'mixed') {
    repo.index = { ...tree };
  }
  if (mode !== 'soft') repo.conflicts = {};
  repo.mergeHead = null;
  repo.mergeMsg = null;
  repo.mergeLabel = null;

  if (target) {
    repo.origHead = head;
    moveHead(repo, target, `reset: moving to ${spec}`, ctx.sig().time);
  }

  if (opts.q) return 0;
  if (mode === 'hard' && target) ctx.out(`HEAD is now at ${oneLine(repo, target)}`);
  if (mode === 'mixed') await unstagedReport(ctx, repo);
  return 0;
}

function isTrackedPath(ctx, repo, s) {
  try {
    const r = ctx.repoPath(s);
    return Object.keys(repo.index).some((p) => p === r || p.startsWith(`${r}/`))
      || Object.keys(commitFiles(repo, headCommit(repo))).some((p) => p === r || p.startsWith(`${r}/`));
  } catch { return false; }
}

/** reset のあと、ステージと作業フォルダで違うファイルの一覧（本物と同じ "M\ta.txt"） */
async function unstagedReport(ctx, repo) {
  const wt = await worktreeHashes(ctx.files(repo));
  const lines = [];
  for (const p of Object.keys(repo.index).sort()) {
    if (wt[p] === undefined) lines.push(`D\t${p}`);
    else if (wt[p] !== repo.index[p]) lines.push(`M\t${p}`);
  }
  if (lines.length) {
    ctx.out('Unstaged changes after reset:');
    lines.forEach((l) => ctx.out(l));
  }
}

// ------------------------------------------------------------
// git revert（段階2）
//   git revert <commit>      … そのコミットの変更を打ち消す「新しい駅」を建てる（履歴は消さない）
//   git revert -n <commit>   … 打ち消した結果をステージに載せるだけ（駅は建てない）
// 模型では、打ち消しが衝突する場合は何も変えずに知らせる（衝突の解き方は merge で学ぶ）。
// 合流駅の打ち消し（-m）は扱わない。
// ------------------------------------------------------------
export async function revert(ctx, args) {
  const repo = ctx.needRepo();
  const { opts, rest } = parseArgs(args, {
    'no-edit': 'flag', edit: 'flag', e: 'flag', n: 'flag', 'no-commit': 'flag', m: 'value', mainline: 'value',
    abort: 'flag', continue: 'flag', skip: 'flag', quit: 'flag',
  });
  if (opts.abort || opts.continue || opts.skip || opts.quit) throw new GitError('error: no cherry-pick or revert in progress', 128);
  if (!rest.length) throw new GitError('usage: git revert [--[no-]edit] [-n] <commit>...', 129);
  if (Object.keys(repo.conflicts).length) {
    throw new GitError(['error: revert is not possible because you have unmerged files.', "hint: Fix them up in the work tree, and then use 'git add/rm <file>'", 'fatal: revert failed'], 128);
  }
  if (repo.mergeHead) throw new GitError(['fatal: You have not concluded your merge (MERGE_HEAD exists).', 'fatal: revert failed'], 128);
  const head = headCommit(repo);
  if (!head) throw new GitError("fatal: bad revision 'HEAD'", 128);
  const noCommit = opts.n || opts['no-commit'];

  // ステージに載せた変更があると、本物の Git も止まる（-n で続けて打ち消すときは除く）
  if (!noCommit) {
    const headFiles = commitFiles(repo, head);
    const keys = new Set([...Object.keys(headFiles), ...Object.keys(repo.index)]);
    if ([...keys].some((p) => headFiles[p] !== repo.index[p])) {
      throw new GitError(['error: your local changes would be overwritten by revert.', 'hint: commit your changes or stash them to proceed.', 'fatal: revert failed'], 128);
    }
  }

  let code = 0;
  for (const spec of rest) {
    const target = resolveRev(repo, spec);
    if (!target) throw new GitError(`fatal: bad revision '${spec}'`, 128);
    const cm = repo.objects[target];
    if (cm.parents.length > 1) {
      throw new GitError([`error: commit ${target} is a merge but no -m option was given.`, 'fatal: revert failed'], 128);
    }
    const subj = subject(cm.message);
    const B = commitFiles(repo, target);                  // 打ち消すコミットのあと
    const T = commitFiles(repo, cm.parents[0] ?? null);   // 打ち消すコミットの前（こちらへ戻したい）
    const O = { ...repo.index };                          // 今（ステージ）
    const paths = [...new Set([...Object.keys(B), ...Object.keys(O), ...Object.keys(T)])].sort();
    const results = {};
    const conflicts = [];
    for (const p of paths) {
      const b = B[p];
      const o = O[p];
      const t = T[p];
      if (o === t || b === t) continue;
      if (b === o) { results[p] = t ?? null; continue; }
      if (o && t && b) {
        const m = merge3(repo.objects[b].content, repo.objects[o].content, repo.objects[t].content);
        if (m.conflicts === 0) { results[p] = await putBlob(repo, m.text); continue; }
      }
      conflicts.push(p);
    }
    if (conflicts.length) {
      ctx.err(`error: could not revert ${short(target)}... ${subj}`);
      ctx.err(`（模型）${conflicts.join('、')} は、そのあとの駅でも同じ行が書き換えられているので、打ち消すと衝突します。`);
      ctx.err('（模型）この模型では、衝突する revert はまだ扱えません。何も変えていません。');
      return 1;
    }

    // まだコミットしていない変更を上書きしないか
    const wt = await worktreeHashes(ctx.files(repo));
    const dirty = Object.keys(results).filter((p) => (p in O ? wt[p] !== O[p] : wt[p] !== undefined));
    if (dirty.length) {
      throw new GitError(['error: your local changes would be overwritten by revert.', 'hint: commit your changes or stash them to proceed.', 'fatal: revert failed'], 128);
    }
    for (const [p, h] of Object.entries(results)) setPath(ctx, repo, p, h);
    if (noCommit) continue;

    const before = commitFiles(repo, headCommit(repo));
    const tree = await writeIndexTree(repo);
    if (tree === repo.objects[headCommit(repo)].tree) {
      ctx.out(`On branch ${currentBranch(repo) ?? 'HEAD'}`);
      ctx.out('nothing to commit, working tree clean');
      code = 1;
      continue;
    }
    const sig = ctx.sig();
    const message = `Revert "${subj}"\n\nThis reverts commit ${target}.\n`;
    const hash = await putCommit(repo, { tree, parents: [headCommit(repo)], author: sig, committer: sig, message });
    moveHead(repo, hash, `revert: Revert "${subj}"`, sig.time);
    const branch = currentBranch(repo);
    ctx.out(`[${branch ?? 'detached HEAD'} ${short(hash)}] Revert "${subj}"`);
    const changes = changedPaths(before, commitFiles(repo, hash));
    formatStat(changes, blobReader(repo), { withFiles: false }).forEach((l) => ctx.out(l));
    formatModes(changes).forEach((l) => ctx.out(l));
  }
  return code;
}

export { short };
