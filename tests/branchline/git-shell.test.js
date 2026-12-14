// 練習場のシェル（cd・ls・cat・echo…）、セーブへの出し入れ、図のための情報
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeSandbox, run, runAll, repoOf, readFile, withFirstCommit } from './helpers.js';
import { tokenize } from '../../games/branchline/js/git/shell.js';
import { headCommit } from '../../games/branchline/js/git/repo.js';

test('言葉の分け方：引用符・\\・演算子', () => {
  assert.deepEqual(tokenize('git commit -m "two words"').map((t) => t.word), ['git', 'commit', '-m', 'two words']);
  assert.deepEqual(tokenize("echo 'a  b'>x.txt").map((t) => t.word ?? t.op), ['echo', 'a  b', '>', 'x.txt']);
  assert.deepEqual(tokenize('echo "say \\"hi\\""').map((t) => t.word), ['echo', 'say "hi"']);
  assert.deepEqual(tokenize('git add . && git commit -m x').map((t) => t.word ?? t.op), ['git', 'add', '.', '&&', 'git', 'commit', '-m', 'x']);
  assert.throws(() => tokenize('git commit -m "open'), /引用符/);
});

test('pwd・cd・ls・mkdir', async () => {
  const sb = makeSandbox();
  assert.equal((await run(sb, 'pwd')).text, '/home/trainee/practice');
  await runAll(sb, ['mkdir docs', 'echo a > a.txt', 'echo x > .hidden']);
  assert.equal((await run(sb, 'ls')).text, 'a.txt  docs/');
  assert.equal((await run(sb, 'ls -a')).text, '.hidden  a.txt  docs/');
  await run(sb, 'git init');
  assert.equal((await run(sb, 'ls -a')).text, '.git/  .hidden  a.txt  docs/');
  await run(sb, 'cd docs');
  assert.equal(sb.prompt().path, '~/practice/docs');
  await run(sb, 'cd ..');
  await run(sb, 'cd ~');
  assert.equal(sb.cwd, '/home/trainee');
  await run(sb, 'cd -');
  assert.equal(sb.cwd, '/home/trainee/practice');
  const r = await run(sb, 'cd nowhere');
  assert.equal(r.text, 'bash: cd: nowhere: No such file or directory');
});

test('echo と > >>、cat', async () => {
  const sb = makeSandbox();
  await runAll(sb, ['echo one > a.txt', 'echo two >> a.txt']);
  assert.equal(readFile(sb, 'a.txt'), 'one\ntwo\n');
  assert.equal((await run(sb, 'cat a.txt')).text, 'one\ntwo');
  await run(sb, 'echo -n no-newline > b.txt');
  assert.equal(readFile(sb, 'b.txt'), 'no-newline');
  assert.equal((await run(sb, 'cat nothing')).text, 'cat: nothing: No such file or directory');
  // git の出力を書き出すと色の印は入らない
  await runAll(sb, ['git init', 'git status > s.txt']);
  assert.ok(!readFile(sb, 's.txt').includes('\x1b'));
});

test('&& は前が失敗したら止まる。; は続ける', async () => {
  const sb = makeSandbox();
  await run(sb, 'git status && echo yes > y.txt');
  assert.equal(readFile(sb, 'y.txt'), undefined);
  await run(sb, 'git status ; echo yes > y.txt');
  assert.equal(readFile(sb, 'y.txt'), 'yes\n');
});

test('* はファイルの名前に広がる', async () => {
  const sb = makeSandbox();
  await runAll(sb, ['git init', 'echo 1 > a.txt', 'echo 2 > b.txt', 'echo 3 > c.md', 'git add *.txt']);
  assert.deepEqual(Object.keys(repoOf(sb).index).sort(), ['a.txt', 'b.txt']);
});

test('知らないコマンドと、あとの段階で使えるコマンド', async () => {
  const sb = makeSandbox();
  let r = await run(sb, 'sl');
  assert.equal(r.code, 127);
  assert.match(r.text, /^bash: sl: command not found/);
  r = await run(sb, 'git stash');
  assert.match(r.text, /git stash はまだ使えません。段階5/);
  r = await run(sb, 'git frobnicate');
  assert.equal(r.text, "git: 'frobnicate' is not a git command. See 'git --help'.");
});

test('edit：エディタを開く頼みごとを返す', async () => {
  const sb = makeSandbox();
  const r = await run(sb, 'edit notes.md');
  assert.deepEqual(r.effects, [{ open: '/home/trainee/practice/notes.md' }]);
  assert.deepEqual((await run(sb, 'clear')).effects, [{ clear: true }]);
});

test('cat .git/HEAD：台帳の中を少しのぞける', async () => {
  const sb = await withFirstCommit();
  assert.equal((await run(sb, 'cat .git/HEAD')).text, 'ref: refs/heads/main');
  assert.equal((await run(sb, 'cat .git/refs/heads/main')).text, headCommit(repoOf(sb)));
});

test('rm -rf .git でリポジトリでなくなる', async () => {
  const sb = await withFirstCommit();
  await run(sb, 'rm -rf .git');
  assert.equal(repoOf(sb), null);
  assert.equal(readFile(sb, 'a.txt'), 'hello\n', 'ファイルは残る');
});

// ------------------------------------------------------------
// セーブへの出し入れ
// ------------------------------------------------------------
test('JSON にして読み戻しても、続きから同じように動く', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['git switch -c feature', 'echo f > f.txt', 'git add .', 'git commit -m f', 'git switch main', 'echo dirty >> a.txt']);
  const saved = JSON.parse(JSON.stringify(sb));
  const sb2 = makeSandbox(saved);
  assert.equal(sb2.cwd, sb.cwd);
  assert.equal((await run(sb2, 'git status -s')).text, ' M a.txt');
  const r = await run(sb2, 'git log --oneline --all');
  assert.equal(r.text, (await run(sb, 'git log --oneline --all')).text);
  await runAll(sb2, ['git commit -am more', 'git merge feature']);
  assert.equal(repoOf(sb2).objects[headCommit(repoOf(sb2))].parents.length, 2);
});

test('壊れた・古い形のデータなら、新しい練習場から始める', async () => {
  const sb = makeSandbox({ v: 999, junk: true });
  assert.equal(sb.cwd, '/home/trainee/practice');
  assert.deepEqual(sb.repos, {});
});

// ------------------------------------------------------------
// 図のための情報
// ------------------------------------------------------------
test('view：3つの場所の状態', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['echo more >> a.txt', 'echo b > b.txt', 'git add b.txt', 'echo c > c.txt']);
  const v = await sb.view();
  const byPath = Object.fromEntries(v.repo.files.map((f) => [f.path, f]));
  assert.equal(byPath['a.txt'].wtState, 'modified');
  assert.equal(byPath['a.txt'].idxState, 'same');
  assert.equal(byPath['b.txt'].idxState, 'staged');
  assert.equal(byPath['b.txt'].head, null);
  assert.equal(byPath['c.txt'].wtState, 'untracked');
  assert.equal(v.repo.head.branch, 'main');
});

test('view：reset で札から外れた駅は「運行記録だけに残る駅」（lost）になる', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['echo 2 >> a.txt', 'git commit -am two', 'git reset --hard HEAD~1']);
  const v = await sb.view();
  assert.deepEqual(v.repo.commits.map((c) => [c.subject, c.lost]), [['first', false], ['two', true]]);
});
