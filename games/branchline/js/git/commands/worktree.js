// ============================================================
// 一つの台帳から、作業フォルダをもう一つ開く：git worktree（8章、段階5）
//
// 同じ台帳（駅・札・設定）を共有したまま、別のフォルダで別の札に乗れる。
// 長い計算が今のフォルダのコードを読んでいる間に、別の札で急ぎの直しをする、などに使う。
// 模型では、追加の作業フォルダも sb.repos に1つのリポジトリとして入れ、
// 共有する部分（objects・order・refs・config・remoteHead・stash・nextOrder）は親の台帳を指す（読み書きとも）。
// 共有する部分は数え上げない（enumerable: false）ので、セーブには親の台帳の分だけが入る。
// ============================================================

import { resolvePath, displayPath, basename, relativeTo } from '../fs.js';
import {
  GitError, headCommit, currentBranch, resolveRev, branchHash, commitFiles, short, subject, logHead,
  validBranchName, worktreeHashes, createRepo,
} from '../repo.js';
import { parseArgs } from './common.js';

const SHARED = ['objects', 'order', 'refs', 'config', 'remoteHead', 'stash', 'nextOrder'];

/** 追加の作業フォルダを、親の台帳につなぐ（読み込みのたびに呼ぶ） */
export function linkWorktree(wt, main) {
  for (const key of SHARED) {
    Object.defineProperty(wt, key, {
      get: () => main[key],
      set: (v) => { main[key] = v; },
      enumerable: false,
      configurable: true,
    });
  }
  return wt;
}

/** sb.repos の中の追加の作業フォルダを、全部つなぎ直す（親がなくなったものは外す） */
export function relinkAll(sb) {
  for (const [root, r] of Object.entries(sb.repos)) {
    if (!r.linkedTo) continue;
    const main = sb.repos[r.linkedTo];
    if (main && !main.linkedTo) linkWorktree(r, main);
    else delete sb.repos[root];
  }
}

/** 同じ台帳を使う作業フォルダ（親を先に） */
export function family(sb, repo) {
  const top = repo.linkedTo ?? repo.root;
  return Object.values(sb.repos).filter((r) => (r.linkedTo ?? r.root) === top)
    .sort((a, b) => (a.linkedTo ? 1 : 0) - (b.linkedTo ? 1 : 0) || (a.root < b.root ? -1 : 1));
}

/** 札が、ほかの作業フォルダで使われていれば、そのフォルダ */
export function usedByWorktree(sb, repo, name) {
  if (!sb) return null;
  const other = family(sb, repo).find((r) => r.root !== repo.root && r.head === `ref: refs/heads/${name}`);
  return other ? other.root : null;
}

