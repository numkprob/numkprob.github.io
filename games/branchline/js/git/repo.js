// ============================================================
// リポジトリ（会社の台帳）：参照（ブランチの札）・HEAD（乗っている列車）・
// インデックス（発車を待つホーム）・運行記録（reflog）と、それを読む道具
//
// リポジトリの中身はすべて JSON にできる形で持つ（セーブに入れるため）。
// ============================================================

import { flattenTree, hashBlob, writeTreeFromIndex, putBlob } from './objects.js';
import { relativeTo } from './fs.js';

/** 新しいリポジトリ（git init） */
export function createRepo(root, defaultBranch = 'main') {
  return {
    root,
    objects: {},              // { ハッシュ: { type: 'blob' | 'tree' | 'commit', … } }
    order: {},                // { コミットのハッシュ: 作った順番 }（図と log の並びに使う）
    nextOrder: 0,
    refs: {},                 // { 'refs/heads/main': コミットのハッシュ }
    head: `ref: refs/heads/${defaultBranch}`, // .git/HEAD と同じ形。札なし運行ならハッシュ
    index: {},                // { 'dir/a.txt': blob のハッシュ }（ステージ）
    conflicts: {},            // 合流で衝突したファイル { path: { base, ours, theirs } }
    mergeHead: null,          // 合流の途中なら、相手のコミット（MERGE_HEAD）
    mergeMsg: null,
    mergeLabel: null,
    origHead: null,           // ORIG_HEAD（reset や merge の前の位置）
    reflog: [],               // HEAD の運行記録 [{ from, to, msg, time }]（古い順）
    config: {},
    remoteHead: {},           // { origin: 'main' }（本社の HEAD が指す札。origin/HEAD）
    stash: [],                // 車庫に一時退避した変更（新しい順。stash.js）
    sequencer: null,          // cherry-pick・rebase の途中（replay.js）
    bisect: null,             // bisect の途中（bisect.js）
  };
}

export class GitError extends Error {
  constructor(lines, code = 128) {
    super(Array.isArray(lines) ? lines.join('\n') : lines);
    this.lines = Array.isArray(lines) ? lines : [lines];
    this.code = code;
  }
}

export const short = (hash) => hash.slice(0, 7);

// ------------------------------------------------------------
// HEAD と参照
// ------------------------------------------------------------

/** HEAD が札に乗っていれば 'refs/heads/main'、札なし運行なら null */
export function headRef(repo) {
  return repo.head.startsWith('ref: ') ? repo.head.slice(5) : null;
}

