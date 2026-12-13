// 模型の Git：取り消し（restore・reset）と運行記録（reflog）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run, runAll, repoOf, readFile, withFirstCommit } from './helpers.js';
import { headCommit, resolveRev } from '../../games/branchline/js/git/repo.js';

/** 3つのコミット（first・two・three）を積んだところ */
async function threeCommits() {
  const sb = await withFirstCommit();
  await runAll(sb, ['echo two >> a.txt', 'git commit -am two', 'echo three >> a.txt', 'git commit -am three']);
  return sb;
}

// ------------------------------------------------------------
// restore
// ------------------------------------------------------------
test('restore：まだ add していない変更を捨てる', async () => {
  const sb = await withFirstCommit();
  await run(sb, 'echo broken > a.txt');
  const r = await run(sb, 'git restore a.txt');
  assert.equal(r.text, '');
  assert.equal(readFile(sb, 'a.txt'), 'hello\n');
});

test('restore --staged：add を取り消す（作業フォルダはそのまま）', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['echo more >> a.txt', 'echo b > b.txt', 'git add .']);
  await run(sb, 'git restore --staged a.txt b.txt');
  assert.equal((await run(sb, 'git status -s')).text, ' M a.txt\n?? b.txt');
  assert.equal(readFile(sb, 'a.txt'), 'hello\nmore\n');
});

test('restore --source：昔の駅の中身を取り出す', async () => {
  const sb = await threeCommits();
  await run(sb, 'git restore --source=HEAD~2 a.txt');
  assert.equal(readFile(sb, 'a.txt'), 'hello\n');
  assert.equal((await run(sb, 'git status -s')).text, ' M a.txt');
});

test('restore：知らない名前と、衝突中のファイル', async () => {
  const sb = await withFirstCommit();
  const r = await run(sb, 'git restore nothing.txt');
  assert.equal(r.text, "error: pathspec 'nothing.txt' did not match any file(s) known to git");
});

// ------------------------------------------------------------
// reset の3つの強さ
// ------------------------------------------------------------
test('reset --soft：札だけ戻す。変更はステージに残る', async () => {
  const sb = await threeCommits();
  const repo = repoOf(sb);
  const two = resolveRev(repo, 'HEAD~1');
  const r = await run(sb, 'git reset --soft HEAD~1');
  assert.equal(r.text, '');
  assert.equal(headCommit(repo), two);
  assert.equal(repo.refs['refs/heads/main'], two, '札（main）も一緒に戻る');
  assert.equal((await run(sb, 'git status -s')).text, 'M  a.txt');
  assert.equal(readFile(sb, 'a.txt'), 'hello\ntwo\nthree\n');
});

test('reset（--mixed）：札とステージを戻す。変更は作業フォルダに残る', async () => {
  const sb = await threeCommits();
  const r = await run(sb, 'git reset HEAD~1');
  assert.equal(r.text, 'Unstaged changes after reset:\nM\ta.txt');
  assert.equal((await run(sb, 'git status -s')).text, ' M a.txt');
  assert.equal(readFile(sb, 'a.txt'), 'hello\ntwo\nthree\n');
});

test('reset --hard：作業フォルダまで戻す（変更は消える）', async () => {
  const sb = await threeCommits();
  await run(sb, 'echo junk >> a.txt');
  const r = await run(sb, 'git reset --hard HEAD~2');
  assert.equal(r.text, `HEAD is now at ${headCommit(repoOf(sb)).slice(0, 7)} first`);
  assert.equal(readFile(sb, 'a.txt'), 'hello\n');
  assert.equal((await run(sb, 'git status')).text, 'On branch main\nnothing to commit, working tree clean');
});

test('reset --hard：あとから足したファイルは消え、追跡していないファイルは残る', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['echo b > b.txt', 'git add .', 'git commit -m b', 'echo u > untracked.txt']);
  await run(sb, 'git reset --hard HEAD~1');
  assert.equal(readFile(sb, 'b.txt'), undefined);
  assert.equal(readFile(sb, 'untracked.txt'), 'u\n');
});

test('reset <file>：そのファイルの add だけ取り消す', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['echo more >> a.txt', 'echo b > b.txt', 'git add .']);
  const r = await run(sb, 'git reset a.txt');
  assert.equal(r.text, 'Unstaged changes after reset:\nM\ta.txt');
  assert.equal((await run(sb, 'git status -s')).text, ' M a.txt\nA  b.txt');
});

