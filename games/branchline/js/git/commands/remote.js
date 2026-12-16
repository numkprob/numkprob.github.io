// ============================================================
// 本社とのやりとり：remote・clone・fetch・pull・push（4章、設計書 2.2・4.3）
//
// 本社（GitHub）は hub.js の模型。push と fetch で、支社（手元）と本社の両方の路線図が動く。
// 追跡ブランチ（refs/remotes/origin/main）は「本社の札の写し」。fetch したときだけ新しくなる。
// 出力の形は、本物の Git（2.4x）になるべく合わせる。進み具合の行など、本物が stderr に出すものは err に出す。
// ============================================================

import {
  GitError, createRepo, headCommit, currentBranch, branchHash, resolveRev, isAncestor, short, logHead,
  remoteNames, remoteUrl, remoteRefs, upstreamOf, setUpstream, validBranchName, commitFiles,
} from '../repo.js';
import { basename } from '../fs.js';
import {
  parseHubUrl, hubFor, hubBranches, hubBranch, hubDefault, copyObjects, hubUrl, hubTags, copyTag, afterHubPush,
} from '../hub.js';
import { modelSizeMB, GITHUB_WARN_MB, GITHUB_LIMIT_MB } from '../ci.js';
import { ancestors, tagList } from '../repo.js';
import { parseArgs } from './common.js';

// ------------------------------------------------------------
// 共通
// ------------------------------------------------------------

/** 本社を見つける。URL が github.com でない・本社がない、ときは本物に近い言葉で断る */
function reachHub(ctx, url) {
  if (!parseHubUrl(url)) {
    if (/^(https?:\/\/|git@|ssh:\/\/)/.test(url ?? '')) {
      throw new GitError([
        `fatal: unable to access '${url}': Could not resolve host`,
        '（模型）この模型の本社は github.com だけです。https://github.com/持ち主/名前.git の形の URL を使ってください。',
      ], 128);
    }
    throw new GitError([
      `fatal: '${url}' does not appear to be a git repository`,
      'fatal: Could not read from remote repository.',
      '',
      'Please make sure you have the correct access rights',
      'and the repository exists.',
    ], 128);
  }
  const h = hubFor(ctx.sb, url);
  if (!h) {
    throw new GitError(['remote: Repository not found.', `fatal: repository '${url.replace(/\/?$/, '/')}' not found`], 128);
  }
  return h;
}

/** 名前（origin）か URL から、{ name, url, hub } */
function remoteTarget(ctx, repo, nameOrUrl) {
  const url = remoteUrl(repo, nameOrUrl);
  if (url) return { name: nameOrUrl, url, hub: reachHub(ctx, url) };
  if (parseHubUrl(nameOrUrl)) return { name: null, url: nameOrUrl, hub: reachHub(ctx, nameOrUrl) };
  throw new GitError([
    `fatal: '${nameOrUrl}' does not appear to be a git repository`,
    'fatal: Could not read from remote repository.',
    '',
    'Please make sure you have the correct access rights',
    'and the repository exists.',
  ], 128);
}

/** 「a1b2c3d..e4f5a6b」の欄（本物は幅をそろえる） */
const col = (s, w) => s.padEnd(w);