/** 今のブランチの名前（札なし運行なら null） */
export function currentBranch(repo) {
  const ref = headRef(repo);
  return ref ? ref.replace(/^refs\/heads\//, '') : null;
}

/** HEAD が指すコミット（まだ1つもなければ null） */
export function headCommit(repo) {
  const ref = headRef(repo);
  return ref ? repo.refs[ref] ?? null : repo.head;
}

export function branchNames(repo) {
  return Object.keys(repo.refs).filter((r) => r.startsWith('refs/heads/')).map((r) => r.slice(11)).sort();
}

export function branchHash(repo, name) {
  return repo.refs[`refs/heads/${name}`] ?? null;
}

// ------------------------------------------------------------
// 本社（リモート）の設定と、追跡ブランチ（本社の札の写し。refs/remotes/origin/main）
// 設定は本物と同じく repo.config に置く：remote.origin.url・branch.main.remote・branch.main.merge
// ------------------------------------------------------------

/** 登録してある本社の名前（origin など）。登録した順 */
export function remoteNames(repo) {
  return Object.keys(repo.config).map((k) => k.match(/^remote\.(.+)\.url$/)?.[1]).filter(Boolean);
}

export function remoteUrl(repo, name) {
  return repo.config[`remote.${name}.url`] ?? null;
}

/** 追跡ブランチの一覧 [{ name: 'origin/main', remote: 'origin', branch: 'main', hash }]（名前の順） */
export function remoteRefs(repo) {
  return Object.keys(repo.refs).filter((r) => r.startsWith('refs/remotes/')).sort().map((r) => {
    const name = r.slice(13);
    const i = name.indexOf('/');
    return { name, remote: name.slice(0, i), branch: name.slice(i + 1), hash: repo.refs[r] };
  });
}

/** ブランチの上流（git push・git pull の相手）。{ remote: 'origin', branch: 'main', ref: 'refs/remotes/origin/main', name: 'origin/main' } か null */
export function upstreamOf(repo, branch) {
  if (!branch) return null;
  const remote = repo.config[`branch.${branch}.remote`];
  const merge = repo.config[`branch.${branch}.merge`];
  if (!remote || !merge) return null;
  const b = merge.replace(/^refs\/heads\//, '');
  return { remote, branch: b, ref: `refs/remotes/${remote}/${b}`, name: `${remote}/${b}` };
}

export function setUpstream(repo, branch, remote, remoteBranch) {
  repo.config[`branch.${branch}.remote`] = remote;
  repo.config[`branch.${branch}.merge`] = `refs/heads/${remoteBranch}`;
}

/** a にあって b にない駅の数（進み）と、b にあって a にない駅の数（遅れ） */
export function aheadBehind(repo, a, b) {
  const A = ancestors(repo, a);
  const B = ancestors(repo, b);
  return { ahead: [...A].filter((h) => !B.has(h)).length, behind: [...B].filter((h) => !A.has(h)).length };
}

/**
 * HEAD を動かし、運行記録（reflog）に1行残す。
 * 札に乗っていれば札ごと動く（ブランチが先へ進む）。札なし運行なら HEAD だけが動く。
 */
export function moveHead(repo, to, msg, time) {
  const from = headCommit(repo);
  const ref = headRef(repo);
  if (ref) repo.refs[ref] = to;
  else repo.head = to;
  logHead(repo, from, to, msg, time);
}

export function logHead(repo, from, to, msg, time) {
  repo.reflog.push({ from: from ?? '0'.repeat(40), to, msg, time });
}

/** ブランチ名として使えるか（git check-ref-format のおもな決まり） */
export function validBranchName(name) {
  if (!name || name === 'HEAD' || name === '@') return false;
  if (name.startsWith('-') || name.startsWith('/') || name.endsWith('/') || name.endsWith('.') || name.endsWith('.lock')) return false;
  if (/[\s~^:?*[\\\x00-\x1f\x7f]/.test(name)) return false;
  if (name.includes('..') || name.includes('//') || name.includes('@{')) return false;
  if (name.split('/').some((p) => p.startsWith('.'))) return false;
  return true;
}

// ------------------------------------------------------------
// コミットの指定（HEAD~1・main^2・HEAD@{2}・短いハッシュ など）
// ------------------------------------------------------------

/** 指定を読んでコミットのハッシュにする。読めなければ null */
export function resolveRev(repo, spec) {
  if (!spec) return null;
  const m = spec.match(/^(.*?)((?:[~^]\d*)*)$/);
  const baseSpec = m[1] || 'HEAD';
  let hash = resolveBase(repo, baseSpec);
  if (!hash) return null;
  for (const [, op, num] of m[2].matchAll(/([~^])(\d*)/g)) {
    const n = num === '' ? 1 : Number(num);
    if (op === '~') {
      for (let k = 0; k < n; k++) {
        hash = repo.objects[hash]?.parents[0];
        if (!hash) return null;
      }
    } else if (n > 0) {
      hash = repo.objects[hash]?.parents[n - 1];
      if (!hash) return null;
    }
  }
  return hash;
}

function resolveBase(repo, spec) {
  if (spec === 'HEAD' || spec === '@') return headCommit(repo);
  if (spec === 'ORIG_HEAD') return repo.origHead;
  if (spec === 'MERGE_HEAD') return repo.mergeHead;
  const at = spec.match(/^(HEAD|@)?@\{(\d+)\}$/);
  if (at) {
    const n = Number(at[2]);
    const entry = repo.reflog[repo.reflog.length - 1 - n];
    return entry ? entry.to : null;
  }
  // 札の名前（本物と同じく、タグ → ブランチ の順に探す）。注釈付きタグは駅までたどる
  if (repo.refs[`refs/tags/${spec}`]) return peel(repo, repo.refs[`refs/tags/${spec}`]);
  if (repo.refs[`refs/heads/${spec}`]) return repo.refs[`refs/heads/${spec}`];
  if (spec.startsWith('refs/') && repo.refs[spec]) return peel(repo, repo.refs[spec]);
  if (spec.startsWith('tags/') && repo.refs[`refs/${spec}`]) return peel(repo, repo.refs[`refs/${spec}`]);
  // 追跡ブランチ（本社の札の写し）：origin/main・remotes/origin/main
  if (repo.refs[`refs/remotes/${spec}`]) return repo.refs[`refs/remotes/${spec}`];
  if (spec.startsWith('remotes/') && repo.refs[`refs/${spec}`]) return repo.refs[`refs/${spec}`];
  const remoteHead = spec.match(/^([^/]+)(?:\/HEAD)?$/);
  if (remoteHead && repo.remoteHead?.[remoteHead[1]]) return repo.refs[`refs/remotes/${remoteHead[1]}/${repo.remoteHead[remoteHead[1]]}`] ?? null;
  if (/^[0-9a-f]{4,40}$/.test(spec)) {
    const hits = Object.keys(repo.objects).filter((h) => h.startsWith(spec) && repo.objects[h].type === 'commit');
    if (hits.length === 1) return hits[0];
  }
  return null;
}

/** 注釈付きタグ（tag オブジェクト）を、指している駅までたどる */
export function peel(repo, hash) {
  let h = hash;
  for (let k = 0; k < 10 && repo.objects[h]?.type === 'tag'; k++) h = repo.objects[h].object;
  return h ?? null;
}

/** タグ（記念の銘板）の一覧 [{ name, hash: 指している駅, object: ref が指すもの, annotated }]（名前の順） */
export function tagList(repo) {
  return Object.keys(repo.refs).filter((r) => r.startsWith('refs/tags/')).sort().map((r) => {
    const object = repo.refs[r];
    return { name: r.slice(10), object, hash: peel(repo, object), annotated: repo.objects[object]?.type === 'tag' };
  });
}

// ------------------------------------------------------------
// 系図（親をたどる）
// ------------------------------------------------------------

/** hash とその祖先すべて */
export function ancestors(repo, hash) {
  const seen = new Set();
  const stack = hash ? [hash] : [];
  while (stack.length) {
    const h = stack.pop();
    if (seen.has(h) || !repo.objects[h]) continue;
    seen.add(h);
    stack.push(...repo.objects[h].parents);
  }
  return seen;
}

/** a が b の祖先（または同じ）か */
export function isAncestor(repo, a, b) {
  return ancestors(repo, b).has(a);
}

/** 2つのコミットの共通の祖先のうち、いちばん新しいもの（merge base） */
export function mergeBase(repo, a, b) {
  const A = ancestors(repo, a);
  const common = [...ancestors(repo, b)].filter((h) => A.has(h));
  // ほかの共通の祖先の祖先になっていないもの
  const best = common.filter((h) => !common.some((o) => o !== h && ancestors(repo, o).has(h)));
  best.sort((x, y) => repo.order[y] - repo.order[x]);
  return best[0] ?? null;
}

/** コミットの tree を平らにしたもの（{ path: blob }）。null なら空 */
export function commitFiles(repo, hash) {
  if (!hash) return {};
  return flattenTree(repo, repo.objects[hash].tree);
}

export function subject(message) {
  return message.split('\n')[0];
}

// ------------------------------------------------------------
// 作業フォルダ（ファイル置き場の中で、リポジトリの下にあるもの）
// ------------------------------------------------------------

/** 作業フォルダのファイル { 相対パス: 中身 }（別のリポジトリの中は除く） */
export function worktree(fs, repo, allRoots = []) {
  const out = {};
  const nested = allRoots.filter((r) => r !== repo.root && relativeTo(repo.root, r));
  for (const abs of fs.walk(repo.root)) {
    if (nested.some((r) => relativeTo(r, abs) !== null)) continue;
    out[relativeTo(repo.root, abs)] = fs.read(abs);
  }
  return out;
}

/** 作業フォルダのファイルを { 相対パス: blob のハッシュ } にする */
export async function worktreeHashes(files) {
  const out = {};
  for (const [p, content] of Object.entries(files)) out[p] = await hashBlob(content);
  return out;
}

// ------------------------------------------------------------
// .gitignore（一番上のフォルダのものだけ。よく使う書き方に対応）
// ------------------------------------------------------------

function globToRegex(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];
    if (ch === '*') {
      if (glob[i + 1] === '*') { re += '.*'; i++; if (glob[i + 1] === '/') i++; }
      else re += '[^/]*';
    } else if (ch === '?') re += '[^/]';
    else re += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return re;
}

/** .gitignore の中身から「無視するか」を判定する関数を作る */
export function makeIgnore(text) {
  const rules = [];
  for (let line of (text ?? '').split('\n')) {
    line = line.replace(/\r$/, '').trimEnd();
    if (!line || line.startsWith('#')) continue;
    let negate = false;
    if (line.startsWith('!')) { negate = true; line = line.slice(1); }
    let dirOnly = false;
    if (line.endsWith('/')) { dirOnly = true; line = line.slice(0, -1); }
    const anchored = line.startsWith('/') || line.slice(0, -1).includes('/');
    if (line.startsWith('/')) line = line.slice(1);
    const body = globToRegex(line);
    rules.push({ negate, dirOnly, re: new RegExp(anchored ? `^${body}$` : `(^|/)${body}$`) });
  }
  /** path（相対）が無視されるか。親のフォルダが無視されていれば中身も無視 */
  return (path) => {
    const parts = path.split('/');
    let ignored = false;
    for (let k = 1; k <= parts.length; k++) {
      const sub = parts.slice(0, k).join('/');
      const isDir = k < parts.length;
      for (const r of rules) {
        if (r.dirOnly && !isDir) continue;
        if (r.re.test(sub)) ignored = !r.negate;
      }
      if (ignored && isDir) return true;
    }
    return ignored;
  };
}

// ------------------------------------------------------------
// 状態（git status のもと）
// ------------------------------------------------------------

/**
 * 3つの場所を比べる。
 * @returns {{ staged: {path, kind}[], unstaged: {path, kind}[], untracked: string[], ignored: string[], unmerged: {path, kind}[] }}
 */
export async function computeStatus(repo, files) {
  const head = commitFiles(repo, headCommit(repo));
  const wt = await worktreeHashes(files);
  const ignore = makeIgnore(files['.gitignore']);
  const staged = [];
  const unstaged = [];
  const untracked = [];
  const ignored = [];
  const unmerged = [];

  for (const [path, cf] of Object.entries(repo.conflicts)) {
    let kind = 'both modified';
    if (!cf.base && cf.ours && cf.theirs) kind = 'both added';
    else if (!cf.ours) kind = 'deleted by us';
    else if (!cf.theirs) kind = 'deleted by them';
    unmerged.push({ path, kind });
  }

  const tracked = new Set([...Object.keys(head), ...Object.keys(repo.index)]);
  for (const path of [...tracked].sort()) {
    if (repo.conflicts[path]) continue;
    const h = head[path];
    const i = repo.index[path];
    if (h !== i) staged.push({ path, kind: !h ? 'new file' : !i ? 'deleted' : 'modified' });
    if (i && wt[path] !== i) unstaged.push({ path, kind: wt[path] ? 'modified' : 'deleted' });
  }
  for (const path of Object.keys(wt).sort()) {
    if (repo.index[path] || repo.conflicts[path]) continue;
    if (ignore(path)) ignored.push(path);
    else untracked.push(path);
  }
  unmerged.sort((x, y) => (x.path < y.path ? -1 : 1));
  return { staged, unstaged, untracked, ignored, unmerged, head, wt };
}

/** インデックスを tree にして保存する（コミットの前に） */
export function writeIndexTree(repo) {
  return writeTreeFromIndex(repo, repo.index);
}

export { putBlob };
