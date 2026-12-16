// ============================================================
// 台帳を開ける：cat-file・rev-parse・ls-tree・update-ref・show-ref・symbolic-ref（9章、段階5）
//
// ふだんのコマンド（磁器 porcelain）の下にある、台帳を直接読み書きする道具（配管 plumbing）。
// 駅（commit）→ 区画の一覧（tree）→ ファイルの中身（blob）の順に、ハッシュでたどれることを見せる。
// ============================================================

import { commitText, treeBody, utf8, MODE_TREE } from '../objects.js';
import {
  GitError, resolveRev, headCommit, headRef, currentBranch, moveHead, logHead, short, peel, validBranchName,
} from '../repo.js';
import { tagText } from './tag.js';
import { parseArgs } from './common.js';

/** 中身を文字にする（cat-file -p の形） */
export function objectLines(repo, hash) {
  const o = repo.objects[hash];
  if (o.type === 'commit') return commitText(o).replace(/\n$/, '').split('\n');
  if (o.type === 'tag') return tagText(o).replace(/\n$/, '').split('\n');
  if (o.type === 'tree') {
    return o.entries.map((e) => `${e.mode.padStart(6, '0')} ${e.mode === MODE_TREE ? 'tree' : 'blob'} ${e.hash}\t${e.name}`);
  }
  if (o.content === '') return [];
  return (o.content.endsWith('\n') ? o.content.slice(0, -1) : o.content).split('\n');
}

/** 中身の大きさ（バイト。ハッシュを計算するときの「長さ」と同じ） */
export function objectSize(repo, hash) {
  const o = repo.objects[hash];
  if (o.type === 'commit') return utf8(commitText(o)).length;
  if (o.type === 'tag') return utf8(tagText(o)).length;
  if (o.type === 'tree') return treeBody(o.entries).length;
  return utf8(o.content).length;
}

/** tree の中のパスをたどる（なければ null） */
function lookupPath(repo, treeHash, path) {
  let cur = treeHash;
  for (const part of path.split('/').filter(Boolean)) {
    const t = repo.objects[cur];
    if (t?.type !== 'tree') return null;
    const e = t.entries.find((x) => x.name === part);
    if (!e) return null;
    cur = e.hash;
  }
  return cur;
}

/**
 * どんなオブジェクトでも指せる指定を読む：
 *   ハッシュ（4文字以上）・札・タグ（タグは tag オブジェクトそのもの）・HEAD~1、
 *   X^{tree}・X^{commit}・X^{}、X:パス（駅の中のファイルやフォルダ）、:パス（ステージのファイル）
 */
export function resolveObject(repo, spec) {
  if (!spec) return null;
  const colon = spec.indexOf(':');
  if (colon >= 0) {
    const left = spec.slice(0, colon);
    const path = spec.slice(colon + 1);
    if (left === '') return repo.index[path] ?? null;
    const base = resolveObject(repo, left);
    if (!base) return null;
    const tree = repo.objects[base]?.type === 'tree' ? base : repo.objects[peel(repo, base)]?.tree;
    if (!tree) return null;
    return path === '' ? tree : lookupPath(repo, tree, path);
  }
  const peelTo = spec.match(/^(.*)\^\{(\w*)\}$/);
  if (peelTo) {
    const base = resolveObject(repo, peelTo[1]);
    if (!base) return null;
    const want = peelTo[2];
    if (want === 'tag') return repo.objects[base]?.type === 'tag' ? base : null;
    const commit = peel(repo, base);
    if (want === 'tree') return repo.objects[commit]?.type === 'commit' ? repo.objects[commit].tree : repo.objects[commit]?.type === 'tree' ? commit : null;
    return repo.objects[commit]?.type === 'commit' || want === '' ? commit : null;
  }
  if (repo.refs[`refs/tags/${spec}`] && !repo.refs[`refs/heads/${spec}`]) return repo.refs[`refs/tags/${spec}`];
  if (spec.startsWith('refs/') && repo.refs[spec]) return repo.refs[spec];
  if (/^[0-9a-f]{4,40}$/.test(spec)) {
    const hits = Object.keys(repo.objects).filter((h) => h.startsWith(spec));
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) {
      // 駅が1つだけなら駅（本物も、あいまいなときは駅を選ぶことがある）
      const commits = hits.filter((h) => repo.objects[h].type === 'commit');
      if (commits.length === 1) return commits[0];
      return null;
    }
  }
  return resolveRev(repo, spec);
}

