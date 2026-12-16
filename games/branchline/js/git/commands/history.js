// ============================================================
// 歴史を見る：log・reflog・show・diff
// ============================================================

import { c } from '../ansi.js';
import {
  GitError, headCommit, currentBranch, resolveRev, branchNames, commitFiles, short, remoteRefs, tagList,
} from '../repo.js';
import { topoOrder, drawGraph } from '../graph.js';
import {
  parseArgs, decoration, formatGitDate, changedPaths, formatDiff, formatStat, blobReader, hashFiles,
} from './common.js';

function unknownRevision(spec) {
  return new GitError([
    `fatal: ambiguous argument '${spec}': unknown revision or path not in the working tree.`,
    "Use '--' to separate paths from revisions, like this:",
    "'git <command> [<revision>...] -- [<file>...]'",
  ], 128);
}

function noCommitsYet(repo) {
  const b = currentBranch(repo);
  return new GitError(`fatal: your current branch '${b ?? 'HEAD'}' does not have any commits yet`, 128);
}

/** 1つのコミットの説明（log の長い形） */
function commitBlock(repo, hash) {
  const cm = repo.objects[hash];
  const lines = [`${c.yellow(`commit ${hash}`)}${decoration(repo, hash)}`];
  if (cm.parents.length > 1) lines.push(`Merge: ${cm.parents.map(short).join(' ')}`);
  lines.push(`Author: ${cm.author.name} <${cm.author.email}>`);
  lines.push(`Date:   ${formatGitDate(cm.author)}`);
  lines.push('');
  for (const l of cm.message.replace(/\n$/, '').split('\n')) lines.push(l ? `    ${l}` : '');
  return lines;
}

// ------------------------------------------------------------
// git log
// ------------------------------------------------------------
export async function log(ctx, args) {
  const repo = ctx.needRepo();
  // -3 のような数の指定を -n 3 に直す
  const fixed = args.flatMap((a) => (/^-\d+$/.test(a) ? ['-n', a.slice(1)] : [a]));
  const { opts, rest } = parseArgs(fixed, {
    oneline: 'flag', graph: 'flag', all: 'flag', n: 'value', 'max-count': 'value', decorate: 'flag', reverse: 'flag',
  });
  const tips = [];
  if (opts.all) {
    for (const b of branchNames(repo)) tips.push(repo.refs[`refs/heads/${b}`]);
    for (const r of remoteRefs(repo)) tips.push(r.hash);
    for (const t of tagList(repo)) tips.push(t.hash);
    if (headCommit(repo)) tips.push(headCommit(repo));
  }
  for (const spec of rest) {
    const h = resolveRev(repo, spec);
    if (!h) throw unknownRevision(spec);
    tips.push(h);
  }
  if (!rest.length && !opts.all) {
    if (!headCommit(repo)) throw noCommitsYet(repo);
    tips.push(headCommit(repo));
  }
  if (!tips.length) throw noCommitsYet(repo);

  let order = topoOrder(repo, tips);
  const limit = opts.n ?? opts['max-count'];
  const graph = opts.graph ? drawGraph(repo, order) : null;
  if (limit !== undefined) order = order.slice(0, Number(limit));
  if (opts.reverse && !graph) order.reverse();

  order.forEach((hash, k) => {
    const g = graph?.[k];
    const text = opts.oneline
      ? [`${c.yellow(short(hash))}${decoration(repo, hash)} ${repo.objects[hash].message.split('\n')[0]}`]
      : commitBlock(repo, hash);
    if (!opts.oneline && k < order.length - 1) text.push('');
    if (!g) { text.forEach((l) => ctx.out(l)); return; }
    // 線の行：最初の行は * の行。それ以外は「線だけの行」を先に使い、尽きたら続きの線
    const pending = [...g.after];
    text.forEach((l, idx) => {
      if (idx === 0) { ctx.out(`${colorGraph(g.prefix)}${l}`); return; }
      const pre = pending.length ? pending.shift() : g.cont;
      ctx.out(`${colorGraph(pre)}${l}`.trimEnd());
    });
    for (const pre of pending) ctx.out(colorGraph(pre).trimEnd());
  });
  return 0;
}

/** 線の文字に色を付ける（* はそのまま、線は列ごとの色の代わりに水色） */
function colorGraph(prefix) {
  return prefix.replace(/[|/\\_]+/g, (m) => c.cyan(m));
}

// ------------------------------------------------------------
// git reflog（運行記録）
// ------------------------------------------------------------
export async function reflog(ctx, args) {
  const repo = ctx.needRepo();
  const fixed = args.filter((a) => a !== 'show' && a !== 'HEAD').flatMap((a) => (/^-\d+$/.test(a) ? ['-n', a.slice(1)] : [a]));
  const { opts } = parseArgs(fixed, { n: 'value', 'max-count': 'value' });
  if (!repo.reflog.length) throw noCommitsYet(repo);
  const entries = [...repo.reflog].reverse();
  const limit = Number(opts.n ?? opts['max-count'] ?? entries.length);
  entries.slice(0, limit).forEach((e, k) => {
    ctx.out(`${c.yellow(short(e.to))}${decoration(repo, e.to)} HEAD@{${k}}: ${e.msg}`);
  });
  return 0;
}