function updateTracking(repo, remote, hub, { prune = false } = {}) {
  const lines = [];
  for (const b of hubBranches(hub)) {
    const ref = `refs/remotes/${remote}/${b.name}`;
    const old = repo.refs[ref];
    if (old === b.hash) continue;
    copyObjects(hub.repo, repo, [b.hash]);
    repo.refs[ref] = b.hash;
    if (!old) lines.push(` * ${col('[new branch]', 17)} ${col(b.name, 10)} -> ${remote}/${b.name}`);
    else if (isAncestor(repo, old, b.hash)) lines.push(`   ${col(`${short(old)}..${short(b.hash)}`, 17)} ${col(b.name, 10)} -> ${remote}/${b.name}`);
    else lines.push(` + ${col(`${short(old)}...${short(b.hash)}`, 17)} ${col(b.name, 10)} -> ${remote}/${b.name}  (forced update)`);
  }
  if (prune) {
    for (const r of remoteRefs(repo).filter((x) => x.remote === remote)) {
      if (!hubBranch(hub, r.branch)) {
        delete repo.refs[`refs/remotes/${r.name}`];
        lines.push(` - ${col('[deleted]', 17)} ${col('(none)', 10)} -> ${r.name}`);
      }
    }
  }
  // タグ（記念の銘板）：本社にあって手元にないものを取り寄せる
  for (const t of hubTags(hub)) {
    const ref = `refs/tags/${t.name}`;
    if (repo.refs[ref]) continue;
    copyTag(hub.repo, repo, t.object);
    repo.refs[ref] = t.object;
    lines.push(` * ${col('[new tag]', 17)} ${col(t.name, 10)} -> ${t.name}`);
  }
  repo.remoteHead ??= {};
  if (hubBranch(hub, hubDefault(hub))) repo.remoteHead[remote] = hubDefault(hub);
  return lines;
}

/** 何も指定しないときの相手：今のブランチの上流の本社、なければ origin */
function defaultRemote(repo) {
  const up = upstreamOf(repo, currentBranch(repo));
  if (up) return up.remote;
  const names = remoteNames(repo);
  return names.includes('origin') ? 'origin' : names[0] ?? null;
}

// ------------------------------------------------------------
// git remote
// ------------------------------------------------------------
export async function remote(ctx, args) {
  const repo = ctx.needRepo();
  const [sub, ...rest] = args;
  const names = remoteNames(repo);

  if (!sub || sub === '-v' || sub === '--verbose') {
    for (const n of names) {
      if (sub) {
        ctx.out(`${n}\t${remoteUrl(repo, n)} (fetch)`);
        ctx.out(`${n}\t${remoteUrl(repo, n)} (push)`);
      } else ctx.out(n);
    }
    return 0;
  }
  switch (sub) {
    case 'add': {
      const [name, url] = rest.filter((a) => !a.startsWith('-'));
      if (!name || !url) throw new GitError('usage: git remote add [<options>] <name> <url>', 129);
      if (!validBranchName(name)) throw new GitError(`fatal: '${name}' is not a valid remote name`, 128);
      if (names.includes(name)) throw new GitError(`error: remote ${name} already exists.`, 3);
      repo.config[`remote.${name}.url`] = url;
      repo.config[`remote.${name}.fetch`] = `+refs/heads/*:refs/remotes/${name}/*`;
      return 0;
    }
    case 'remove': case 'rm': {
      const name = rest[0];
      if (!names.includes(name)) throw new GitError(`error: No such remote: '${name}'`, 2);
      for (const k of Object.keys(repo.config)) {
        if (k.startsWith(`remote.${name}.`)) delete repo.config[k];
        const m = k.match(/^branch\.(.+)\.remote$/);
        if (m && repo.config[k] === name) {
          delete repo.config[k];
          delete repo.config[`branch.${m[1]}.merge`];
        }
      }
      for (const r of remoteRefs(repo).filter((x) => x.remote === name)) delete repo.refs[`refs/remotes/${r.name}`];
      if (repo.remoteHead) delete repo.remoteHead[name];
      return 0;
    }
    case 'rename': {
      const [from, to] = rest;
      if (!names.includes(from)) throw new GitError(`error: No such remote: '${from}'`, 2);
      if (!to || !validBranchName(to)) throw new GitError(`fatal: '${to}' is not a valid remote name`, 128);
      if (names.includes(to)) throw new GitError(`error: remote ${to} already exists.`, 3);
      const url = remoteUrl(repo, from);
      for (const k of Object.keys(repo.config)) {
        if (k.startsWith(`remote.${from}.`)) delete repo.config[k];
        if (/^branch\..+\.remote$/.test(k) && repo.config[k] === from) repo.config[k] = to;
      }
      repo.config[`remote.${to}.url`] = url;
      repo.config[`remote.${to}.fetch`] = `+refs/heads/*:refs/remotes/${to}/*`;
      for (const r of remoteRefs(repo).filter((x) => x.remote === from)) {
        repo.refs[`refs/remotes/${to}/${r.branch}`] = r.hash;
        delete repo.refs[`refs/remotes/${r.name}`];
      }
      if (repo.remoteHead?.[from]) { repo.remoteHead[to] = repo.remoteHead[from]; delete repo.remoteHead[from]; }
      return 0;
    }
    case 'get-url': {
      const name = rest[0];
      if (!names.includes(name)) throw new GitError(`error: No such remote '${name}'`, 2);
      ctx.out(remoteUrl(repo, name));
      return 0;
    }
    case 'set-url': {
      const [name, url] = rest;
      if (!names.includes(name)) throw new GitError(`error: No such remote '${name}'`, 2);
      if (!url) throw new GitError('usage: git remote set-url [--push] <name> <newurl> [<oldurl>]', 129);
      repo.config[`remote.${name}.url`] = url;
      return 0;
    }
    case 'show': {
      const name = rest[0];
      if (!name) { names.forEach((n) => ctx.out(n)); return 0; }
      if (!names.includes(name)) throw new GitError(`error: No such remote '${name}'`, 2);
      const url = remoteUrl(repo, name);
      const hub = reachHub(ctx, url);
      ctx.out(`* remote ${name}`);
      ctx.out(`  Fetch URL: ${url}`);
      ctx.out(`  Push  URL: ${url}`);
      ctx.out(`  HEAD branch: ${hubBranch(hub, hubDefault(hub)) ? hubDefault(hub) : '(unknown)'}`);
      const hb = hubBranches(hub);
      if (hb.length) {
        ctx.out(`  Remote branch${hb.length > 1 ? 'es' : ''}:`);
        for (const b of hb) ctx.out(`    ${b.name} ${repo.refs[`refs/remotes/${name}/${b.name}`] ? 'tracked' : 'new (next fetch will store in remotes/origin)'}`);
      }
      const stale = remoteRefs(repo).filter((r) => r.remote === name && !hubBranch(hub, r.branch));
      for (const r of stale) ctx.out(`    refs/remotes/${r.name} stale (use 'git remote prune' to remove)`);
      return 0;
    }
    case 'prune': {
      const name = rest[0];
      if (!names.includes(name)) throw new GitError(`error: No such remote '${name}'`, 2);
      const hub = reachHub(ctx, remoteUrl(repo, name));
      const stale = remoteRefs(repo).filter((r) => r.remote === name && !hubBranch(hub, r.branch));
      if (stale.length) {
        ctx.out(`Pruning ${name}`);
        ctx.out(`URL: ${remoteUrl(repo, name)}`);
      }
      for (const r of stale) {
        delete repo.refs[`refs/remotes/${r.name}`];
        ctx.out(` * [pruned] ${r.name}`);
      }
      return 0;
    }
    default:
      throw new GitError(`error: unknown subcommand: \`${sub}'`, 129);
  }
}

