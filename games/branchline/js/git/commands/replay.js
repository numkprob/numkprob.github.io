// ============================================================
// 駅を写し直す：git cherry-pick・git rebase（8章、段階5）
//
// どちらも「ある駅の変更（親との差）」を、今の駅の上にもう一度当てて、新しい駅を建てる。
// 中身が同じでも、親と建てた時刻が変わるので、駅番号（ハッシュ）は新しくなる。
// 衝突したら止まり、repo.sequencer に途中の様子を残す（--continue・--skip・--abort）。
//   repo.sequencer = { kind: 'cherry-pick' | 'rebase', current, todo: [ハッシュ…], origHead,
//                      headRef, headName, onto, total, done }
// ============================================================

import { putBlob, putCommit } from '../objects.js';
import {
  GitError, headCommit, headRef, currentBranch, resolveRev, commitFiles, ancestors, isAncestor, moveHead, logHead,
  short, subject, worktreeHashes, writeIndexTree, upstreamOf,
} from '../repo.js';
import { merge3 } from '../textdiff.js';
import {
  parseArgs, switchTree, setPath, changedPaths, formatStat, formatModes, blobReader, formatGitDate,
} from './common.js';

// ------------------------------------------------------------
// 共通の道具
// ------------------------------------------------------------

/** ステージと作業フォルダを、ある駅の形に戻す（reset --hard と同じ。札は動かさない） */
export function resetFiles(ctx, repo, hash) {
  const files = commitFiles(repo, hash);
  const paths = new Set([...Object.keys(repo.index), ...Object.keys(repo.conflicts), ...Object.keys(files)]);
  for (const p of paths) setPath(ctx, repo, p, files[p] ?? null);
  repo.conflicts = {};
}

/** ステージに HEAD と違うものがあるか */
function indexDirty(repo) {
  const head = commitFiles(repo, headCommit(repo));
  const keys = new Set([...Object.keys(head), ...Object.keys(repo.index)]);
  return [...keys].some((p) => head[p] !== repo.index[p]);
}

/** 追跡しているファイルに、まだ add していない変更があるか */
async function worktreeDirty(ctx, repo) {
  const wt = await worktreeHashes(ctx.files(repo));
  return Object.keys(repo.index).some((p) => wt[p] !== repo.index[p]);
}

/**
 * 駅 target の変更（親 → target）を、今の HEAD の上に3方向で当てる。
 * 衝突したファイルには印を書き、repo.conflicts に入れる。
 * @returns {Promise<{ conflicts: string[], lines: string[] }>}
 */
export async function applyPatch(ctx, repo, target, { action = 'cherry-pick' } = {}) {
  const cm = repo.objects[target];
  const B = commitFiles(repo, cm.parents[0] ?? null);
  const T = commitFiles(repo, target);
  const O = commitFiles(repo, headCommit(repo));
  const text = (h) => (h ? repo.objects[h].content : '');
  const label = `${short(target)} (${subject(cm.message)})`;
  const results = {};
  const lines = [];
  for (const p of [...new Set([...Object.keys(B), ...Object.keys(O), ...Object.keys(T)])].sort()) {
    const b = B[p]; const o = O[p]; const t = T[p];
    if (o === t || b === t) continue;
    if (b === o) { results[p] = { hash: t ?? null }; continue; }
    if (o && t) {
      lines.push(`Auto-merging ${p}`);
      const m = merge3(text(b), text(o), text(t), { ours: 'HEAD', theirs: label });
      if (!m.conflicts) results[p] = { hash: await putBlob(repo, m.text) };
      else {
        lines.push(`CONFLICT (${b ? 'content' : 'add/add'}): Merge conflict in ${p}`);
        results[p] = { conflict: { base: b ?? null, ours: o, theirs: t }, content: m.text };
      }
    } else {
      lines.push(`CONFLICT (modify/delete): ${p} deleted in ${o ? label : 'HEAD'} and modified in ${o ? 'HEAD' : label}.`);
      results[p] = { conflict: { base: b ?? null, ours: o ?? null, theirs: t ?? null }, content: text(o ?? t) };
    }
  }
  // まだ駅にしていない変更を上書きしない
  const wt = await worktreeHashes(ctx.files(repo));
  const dirty = Object.keys(results).filter((p) => repo.index[p] !== O[p] || wt[p] !== O[p]);
  if (dirty.length) {
    throw new GitError([
      `error: Your local changes to the following files would be overwritten by ${action}:`,
      ...dirty.map((p) => `\t${p}`),
      `Please commit your changes or stash them before you ${action}.`,
      'Aborting',
    ], 1);
  }
  const conflicts = [];
  for (const [p, r] of Object.entries(results)) {
    if (r.conflict) {
      conflicts.push(p);
      delete repo.index[p];
      repo.conflicts[p] = r.conflict;
      ctx.writeFile(repo, p, r.content);
    } else setPath(ctx, repo, p, r.hash);
  }
  return { conflicts, lines };
}