// ------------------------------------------------------------
// git show
// ------------------------------------------------------------
export async function show(ctx, args) {
  const repo = ctx.needRepo();
  const { opts, rest } = parseArgs(args, { stat: 'flag', oneline: 'flag' });
  const spec = rest[0] ?? 'HEAD';
  if (!headCommit(repo) && spec === 'HEAD') throw noCommitsYet(repo);
  const hash = resolveRev(repo, spec);
  if (!hash) throw unknownRevision(spec);
  const cm = repo.objects[hash];
  // 注釈付きタグ：先にタグの説明を出す
  const tagObj = repo.refs[`refs/tags/${spec}`];
  if (tagObj && repo.objects[tagObj]?.type === 'tag' && !opts.oneline) {
    const t = repo.objects[tagObj];
    ctx.out(`${c.yellow('tag')} ${t.tag}`);
    ctx.out(`Tagger: ${t.tagger.name} <${t.tagger.email}>`);
    ctx.out(`Date:   ${formatGitDate(t.tagger)}`);
    ctx.out('');
    for (const l of t.message.replace(/\n$/, '').split('\n')) ctx.out(l);
    ctx.out('');
  }
  if (opts.oneline) ctx.out(`${c.yellow(short(hash))}${decoration(repo, hash)} ${cm.message.split('\n')[0]}`);
  else commitBlock(repo, hash).forEach((l) => ctx.out(l));
  if (cm.parents.length > 1) return 0; // 合流駅の差分（combined diff）は模型では出さない
  const changes = changedPaths(commitFiles(repo, cm.parents[0] ?? null), commitFiles(repo, hash));
  if (!changes.length) return 0;
  ctx.out('');
  const lines = opts.stat ? formatStat(changes, blobReader(repo)) : formatDiff(changes, blobReader(repo));
  lines.forEach((l) => ctx.out(l));
  return 0;
}

// ------------------------------------------------------------
// git diff
//   git diff               … ステージ → 作業フォルダ（まだ add していない変更）
//   git diff --staged      … HEAD → ステージ（次のコミットに入る変更）
//   git diff <commit>      … そのコミット → 作業フォルダ
//   git diff <a> <b>       … コミットどうし（a..b も同じ）
// ------------------------------------------------------------
export async function diff(ctx, args) {
  const repo = ctx.needRepo();
  const { opts, rest, paths } = parseArgs(args, { staged: 'flag', cached: 'flag', stat: 'flag', 'name-only': 'flag' });
  const revs = [];
  const filters = [...paths];
  for (const a of rest) {
    if (a.includes('..')) revs.push(...a.split('..').map((x) => x || 'HEAD'));
    else if (resolveRev(repo, a)) revs.push(a);
    else if (ctx.pathExists(a)) filters.push(a);
    else throw unknownRevision(a);
  }
  const tree = (spec) => {
    const h = resolveRev(repo, spec);
    if (!h) throw unknownRevision(spec);
    return commitFiles(repo, h);
  };

  const files = ctx.files(repo);
  const temp = new Map();
  const reader = (h) => repo.objects[h]?.content ?? temp.get(h) ?? '';
  let from;
  let to;
  const staged = opts.staged || opts.cached;
  if (revs.length >= 2) { from = tree(revs[0]); to = tree(revs[1]); }
  else if (revs.length === 1) {
    from = tree(revs[0]);
    to = staged ? { ...repo.index } : await hashFiles(trackedFiles(repo, files, from), temp);
  } else if (staged) {
    from = commitFiles(repo, headCommit(repo));
    to = { ...repo.index };
  } else {
    from = { ...repo.index };
    to = await hashFiles(trackedFiles(repo, files, {}), temp);
  }

  const conflicted = Object.keys(repo.conflicts).sort();
  if (!revs.length) {
    for (const p of conflicted) { delete from[p]; delete to[p]; }
  }
  let changes = changedPaths(from, to);
  if (filters.length) {
    const rels = filters.map((f) => ctx.repoPath(f));
    const keep = (p) => rels.some((r) => r === '' || p === r || p.startsWith(`${r}/`));
    changes = changes.filter((ch) => keep(ch.path));
  }
  if (!revs.length) for (const p of conflicted) ctx.out(`* Unmerged path ${p}`);
  if (opts['name-only']) { changes.forEach((ch) => ctx.out(ch.path)); return 0; }
  if (!changes.length) return 0;
  const lines = opts.stat ? formatStat(changes, reader) : formatDiff(changes, reader);
  lines.forEach((l) => ctx.out(l));
  return 0;
}

/** 作業フォルダのうち、追跡しているもの（インデックスか比べる相手にあるもの）だけ */
function trackedFiles(repo, files, base) {
  const out = {};
  for (const [p, content] of Object.entries(files)) if (p in repo.index || p in base) out[p] = content;
  return out;
}
