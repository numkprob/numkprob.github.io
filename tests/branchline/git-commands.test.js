// 模型の Git：コマンドごと（init・status・add・commit・log・diff・show・rm・config・branch・switch・checkout）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeSandbox, run, runAll, repoOf, readFile, withFirstCommit } from './helpers.js';
import { headCommit, currentBranch } from '../../games/branchline/js/git/repo.js';

// ------------------------------------------------------------
// init
// ------------------------------------------------------------
test('init：台帳を作る。2回目は作り直さない', async () => {
  const sb = makeSandbox();
  let r = await run(sb, 'git status');
  assert.equal(r.code, 128);
  assert.match(r.text, /^fatal: not a git repository/);
  r = await run(sb, 'git init');
  assert.equal(r.text, 'Initialized empty Git repository in /home/trainee/practice/.git/');
  r = await run(sb, 'git init');
  assert.equal(r.text, 'Reinitialized existing Git repository in /home/trainee/practice/.git/');
  assert.equal(repoOf(sb).head, 'ref: refs/heads/main');
});

test('init <フォルダ>：フォルダを作ってそこに台帳を作る', async () => {
  const sb = makeSandbox();
  const r = await run(sb, 'git init lab');
  assert.equal(r.text, 'Initialized empty Git repository in /home/trainee/practice/lab/.git/');
  await run(sb, 'cd lab');
  assert.equal(repoOf(sb).root, '/home/trainee/practice/lab');
});

// ------------------------------------------------------------
// status と add（3つの場所）
// ------------------------------------------------------------
test('status：コミットがまだないとき', async () => {
  const sb = makeSandbox();
  await run(sb, 'git init');
  const r = await run(sb, 'git status');
  assert.equal(r.text, [
    'On branch main',
    '',
    'No commits yet',
    '',
    'nothing to commit (create/copy files and use "git add" to track)',
  ].join('\n'));
});

test('status：追跡していないファイル → add でステージへ', async () => {
  const sb = makeSandbox();
  await runAll(sb, ['git init', 'echo hello > a.txt']);
  let r = await run(sb, 'git status');
  assert.equal(r.text, [
    'On branch main',
    '',
    'No commits yet',
    '',
    'Untracked files:',
    '  (use "git add <file>..." to include in what will be committed)',
    '\ta.txt',
    '',
    'nothing added to commit but untracked files present (use "git add" to track)',
  ].join('\n'));

  await run(sb, 'git add a.txt');
  r = await run(sb, 'git status');
  assert.equal(r.text, [
    'On branch main',
    '',
    'No commits yet',
    '',
    'Changes to be committed:',
    '  (use "git rm --cached <file>..." to unstage)',
    '\tnew file:   a.txt',
  ].join('\n'));
  assert.equal(repoOf(sb).index['a.txt'], 'ce013625030ba8dba906f756967f9e9ca394464a');
});

test('status：ステージ済みの変更と、まだ add していない変更が両方ある', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['echo two >> a.txt', 'git add a.txt', 'echo three >> a.txt', 'echo new > b.txt']);
  const r = await run(sb, 'git status');
  assert.equal(r.text, [
    'On branch main',
    'Changes to be committed:',
    '  (use "git restore --staged <file>..." to unstage)',
    '\tmodified:   a.txt',
    '',
    'Changes not staged for commit:',
    '  (use "git add <file>..." to update what will be committed)',
    '  (use "git restore <file>..." to discard changes in working directory)',
    '\tmodified:   a.txt',
    '',
    'Untracked files:',
    '  (use "git add <file>..." to include in what will be committed)',
    '\tb.txt',
  ].join('\n'));
  const s = await run(sb, 'git status -s');
  assert.equal(s.text, 'MM a.txt\n?? b.txt');
});

test('status：消したファイルと、まるごと新しいフォルダ', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['rm a.txt', 'mkdir docs', 'echo x > docs/x.md']);
  const r = await run(sb, 'git status');
  assert.match(r.text, /\(use "git add\/rm <file>\.\.\." to update what will be committed\)/);
  assert.match(r.text, /\tdeleted:    a\.txt/);
  assert.match(r.text, /\tdocs\//);
  await run(sb, 'git add -A');
  const s = await run(sb, 'git status -s');
  assert.equal(s.text, 'D  a.txt\nA  docs/x.md');
});

