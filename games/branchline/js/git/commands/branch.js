// ============================================================
// 札（ブランチ）と列車（HEAD）：branch・switch・checkout（3章）
// ============================================================

import { c } from '../ansi.js';
import { putBlob } from '../objects.js';
import {
  GitError, headCommit, currentBranch, branchNames, branchHash, resolveRev, validBranchName,
  isAncestor, short, logHead, commitFiles,
} from '../repo.js';
import { parseArgs, switchTree, oneLine, setPath } from './common.js';

// ------------------------------------------------------------
// git branch
// ------------------------------------------------------------
export async function branch(ctx, args) {
  const repo = ctx.needRepo();
  const { opts, rest } = parseArgs(args, {
    d: 'flag', D: 'flag', delete: 'flag', m: 'flag', M: 'flag', move: 'flag', v: 'flag', verbose: 'flag',
    a: 'flag', all: 'flag', list: 'flag', 'show-current': 'flag', f: 'flag', force: 'flag', c: 'flag',
  });

  if (opts['show-current']) {
    const b = currentBranch(repo);
    if (b) ctx.out(b);
    return 0;
  }

  // 消す
  if (opts.d || opts.D || opts.delete) {
    if (!rest.length) throw new GitError('fatal: branch name required', 128);
    let code = 0;
    for (const name of rest) {
      const hash = branchHash(repo, name);
      if (!hash) { ctx.err(`error: branch '${name}' not found`); code = 1; continue; }
      if (currentBranch(repo) === name) {
        ctx.err(`error: cannot delete branch '${name}' used by worktree at '${repo.root}'`);
        code = 1;
        continue;
      }
      const head = headCommit(repo);
      if (!opts.D && !(opts.f || opts.force) && !(head && isAncestor(repo, hash, head))) {
        ctx.err(`error: the branch '${name}' is not fully merged`);
        ctx.err(`hint: If you are sure you want to delete it, run 'git branch -D ${name}'`);
        code = 1;
        continue;
      }
      delete repo.refs[`refs/heads/${name}`];
      ctx.out(`Deleted branch ${name} (was ${short(hash)}).`);
    }
    return code;
  }

  // 名前を変える
  if (opts.m || opts.M || opts.move) {
    const [from, to] = rest.length >= 2 ? rest : [currentBranch(repo), rest[0]];
    if (!to) throw new GitError('fatal: branch name required', 128);
    if (!from) throw new GitError('fatal: cannot rename the current branch while not on any', 128);
    if (!validBranchName(to)) throw new GitError(`fatal: '${to}' is not a valid branch name`, 128);
    const hash = branchHash(repo, from);
    const isCurrent = currentBranch(repo) === from;
    if (!hash && !(isCurrent && !headCommit(repo))) throw new GitError(`error: refname refs/heads/${from} not found`, 1);
    if (branchHash(repo, to) && !opts.M && from !== to) throw new GitError(`fatal: a branch named '${to}' already exists`, 128);
    if (hash) {
      delete repo.refs[`refs/heads/${from}`];
      repo.refs[`refs/heads/${to}`] = hash;
    }
    if (isCurrent) repo.head = `ref: refs/heads/${to}`;
    return 0;
  }

  // 作る
  if (rest.length && !opts.list) {
    const [name, start = 'HEAD'] = rest;
    if (!validBranchName(name)) throw new GitError(`fatal: '${name}' is not a valid branch name`, 128);
    const hash = resolveRev(repo, start);
    if (!hash) throw new GitError(`fatal: not a valid object name: '${start === 'HEAD' ? currentBranch(repo) ?? 'HEAD' : start}'`, 128);
    if (branchHash(repo, name) && !(opts.f || opts.force)) throw new GitError(`fatal: a branch named '${name}' already exists`, 128);
    repo.refs[`refs/heads/${name}`] = hash;
    return 0;
  }

  // 一覧
  const cur = currentBranch(repo);
  const names = branchNames(repo);
  const rows = [];
  if (!cur && headCommit(repo)) rows.push({ label: `(HEAD detached at ${short(headCommit(repo))})`, hash: headCommit(repo), current: true });
  for (const n of names) rows.push({ label: n, hash: branchHash(repo, n), current: n === cur });
  const width = Math.max(0, ...rows.map((r) => r.label.length));
  for (const r of rows) {
    const name = r.current ? c.green(r.label) : r.label;
    let line = `${r.current ? '*' : ' '} ${name}`;
    if (opts.v || opts.verbose) line += `${' '.repeat(width - r.label.length)} ${c.yellow(short(r.hash))} ${repo.objects[r.hash].message.split('\n')[0]}`;
    ctx.out(line);
  }
  return 0;
}