// ------------------------------------------------------------
// git clone
// ------------------------------------------------------------
export async function clone(ctx, args) {
  const { rest } = parseArgs(args, { q: 'flag', quiet: 'flag' });
  const [url, dirArg] = rest;
  if (!url) throw new GitError(['fatal: You must specify a repository to clone.', '', 'usage: git clone [<options>] [--] <repo> [<dir>]'], 129);
  const parsed = parseHubUrl(url);
  const dirName = dirArg ?? (parsed ? parsed.name : basename(url).replace(/\.git$/, ''));
  const dir = ctx.resolve(dirName);
  const fs = ctx.sb.fs;
  if (fs.isFile(dir) || (fs.isDir(dir) && (fs.list(dir).length || ctx.sb.repos[dir]))) {
    throw new GitError(`fatal: destination path '${dirName}' already exists and is not an empty directory.`, 128);
  }
  ctx.err(`Cloning into '${dirName}'...`);
  const hub = reachHub(ctx, url);

  fs.mkdirp(dir);
  const def = hubDefault(hub);
  const repo = createRepo(dir, def);
  ctx.sb.repos[dir] = repo;
  repo.config['remote.origin.url'] = url;
  repo.config['remote.origin.fetch'] = '+refs/heads/*:refs/remotes/origin/*';
  const branches = hubBranches(hub);
  if (!branches.length) {
    ctx.err('warning: You appear to have cloned an empty repository.');
    return 0;
  }
  const count = copyObjects(hub.repo, repo, branches.map((b) => b.hash));
  updateTracking(repo, 'origin', hub);
  ctx.err(`remote: Enumerating objects: ${count}, done.`);
  ctx.err(`Receiving objects: 100% (${count}/${count}), done.`);
  const tip = hubBranch(hub, def) ?? branches[0].hash;
  const local = hubBranch(hub, def) ? def : branches[0].name;
  repo.refs[`refs/heads/${local}`] = tip;
  repo.head = `ref: refs/heads/${local}`;
  setUpstream(repo, local, 'origin', local);
  const files = commitFiles(repo, tip);
  for (const [p, hash] of Object.entries(files)) {
    repo.index[p] = hash;
    fs.writeDeep(`${dir}/${p}`, repo.objects[hash].content);
  }
  logHead(repo, null, tip, `clone: from ${url}`, ctx.sig().time);
  return 0;
}