test('status：きれいなとき', async () => {
  const sb = await withFirstCommit();
  const r = await run(sb, 'git status');
  assert.equal(r.text, 'On branch main\nnothing to commit, working tree clean');
});

test('add：合わない名前は何もしない。何も指定しないと知らせる', async () => {
  const sb = makeSandbox();
  await runAll(sb, ['git init', 'echo a > a.txt']);
  let r = await run(sb, 'git add nothing.txt');
  assert.equal(r.code, 128);
  assert.equal(r.text, "fatal: pathspec 'nothing.txt' did not match any files");
  r = await run(sb, 'git add');
  assert.match(r.text, /^Nothing specified, nothing added\./);
  assert.deepEqual(repoOf(sb).index, {});
});

test('add：サブフォルダの中から、相対パスで指定できる', async () => {
  const sb = makeSandbox();
  await runAll(sb, ['git init', 'mkdir src', 'cd src', 'echo x > main.js', 'echo r > ../README.md', 'git add main.js ../README.md']);
  assert.deepEqual(Object.keys(repoOf(sb).index).sort(), ['README.md', 'src/main.js']);
  const r = await run(sb, 'git status -s');
  assert.equal(r.text, 'A  ../README.md\nA  main.js');
});

test('.gitignore：無視するファイルは status にも add . にも出ない', async () => {
  const sb = makeSandbox();
  await runAll(sb, ['git init', 'echo "*.log" > .gitignore', 'echo "data/" >> .gitignore', 'echo a > a.txt', 'echo x > run.log', 'mkdir data', 'echo 1 > data/big.csv']);
  let r = await run(sb, 'git status -s');
  assert.equal(r.text, '?? .gitignore\n?? a.txt');
  await run(sb, 'git add .');
  assert.deepEqual(Object.keys(repoOf(sb).index).sort(), ['.gitignore', 'a.txt']);
  r = await run(sb, 'git add run.log');
  assert.equal(r.code, 1);
  assert.match(r.text, /The following paths are ignored by one of your \.gitignore files:\nrun\.log/);
  await run(sb, 'git add -f run.log');
  assert.ok(repoOf(sb).index['run.log']);
});

// ------------------------------------------------------------
// commit
// ------------------------------------------------------------
test('commit：最初のコミット（root-commit）と、その次', async () => {
  const sb = makeSandbox();
  await runAll(sb, ['git init', 'echo hello > a.txt', 'git add .']);
  let r = await run(sb, 'git commit -m "first"');
  assert.match(r.text, /^\[main \(root-commit\) [0-9a-f]{7}\] first\n 1 file changed, 1 insertion\(\+\)\n create mode 100644 a\.txt$/);
  await runAll(sb, ['echo world >> a.txt', 'echo b > b.txt', 'git add .']);
  r = await run(sb, 'git commit -m "second" -m "本文"');
  assert.match(r.text, /^\[main [0-9a-f]{7}\] second\n 2 files changed, 2 insertions\(\+\)\n create mode 100644 b\.txt$/);
  const repo = repoOf(sb);
  const cm = repo.objects[headCommit(repo)];
  assert.equal(cm.message, 'second\n\n本文\n');
  assert.equal(cm.parents.length, 1);
});

test('commit：ステージが空なら建てない（status と同じ説明を出す）', async () => {
  const sb = await withFirstCommit();
  await run(sb, 'echo more >> a.txt');
  const r = await run(sb, 'git commit -m nothing');
  assert.equal(r.code, 1);
  assert.match(r.text, /Changes not staged for commit:/);
  assert.match(r.text, /no changes added to commit/);
});

test('commit -am：追跡しているファイルの変更をまとめて add してから建てる', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['echo more >> a.txt', 'echo new > b.txt']);
  const r = await run(sb, 'git commit -am "update"');
  assert.match(r.text, / 1 file changed, 1 insertion\(\+\)/);
  const s = await run(sb, 'git status -s');
  assert.equal(s.text, '?? b.txt'); // 新しいファイルは -a でも入らない
});

test('commit：-m がないと、模型ではエディタの代わりに案内を出す', async () => {
  const sb = makeSandbox();
  await runAll(sb, ['git init', 'echo a > a.txt', 'git add .']);
  const r = await run(sb, 'git commit');
  assert.equal(r.code, 1);
  assert.match(r.text, /-m "メッセージ"/);
});