test('reset --hard で合流の途中をやめられる', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, [
    'git switch -c feature', 'echo F > a.txt', 'git commit -am f',
    'git switch main', 'echo M > a.txt', 'git commit -am m',
  ]);
  await run(sb, 'git merge feature');
  const repo = repoOf(sb);
  assert.ok(repo.mergeHead);
  assert.equal((await run(sb, 'git reset --soft')).text, 'fatal: Cannot do a soft reset in the middle of a merge.');
  await run(sb, 'git reset --hard');
  assert.equal(repo.mergeHead, null);
  assert.equal(readFile(sb, 'a.txt'), 'M\n');
});

// ------------------------------------------------------------
// reflog（運行記録）で消えた駅を救う
// ------------------------------------------------------------
test('reflog：HEAD が通った駅を新しい順に並べる', async () => {
  const sb = await threeCommits();
  await runAll(sb, ['git switch -c side', 'git switch main', 'git reset --hard HEAD~1']);
  const r = await run(sb, 'git reflog');
  const msgs = r.text.split('\n').map((l) => l.replace(/^[0-9a-f]{7}( \([^)]*\))? /, ''));
  assert.deepEqual(msgs, [
    'HEAD@{0}: reset: moving to HEAD~1',
    'HEAD@{1}: checkout: moving from side to main',
    'HEAD@{2}: checkout: moving from main to side',
    'HEAD@{3}: commit: three',
    'HEAD@{4}: commit: two',
    'HEAD@{5}: commit (initial): first',
  ]);
  assert.match(r.text.split('\n')[0], /^[0-9a-f]{7} \(HEAD -> main\) HEAD@\{0\}/);
});

test('reflog：reset --hard で消した駅を HEAD@{1} で救う', async () => {
  const sb = await threeCommits();
  const repo = repoOf(sb);
  const three = headCommit(repo);
  await run(sb, 'git reset --hard HEAD~2');
  assert.equal(readFile(sb, 'a.txt'), 'hello\n');
  assert.equal(resolveRev(repo, 'HEAD@{1}'), three);
  const r = await run(sb, 'git reset --hard HEAD@{1}');
  assert.equal(r.text, `HEAD is now at ${three.slice(0, 7)} three`);
  assert.equal(readFile(sb, 'a.txt'), 'hello\ntwo\nthree\n');
});

test('reflog：消した札の駅を、運行記録のハッシュから札を作り直して救う', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['git switch -c feature', 'echo f > f.txt', 'git add .', 'git commit -m "feature work"', 'git switch main', 'git branch -D feature']);
  const r = await run(sb, 'git reflog');
  const line = r.text.split('\n').find((l) => l.includes('commit: feature work'));
  const hash = line.slice(0, 7);
  await run(sb, `git branch feature ${hash}`);
  await run(sb, 'git switch feature');
  assert.equal(readFile(sb, 'f.txt'), 'f\n');
});

test('ORIG_HEAD：reset の前の位置を覚えている', async () => {
  const sb = await threeCommits();
  const repo = repoOf(sb);
  const three = headCommit(repo);
  await run(sb, 'git reset --hard HEAD~1');
  assert.equal(repo.origHead, three);
  await run(sb, 'git reset --hard ORIG_HEAD');
  assert.equal(headCommit(repo), three);
});

test('コミットの指定：~ と ^ と短いハッシュ', async () => {
  const sb = await threeCommits();
  const repo = repoOf(sb);
  const head = headCommit(repo);
  const first = repo.objects[repo.objects[head].parents[0]].parents[0];
  assert.equal(resolveRev(repo, 'HEAD~2'), first);
  assert.equal(resolveRev(repo, 'HEAD^^'), first);
  assert.equal(resolveRev(repo, 'main~2'), first);
  assert.equal(resolveRev(repo, first.slice(0, 7)), first);
  assert.equal(resolveRev(repo, 'HEAD~3'), null);
  assert.equal(resolveRev(repo, 'nothing'), null);
  const r = await run(sb, 'git log HEAD~9');
  assert.match(r.text, /^fatal: ambiguous argument 'HEAD~9': unknown revision or path not in the working tree\./);
});