export async function worktree(ctx, args) {
  const repo = ctx.needRepo();
  const sb = ctx.sb;
  const [sub, ...rest] = args;
  const main = repo.linkedTo ? sb.repos[repo.linkedTo] : repo;

  switch (sub) {
    case 'add': {
      const { opts, rest: r } = parseArgs(rest, { b: 'value', B: 'value', detach: 'flag', d: 'flag', f: 'flag', force: 'flag' });
      const [pathArg, startArg] = r;
      if (!pathArg) throw new GitError('usage: git worktree add [-b <new-branch>] <path> [<commit-ish>]', 129);
      const abs = resolvePath(ctx.cwd, pathArg);
      if (sb.fs.isFile(abs) || (sb.fs.isDir(abs) && sb.fs.list(abs).length)) throw new GitError(`fatal: '${pathArg}' already exists`, 128);
      if (sb.repos[abs]) throw new GitError(`fatal: '${pathArg}' is a missing but already registered worktree`, 128);
      if (relativeTo(main.root, abs) !== null) {
        throw new GitError('（模型）追加の作業フォルダは、今のリポジトリの外に作ってください。例：git worktree add ../practice-hotfix', 1);
      }
      let branchName = opts.b ?? opts.B ?? null;
      let start;
      let detached = opts.detach || opts.d;
      let label;
      if (branchName) {
        if (!validBranchName(branchName)) throw new GitError(`fatal: '${branchName}' is not a valid branch name`, 128);
        if (branchHash(repo, branchName) && !opts.B) throw new GitError(`fatal: a branch named '${branchName}' already exists`, 128);
        start = resolveRev(repo, startArg ?? 'HEAD');
        if (!start) throw new GitError(`fatal: invalid reference: ${startArg}`, 128);
        label = `new branch '${branchName}'`;
      } else if (startArg && branchHash(repo, startArg) && !detached) {
        branchName = startArg;
        start = branchHash(repo, startArg);
        label = `checking out '${startArg}'`;
      } else if (startArg) {
        start = resolveRev(repo, startArg);
        if (!start) throw new GitError(`fatal: invalid reference: ${startArg}`, 128);
        detached = true;
        label = `detached HEAD ${short(start)}`;
      } else {
        // 名前だけ：フォルダの名前の札を新しく作る（本物と同じ）
        branchName = basename(abs);
        if (branchHash(repo, branchName)) {
          start = branchHash(repo, branchName);
          label = `checking out '${branchName}'`;
        } else {
          start = headCommit(repo);
          label = `new branch '${branchName}'`;
        }
      }
      if (!start) throw new GitError('fatal: invalid reference: HEAD', 128);
      if (branchName && !detached) {
        const other = usedByWorktree(sb, repo, branchName);
        if (other && !(opts.f || opts.force)) throw new GitError(`fatal: '${branchName}' is already used by worktree at '${other}'`, 128);
        if (!branchHash(repo, branchName) || opts.B) repo.refs[`refs/heads/${branchName}`] = start;
      }
      ctx.out(`Preparing worktree (${label})`);
      sb.fs.mkdirp(abs);
      const base = createRepo(abs);
      const wt = {
        root: abs, linkedTo: main.root,
        head: detached ? start : `ref: refs/heads/${branchName}`,
        index: {}, conflicts: {}, mergeHead: null, mergeMsg: null, mergeLabel: null, origHead: null,
        reflog: [], sequencer: null, bisect: null,
      };
      for (const k of Object.keys(base)) if (!(k in wt) && !SHARED.includes(k)) wt[k] = base[k];
      linkWorktree(wt, main);
      const files = commitFiles(main, start);
      for (const [p, h] of Object.entries(files)) {
        wt.index[p] = h;
        sb.fs.writeDeep(`${abs}/${p}`, main.objects[h].content);
      }
      logHead(wt, null, start, 'reset: moving to HEAD', ctx.sig().time);
      sb.repos[abs] = wt;
      ctx.out(`HEAD is now at ${short(start)} ${subject(main.objects[start].message)}`);
      return 0;
    }
    case 'list': {
      const rows = family(sb, repo).map((r) => {
        const h = headCommit(r);
        const where = currentBranch(r) ? `[${currentBranch(r)}]` : '(detached HEAD)';
        return [r.root, h ? short(h) : '0000000', where];
      });
      const w = Math.max(...rows.map((x) => x[0].length));
      rows.forEach(([p, h, b]) => ctx.out(`${p.padEnd(w)}  ${h} ${b}`));
      return 0;
    }
    case 'remove': {
      const { opts, rest: r } = parseArgs(rest, { f: 'flag', force: 'flag' });
      if (!r[0]) throw new GitError('usage: git worktree remove [--force] <worktree>', 129);
      const abs = resolvePath(ctx.cwd, r[0]);
      const wt = sb.repos[abs];
      if (!wt) throw new GitError(`fatal: '${r[0]}' is not a working tree`, 128);
      if (!wt.linkedTo) throw new GitError(`fatal: '${r[0]}' is a main working tree`, 128);
      if (relativeTo(abs, ctx.cwd) !== null) throw new GitError('（模型）今いるフォルダは消せません。cd で親のリポジトリへ移ってから打ってください。', 1);
      if (!(opts.f || opts.force)) {
        const files = {};
        for (const p of sb.fs.walk(abs)) files[relativeTo(abs, p)] = sb.fs.read(p);
        const hashes = await worktreeHashes(files);
        const head = commitFiles(wt, headCommit(wt));
        const dirty = Object.keys(hashes).some((p) => hashes[p] !== wt.index[p])
          || Object.keys(wt.index).some((p) => !(p in hashes) || wt.index[p] !== head[p]);
        if (dirty) throw new GitError(`fatal: '${r[0]}' contains modified or untracked files, use --force to delete it`, 128);
      }
      sb.fs.removeDir(abs);
      delete sb.repos[abs];
      return 0;
    }
    case 'prune':
      return 0;
    default:
      throw new GitError('usage: git worktree add | list | remove | prune', 129);
  }
}

export { displayPath };