test('commit --amend：直前の駅を建て直す（ハッシュが変わり、親は同じ）', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['echo b > b.txt', 'git add .', 'git commit -m "typo"']);
  const repo = repoOf(sb);
  const before = headCommit(repo);
  const parent = repo.objects[before].parents[0];
  await run(sb, 'git commit --amend -m "fixed"');
  const after = headCommit(repo);
  assert.notEqual(after, before);
  assert.equal(repo.objects[after].parents[0], parent);
  assert.equal(repo.objects[after].message, 'fixed\n');
  assert.match(repo.reflog.at(-1).msg, /^commit \(amend\): fixed$/);
});

// ------------------------------------------------------------
// log
// ------------------------------------------------------------
test('log：コミットがまだないとき', async () => {
  const sb = makeSandbox();
  await run(sb, 'git init');
  const r = await run(sb, 'git log');
  assert.equal(r.text, "fatal: your current branch 'main' does not have any commits yet");
});

test('log：長い形（本物と同じ並び）', async () => {
  const sb = await withFirstCommit();
  const repo = repoOf(sb);
  const r = await run(sb, 'git log');
  assert.equal(r.text, [
    `commit ${headCommit(repo)} (HEAD -> main)`,
    'Author: Trainee <trainee@example.com>',
    'Date:   Sun Dec 13 12:00:01 2026 +0900',
    '',
    '    first',
  ].join('\n'));
});

test('log --oneline -n：数をしぼる', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['echo 2 >> a.txt', 'git commit -am two', 'echo 3 >> a.txt', 'git commit -am three']);
  let r = await run(sb, 'git log --oneline');
  assert.deepEqual(r.text.split('\n').map((l) => l.slice(8)), ['(HEAD -> main) three', 'two', 'first']);
  r = await run(sb, 'git log --oneline -2');
  assert.equal(r.text.split('\n').length, 2);
  r = await run(sb, 'git log --oneline HEAD~1');
  assert.deepEqual(r.text.split('\n').map((l) => l.slice(8)), ['two', 'first']);
});

test('log --graph --all：分かれた線と合流（本物と同じ形）', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, [
    'git switch -c feature', 'echo f > f.txt', 'git add .', 'git commit -m "add f"',
    'git switch main', 'echo m > m.txt', 'git add .', 'git commit -m "add m"',
  ]);
  let r = await run(sb, 'git log --oneline --graph --all');
  assert.deepEqual(r.text.split('\n').map((l) => l.replace(/[0-9a-f]{7} /, '#')), [
    '* #(HEAD -> main) add m',
    '| * #(feature) add f',
    '|/',
    '* #first',
  ]);
  await run(sb, 'git merge feature');
  r = await run(sb, 'git log --oneline --graph');
  assert.deepEqual(r.text.split('\n').map((l) => l.replace(/[0-9a-f]{7} /, '#')), [
    "*   #(HEAD -> main) Merge branch 'feature'",
    '|\\',
    '| * #(feature) add f',
    '* | #add m',
    '|/',
    '* #first',
  ]);
});

// ------------------------------------------------------------
// diff と show
// ------------------------------------------------------------
test('diff：まだ add していない変更（ステージ → 作業フォルダ）', async () => {
  const sb = await withFirstCommit();
  await run(sb, 'echo world >> a.txt');
  const r = await run(sb, 'git diff');
  assert.equal(r.text, [
    'diff --git a/a.txt b/a.txt',
    'index ce01362..94954ab 100644',
    '--- a/a.txt',
    '+++ b/a.txt',
    '@@ -1 +1,2 @@',
    ' hello',
    '+world',
  ].join('\n'));
  await run(sb, 'git add .');
  assert.equal((await run(sb, 'git diff')).text, '');
  const staged = await run(sb, 'git diff --staged');
  assert.match(staged.text, /\+world/);
});

test('diff --staged：新しいファイルと消したファイル', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['echo b > b.txt', 'git add b.txt', 'git rm -q a.txt']);
  const r = await run(sb, 'git diff --cached');
  assert.equal(r.text, [
    'diff --git a/a.txt b/a.txt',
    'deleted file mode 100644',
    'index ce01362..0000000',
    '--- a/a.txt',
    '+++ /dev/null',
    '@@ -1 +0,0 @@',
    '-hello',
    'diff --git a/b.txt b/b.txt',
    'new file mode 100644',
    'index 0000000..6178079',
    '--- /dev/null',
    '+++ b/b.txt',
    '@@ -0,0 +1 @@',
    '+b',
  ].join('\n'));
});