// ------------------------------------------------------------
// 列車を乗り換える（switch と checkout の共通部分）
// ------------------------------------------------------------

/** ひとつ前にいたブランチ（運行記録の "checkout: moving from A to B" の A） */
function previousCheckout(repo) {
  for (let k = repo.reflog.length - 1; k >= 0; k--) {
    const m = repo.reflog[k].msg.match(/^checkout: moving from (\S+) to (\S+)$/);
    if (m) return m[1];
  }
  return null;
}

function needResolved(repo) {
  const paths = Object.keys(repo.conflicts);
  if (paths.length) {
    throw new GitError(['error: you need to resolve your current index first', ...paths.map((p) => `${p}: needs merge`)], 1);
  }
}

/**
 * 乗り換える。
 * @param {{ branch?: string, detach?: string, create?: string, start?: string, force?: boolean, verb: 'switch'|'checkout' }} o
 */
async function moveTrain(ctx, repo, o) {
  needResolved(repo);
  const fromName = currentBranch(repo) ?? short(headCommit(repo) ?? '');
  const now = ctx.sig().time;

  if (o.create) {
    if (!validBranchName(o.create)) throw new GitError(`fatal: '${o.create}' is not a valid branch name`, 128);
    if (branchHash(repo, o.create) && !o.force) throw new GitError(`fatal: a branch named '${o.create}' already exists`, 128);
    const start = o.start ? resolveRev(repo, o.start) : headCommit(repo);
    if (o.start && !start) throw new GitError(`fatal: invalid reference: ${o.start}`, 128);
    if (!start) {
      // まだコミットがない：札の名前だけ変えて乗る
      repo.head = `ref: refs/heads/${o.create}`;
      ctx.err(`Switched to a new branch '${o.create}'`);
      return 0;
    }
    const changes = await switchTree(ctx, repo, start);
    const prev = headCommit(repo);
    repo.refs[`refs/heads/${o.create}`] = start;
    repo.head = `ref: refs/heads/${o.create}`;
    logHead(repo, prev, start, `checkout: moving from ${fromName} to ${o.create}`, now);
    changes.forEach((l) => ctx.out(l));
    ctx.err(`Switched to a new branch '${o.create}'`);
    return 0;
  }

  if (o.branch) {
    const target = branchHash(repo, o.branch);
    if (currentBranch(repo) === o.branch) {
      ctx.err(`Already on '${o.branch}'`);
      return 0;
    }
    const changes = await switchTree(ctx, repo, target, { force: o.force });
    const prev = headCommit(repo);
    repo.head = `ref: refs/heads/${o.branch}`;
    logHead(repo, prev, target, `checkout: moving from ${fromName} to ${o.branch}`, now);
    changes.forEach((l) => ctx.out(l));
    ctx.err(`Switched to branch '${o.branch}'`);
    return 0;
  }

  // 札なし運行（detached HEAD）
  const target = o.detach;
  const wasDetached = !currentBranch(repo);
  const changes = await switchTree(ctx, repo, target, { force: o.force });
  const prev = headCommit(repo);
  repo.head = target;
  logHead(repo, prev, target, `checkout: moving from ${fromName} to ${o.label ?? short(target)}`, now);
  changes.forEach((l) => ctx.out(l));
  if (o.verb === 'checkout' && !wasDetached) {
    [
      `Note: switching to '${o.label ?? short(target)}'.`,
      '',
      "You are in 'detached HEAD' state. You can look around, make experimental",
      'changes and commit them, and you can discard any commits you make in this',
      'state without impacting any branches by switching back to a branch.',
      '',
      'If you want to create a new branch to retain commits you create, you may',
      'do so (now or later) by using -c with the switch command. Example:',
      '',
      '  git switch -c <new-branch-name>',
      '',
      'Or undo this operation with:',
      '',
      '  git switch -',
      '',
      'Turn off this advice by setting config variable advice.detachedHead to false',
      '',
    ].forEach((l) => ctx.err(l));
  } else if (wasDetached && prev !== target) {
    ctx.err(`Previous HEAD position was ${oneLine(repo, prev)}`);
  }
  ctx.err(`HEAD is now at ${oneLine(repo, target)}`);
  return 0;
}