/** 当てた結果で、元の駅と同じメッセージ・作者の駅を建てる。変わりがなければ null */
async function commitPicked(ctx, repo, target, reflogMsg) {
  const tree = await writeIndexTree(repo);
  const head = headCommit(repo);
  const cm = repo.objects[target];
  // 元から空の駅（--allow-empty）は空のまま写す。当てた結果が空になった駅は建てない
  const wasEmpty = (cm.parents[0] ? repo.objects[cm.parents[0]].tree : null) === cm.tree;
  if (head && tree === repo.objects[head].tree && !wasEmpty) return null;
  const sig = ctx.sig();
  const hash = await putCommit(repo, { tree, parents: head ? [head] : [], author: cm.author, committer: sig, message: cm.message });
  moveHead(repo, hash, `${reflogMsg}: ${subject(cm.message)}`, sig.time);
  return hash;
}

/** 建てた駅の報告（[main 1a2b3c4] メッセージ） */
function report(ctx, repo, hash) {
  const cm = repo.objects[hash];
  ctx.out(`[${currentBranch(repo) ?? 'detached HEAD'} ${short(hash)}] ${subject(cm.message)}`);
  ctx.out(` Date: ${formatGitDate(cm.author)}`);
  const changes = changedPaths(commitFiles(repo, cm.parents[0] ?? null), commitFiles(repo, hash));
  formatStat(changes, blobReader(repo), { withFiles: false }).forEach((l) => ctx.out(l));
  formatModes(changes).forEach((l) => ctx.out(l));
}

/** 衝突のあとに git commit したとき（basic.js の commit から呼ぶ）：途中の駅の分を済ませた印を付ける */
export function afterCommit(repo) {
  const seq = repo.sequencer;
  if (!seq) return;
  seq.current = null;
  if (seq.kind === 'cherry-pick' && !seq.todo.length) repo.sequencer = null;
}

/** 衝突したあとに git commit で使う、元の駅のメッセージと作者 */
export function pendingCommit(repo) {
  const seq = repo.sequencer;
  if (!seq?.current) return null;
  const cm = repo.objects[seq.current];
  return { message: cm.message, author: cm.author, kind: seq.kind };
}

function needResolved(repo) {
  const left = Object.keys(repo.conflicts);
  if (!left.length) return;
  throw new GitError([
    ...left.map((p) => `${p}: needs merge`),
    'You must edit all merge conflicts and then',
    'mark them as resolved using git add',
  ], 1);
}