test('diff：離れた変更は別のかたまり（文脈は3行）、最後の改行がないことも出す', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['echo -e "1\\n2\\n3\\n4\\n5\\n6\\n7\\n8\\n9\\n10" > n.txt', 'git add .', 'git commit -m nums']);
  await run(sb, 'echo -n -e "1\\nTWO\\n3\\n4\\n5\\n6\\n7\\n8\\n9\\nTEN" > n.txt');
  const r = await run(sb, 'git diff');
  const lines = r.text.split('\n');
  assert.deepEqual(lines.filter((l) => l.startsWith('@@')), ['@@ -1,5 +1,5 @@', '@@ -7,4 +7,4 @@']);
  assert.equal(lines.at(-1), '\\ No newline at end of file');
});

test('diff <a> <b>・show：コミットどうしの違い', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['echo two >> a.txt', 'git commit -am two']);
  const r = await run(sb, 'git diff HEAD~1 HEAD');
  assert.match(r.text, /@@ -1 \+1,2 @@\n hello\n\+two/);
  const s = await run(sb, 'git show');
  assert.match(s.text, /^commit [0-9a-f]{40} \(HEAD -> main\)\nAuthor: Trainee/);
  assert.match(s.text, /\+two$/);
  assert.equal((await run(sb, 'git diff --stat HEAD~1 HEAD')).text, ' a.txt | 1 +\n 1 file changed, 1 insertion(+)');
});

// ------------------------------------------------------------
// rm と config
// ------------------------------------------------------------
test('rm と rm --cached', async () => {
  const sb = await withFirstCommit();
  let r = await run(sb, 'git rm --cached a.txt');
  assert.equal(r.text, "rm 'a.txt'");
  assert.equal(readFile(sb, 'a.txt'), 'hello\n');
  assert.equal((await run(sb, 'git status -s')).text, 'D  a.txt\n?? a.txt');
  await run(sb, 'git add a.txt');
  r = await run(sb, 'git rm a.txt');
  assert.equal(readFile(sb, 'a.txt'), undefined);
  assert.equal((await run(sb, 'git status -s')).text, 'D  a.txt');
});

test('config：名前を変えるとコミットの作者が変わる', async () => {
  const sb = makeSandbox();
  await runAll(sb, ['git init', 'git config user.name "Designer"', 'git config --global user.email designer@example.com']);
  assert.equal((await run(sb, 'git config user.name')).text, 'Designer');
  assert.equal((await run(sb, 'git config user.email')).text, 'designer@example.com');
  await runAll(sb, ['echo a > a.txt', 'git add .', 'git commit -m a']);
  assert.match((await run(sb, 'git log')).text, /Author: Designer <designer@example\.com>/);
});

// ------------------------------------------------------------
// branch・switch・checkout
// ------------------------------------------------------------
test('branch：作る・一覧・名前を変える・消す', async () => {
  const sb = await withFirstCommit();
  await run(sb, 'git branch feature');
  assert.equal((await run(sb, 'git branch')).text, '  feature\n* main');
  let r = await run(sb, 'git branch feature');
  assert.equal(r.text, "fatal: a branch named 'feature' already exists");
  r = await run(sb, 'git branch "bad name"');
  assert.equal(r.text, "fatal: 'bad name' is not a valid branch name");
  await run(sb, 'git branch -m feature topic');
  assert.equal((await run(sb, 'git branch')).text, '* main\n  topic');
  r = await run(sb, 'git branch -d topic');
  assert.match(r.text, /^Deleted branch topic \(was [0-9a-f]{7}\)\.$/);
  r = await run(sb, 'git branch -d main');
  assert.equal(r.text, "error: cannot delete branch 'main' used by worktree at '/home/trainee/practice'");
});

test('branch：コミットがまだないと札は作れない', async () => {
  const sb = makeSandbox();
  await run(sb, 'git init');
  const r = await run(sb, 'git branch feature');
  assert.equal(r.text, "fatal: not a valid object name: 'main'");
});