// ------------------------------------------------------------
// git fetch
// ------------------------------------------------------------
export async function fetch(ctx, args) {
  const repo = ctx.needRepo();
  const { opts, rest } = parseArgs(args, { p: 'flag', prune: 'flag', all: 'flag', q: 'flag', v: 'flag' });
  const targets = opts.all ? remoteNames(repo) : [rest[0] ?? defaultRemote(repo)];
  if (!targets[0]) {
    throw new GitError([
      'fatal: No remote repository specified.  Please, specify either a URL or a',
      'remote name from which new revisions should be fetched.',
    ], 128);
  }
  for (const t of targets) {
    const { name, url, hub } = remoteTarget(ctx, repo, t);
    if (!name) {
      // URL を直接書いたとき：追跡ブランチは作らない（FETCH_HEAD だけ。模型では何も残さない）
      copyObjects(hub.repo, repo, hubBranches(hub).map((b) => b.hash));
      ctx.err(`From ${url}`);
      ctx.err(` * branch            HEAD       -> FETCH_HEAD`);
      continue;
    }
    const lines = updateTracking(repo, name, hub, { prune: opts.p || opts.prune });
    if (lines.length) {
      ctx.err(`From ${url.replace(/\.git$/, '')}`);
      lines.forEach((l) => ctx.err(l));
    }
  }
  return 0;
}

