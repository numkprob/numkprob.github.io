// ============================================================
// 車庫に一時退避：git stash（8章、段階5）
//
// まだ駅にしていない変更（ステージと作業フォルダ）を車庫にしまい、作業フォルダを HEAD の形に戻す。
// あとで pop（取り出して車庫から消す）か apply（取り出すだけ）で戻す。
// 本物の Git は退避を特別な駅（refs/stash）にするが、模型では repo.stash の一覧に持つ（新しい順）。
//   { message, base: 退避したときの HEAD, index: { path: blob }, files: { path: blob }（作業フォルダ）,
//     untracked: { path: blob }（-u のとき）, hash: 退避の駅番号の代わり }
// ============================================================

import { c } from '../ansi.js';
import { putBlob, hashObject, utf8 } from '../objects.js';
import {
  GitError, headCommit, currentBranch, commitFiles, short, subject, worktreeHashes, makeIgnore,
} from '../repo.js';
import { merge3 } from '../textdiff.js';
import {
  parseArgs, setPath, changedPaths, formatStat, formatDiff, blobReader, statusLines,
} from './common.js';
import { computeStatus } from '../repo.js';
import { resetFiles } from './replay.js';

/** stash@{n} を読む（なければ 0） */
function pickEntry(repo, spec) {
  if (!repo.stash?.length) throw new GitError('error: No stash entries found.', 1);
  if (!spec) return 0;
  const m = spec.match(/^(?:stash@\{(\d+)\}|(\d+))$/);
  const n = m ? Number(m[1] ?? m[2]) : NaN;
  if (!(n >= 0 && n < repo.stash.length)) throw new GitError(`error: ${spec} is not a valid reference`, 1);
  return n;
}

export async function stash(ctx, args) {
  const repo = ctx.needRepo();
  repo.stash ??= [];
  let [sub, ...rest] = args;
  if (!sub || sub.startsWith('-')) { rest = args; sub = 'push'; }
  switch (sub) {
    case 'push': case 'save': return push(ctx, repo, rest, sub === 'save');
    case 'list': {
      repo.stash.forEach((e, k) => ctx.out(`${c.yellow(`stash@{${k}}`)}: ${e.message}`));
      return 0;
    }
    case 'show': {
      const { opts, rest: r } = parseArgs(rest, { p: 'flag', patch: 'flag', stat: 'flag' });
      const e = repo.stash[pickEntry(repo, r[0])];
      const changes = changedPaths(commitFiles(repo, e.base), e.files);
      const lines = opts.p || opts.patch ? formatDiff(changes, blobReader(repo)) : formatStat(changes, blobReader(repo));
      lines.forEach((l) => ctx.out(l));
      return 0;
    }
    case 'drop': {
      const n = pickEntry(repo, rest[0]);
      const [e] = repo.stash.splice(n, 1);
      ctx.out(`Dropped refs/stash@{${n}} (${e.hash})`);
      return 0;
    }
    case 'clear':
      repo.stash = [];
      return 0;
    case 'pop': case 'apply': {
      const { opts, rest: r } = parseArgs(rest, { index: 'flag', q: 'flag' });
      const n = pickEntry(repo, r[0]);
      const e = repo.stash[n];
      const conflicted = await apply(ctx, repo, e);
      if (!opts.q) {
        const st = await computeStatus(repo, ctx.files(repo));
        statusLines(repo, st, ctx.cwdRel).forEach((l) => ctx.out(l));
      }
      if (conflicted) {
        ctx.out('The stash entry is kept in case you need it again.');
        return 1;
      }
      if (sub === 'pop') {
        repo.stash.splice(n, 1);
        ctx.out(`Dropped refs/stash@{${n}} (${e.hash})`);
      }
      return 0;
    }
    case 'branch':
      throw new GitError('（模型）git stash branch は扱いません。git switch -c 札 のあとで git stash pop してください。', 1);
    default:
      throw new GitError([`error: unknown subcommand: \`${sub}'`, 'usage: git stash list | show | drop | pop | apply | push | clear'], 129);
  }
}