// ------------------------------------------------------------
// git cherry-pick <駅>…
//   ほかの札の駅を1つ選んで、今の札の上に写す（同じ変更の、新しい駅が建つ）
// ------------------------------------------------------------
export async function cherryPick(ctx, args) {
  const repo = ctx.needRepo();
  const { opts, rest } = parseArgs(args, {
    continue: 'flag', abort: 'flag', skip: 'flag', quit: 'flag', n: 'flag', 'no-commit': 'flag', x: 'flag', e: 'flag', edit: 'flag', m: 'value',
  });
  const seq = repo.sequencer;
  const none = () => new GitError(['error: no cherry-pick or revert in progress', 'fatal: cherry-pick failed'], 128);

  if (opts.abort || opts.quit) {
    if (seq?.kind !== 'cherry-pick') throw none();
    if (opts.abort) {
      resetFiles(ctx, repo, seq.origHead);
      if (headCommit(repo) !== seq.origHead) moveHead(repo, seq.origHead, 'cherry-pick: --abort', ctx.sig().time);
    }
    repo.sequencer = null;
    return 0;
  }
  if (opts.skip) {
    if (seq?.kind !== 'cherry-pick') throw none();
    resetFiles(ctx, repo, headCommit(repo));
    seq.current = null;
    return runPicks(ctx, repo);
  }
  if (opts.continue) {
    if (seq?.kind !== 'cherry-pick') throw none();
    needResolved(repo);
    if (seq.current) {
      const hash = await commitPicked(ctx, repo, seq.current, 'cherry-pick');
      if (hash) report(ctx, repo, hash);
      seq.current = null;
    }
    return runPicks(ctx, repo);
  }

  if (seq) {
    throw new GitError([`error: ${seq.kind} is already in progress`, `hint: try "git ${seq.kind} (--continue | --abort | --skip)"`, 'fatal: cherry-pick failed'], 128);
  }
  if (!rest.length) throw new GitError('usage: git cherry-pick [--edit] [-n] [-m <parent-number>] [-x] <commit>...', 129);
  if (Object.keys(repo.conflicts).length || repo.mergeHead) {
    throw new GitError(['error: Cherry-picking is not possible because you have unmerged files.', "hint: Fix them up in the work tree, and then use 'git add/rm <file>'", 'fatal: cherry-pick failed'], 128);
  }
  if (!headCommit(repo)) throw new GitError("fatal: bad revision 'HEAD'", 128);
  const noCommit = opts.n || opts['no-commit'];
  if (!noCommit && indexDirty(repo)) {
    throw new GitError(['error: your local changes would be overwritten by cherry-pick.', 'hint: commit your changes or stash them to proceed.', 'fatal: cherry-pick failed'], 128);
  }
  const targets = [];
  for (const spec of rest) {
    const range = spec.match(/^(.+)\.\.(.+)$/);
    if (range) {
      const from = resolveRev(repo, range[1]);
      const to = resolveRev(repo, range[2]);
      if (!from || !to) throw new GitError(`fatal: bad revision '${spec}'`, 128);
      const skip = ancestors(repo, from);
      targets.push(...[...ancestors(repo, to)].filter((h) => !skip.has(h)).sort((a, b) => repo.order[a] - repo.order[b]));
      continue;
    }
    const h = resolveRev(repo, spec);
    if (!h) throw new GitError(`fatal: bad revision '${spec}'`, 128);
    targets.push(h);
  }
  for (const t of targets) {
    if (repo.objects[t].parents.length > 1) throw new GitError([`error: commit ${t} is a merge but no -m option was given.`, 'fatal: cherry-pick failed'], 128);
  }
  if (noCommit) {
    for (const t of targets) {
      const r = await applyPatch(ctx, repo, t);
      r.lines.forEach((l) => ctx.out(l));
      if (r.conflicts.length) return 1;
    }
    return 0;
  }
  repo.sequencer = { kind: 'cherry-pick', current: null, todo: targets, origHead: headCommit(repo) };
  return runPicks(ctx, repo);
}