// ------------------------------------------------------------
// git pull（fetch と merge をまとめたもの）
// ------------------------------------------------------------
export async function pull(ctx, args) {
  const repo = ctx.needRepo();
  const { opts, rest } = parseArgs(args, {
    rebase: 'flag', r: 'flag', 'no-rebase': 'flag', 'ff-only': 'flag', ff: 'flag', 'no-ff': 'flag', 'no-edit': 'flag', q: 'flag',
  });
  const branch = currentBranch(repo);
  if (!branch) {
    throw new GitError([
      'You are not currently on a branch.',
      'Please specify which branch you want to merge with.',
      'See git-pull(1) for details.',
      '',
      '    git pull <remote> <branch>',
    ], 1);
  }
  let remoteName;
  let remoteBranch;
  if (rest.length) {
    [remoteName, remoteBranch] = rest;
  } else {
    const up = upstreamOf(repo, branch);
    if (!up) {
      if (!remoteNames(repo).length) {
        throw new GitError([
          'There is no tracking information for the current branch.',
          'Please specify which branch you want to merge with.',
          'See git-pull(1) for details.',
          '',
          '    git pull <remote> <branch>',
          '',
          '（模型）まだ本社が登録されていません。git remote add origin <URL> で登録します。',
        ], 1);
      }
      throw new GitError([
        'There is no tracking information for the current branch.',
        'Please specify which branch you want to merge with.',
        'See git-pull(1) for details.',
        '',
        '    git pull <remote> <branch>',
        '',
        'If you wish to set tracking information for this branch you can do so with:',
        '',
        `    git branch --set-upstream-to=origin/<branch> ${branch}`,
        '',
      ], 1);
    }
    remoteName = up.remote;
    remoteBranch = up.branch;
  }
  const { url, hub } = remoteTarget(ctx, repo, remoteName);
  const lines = updateTracking(repo, remoteName, hub);
  if (lines.length) {
    ctx.err(`From ${url.replace(/\.git$/, '')}`);
    lines.forEach((l) => ctx.err(l));
  }
  const theirs = remoteBranch ? hubBranch(hub, remoteBranch) : hubBranch(hub, hubDefault(hub));
  if (!theirs) throw new GitError(`fatal: couldn't find remote ref ${remoteBranch ?? 'HEAD'}`, 1);
  const trackName = `${remoteName}/${remoteBranch ?? hubDefault(hub)}`;
  const ours = headCommit(repo);

  if (ours && isAncestor(repo, theirs, ours)) { ctx.out('Already up to date.'); return 0; }
  if (!ours || isAncestor(repo, ours, theirs)) {
    if (opts['no-ff']) return ctx.git(['merge', '--no-ff', '-m', `Merge branch '${remoteBranch ?? hubDefault(hub)}' of ${url.replace(/\.git$/, '')}`, trackName]);
    return ctx.git(['merge', trackName]);
  }

  // 分かれている：どう合わせるかを決めていないと、本物の Git（2.33 以降）は止まる
  const cfgRebase = ctx.config('pull.rebase');
  const cfgFf = ctx.config('pull.ff');
  let how = null;
  if (opts.rebase || opts.r) how = 'rebase';
  else if (opts['no-rebase']) how = 'merge';
  else if (opts['ff-only']) how = 'ff-only';
  else if (opts.ff || opts['no-ff']) how = 'merge';
  else if (cfgRebase === 'true') how = 'rebase';
  else if (cfgFf === 'only') how = 'ff-only';
  else if (cfgRebase === 'false') how = 'merge';

  if (!how) {
    throw new GitError([
      'hint: You have divergent branches and need to specify how to reconcile them.',
      'hint: You can do so by running one of the following commands sometime before',
      'hint: your next pull:',
      'hint:',
      'hint:   git config pull.rebase false  # merge',
      'hint:   git config pull.rebase true   # rebase',
      'hint:   git config pull.ff only       # fast-forward only',
      'hint:',
      'hint: You can replace "git config" with "git config --global" to set a default',
      'hint: preference for all repositories. You can also pass --rebase, --no-rebase,',
      'hint: or --ff-only on the command line to override the configured default per',
      'hint: invocation.',
      'fatal: Need to specify how to reconcile divergent branches.',
    ], 128);
  }
  if (how === 'ff-only') throw new GitError('fatal: Not possible to fast-forward, aborting.', 128);
  if (how === 'rebase') return ctx.git(['rebase', trackName]);
  return ctx.git(['merge', '-m', `Merge branch '${remoteBranch ?? hubDefault(hub)}' of ${url.replace(/\.git$/, '')}`, trackName]);
}

