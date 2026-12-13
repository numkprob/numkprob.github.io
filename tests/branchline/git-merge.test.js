// 模型の Git：合流（早送り・3方向）と衝突
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeSandbox, run, runAll, repoOf, readFile, withFirstCommit } from './helpers.js';
import { headCommit } from '../../games/branchline/js/git/repo.js';
import { merge3 } from '../../games/branchline/js/git/textdiff.js';

// ------------------------------------------------------------
// 行ごとの3方向の合流（merge3）
// ------------------------------------------------------------
test('merge3：片方だけが変えた所は、その変更を取る', () => {
  const base = 'a\nb\nc\n';
  assert.deepEqual(merge3(base, 'A\nb\nc\n', base), { text: 'A\nb\nc\n', conflicts: 0 });
  assert.deepEqual(merge3(base, base, 'a\nb\nC\n'), { text: 'a\nb\nC\n', conflicts: 0 });
});

test('merge3：離れた所を両方が変えたら、両方の変更が入る', () => {
  const base = '1\n2\n3\n4\n5\n';
  const r = merge3(base, 'ONE\n2\n3\n4\n5\n', '1\n2\n3\n4\nFIVE\n');
  assert.deepEqual(r, { text: 'ONE\n2\n3\n4\nFIVE\n', conflicts: 0 });
});

test('merge3：両方が同じ変更をしたら衝突しない', () => {
  assert.deepEqual(merge3('a\n', 'b\n', 'b\n'), { text: 'b\n', conflicts: 0 });
});

test('merge3：同じ行を別々に変えたら衝突の印を入れる', () => {
  const r = merge3('x\nsame\ny\n', 'x\nOURS\ny\n', 'x\nTHEIRS\ny\n', { ours: 'HEAD', theirs: 'feature' });
  assert.equal(r.conflicts, 1);
  assert.equal(r.text, 'x\n<<<<<<< HEAD\nOURS\n=======\nTHEIRS\n>>>>>>> feature\ny\n');
});

test('merge3：最後の行に改行がなくても、印は行の頭に来る', () => {
  const r = merge3('a', 'b', 'c', { theirs: 't' });
  assert.equal(r.text, '<<<<<<< HEAD\nb\n=======\nc\n>>>>>>> t\n');
});

// ------------------------------------------------------------
// git merge
// ------------------------------------------------------------
test('merge：早送り（札を進めるだけ。新しい駅は建たない）', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['git switch -c feature', 'echo f > f.txt', 'git add .', 'git commit -m f', 'git switch main']);
  const repo = repoOf(sb);
  const featureTip = repo.refs['refs/heads/feature'];
  const count = Object.keys(repo.order).length;
  const r = await run(sb, 'git merge feature');
  assert.match(r.text, /^Updating [0-9a-f]{7}\.\.[0-9a-f]{7}\nFast-forward\n f\.txt \| 1 \+\n 1 file changed, 1 insertion\(\+\)\n create mode 100644 f\.txt$/);
  assert.equal(headCommit(repo), featureTip);
  assert.equal(Object.keys(repo.order).length, count, '駅は増えない');
  assert.equal(readFile(sb, 'f.txt'), 'f\n');
  assert.equal(repo.reflog.at(-1).msg, 'merge feature: Fast-forward');
  assert.equal((await run(sb, 'git merge feature')).text, 'Already up to date.');
});

test('merge --no-ff：早送りできても合流駅を建てる', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['git switch -c feature', 'echo f > f.txt', 'git add .', 'git commit -m f', 'git switch main']);
  const r = await run(sb, 'git merge --no-ff feature');
  assert.match(r.text, /^Merge made by the 'ort' strategy\./);
  const repo = repoOf(sb);
  assert.equal(repo.objects[headCommit(repo)].parents.length, 2);
});