async function push(ctx, repo, args, legacy) {
  const { opts, rest } = parseArgs(args, {
    m: 'value', message: 'value', u: 'flag', 'include-untracked': 'flag', q: 'flag', k: 'flag', 'keep-index': 'flag',
  });
  const head = headCommit(repo);
  if (!head) throw new GitError(['You do not have the initial commit yet'], 1);
  if (Object.keys(repo.conflicts).length) {
    throw new GitError([...Object.keys(repo.conflicts).map((p) => `${p}: needs merge`), 'error: could not save index tree'], 1);
  }
  const files = ctx.files(repo);
  const wt = await worktreeHashes(files);
  const headFiles = commitFiles(repo, head);
  const withUntracked = opts.u || opts['include-untracked'];
  const ignore = makeIgnore(files['.gitignore']);

  // 作業フォルダの追跡しているファイル（とステージにあるもの）を退避する
  const saved = {};
  for (const p of Object.keys(repo.index)) {
    if (p in files) saved[p] = await putBlob(repo, files[p]);
  }
  const untracked = {};
  if (withUntracked) {
    for (const p of Object.keys(files)) {
      if (!(p in repo.index) && !ignore(p)) untracked[p] = await putBlob(repo, files[p]);
    }
  }
  const indexChanged = [...new Set([...Object.keys(headFiles), ...Object.keys(repo.index)])].some((p) => headFiles[p] !== repo.index[p]);
  const wtChanged = Object.keys(repo.index).some((p) => wt[p] !== repo.index[p]);
  if (!indexChanged && !wtChanged && !Object.keys(untracked).length) {
    ctx.out('No local changes to save');
    return 0;
  }
  const branch = currentBranch(repo) ?? '(no branch)';
  const msg = opts.m ?? opts.message ?? (legacy && rest.length ? rest.join(' ') : null);
  const message = msg ? `On ${branch}: ${msg}` : `WIP on ${branch}: ${short(head)} ${subject(repo.objects[head].message)}`;
  const time = ctx.sig().time;
  const hash = await hashObject('commit', utf8(`stash ${message} ${time} ${repo.stash.length} ${head}`));
  repo.stash.unshift({ message, base: head, index: { ...repo.index }, files: saved, untracked, hash, time });

  // 作業フォルダを HEAD の形に戻す（-u なら新しいファイルも片付ける）
  resetFiles(ctx, repo, head);
  for (const p of Object.keys(untracked)) ctx.removeFile(repo, p);
  if (!opts.q) ctx.out(`Saved working directory and index state ${message}`);
  return 0;
}

/**
 * 退避した変更を今の作業フォルダに戻す。
 * 退避したときと HEAD が違えば、ファイルごとに3方向で合わせる（衝突したら印を書く）。
 * @returns {Promise<boolean>} 衝突したか
 */
async function apply(ctx, repo, e) {
  const head = headCommit(repo);
  const B = commitFiles(repo, e.base);
  const O = commitFiles(repo, head);
  const files = ctx.files(repo);
  const wt = await worktreeHashes(files);
  const text = (h) => (h ? repo.objects[h].content : '');

  // 退避した中身（作業フォルダの形）。退避のときステージにあり作業フォルダで消していたものは消す
  const T = { ...e.files };
  const paths = [...new Set([...Object.keys(B), ...Object.keys(T)])].filter((p) => B[p] !== T[p] || e.index[p] !== B[p]).sort();

  // 戻すと、まだ駅にしていない変更を上書きするファイルがあれば止める（本物と同じ）
  const dirty = paths.filter((p) => (p in O ? wt[p] !== O[p] || repo.index[p] !== O[p] : wt[p] !== undefined && wt[p] !== T[p]));
  const untrackedClash = Object.keys(e.untracked ?? {}).filter((p) => wt[p] !== undefined && wt[p] !== e.untracked[p]);
  if (dirty.length || untrackedClash.length) {
    throw new GitError([
      'error: Your local changes to the following files would be overwritten by merge:',
      ...[...dirty, ...untrackedClash].map((p) => `\t${p}`),
      'Please commit your changes or stash them before you merge.',
      'Aborting',
    ], 1);
  }

  let conflicted = false;
  for (const p of paths) {
    const b = B[p]; const o = O[p]; const t = T[p] ?? null;
    if (o === t) continue;
    if (b === o || !b) {
      // HEAD はこのファイルを変えていない：退避した中身をそのまま戻す
      if (t) {
        ctx.writeFile(repo, p, text(t));
        if (!(p in B) && e.index[p]) repo.index[p] = await putBlob(repo, text(e.index[p]));
      } else ctx.removeFile(repo, p);
      continue;
    }
    if (o && t) {
      ctx.out(`Auto-merging ${p}`);
      const m = merge3(text(b), text(o), text(t), { ours: 'Updated upstream', theirs: 'Stashed changes' });
      if (!m.conflicts) { ctx.writeFile(repo, p, m.text); continue; }
      ctx.out(`CONFLICT (content): Merge conflict in ${p}`);
      delete repo.index[p];
      repo.conflicts[p] = { base: b, ours: o, theirs: t };
      ctx.writeFile(repo, p, m.text);
      conflicted = true;
    } else {
      // 片方で消した
      ctx.out(`CONFLICT (modify/delete): ${p}`);
      repo.conflicts[p] = { base: b, ours: o ?? null, theirs: t };
      if (!o) delete repo.index[p];
      ctx.writeFile(repo, p, text(o ?? t));
      conflicted = true;
    }
  }
  for (const [p, h] of Object.entries(e.untracked ?? {})) ctx.writeFile(repo, p, text(h));
  return conflicted;
}

export { setPath };