async function runPicks(ctx, repo) {
  const seq = repo.sequencer;
  while (seq.todo.length) {
    const t = seq.todo.shift();
    const r = await applyPatch(ctx, repo, t);
    r.lines.forEach((l) => ctx.out(l));
    const subj = subject(repo.objects[t].message);
    if (r.conflicts.length) {
      seq.current = t;
      ctx.err(`error: could not apply ${short(t)}... ${subj}`);
      ['hint: After resolving the conflicts, mark them with',
        'hint: "git add/rm <pathspec>", then run',
        'hint: "git cherry-pick --continue".',
        'hint: You can instead skip this commit with "git cherry-pick --skip".',
        'hint: To abort and get back to the state before "git cherry-pick",',
        'hint: run "git cherry-pick --abort".'].forEach((l) => ctx.err(l));
      return 1;
    }
    const hash = await commitPicked(ctx, repo, t, 'cherry-pick');
    if (hash) report(ctx, repo, hash);
    else ctx.out(`（模型）${short(t)}「${subj}」の変更は、もう入っています。駅は建てませんでした。`);
  }
  repo.sequencer = null;
  return 0;
}

// ------------------------------------------------------------
// git rebase <土台>
//   今の札の駅を、土台の札の先に付け替える（線路の付け替え）。駅は建て直しになり、駅番号が変わる。
//   対話式（-i）は扱わない。合流駅は付け替えない（本物の既定と同じく、まっすぐにする）。
// ------------------------------------------------------------

/** 変更の中身（patch）の目印。同じ変更が土台の側にもあれば、付け替えずに飛ばす */
function patchKey(repo, hash) {
  const cm = repo.objects[hash];
  const changes = changedPaths(commitFiles(repo, cm.parents[0] ?? null), commitFiles(repo, hash));
  return changes.length ? JSON.stringify(changes) : null;
}

export async function rebase(ctx, args) {
  const repo = ctx.needRepo();
  const { opts, rest } = parseArgs(args, {
    continue: 'flag', abort: 'flag', skip: 'flag', quit: 'flag', i: 'flag', interactive: 'flag', onto: 'value', q: 'flag',
  });
  const seq = repo.sequencer;
  const none = () => new GitError('fatal: No rebase in progress?', 128);

  if (opts.i || opts.interactive) {
    throw new GitError('（模型）対話式の rebase（-i）は扱いません。駅をまとめたいときは、git reset --soft で戻して建て直すか、申請書の Squash でまとめます。', 1);
  }
  if (opts.abort || opts.quit) {
    if (seq?.kind !== 'rebase') throw none();
    if (opts.abort) {
      resetFiles(ctx, repo, seq.origHead);
      const time = ctx.sig().time;
      if (seq.headRef) {
        repo.head = `ref: ${seq.headRef}`;
        logHead(repo, seq.origHead, seq.origHead, `rebase (abort): returning to ${seq.headRef}`, time);
      } else moveHead(repo, seq.origHead, 'rebase (abort)', time);
    }
    repo.sequencer = null;
    return 0;
  }
  if (opts.skip) {
    if (seq?.kind !== 'rebase') throw none();
    resetFiles(ctx, repo, headCommit(repo));
    seq.current = null;
    return runRebase(ctx, repo);
  }
  if (opts.continue) {
    if (seq?.kind !== 'rebase') throw none();
    needResolved(repo);
    if (seq.current) {
      await commitPicked(ctx, repo, seq.current, 'rebase (continue)');
      seq.current = null;
    }
    return runRebase(ctx, repo);
  }

  if (seq) {
    throw new GitError([
      'fatal: It seems that there is already a rebase-merge directory, and',
      'I wonder if you are in the middle of another rebase.  If that is the',
      'case, please try',
      '\tgit rebase (--continue | --abort | --skip)',
    ], 128);
  }
  if (repo.mergeHead || Object.keys(repo.conflicts).length) {
    throw new GitError(['error: cannot rebase: You have unmerged files.', 'error: Please commit or stash them.'], 1);
  }
  // git rebase 土台 札：先に札に乗り換える
  if (rest[1]) {
    const code = await ctx.git(['switch', rest[1]]);
    if (code !== 0) return code;
  }
  const branch = currentBranch(repo);
  let upstreamName = opts.onto ?? rest[0];
  if (!upstreamName) {
    const up = upstreamOf(repo, branch);
    if (!up) {
      throw new GitError([
        'There is no tracking information for the current branch.',
        'Please specify which branch you want to rebase against.',
        'See git-rebase(1) for details.',
        '',
        '    git rebase \'<branch>\'',
        '',
      ], 1);
    }
    upstreamName = up.name;
  }
  const onto = resolveRev(repo, upstreamName);
  if (!onto) throw new GitError(`fatal: invalid upstream '${upstreamName}'`, 128);
  const head = headCommit(repo);
  if (!head) throw new GitError("fatal: invalid upstream 'HEAD'", 128);
  if (indexDirty(repo)) throw new GitError(['error: cannot rebase: Your index contains uncommitted changes.', 'error: Please commit or stash them.'], 1);
  if (await worktreeDirty(ctx, repo)) throw new GitError(['error: cannot rebase: You have unstaged changes.', 'error: Please commit or stash them.'], 1);

  if (isAncestor(repo, onto, head)) {
    ctx.out(`Current branch ${branch ?? 'HEAD'} is up to date.`);
    return 0;
  }
  const mine = [...ancestors(repo, head)].filter((h) => !ancestors(repo, onto).has(h));
  const theirs = [...ancestors(repo, onto)].filter((h) => !ancestors(repo, head).has(h));
  const upstreamKeys = new Set(theirs.filter((h) => repo.objects[h].parents.length === 1).map((h) => patchKey(repo, h)).filter(Boolean));
  const todo = [];
  for (const h of mine.sort((a, b) => repo.order[a] - repo.order[b])) {
    if (repo.objects[h].parents.length > 1) continue;
    if (upstreamKeys.has(patchKey(repo, h))) {
      ctx.err(`warning: skipped previously applied commit ${short(h)}`);
      continue;
    }
    todo.push(h);
  }

  // 土台の駅に、札なしで乗る（rebase の途中は札なし運行）
  await switchTree(ctx, repo, onto, { action: 'rebase' });
  repo.origHead = head;
  repo.head = onto;
  logHead(repo, head, onto, `rebase (start): checkout ${upstreamName}`, ctx.sig().time);
  repo.sequencer = {
    kind: 'rebase', current: null, todo, origHead: head, headRef: branch ? headRefOf(branch) : null, headName: branch,
    onto, total: todo.length, done: 0,
  };
  return runRebase(ctx, repo);
}

