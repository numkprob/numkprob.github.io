// ============================================================
// 合流：git merge（早送り・3方向・衝突。3章）
// ============================================================

import { putBlob, putCommit } from '../objects.js';
import {
  GitError, headCommit, currentBranch, resolveRev, branchHash, isAncestor, mergeBase, commitFiles,
  moveHead, short, worktreeHashes, writeIndexTree,
} from '../repo.js';
import { merge3 } from '../textdiff.js';
import {
  parseArgs, switchTree, changedPaths, formatStat, formatModes, blobReader, setPath,
} from './common.js';

export async function merge(ctx, args) {
  const repo = ctx.needRepo();
  const { opts, rest } = parseArgs(args, {
    'no-ff': 'flag', 'ff-only': 'flag', ff: 'flag', m: 'value', message: 'value', abort: 'flag', continue: 'flag', 'no-edit': 'flag',
  });

  if (opts.abort) {
    if (!repo.mergeHead) throw new GitError('fatal: There is no merge to abort (MERGE_HEAD missing).', 128);
    const head = headCommit(repo);
    const files = commitFiles(repo, head);
    // ステージと作業フォルダを、合流を始める前（HEAD）の形に戻す
    const paths = new Set([...Object.keys(repo.index), ...Object.keys(repo.conflicts), ...Object.keys(files)]);
    for (const p of paths) setPath(ctx, repo, p, files[p] ?? null);
    repo.conflicts = {};
    repo.mergeHead = null;
    repo.mergeMsg = null;
    repo.mergeLabel = null;
    return 0;
  }
  if (opts.continue) {
    if (!repo.mergeHead) throw new GitError('fatal: There is no merge in progress (MERGE_HEAD missing).', 128);
    return ctx.git(['commit']);
  }

  if (Object.keys(repo.conflicts).length) {
    throw new GitError([
      'error: Merging is not possible because you have unmerged files.',
      "hint: Fix them up in the work tree, and then use 'git add/rm <file>'",
      'hint: as appropriate to mark resolution and make a commit.',
      'fatal: Exiting because of an unresolved conflict.',
    ], 128);
  }
  if (repo.mergeHead) {
    throw new GitError(['fatal: You have not concluded your merge (MERGE_HEAD exists).', 'Please, commit your changes before you merge.'], 128);
  }
  const name = rest[0];
  if (!name) throw new GitError('fatal: No remote for the current branch.', 128);
  const target = resolveRev(repo, name);
  if (!target) throw new GitError(`merge: ${name} - not something we can merge`, 1);

  const head = headCommit(repo);
  const sig = ctx.sig();

  // 何もすることがない
  if (head && isAncestor(repo, target, head)) {
    ctx.out('Already up to date.');
    return 0;
  }

  // 早送り：札を先へ進めるだけ（新しい駅は建たない）
  if (!head || (isAncestor(repo, head, target) && !opts['no-ff'])) {
    await switchTree(ctx, repo, target, { action: 'merge' });
    moveHead(repo, target, `merge ${name}: Fast-forward`, sig.time);
    repo.origHead = head;
    if (head) ctx.out(`Updating ${short(head)}..${short(target)}`);
    ctx.out('Fast-forward');
    const changes = changedPaths(commitFiles(repo, head), commitFiles(repo, target));
    if (changes.length) {
      formatStat(changes, blobReader(repo)).forEach((l) => ctx.out(l));
      formatModes(changes).forEach((l) => ctx.out(l));
    }
    return 0;
  }
  if (opts['ff-only']) throw new GitError('fatal: Not possible to fast-forward, aborting.', 128);

  // 3方向の合流：共通の祖先（base）・こちら（HEAD）・あちら（target）を比べる
  const baseHash = mergeBase(repo, head, target);
  const B = commitFiles(repo, baseHash);
  const O = commitFiles(repo, head);
  const T = commitFiles(repo, target);
  const paths = [...new Set([...Object.keys(B), ...Object.keys(O), ...Object.keys(T)])].sort();
  const text = (h) => (h ? repo.objects[h].content : '');

  const results = {}; // path → { hash } か { conflict: {…}, content, message }
  const messages = [];
  for (const p of paths) {
    const b = B[p];
    const o = O[p];
    const t = T[p];
    if (o === t || b === t) continue;            // あちらは変えていない（こちらのまま）
    if (b === o) { results[p] = { hash: t ?? null }; continue; } // こちらは変えていない（あちらの形にする）
    if (o && t) {
      messages.push(`Auto-merging ${p}`);
      const m = merge3(text(b), text(o), text(t), { ours: 'HEAD', theirs: name });
      if (m.conflicts === 0) {
        results[p] = { hash: await putBlob(repo, m.text) };
      } else {
        messages.push(`CONFLICT (${b ? 'content' : 'add/add'}): Merge conflict in ${p}`);
        results[p] = { conflict: { base: b ?? null, ours: o, theirs: t }, content: m.text };
      }
    } else if (o) {
      messages.push(`CONFLICT (modify/delete): ${p} deleted in ${name} and modified in HEAD.  Version HEAD of ${p} left in tree.`);
      results[p] = { conflict: { base: b, ours: o, theirs: null }, content: text(o) };
    } else {
      messages.push(`CONFLICT (modify/delete): ${p} deleted in HEAD and modified in ${name}.  Version ${name} of ${p} left in tree.`);
      results[p] = { conflict: { base: b, ours: null, theirs: t }, content: text(t) };
    }
  }

  // まだコミットしていない変更を上書きしないか確かめる
  const files = ctx.files(repo);
  const wt = await worktreeHashes(files);
  const dirty = [];
  const untracked = [];
  for (const p of Object.keys(results)) {
    if (p in O) {
      if (repo.index[p] !== O[p] || wt[p] !== O[p]) dirty.push(p);
    } else if (repo.index[p] !== undefined) dirty.push(p);
    else if (wt[p] !== undefined) untracked.push(p);
  }
  if (dirty.length) {
    throw new GitError([
      'error: Your local changes to the following files would be overwritten by merge:',
      ...dirty.map((p) => `\t${p}`),
      'Please commit your changes or stash them before you merge.',
      'Aborting',
    ], 1);
  }
  if (untracked.length) {
    throw new GitError([
      'error: The following untracked working tree files would be overwritten by merge:',
      ...untracked.map((p) => `\t${p}`),
      'Please move or remove them before you merge.',
      'Aborting',
    ], 1);
  }

  const cur = currentBranch(repo);
  const isBranch = !!branchHash(repo, name);
  const into = cur && cur !== 'main' && cur !== 'master' ? ` into ${cur}` : '';
  let defaultMsg = isBranch ? `Merge branch '${name}'${into}` : `Merge commit '${name}'${into}`;
  if (!isBranch && repo.refs[`refs/remotes/${name}`]) defaultMsg = `Merge remote-tracking branch '${name}'${into}`;
  const message = opts.m ?? opts.message ?? defaultMsg;

  // 結果を書き込む
  let conflicted = false;
  for (const [p, r] of Object.entries(results)) {
    if (r.conflict) {
      conflicted = true;
      delete repo.index[p];
      repo.conflicts[p] = r.conflict;
      ctx.writeFile(repo, p, r.content);
    } else {
      setPath(ctx, repo, p, r.hash);
    }
  }
  messages.forEach((l) => ctx.out(l));

  if (conflicted) {
    repo.mergeHead = target;
    repo.mergeMsg = message;
    repo.mergeLabel = name;
    repo.origHead = head;
    ctx.out('Automatic merge failed; fix conflicts and then commit the result.');
    return 1;
  }

  // 衝突がなければ、合流駅（親が2つあるコミット）を建てる
  const tree = await writeIndexTree(repo);
  const hash = await putCommit(repo, { tree, parents: [head, target], author: sig, committer: sig, message: `${message}\n` });
  repo.origHead = head;
  moveHead(repo, hash, `merge ${name}: Merge made by the 'ort' strategy.`, sig.time);
  ctx.out("Merge made by the 'ort' strategy.");
  const changes = changedPaths(O, commitFiles(repo, hash));
  if (changes.length) {
    formatStat(changes, blobReader(repo)).forEach((l) => ctx.out(l));
    formatModes(changes).forEach((l) => ctx.out(l));
  }
  return 0;
}