// ------------------------------------------------------------
// git switch
// ------------------------------------------------------------
export async function switchCmd(ctx, args) {
  const repo = ctx.needRepo();
  const { opts, rest } = parseArgs(args, {
    c: 'value', C: 'value', create: 'value', 'force-create': 'value', d: 'flag', detach: 'flag',
    f: 'flag', force: 'flag', 'discard-changes': 'flag',
  });
  const force = opts.f || opts.force || opts['discard-changes'];
  const create = opts.c ?? opts.create ?? opts.C ?? opts['force-create'];
  if (create) return moveTrain(ctx, repo, { create, start: rest[0], force: !!(opts.C || opts['force-create']), verb: 'switch' });
  let name = rest[0];
  if (!name) throw new GitError('fatal: missing branch or commit argument', 128);
  const back = name === '-';
  if (back) {
    name = previousCheckout(repo);
    if (!name) throw new GitError('fatal: invalid reference: @{-1}', 128);
  }
  if (opts.d || opts.detach) {
    const hash = resolveRev(repo, name);
    if (!hash) throw new GitError(`fatal: invalid reference: ${name}`, 128);
    return moveTrain(ctx, repo, { detach: hash, label: name, force, verb: 'switch' });
  }
  if (branchHash(repo, name) || (currentBranch(repo) === name)) return moveTrain(ctx, repo, { branch: name, force, verb: 'switch' });
  const hash = resolveRev(repo, name);
  if (hash) {
    // switch - で、直前が札なし運行（駅そのもの）だったときは、その駅に戻る
    if (back) return moveTrain(ctx, repo, { detach: hash, label: name, force, verb: 'switch' });
    throw new GitError([
      `fatal: a branch is expected, got commit '${name}'`,
      'hint: If you want to detach HEAD at the commit, try again with the --detach option.',
    ], 128);
  }
  throw new GitError(`fatal: invalid reference: ${name}`, 128);
}

// ------------------------------------------------------------
// git checkout（乗り換えと、ファイルを戻すことの両方をする昔からのコマンド）
// ------------------------------------------------------------
export async function checkout(ctx, args) {
  const repo = ctx.needRepo();
  const { opts, rest, paths, dashes } = parseArgs(args, { b: 'value', B: 'value', f: 'flag', force: 'flag', detach: 'flag' });
  const force = opts.f || opts.force;
  if (opts.b || opts.B) return moveTrain(ctx, repo, { create: opts.b ?? opts.B, start: rest[0], force: !!opts.B, verb: 'checkout' });

  // ファイルを戻す：git checkout [<commit>] -- <path>…
  if (dashes || (rest.length && !resolveRev(repo, rest[0]) && !branchHash(repo, rest[0]) && rest[0] !== '-')) {
    const source = dashes && rest.length ? rest[0] : null;
    const specs = dashes ? paths : rest;
    return restoreFiles(ctx, repo, specs, source);
  }

  let name = rest[0];
  if (!name) {
    // 引数なし：今の位置のまま（本物は変更の一覧を出す）
    return 0;
  }
  if (name === '-') {
    name = previousCheckout(repo);
    if (!name) throw new GitError("error: pathspec '-' did not match any file(s) known to git", 1);
  }
  if (!opts.detach && (branchHash(repo, name) || currentBranch(repo) === name)) {
    return moveTrain(ctx, repo, { branch: name, force, verb: 'checkout' });
  }
  const hash = resolveRev(repo, name);
  if (!hash) throw new GitError(`error: pathspec '${name}' did not match any file(s) known to git`, 1);
  return moveTrain(ctx, repo, { detach: hash, label: name, force, verb: 'checkout' });
}

/** git checkout -- <path>：ステージ（または指定のコミット）の中身で、作業フォルダのファイルを上書きする */
async function restoreFiles(ctx, repo, specs, source) {
  let from = null;
  if (source) {
    const hash = resolveRev(repo, source);
    if (!hash) throw new GitError(`fatal: invalid reference: ${source}`, 128);
    from = commitFiles(repo, hash);
  }
  const base = from ?? repo.index;
  let count = 0;
  for (const s of specs) {
    const r = ctx.repoPath(s);
    const hits = Object.keys(base).filter((p) => r === '' || p === r || p.startsWith(`${r}/`));
    if (!from) {
      const unmerged = Object.keys(repo.conflicts).find((p) => r === '' || p === r || p.startsWith(`${r}/`));
      if (unmerged) throw new GitError(`error: path '${unmerged}' is unmerged`, 1);
    }
    if (!hits.length) throw new GitError(`error: pathspec '${s}' did not match any file(s) known to git`, 1);
    for (const p of hits) {
      if (from) setPath(ctx, repo, p, from[p]);
      else ctx.writeFile(repo, p, repo.objects[repo.index[p]].content);
      count++;
    }
  }
  ctx.err(`Updated ${count} path${count === 1 ? '' : 's'} from ${source ? short(resolveRev(repo, source)) : 'the index'}`);
  return 0;
}

export { putBlob };