const headRefOf = (branch) => `refs/heads/${branch}`;

async function runRebase(ctx, repo) {
  const seq = repo.sequencer;
  while (seq.todo.length) {
    const t = seq.todo.shift();
    seq.done++;
    const r = await applyPatch(ctx, repo, t, { action: 'rebase' });
    r.lines.forEach((l) => ctx.out(l));
    if (r.conflicts.length) {
      seq.current = t;
      const subj = subject(repo.objects[t].message);
      ctx.err(`error: could not apply ${short(t)}... ${subj}`);
      ['hint: Resolve all conflicts manually, mark them as resolved with',
        'hint: "git add/rm <conflicted_files>", then run "git rebase --continue".',
        'hint: You can instead skip this commit: run "git rebase --skip".',
        'hint: To abort and get back to the state before "git rebase", run "git rebase --abort".'].forEach((l) => ctx.err(l));
      ctx.err(`Could not apply ${short(t)}... ${subj}`);
      return 1;
    }
    await commitPicked(ctx, repo, t, 'rebase (pick)');
  }
  // 終わり：札を新しい先頭へ動かし、札に乗り直す
  const tip = headCommit(repo);
  const time = ctx.sig().time;
  if (seq.headRef) {
    repo.refs[seq.headRef] = tip;
    repo.head = `ref: ${seq.headRef}`;
    logHead(repo, tip, tip, `rebase (finish): returning to ${seq.headRef}`, time);
    ctx.out(`Successfully rebased and updated ${seq.headRef}.`);
  } else {
    ctx.out('Successfully rebased and updated detached HEAD.');
  }
  repo.sequencer = null;
  return 0;
}

export { headRef };