// ------------------------------------------------------------
// git push
// ------------------------------------------------------------
export async function push(ctx, args) {
  const repo = ctx.needRepo();
  const { opts, rest } = parseArgs(args, {
    u: 'flag', 'set-upstream': 'flag', f: 'flag', force: 'flag', 'force-with-lease': 'flag', d: 'flag', delete: 'flag', q: 'flag', v: 'flag',
    tags: 'flag', 'follow-tags': 'flag',
  });
  const setUp = opts.u || opts['set-upstream'];
  const force = opts.f || opts.force;
  const lease = opts['force-with-lease'];
  const del = opts.d || opts.delete;
  const branch = currentBranch(repo);

  let remoteName = rest[0];
  let specs = rest.slice(1);
  if (!remoteName) {
    remoteName = defaultRemote(repo);
    if (!remoteName) {
      throw new GitError([
        'fatal: No configured push destination.',
        'Either specify the URL from the command-line or configure a remote repository using',
        '',
        '    git remote add <name> <url>',
        '',
        'and then push using the remote name',
        '',
        '    git push <name>',
        '',
      ], 128);
    }
  }
  const { url, hub } = remoteTarget(ctx, repo, remoteName);

  // --tags：手元のタグを全部届ける（札は届けない）
  if (opts.tags && !specs.length) specs = tagList(repo).map((t) => `refs/tags/${t.name}`);
  if (!specs.length) {
    if (!branch) {
      throw new GitError([
        'fatal: You are not currently on a branch.',
        'To push the history leading to the current (detached HEAD)',
        'state now, use',
        '',
        '    git push origin HEAD:<name-of-remote-branch>',
        '',
      ], 128);
    }
    const up = upstreamOf(repo, branch);
    if (!up || up.remote !== remoteName) {
      if (!setUp) {
        throw new GitError([
          `fatal: The current branch ${branch} has no upstream branch.`,
          'To push the current branch and set the remote as upstream, use',
          '',
          `    git push --set-upstream ${remoteName} ${branch}`,
          '',
          "To have this happen automatically for branches without a tracking",
          "upstream, see 'push.autoSetupRemote' in 'git help config'.",
          '',
        ], 128);
      }
      specs = [branch];
    } else {
      if (up.branch !== branch) {
        throw new GitError([
          'fatal: The upstream branch of your current branch does not match',
          'the name of your current branch.  To push to the upstream branch',
          'on the remote, use',
          '',
          `    git push ${remoteName} HEAD:${up.branch}`,
          '',
        ], 128);
      }
      specs = [branch];
    }
  }

  // --follow-tags：届ける駅に付いた注釈付きタグも一緒に届ける
  if (opts['follow-tags']) {
    const tips = specs.map((x) => x.replace(/^\+/, '').split(':')[0]).map((x) => branchHash(repo, x) ?? resolveRev(repo, x)).filter(Boolean);
    const reach = new Set(tips.flatMap((t) => [...ancestors(repo, t)]));
    for (const t of tagList(repo)) if (t.annotated && reach.has(t.hash)) specs.push(`refs/tags/${t.name}`);
  }

  const results = [];
  let pushedObjects = 0;
  const runs = [];
  const warnings = [];
  for (let spec of specs) {
    let plus = false;
    if (spec.startsWith('+')) { plus = true; spec = spec.slice(1); }
    let [src, dst] = spec.includes(':') ? spec.split(':') : [spec, spec];
    if (del) { dst = src; src = ''; }

    // タグ（記念の銘板）
    const tagName = (x) => (x?.startsWith('refs/tags/') ? x.slice(10) : null);
    const isTag = tagName(src) || tagName(dst) || (src && !branchHash(repo, src) && repo.refs[`refs/tags/${src}`])
      || (!src && !hubBranch(hub, dst) && hub.repo.refs[`refs/tags/${dst}`]);
    if (isTag) {
      const name = tagName(dst) ?? tagName(src) ?? dst;
      const ref = `refs/tags/${name}`;
      const remoteObj = hub.repo.refs[ref];
      if (!src) {
        if (!remoteObj) { results.push({ err: true, line: ` ! ${col('[remote rejected]', 17)} ${name} (remote ref does not exist)` }); continue; }
        delete hub.repo.refs[ref];
        results.push({ line: ` - ${col('[deleted]', 17)} ${name}` });
        continue;
      }
      const localObj = repo.refs[`refs/tags/${tagName(src) ?? src}`];
      if (!localObj) throw new GitError([`error: src refspec ${src} does not match any`, `error: failed to push some refs to '${url}'`], 1);
      if (remoteObj === localObj) { results.push({ same: true }); continue; }
      if (remoteObj && !(force || plus)) {
        results.push({ err: true, rejected: 'tag', line: ` ! ${col('[rejected]', 17)} ${name} -> ${name} (already exists)` });
        continue;
      }
      pushedObjects += copyTag(repo, hub.repo, localObj) + 1;
      hub.repo.refs[ref] = localObj;
      results.push({ line: remoteObj ? ` + ${col(`${short(remoteObj)}...${short(localObj)}`, 17)} ${name} -> ${name} (forced update)` : ` * ${col('[new tag]', 17)} ${name} -> ${name}` });
      continue;
    }
    if (src?.startsWith('refs/heads/')) src = src.slice(11);
    if (src === 'HEAD') src = branch ?? 'HEAD';
    if (dst === 'HEAD') dst = branch;
    dst = dst?.replace(/^refs\/heads\//, '');
    const remoteOld = hubBranch(hub, dst);

    // 本社の札を消す
    if (!src) {
      if (!remoteOld) {
        results.push({ err: true, line: ` ! ${col('[remote rejected]', 17)} (delete) ${dst}`, msg: `error: unable to delete '${dst}': remote ref does not exist` });
        continue;
      }
      if (hub.protected.includes(dst) || dst === hubDefault(hub)) {
        results.push({ err: true, line: ` ! ${col('[remote rejected]', 17)} ${dst} (refusing to delete the current branch: refs/heads/${dst})` });
        continue;
      }
      delete hub.repo.refs[`refs/heads/${dst}`];
      delete repo.refs[`refs/remotes/${remoteName}/${dst}`];
      results.push({ line: ` - ${col('[deleted]', 17)} ${dst}` });
      continue;
    }

    const local = branchHash(repo, src) ?? (src === branch ? headCommit(repo) : resolveRev(repo, src));
    if (!local) {
      throw new GitError([`error: src refspec ${src} does not match any`, `error: failed to push some refs to '${url}'`], 1);
    }
    if (remoteOld === local) { results.push({ same: true }); continue; }

    const ff = !remoteOld || (repo.objects[remoteOld] && isAncestor(repo, remoteOld, local));
    const tracking = repo.refs[`refs/remotes/${remoteName}/${dst}`];
    if (!ff && !(force || plus) && !(lease && tracking === remoteOld)) {
      const why = lease ? 'stale info' : repo.objects[remoteOld] ? 'non-fast-forward' : 'fetch first';
      results.push({ err: true, rejected: why, line: ` ! ${col('[rejected]', 17)} ${src} -> ${dst} (${why})` });
      continue;
    }
    if (hub.protected.includes(dst)) {
      results.push({
        err: true,
        remoteMsg: [
          `remote: error: GH006: Protected branch update failed for refs/heads/${dst}.`,
          'remote: error: Changes must be made through a pull request.',
        ],
        line: ` ! ${col('[remote rejected]', 17)} ${src} -> ${dst} (protected branch hook declined)`,
      });
      continue;
    }

    // 大きいファイル（GitHub の上限）：届ける駅の中身を、履歴ごと調べる
    const fresh = [...ancestors(repo, local)].filter((x) => !hub.repo.objects[x]);
    const big = new Map();
    for (const x of fresh) {
      for (const [p, b] of Object.entries(commitFiles(repo, x))) {
        const mb = modelSizeMB(repo.objects[b].content);
        if (mb > GITHUB_WARN_MB && (!big.has(p) || big.get(p) < mb)) big.set(p, mb);
      }
    }
    const tooBig = [...big].filter(([, mb]) => mb > GITHUB_LIMIT_MB);
    if (tooBig.length) {
      results.push({
        err: true,
        remoteMsg: [
          'remote: error: Trace: 0f1e2d3c4b5a69788796a5b4c3d2e1f0',
          'remote: error: See https://gh.io/lfs for more information.',
          ...tooBig.map(([p, mb]) => `remote: error: File ${p} is ${mb.toFixed(2)} MB; this exceeds GitHub's file size limit of 100.00 MB`),
          'remote: error: GH001: Large files detected. You may want to try Git Large File Storage - https://git-lfs.github.com.',
        ],
        line: ` ! ${col('[remote rejected]', 17)} ${src} -> ${dst} (pre-receive hook declined)`,
        bigFiles: tooBig.map(([p]) => p),
      });
      continue;
    }
    for (const [p, mb] of big) warnings.push(`remote: warning: File ${p} is ${mb.toFixed(2)} MB; this is larger than GitHub's recommended maximum file size of 50.00 MB`);

    pushedObjects += copyObjects(repo, hub.repo, [local]);
    hub.repo.refs[`refs/heads/${dst}`] = local;
    runs.push(...afterHubPush(ctx.sb, hub, dst, local));
    repo.refs[`refs/remotes/${remoteName}/${dst}`] = local;
    // 空の本社に最初に届けた札が、本社の既定のブランチになる（本物の GitHub と同じ）
    if (!hubBranch(hub, hubDefault(hub))) hub.repo.head = `ref: refs/heads/${dst}`;
    let line;
    if (!remoteOld) line = ` * ${col('[new branch]', 17)} ${src} -> ${dst}`;
    else if (ff) line = `   ${col(`${short(remoteOld)}..${short(local)}`, 17)} ${src} -> ${dst}`;
    else line = ` + ${col(`${short(remoteOld)}...${short(local)}`, 17)} ${src} -> ${dst} (forced update)`;
    results.push({ line, newBranch: !remoteOld && dst !== hubDefault(hub), src, dst });
    if (setUp && branchHash(repo, src)) setUpstream(repo, src, remoteName, dst);
  }

  if (results.every((r) => r.same)) {
    ctx.err('Everything up-to-date');
    return 0;
  }
  if (pushedObjects) {
    ctx.err(`Enumerating objects: ${pushedObjects}, done.`);
    ctx.err(`Writing objects: 100% (${pushedObjects}/${pushedObjects}), done.`);
    ctx.err(`Total ${pushedObjects} (delta 0), reused 0 (delta 0), pack-reused 0`);
  }
  for (const m of warnings) ctx.err(m);
  for (const r of results) for (const m of r.remoteMsg ?? []) ctx.err(m);
  for (const r of results.filter((x) => x.newBranch)) {
    ctx.err('remote: ');
    ctx.err(`remote: Create a pull request for '${r.dst}' on GitHub by visiting:`);
    ctx.err(`remote:      ${hubUrl(hub)}/pull/new/${r.dst}`);
    ctx.err('remote: ');
  }
  ctx.err(`To ${url}`);
  for (const r of results.filter((x) => !x.same)) ctx.err(r.line);
  for (const r of results.filter((x) => x.msg)) ctx.err(r.msg);
  const failed = results.filter((r) => r.err);
  for (const r of runs) {
    ctx.err(`（模型）本社で自動の確認（Actions）が走りました：${r.conclusion === 'success' ? '✓' : 'X'} ${r.workflow}（${r.event === 'pull_request' ? `申請書 #${r.pr}` : r.branch}）→ gh run list で見られます`);
  }
  if (setUp) {
    for (const r of results.filter((x) => x.src && !x.err && branchHash(repo, x.src))) {
      ctx.err(`branch '${r.src}' set up to track '${remoteName}/${r.dst}'.`);
    }
  }
  if (failed.length) {
    ctx.err(`error: failed to push some refs to '${url}'`);
    const rej = failed.find((r) => r.rejected);
    if (rej?.rejected === 'fetch first') {
      [
        'hint: Updates were rejected because the remote contains work that you do not',
        'hint: have locally. This is usually caused by another repository pushing to',
        'hint: the same ref. If you want to integrate the remote changes, use',
        "hint: 'git pull' before pushing again.",
        "hint: See the 'Note about fast-forwards' in 'git push --help' for details.",
      ].forEach((l) => ctx.err(l));
    } else if (rej?.rejected === 'tag') {
      ['hint: Updates were rejected because the tag already exists in the remote.'].forEach((l) => ctx.err(l));
    } else if (rej?.rejected === 'non-fast-forward') {
      [
        'hint: Updates were rejected because the tip of your current branch is behind',
        'hint: its remote counterpart. If you want to integrate the remote changes,',
        "hint: use 'git pull' before pushing again.",
        "hint: See the 'Note about fast-forwards' in 'git push --help' for details.",
      ].forEach((l) => ctx.err(l));
    }
    return 1;
  }
  return 0;
}

/** clone や switch で使う：本社の札 origin/<name> から、同じ名前の手元の札を作る（git switch の DWIM） */
export function trackingCandidate(repo, name) {
  const hits = remoteRefs(repo).filter((r) => r.branch === name);
  return hits.length === 1 ? hits[0] : null;
}