test('merge：3方向の合流（親が2つの駅ができる）', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, [
    'git switch -c feature', 'echo f > f.txt', 'git add .', 'git commit -m f',
    'git switch main', 'echo m > m.txt', 'git add .', 'git commit -m m',
  ]);
  const repo = repoOf(sb);
  const main = headCommit(repo);
  const feature = repo.refs['refs/heads/feature'];
  const r = await run(sb, 'git merge feature');
  assert.equal(r.text, "Merge made by the 'ort' strategy.\n f.txt | 1 +\n 1 file changed, 1 insertion(+)\n create mode 100644 f.txt");
  const merged = repo.objects[headCommit(repo)];
  assert.deepEqual(merged.parents, [main, feature]);
  assert.equal(merged.message, "Merge branch 'feature'\n");
  assert.equal(repo.origHead, main);
  // main 以外への合流なら "into <ブランチ>" が付く
  await runAll(sb, ['git switch -c dev feature', 'git switch -c topic', 'echo t > t.txt', 'git add .', 'git commit -m t', 'git switch dev', 'echo d > d.txt', 'git add .', 'git commit -m d']);
  await run(sb, 'git merge topic');
  assert.equal(repo.objects[headCommit(repo)].message, "Merge branch 'topic' into dev\n");
});

test('merge：同じファイルの別の場所を変えたなら、自動で合わせる', async () => {
  const sb = makeSandbox();
  await runAll(sb, [
    'git init', 'echo -e "1\\n2\\n3\\n4\\n5" > a.txt', 'git add .', 'git commit -m base',
    'git switch -c feature', 'echo -e "1\\n2\\n3\\n4\\nFIVE" > a.txt', 'git commit -am five',
    'git switch main', 'echo -e "ONE\\n2\\n3\\n4\\n5" > a.txt', 'git commit -am one',
  ]);
  const r = await run(sb, 'git merge feature');
  assert.match(r.text, /^Auto-merging a\.txt\nMerge made by the 'ort' strategy\./);
  assert.equal(readFile(sb, 'a.txt'), 'ONE\n2\n3\n4\nFIVE\n');
});

/** main と feature が a.txt の同じ行を別々に変えた状態 */
async function conflictSetup() {
  const sb = makeSandbox();
  await runAll(sb, [
    'git init', 'echo -e "line1\\nline2\\nline3" > a.txt', 'git add .', 'git commit -m base',
    'git switch -c feature', 'echo -e "line1\\nFEATURE\\nline3" > a.txt', 'git commit -am feature',
    'git switch main', 'echo -e "line1\\nMAIN\\nline3" > a.txt', 'git commit -am main',
  ]);
  return sb;
}

test('衝突：印が入り、status と prompt が合流の途中を示す。コミットはできない', async () => {
  const sb = await conflictSetup();
  const repo = repoOf(sb);
  const r = await run(sb, 'git merge feature');
  assert.equal(r.code, 1);
  assert.equal(r.text, [
    'Auto-merging a.txt',
    'CONFLICT (content): Merge conflict in a.txt',
    'Automatic merge failed; fix conflicts and then commit the result.',
  ].join('\n'));
  assert.equal(readFile(sb, 'a.txt'), 'line1\n<<<<<<< HEAD\nMAIN\n=======\nFEATURE\n>>>>>>> feature\nline3\n');
  assert.equal(repo.mergeHead, repo.refs['refs/heads/feature']);
  assert.equal(repo.index['a.txt'], undefined);
  assert.equal(sb.prompt().branch, 'main|MERGING');

  const st = await run(sb, 'git status');
  assert.equal(st.text, [
    'On branch main',
    'You have unmerged paths.',
    '  (fix conflicts and run "git commit")',
    '  (use "git merge --abort" to abort the merge)',
    '',
    'Unmerged paths:',
    '  (use "git add <file>..." to mark resolution)',
    '\tboth modified:   a.txt',
    '',
    'no changes added to commit (use "git add" and/or "git commit -a")',
  ].join('\n'));
  assert.equal((await run(sb, 'git status -s')).text, 'UU a.txt');

  const c = await run(sb, 'git commit -m x');
  assert.equal(c.code, 128);
  assert.match(c.text, /^error: Committing is not possible because you have unmerged files\./);
  const m = await run(sb, 'git merge feature');
  assert.match(m.text, /^error: Merging is not possible because you have unmerged files\./);
  const sw = await run(sb, 'git switch feature');
  assert.equal(sw.text, 'error: you need to resolve your current index first\na.txt: needs merge');
});