test('branch -d：合流していない札は消さない（-D なら消す）。消しても駅は残る', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['git switch -c feature', 'echo f > f.txt', 'git add .', 'git commit -m f', 'git switch main']);
  const repo = repoOf(sb);
  const tip = repo.refs['refs/heads/feature'];
  let r = await run(sb, 'git branch -d feature');
  assert.equal(r.code, 1);
  assert.equal(r.text, "error: the branch 'feature' is not fully merged\nhint: If you are sure you want to delete it, run 'git branch -D feature'");
  r = await run(sb, 'git branch -D feature');
  assert.equal(r.code, 0);
  assert.ok(repo.objects[tip], '駅（コミット）は台帳に残っている');
});

test('switch：乗り換えると作業フォルダがその駅の形になる', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['git switch -c feature', 'echo f > f.txt', 'git add .', 'git commit -m f']);
  let r = await run(sb, 'git switch main');
  assert.equal(r.text, "Switched to branch 'main'");
  assert.equal(readFile(sb, 'f.txt'), undefined);
  r = await run(sb, 'git switch feature');
  assert.equal(readFile(sb, 'f.txt'), 'f\n');
  r = await run(sb, 'git switch feature');
  assert.equal(r.text, "Already on 'feature'");
  r = await run(sb, 'git switch -');
  assert.equal(r.text, "Switched to branch 'main'");
  r = await run(sb, 'git switch nothing');
  assert.equal(r.text, 'fatal: invalid reference: nothing');
});

test('switch：変更が上書きされるなら乗り換えない。関係ない変更は持っていける', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['git switch -c feature', 'echo f >> a.txt', 'git commit -am f', 'git switch main']);
  await run(sb, 'echo local >> a.txt');
  let r = await run(sb, 'git switch feature');
  assert.equal(r.code, 1);
  assert.match(r.text, /^error: Your local changes to the following files would be overwritten by checkout:\n\ta\.txt/);
  assert.equal(currentBranch(repoOf(sb)), 'main');
  // 関係ないファイルの変更なら、持ったまま乗り換えられる
  await runAll(sb, ['git restore a.txt', 'echo n > note.txt', 'git add note.txt']);
  r = await run(sb, 'git switch feature');
  assert.equal(r.code, 0);
  assert.equal(r.text, "A\tnote.txt\nSwitched to branch 'feature'");
});

test('checkout <コミット>：札なし運行（detached HEAD）と、そこから札を作って戻る', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['echo 2 >> a.txt', 'git commit -am two']);
  const repo = repoOf(sb);
  let r = await run(sb, 'git checkout HEAD~1');
  assert.match(r.text, /^Note: switching to 'HEAD~1'\.\n\nYou are in 'detached HEAD' state/);
  assert.match(r.text, /HEAD is now at [0-9a-f]{7} first$/);
  assert.equal(currentBranch(repo), null);
  assert.match((await run(sb, 'git status')).text, /^HEAD detached at [0-9a-f]{7}/);
  assert.match((await run(sb, 'git branch')).text, /^\* \(HEAD detached at [0-9a-f]{7}\)\n  main$/);
  r = await run(sb, 'git switch two');
  assert.equal(r.text, 'fatal: invalid reference: two');
  await run(sb, 'git switch -c rescue');
  assert.equal(currentBranch(repo), 'rescue');
});

test('switch に駅のハッシュを渡すと --detach を勧める', async () => {
  const sb = await withFirstCommit();
  const h = headCommit(repoOf(sb)).slice(0, 7);
  const r = await run(sb, `git switch ${h}`);
  assert.equal(r.text, `fatal: a branch is expected, got commit '${h}'\nhint: If you want to detach HEAD at the commit, try again with the --detach option.`);
  const d = await run(sb, `git switch --detach ${h}`);
  assert.match(d.text, /^HEAD is now at/);
});

test('checkout -b と checkout -- <file>', async () => {
  const sb = await withFirstCommit();
  let r = await run(sb, 'git checkout -b topic');
  assert.equal(r.text, "Switched to a new branch 'topic'");
  await run(sb, 'echo broken > a.txt');
  r = await run(sb, 'git checkout -- a.txt');
  assert.equal(r.text, 'Updated 1 path from the index');
  assert.equal(readFile(sb, 'a.txt'), 'hello\n');
});
