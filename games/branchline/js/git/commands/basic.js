// ============================================================
// 記録の基本：init・config・status・add・rm・commit・hash-object（1章）
// ============================================================

import { c } from '../ansi.js';
import { hashBlob, putBlob, putCommit } from '../objects.js';
import {
  GitError, createRepo, computeStatus, currentBranch, headCommit, moveHead, short, subject,
  writeIndexTree, commitFiles, makeIgnore,
} from '../repo.js';
import { pendingCommit, afterCommit } from './replay.js';
import {
  parseArgs, statusLines, changedPaths, formatStat, formatModes, blobReader, formatGitDate, trackingShort,
} from './common.js';

// ------------------------------------------------------------
// git init
// ------------------------------------------------------------
export async function init(ctx, args) {
  const { rest } = parseArgs(args, { q: 'flag', quiet: 'flag', b: 'value', 'initial-branch': 'value' });
  const dir = rest[0] ? ctx.resolve(rest[0]) : ctx.cwd;
  ctx.sb.fs.mkdirp(dir);
  if (ctx.sb.repos[dir]) {
    ctx.out(`Reinitialized existing Git repository in ${dir}/.git/`);
    return 0;
  }
  const branch = ctx.config('init.defaultbranch') || 'main';
  ctx.sb.repos[dir] = createRepo(dir, branch);
  ctx.out(`Initialized empty Git repository in ${dir}/.git/`);
  return 0;
}

// ------------------------------------------------------------
// git config
// ------------------------------------------------------------
export async function config(ctx, args) {
  const { opts, rest } = parseArgs(args, { global: 'flag', local: 'flag', list: 'flag', l: 'flag', unset: 'flag', get: 'flag' });
  const useGlobal = opts.global || !ctx.repo;
  const store = useGlobal ? ctx.sb.config : ctx.repo.config;
  if (opts.list || opts.l) {
    const all = { ...ctx.sb.config, ...(opts.global ? {} : ctx.repo?.config ?? {}) };
    for (const [k, v] of Object.entries(all)) ctx.out(`${k}=${v}`);
    return 0;
  }
  if (!rest.length) throw new GitError('usage: git config [<options>] <name> [<value>]', 129);
  const key = normalizeKey(rest[0]);
  if (!/^[a-z][a-z0-9-]*\.(.+\.)?[a-z][a-z0-9-]*$/i.test(key)) throw new GitError(`error: key does not contain a section: ${rest[0]}`, 1);
  if (opts.unset) { delete store[key]; return 0; }
  if (rest.length === 1 || opts.get) {
    const v = ctx.config(key);
    if (v === undefined) return 1;
    ctx.out(v);
    return 0;
  }
  store[key] = rest.slice(1).join(' ');
  return 0;
}

function normalizeKey(key) {
  const parts = key.split('.');
  return [parts[0].toLowerCase(), ...parts.slice(1, -1), parts[parts.length - 1].toLowerCase()].join('.');
}

// ------------------------------------------------------------
// git status
// ------------------------------------------------------------
export async function status(ctx, args) {
  const repo = ctx.needRepo();
  const { opts } = parseArgs(args, { s: 'flag', short: 'flag', b: 'flag', branch: 'flag' });
  const st = await computeStatus(repo, ctx.files(repo));
  if (opts.s || opts.short) {
    const rel = (p) => ctx.rel(p);
    if (opts.b || opts.branch) {
      const br = currentBranch(repo);
      const t = br && headCommit(repo) ? trackingShort(repo, br) : null;
      const track = t ? `...${c.red(t.name)}${t.text ? ` [${t.text}]` : ''}` : '';
      ctx.out(`## ${br ? (headCommit(repo) ? `${c.green(br)}${track}` : `No commits yet on ${br}`) : 'HEAD (no branch)'}`);
    }
    const codes = { 'both modified': 'UU', 'both added': 'AA', 'deleted by us': 'DU', 'deleted by them': 'UD' };
    const rows = new Map();
    for (const e of st.unmerged) rows.set(e.path, c.red(codes[e.kind]));
    const letter = { 'new file': 'A', modified: 'M', deleted: 'D' };
    for (const e of st.staged) rows.set(e.path, [c.green(letter[e.kind]), ' ']);
    for (const e of st.unstaged) {
      const prev = rows.get(e.path);
      rows.set(e.path, [prev ? prev[0] : ' ', c.red(letter[e.kind])]);
    }
    for (const p of [...rows.keys()].sort()) {
      const v = rows.get(p);
      ctx.out(`${Array.isArray(v) ? v.join('') : v} ${rel(p)}`);
    }
    for (const p of groupUntrackedShort(repo, st.untracked)) ctx.out(`${c.red('??')} ${rel(p)}`);
    return 0;
  }
  for (const line of statusLines(repo, st, ctx.cwdRel)) ctx.out(line);
  return 0;
}

