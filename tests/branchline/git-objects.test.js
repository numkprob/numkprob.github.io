// 模型の Git：オブジェクトとハッシュ（本物の Git と同じ値になるか）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  hashBlob, hashObject, treeBody, writeTreeFromIndex, flattenTree, commitText, putBlob,
} from '../../games/branchline/js/git/objects.js';
import { createRepo } from '../../games/branchline/js/git/repo.js';
import { makeSandbox, run, runAll, repoOf } from './helpers.js';

test('blob のハッシュ：本物の Git でよく知られた値と同じ', async () => {
  // 空のファイル、"hello\n"、"test content\n"（Pro Git に出てくる例）
  assert.equal(await hashBlob(''), 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
  assert.equal(await hashBlob('hello\n'), 'ce013625030ba8dba906f756967f9e9ca394464a');
  assert.equal(await hashBlob('test content\n'), 'd670460b4b4aece5915caf5c68d12f560a9fe3e4');
});

test('blob の長さは文字数でなく UTF-8 のバイト数で数える', async () => {
  // 「駅」は UTF-8 で3バイト。"駅\n" は4バイト
  const a = await hashBlob('駅\n');
  const b = await hashObject('blob', new TextEncoder().encode('駅\n'));
  assert.equal(a, b);
  assert.notEqual(a, await hashObject('blob', new TextEncoder().encode('駅')));
});

test('空の tree のハッシュは本物と同じ（4b825dc…）', async () => {
  const repo = createRepo('/r');
  assert.equal(await writeTreeFromIndex(repo, {}), '4b825dc642cb6eb9a060e54bf8d69288fbee4904');
});

test('tree の並び順：フォルダは名前の後ろに / があるものとして並べる', () => {
  const h = 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391';
  // "a.txt" < "a/" < "a0"（'.' 0x2e < '/' 0x2f < '0' 0x30）
  const body = treeBody([
    { mode: '100644', name: 'a0', hash: h },
    { mode: '40000', name: 'a', hash: h },
    { mode: '100644', name: 'a.txt', hash: h },
  ]);
  const text = new TextDecoder('latin1').decode(body);
  assert.ok(text.indexOf('a.txt') < text.indexOf('40000 a\0'));
  assert.ok(text.indexOf('40000 a\0') < text.indexOf('a0'));
});

test('入れ子のフォルダの tree を作り、平らに戻せる', async () => {
  const repo = createRepo('/r');
  const index = {
    'README.md': await putBlob(repo, '# hi\n'),
    'src/main.js': await putBlob(repo, 'x\n'),
    'src/lib/util.js': await putBlob(repo, 'y\n'),
  };
  const tree = await writeTreeFromIndex(repo, index);
  assert.deepEqual(flattenTree(repo, tree), index);
});

test('commit の中身は本物と同じ形', () => {
  const sig = { name: 'Trainee', email: 'trainee@example.com', time: 1797130800, tz: 540 };
  const text = commitText({ tree: 't'.repeat(40), parents: ['p'.repeat(40)], author: sig, committer: sig, message: 'first\n' });
  assert.equal(text, [
    `tree ${'t'.repeat(40)}`,
    `parent ${'p'.repeat(40)}`,
    'author Trainee <trainee@example.com> 1797130800 +0900',
    'committer Trainee <trainee@example.com> 1797130800 +0900',
    '',
    'first',
    '',
  ].join('\n'));
});

test('git hash-object は blob のハッシュを出す（リポジトリの外でも使える）', async () => {
  const sb = makeSandbox();
  await run(sb, 'echo hello > a.txt');
  const r = await run(sb, 'git hash-object a.txt');
  assert.equal(r.text, 'ce013625030ba8dba906f756967f9e9ca394464a');
});

// ------------------------------------------------------------
// 本物の Git と見比べる（本物の Git がある PC だけで動く。設計書 6.4）
// ------------------------------------------------------------
function realGit() {
  try {
    execFileSync('git', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

test('本物の Git と比べる：blob と tree のハッシュが一致する', { skip: !realGit() && '本物の Git が見つからない' }, async () => {
  const files = {
    'README.md': '# 練習場\n',
    'a.txt': 'hello\n',
    'notes/日本語.txt': '駅を建てる\nもう1行',
    'notes/sub/empty.txt': '',
  };
  const dir = mkdtempSync(join(tmpdir(), 'branchline-'));
  try {
    const git = (...args) => execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'core.quotepath=false', ...args], { cwd: dir, encoding: 'utf8' }).trim();
    git('init', '-q');
    for (const [p, content] of Object.entries(files)) {
      mkdirSync(join(dir, p, '..'), { recursive: true });
      writeFileSync(join(dir, p), content, 'utf8');
    }
    git('add', '.');
    const realTree = git('write-tree');

    const sb = makeSandbox();
    await run(sb, 'git init');
    for (const [p, content] of Object.entries(files)) {
      sb.fs.writeDeep(`/home/trainee/practice/${p}`, content);
    }
    await runAll(sb, ['git add .']);
    const repo = repoOf(sb);
    for (const [p, content] of Object.entries(files)) {
      assert.equal(repo.index[p], git('hash-object', p), `${p} の blob`);
      assert.equal(repo.index[p], await hashBlob(content));
    }
    assert.equal(await writeTreeFromIndex(repo, repo.index), realTree, 'tree');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