// ------------------------------------------------------------
// git cat-file（-t 種類・-s 大きさ・-p 中身・-e あるか）
// ------------------------------------------------------------
export async function catFile(ctx, args) {
  const repo = ctx.needRepo();
  const { opts, rest } = parseArgs(args, { t: 'flag', s: 'flag', p: 'flag', e: 'flag' });
  let [spec] = rest;
  let want = null;
  if (rest.length === 2 && ['blob', 'tree', 'commit', 'tag'].includes(rest[0])) [want, spec] = rest;
  if (!spec || (!opts.t && !opts.s && !opts.p && !opts.e && !want)) {
    throw new GitError(['usage: git cat-file (-t | -s | -p | -e) <object>', '   or: git cat-file <type> <object>', '', '（模型）よく使うのは -t（種類）と -p（中身を読みやすく）。例：git cat-file -p HEAD'], 129);
  }
  const hash = resolveObject(repo, spec);
  if (!hash || !repo.objects[hash]) {
    if (opts.e) return 1;
    throw new GitError(`fatal: Not a valid object name ${spec}`, 128);
  }
  const o = repo.objects[hash];
  if (opts.e) return 0;
  if (opts.t) { ctx.out(o.type); return 0; }
  if (opts.s) { ctx.out(String(objectSize(repo, hash))); return 0; }
  if (want && want !== o.type) throw new GitError(`fatal: git cat-file ${spec}: bad file`, 128);
  objectLines(repo, hash).forEach((l) => ctx.out(l));
  return 0;
}

// ------------------------------------------------------------
// git rev-parse：名前から駅番号（ハッシュ）を出す
// ------------------------------------------------------------
export async function revParse(ctx, args) {
  const { opts, rest } = parseArgs(args, {
    short: 'flag', 'abbrev-ref': 'flag', 'show-toplevel': 'flag', 'git-dir': 'flag', 'is-inside-work-tree': 'flag', verify: 'flag', q: 'flag',
  });
  if (opts['is-inside-work-tree']) {
    if (!ctx.repo) throw new GitError('fatal: not a git repository (or any of the parent directories): .git', 128);
    ctx.out('true');
    return 0;
  }
  const repo = ctx.needRepo();
  if (opts['show-toplevel']) { ctx.out(repo.root); return 0; }
  if (opts['git-dir']) { ctx.out(repo.linkedTo ? `${repo.linkedTo}/.git/worktrees/${repo.root.split('/').pop()}` : ctx.cwd === repo.root ? '.git' : `${repo.root}/.git`); return 0; }
  for (const spec of rest) {
    if (opts['abbrev-ref']) {
      if (spec === 'HEAD') { ctx.out(currentBranch(repo) ?? 'HEAD'); continue; }
      if (/^(@|HEAD)?@\{(u|upstream)\}$/.test(spec)) {
        const b = currentBranch(repo);
        const r = b && repo.config[`branch.${b}.remote`];
        const m = b && repo.config[`branch.${b}.merge`];
        if (!r || !m) throw new GitError(`fatal: no upstream configured for branch '${b}'`, 128);
        ctx.out(`${r}/${m.replace(/^refs\/heads\//, '')}`);
        continue;
      }
      ctx.out(spec);
      continue;
    }
    const hash = resolveObject(repo, spec);
    if (!hash) {
      if (opts.q) return 1;
      throw new GitError([
        `fatal: ambiguous argument '${spec}': unknown revision or path not in the working tree.`,
        "Use '--' to separate paths from revisions, like this:",
        "'git <command> [<revision>...] -- [<file>...]'",
      ], 128);
    }
    ctx.out(opts.short ? short(hash) : hash);
  }
  return 0;
}