function groupUntrackedShort(repo, paths) {
  const tracked = Object.keys(repo.index);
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

// ------------------------------------------------------------
// git add
// ------------------------------------------------------------
export async function add(ctx, args) {
  const repo = ctx.needRepo();
  const { opts, rest, paths } = parseArgs(args, { A: 'flag', all: 'flag', f: 'flag', force: 'flag', u: 'flag', update: 'flag' });
  const specs = [...rest, ...paths];
  const all = opts.A || opts.all;
  const update = opts.u || opts.update;
  if (!specs.length && !all && !update) {
    ctx.err('Nothing specified, nothing added.');
    ctx.err("hint: Maybe you wanted to say 'git add .'?");
    return 0;
  }
  const files = ctx.files(repo);
  const ignore = makeIgnore(files['.gitignore']);
  const force = opts.f || opts.force;
  const rels = (all || update) && !specs.length ? [''] : specs.map((s) => ctx.repoPath(s));

  // 先に、合わないパスがないか確かめる（本物と同じく、1つでも合わなければ何もしない）
  const known = new Set([...Object.keys(files), ...Object.keys(repo.index), ...Object.keys(repo.conflicts)]);
  for (let k = 0; k < rels.length; k++) {
    const r = rels[k];
    const hit = r === '' || [...known].some((p) => p === r || p.startsWith(`${r}/`));
    if (!hit) throw new GitError(`fatal: pathspec '${specs[k]}' did not match any files`, 128);
  }

  const ignoredHits = [];
  for (let k = 0; k < rels.length; k++) {
    const r = rels[k];
    const inside = (p) => r === '' || p === r || p.startsWith(`${r}/`);
    for (const p of [...known].filter(inside).sort()) {
      const tracked = p in repo.index || p in repo.conflicts;
      if (update && !tracked) continue;
      if (p in files) {
        if (!tracked && ignore(p)) {
          // 名前を直接指定したときだけ知らせる（. や -A のときは黙って飛ばす）
          if (!force) { if (p === r) ignoredHits.push(p); continue; }
        }
        repo.index[p] = await putBlob(repo, files[p]);
        delete repo.conflicts[p];
      } else {
        delete repo.index[p];
        delete repo.conflicts[p];
      }
    }
  }
  if (ignoredHits.length) {
    ctx.err('The following paths are ignored by one of your .gitignore files:');
    for (const p of ignoredHits) ctx.err(ctx.rel(p));
    ctx.err('hint: Use -f if you really want to add them.');
    return 1;
  }
  return 0;
}

// ------------------------------------------------------------
// git rm
// ------------------------------------------------------------
export async function rm(ctx, args) {
  const repo = ctx.needRepo();
  const { opts, rest, paths } = parseArgs(args, { cached: 'flag', r: 'flag', f: 'flag', force: 'flag', q: 'flag' });
  const specs = [...rest, ...paths];
  if (!specs.length) throw new GitError('usage: git rm [<options>] [--] <file>...', 129);
  const targets = [];
  for (const s of specs) {
    const r = ctx.repoPath(s);
    const hits = Object.keys(repo.index).concat(Object.keys(repo.conflicts)).filter((p) => p === r || r === '' || p.startsWith(`${r}/`));
    if (!hits.length) throw new GitError(`fatal: pathspec '${s}' did not match any files`, 128);
    if (!hits.includes(r) && !opts.r) throw new GitError(`fatal: not removing '${s}' recursively without -r`, 128);
    targets.push(...hits);
  }
  for (const p of [...new Set(targets)].sort()) {
    delete repo.index[p];
    delete repo.conflicts[p];
    if (!opts.cached) ctx.removeFile(repo, p);
    if (!opts.q) ctx.out(`rm '${p}'`);
  }
  return 0;
}

// ------------------------------------------------------------
// git commit
// ------------------------------------------------------------
export async function commit(ctx, args) {
  const repo = ctx.needRepo();
  const { opts } = parseArgs(args, {
    m: 'list', message: 'list', a: 'flag', all: 'flag', amend: 'flag', 'allow-empty': 'flag', 'no-edit': 'flag', q: 'flag',
  });
  const messages = [...(opts.m ?? []), ...(opts.message ?? [])];

  if (Object.keys(repo.conflicts).length) {
    throw new GitError([
      'error: Committing is not possible because you have unmerged files.',
      "hint: Fix them up in the work tree, and then use 'git add/rm <file>'",
      'hint: as appropriate to mark resolution and make a commit.',
      'fatal: Exiting because of an unresolved conflict.',
    ], 128);
  }
  const head = headCommit(repo);
  if (opts.amend && !head) throw new GitError('fatal: You have nothing to amend.', 128);
  if (opts.amend && repo.mergeHead) throw new GitError('fatal: You are in the middle of a merge -- cannot amend.', 128);

  const files = ctx.files(repo);
  if (opts.a || opts.all) {
    for (const p of Object.keys(repo.index)) {
      if (p in files) repo.index[p] = await putBlob(repo, files[p]);
      else delete repo.index[p];
    }
  }

  const tree = await writeIndexTree(repo);
  let parents = head ? [head] : [];
  if (opts.amend) parents = repo.objects[head].parents;
  if (repo.mergeHead) parents = [head, repo.mergeHead];

  const baseTree = parents[0] ? repo.objects[parents[0]].tree : null;
  const nothing = tree === baseTree || (!parents.length && !Object.keys(repo.index).length);
  if (nothing && !opts.amend && !repo.mergeHead && !opts['allow-empty']) {
    const st = await computeStatus(repo, files);
    for (const line of statusLines(repo, st, ctx.cwdRel, { forCommit: true })) ctx.out(line);
    return 1;
  }

  // cherry-pick・rebase の衝突を解いたあとの commit：元の駅のメッセージと作者を使う
  const picked = pendingCommit(repo);
  let message;
  if (messages.length) message = messages.join('\n\n');
  else if (repo.mergeHead) message = repo.mergeMsg;
  else if (picked) message = picked.message;
  else if (opts.amend) message = repo.objects[head].message;
  else {
    ctx.err('（模型）この練習場ではエディタが開かないので、-m "メッセージ" でメッセージを付けてください。');
    ctx.err('  例：git commit -m "最初のコミット"');
    return 1;
  }
  message = message.replace(/\s+$/, '');
  if (!message.trim()) {
    ctx.err('Aborting commit due to empty commit message.');
    return 1;
  }

  const sig = ctx.sig();
  const author = opts.amend ? repo.objects[head].author : picked ? picked.author : sig;
  const hash = await putCommit(repo, { tree, parents, author, committer: sig, message: `${message}\n` });

  const kind = opts.amend ? 'commit (amend)' : repo.mergeHead ? 'commit (merge)' : parents.length ? 'commit' : 'commit (initial)';
  const wasMerge = !!repo.mergeHead;
  moveHead(repo, hash, `${kind}: ${subject(message)}`, sig.time);
  repo.mergeHead = null;
  repo.mergeMsg = null;
  repo.mergeLabel = null;
  afterCommit(repo);

  if (opts.q) return 0;
  const branch = currentBranch(repo);
  const where = branch ? `${branch}${parents.length ? '' : ' (root-commit)'}` : 'detached HEAD';
  ctx.out(`[${where} ${short(hash)}] ${subject(message)}`);
  if (wasMerge) return 0;
  if (opts.amend) ctx.out(` Date: ${formatGitDate(author)}`);
  const changes = changedPaths(commitFiles(repo, parents[0] ?? null), commitFiles(repo, hash));
  if (changes.length || opts.amend) {
    for (const line of formatStat(changes, blobReader(repo), { withFiles: false })) ctx.out(line);
    for (const line of formatModes(changes)) ctx.out(line);
  }
  return 0;
}

// ------------------------------------------------------------
// git hash-object（ファイルの中身から blob のハッシュを計算する）
// ------------------------------------------------------------
export async function hashObjectCmd(ctx, args) {
  const { opts, rest } = parseArgs(args, { w: 'flag', stdin: 'flag', t: 'value' });
  if (!rest.length) throw new GitError('usage: git hash-object [-w] <file>...', 129);
  for (const name of rest) {
    const abs = ctx.resolve(name);
    if (!ctx.sb.fs.isFile(abs)) throw new GitError(`fatal: could not open '${name}' for reading: No such file or directory`, 128);
    const content = ctx.sb.fs.read(abs);
    if (opts.w) ctx.out(await putBlob(ctx.needRepo(), content));
    else ctx.out(await hashBlob(content));
  }
  return 0;
}