test('衝突を解く：直して add → commit で合流駅（メッセージは自動）', async () => {
  const sb = await conflictSetup();
  const repo = repoOf(sb);
  const main = headCommit(repo);
  await run(sb, 'git merge feature');
  sb.writeFile('/home/trainee/practice/a.txt', 'line1\nBOTH\nline3\n'); // エディタで直したところ
  await run(sb, 'git add a.txt');
  const st = await run(sb, 'git status');
  assert.match(st.text, /All conflicts fixed but you are still merging\./);
  const r = await run(sb, 'git commit');
  assert.match(r.text, /^\[main [0-9a-f]{7}\] Merge branch 'feature'$/);
  const cm = repo.objects[headCommit(repo)];
  assert.deepEqual(cm.parents, [main, repo.refs['refs/heads/feature']]);
  assert.equal(repo.mergeHead, null);
  assert.equal(repo.reflog.at(-1).msg, "commit (merge): Merge branch 'feature'");
  assert.equal((await run(sb, 'git status')).text, 'On branch main\nnothing to commit, working tree clean');
});

test('merge --abort：合流をやめて、始める前に戻す', async () => {
  const sb = await conflictSetup();
  const repo = repoOf(sb);
  const before = headCommit(repo);
  await run(sb, 'git merge feature');
  const r = await run(sb, 'git merge --abort');
  assert.equal(r.code, 0);
  assert.equal(readFile(sb, 'a.txt'), 'line1\nMAIN\nline3\n');
  assert.equal(headCommit(repo), before);
  assert.equal(repo.mergeHead, null);
  assert.deepEqual(repo.conflicts, {});
  assert.equal((await run(sb, 'git merge --abort')).text, 'fatal: There is no merge to abort (MERGE_HEAD missing).');
});

test('衝突：両方で新しく作った同じ名前のファイル（add/add）', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, [
    'git switch -c feature', 'echo theirs > b.txt', 'git add .', 'git commit -m b1',
    'git switch main', 'echo ours > b.txt', 'git add .', 'git commit -m b2',
  ]);
  const r = await run(sb, 'git merge feature');
  assert.match(r.text, /CONFLICT \(add\/add\): Merge conflict in b\.txt/);
  assert.equal(readFile(sb, 'b.txt'), '<<<<<<< HEAD\nours\n=======\ntheirs\n>>>>>>> feature\n');
  assert.equal((await run(sb, 'git status -s')).text, 'AA b.txt');
});

test('衝突：片方が消して、片方が変えた（modify/delete）', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, [
    'git switch -c feature', 'git rm -q a.txt', 'git commit -m del',
    'git switch main', 'echo more >> a.txt', 'git commit -am edit',
  ]);
  const r = await run(sb, 'git merge feature');
  assert.match(r.text, /CONFLICT \(modify\/delete\): a\.txt deleted in feature and modified in HEAD\.  Version HEAD of a\.txt left in tree\./);
  assert.equal(readFile(sb, 'a.txt'), 'hello\nmore\n');
  assert.equal((await run(sb, 'git status -s')).text, 'UD a.txt');
  // 消すほうに決める
  await runAll(sb, ['git rm -q a.txt', 'git commit']);
  assert.equal(readFile(sb, 'a.txt'), undefined);
});

test('merge：変えるファイルにコミットしていない変更があれば始めない', async () => {
  const sb = await conflictSetup();
  await run(sb, 'echo local >> a.txt');
  const r = await run(sb, 'git merge feature');
  assert.equal(r.code, 1);
  assert.equal(r.text, [
    'error: Your local changes to the following files would be overwritten by merge:',
    '\ta.txt',
    'Please commit your changes or stash them before you merge.',
    'Aborting',
  ].join('\n'));
  assert.equal(repoOf(sb).mergeHead, null);
});

test('merge：読めない名前', async () => {
  const sb = await withFirstCommit();
  const r = await run(sb, 'git merge nothing');
  assert.equal(r.text, 'merge: nothing - not something we can merge');
});