// ------------------------------------------------------------
// git ls-tree：区画の一覧（tree）の中身
// ------------------------------------------------------------
export async function lsTree(ctx, args) {
  const repo = ctx.needRepo();
  const { opts, rest } = parseArgs(args, { r: 'flag', 'name-only': 'flag', t: 'flag' });
  const [spec, path] = rest;
  if (!spec) throw new GitError('usage: git ls-tree [<options>] <tree-ish> [<path>...]', 129);
  const base = resolveObject(repo, spec);
  const tree = base && (repo.objects[base]?.type === 'tree' ? base : repo.objects[peel(repo, base)]?.tree);
  if (!tree) throw new GitError('fatal: not a tree object', 128);
  const walk = (t, prefix) => {
    for (const e of repo.objects[t].entries) {
      const full = prefix + e.name;
      const isTree = e.mode === MODE_TREE;
      if (path && !(full === path || full.startsWith(`${path}/`) || path.startsWith(`${full}/`))) continue;
      if (isTree && opts.r) {
        if (opts.t) ctx.out(opts['name-only'] ? full : `040000 tree ${e.hash}\t${full}`);
        walk(e.hash, `${full}/`);
        continue;
      }
      ctx.out(opts['name-only'] ? full : `${e.mode.padStart(6, '0')} ${isTree ? 'tree' : 'blob'} ${e.hash}\t${full}`);
    }
  };
  walk(tree, '');
  return 0;
}

// ------------------------------------------------------------
// git update-ref：札のファイルに駅番号を直接書く（札は「駅番号を1つ書いたファイル」にすぎない）
// ------------------------------------------------------------
export async function updateRef(ctx, args) {
  const repo = ctx.needRepo();
  const { opts, rest } = parseArgs(args, { d: 'flag', m: 'value' });
  const [ref, value] = rest;
  if (!ref || (!opts.d && !value)) throw new GitError('usage: git update-ref [<options>] <refname> <new-val>\n   or: git update-ref [<options>] -d <refname>', 129);
  if (ref !== 'HEAD' && !ref.startsWith('refs/')) {
    throw new GitError(`（模型）札は refs/ から書きます。例：git update-ref refs/heads/${ref} ${value ?? 'HEAD'}`, 128);
  }
  if (ref.startsWith('refs/heads/') && !validBranchName(ref.slice(11))) throw new GitError(`fatal: update_ref failed for ref '${ref}': refusing to update ref with bad name '${ref}'`, 128);
  if (opts.d) {
    if (!repo.refs[ref]) throw new GitError(`error: cannot lock ref '${ref}': unable to resolve reference '${ref}'`, 1);
    delete repo.refs[ref];
    return 0;
  }
  const hash = resolveObject(repo, value);
  if (!hash || !repo.objects[hash]) throw new GitError(`fatal: ${value}: not a valid SHA1`, 128);
  if (ref.startsWith('refs/heads/') && repo.objects[hash].type !== 'commit') {
    throw new GitError(`fatal: update_ref failed for ref '${ref}': cannot update ref '${ref}': trying to write non-commit object ${hash} to branch '${ref}'`, 128);
  }
  if (ref === 'HEAD' || ref === headRef(repo)) moveHead(repo, hash, opts.m ?? 'update-ref', ctx.sig().time);
  else repo.refs[ref] = hash;
  return 0;
}

/** git show-ref：札とタグの一覧（ハッシュ 名前） */
export async function showRef(ctx, args) {
  const repo = ctx.needRepo();
  const { opts } = parseArgs(args, { heads: 'flag', tags: 'flag', branches: 'flag' });
  const refs = Object.keys(repo.refs).sort().filter((r) => {
    if (opts.heads || opts.branches) return r.startsWith('refs/heads/');
    if (opts.tags) return r.startsWith('refs/tags/');
    return true;
  });
  if (!refs.length) return 1;
  refs.forEach((r) => ctx.out(`${repo.refs[r]} ${r}`));
  return 0;
}

/** git symbolic-ref HEAD [refs/heads/札]：HEAD がどの札を指すか（.git/HEAD の中身） */
export async function symbolicRef(ctx, args) {
  const repo = ctx.needRepo();
  const { opts, rest } = parseArgs(args, { short: 'flag', q: 'flag' });
  const [name, target] = rest;
  if (name !== 'HEAD') throw new GitError('（模型）git symbolic-ref は HEAD だけを扱います。例：git symbolic-ref HEAD', 128);
  if (!target) {
    const ref = headRef(repo);
    if (!ref) {
      if (opts.q) return 1;
      throw new GitError('fatal: ref HEAD is not a symbolic ref', 128);
    }
    ctx.out(opts.short ? ref.replace(/^refs\/heads\//, '') : ref);
    return 0;
  }
  if (!target.startsWith('refs/')) throw new GitError(`fatal: Refusing to point HEAD outside of refs/`, 128);
  const from = headCommit(repo);
  repo.head = `ref: ${target}`;
  if (from) logHead(repo, from, headCommit(repo) ?? from, `symbolic-ref: ${target}`, ctx.sig().time);
  return 0;
}
