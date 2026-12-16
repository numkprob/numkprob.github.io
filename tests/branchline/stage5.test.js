import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeSandbox, run, runAll } from './helpers.js';
import { prepareScene } from '../../games/branchline/js/systems/mission.js';
import { judgePaste } from '../../games/branchline/js/systems/realcheck.js';
import { PLAYABLE } from '../../games/branchline/js/systems/progress.js';

async function scene(ch, n) {
  const file = new URL('../../games/branchline/data/chapters/' + ch + '.json', import.meta.url);
  return (await prepareScene(JSON.parse(readFileSync(file)).scenes[n - 1])).sb;
}

test('開業まで全章が選べる', () => {
  assert.deepEqual(PLAYABLE.slice(7), ['ch7', 'ch8', 'ch9', 'final']);
});

test('研究の実地は上流あり、差なし、変更なし、タグありをすべて要求する', () => {
  const head = '## main...origin/main';
  const log = 'abc1234 (HEAD -> main, tag: result, origin/main) sample';
  const check = s => judgePaste('researchRepo', s).pass;
  assert.ok(check(head + '\r\n' + log));
  for (const line of ['## main', head + ' [ahead 1]', head + ' [behind 1]', head + '\n M a', head + '\n?? new']) {
    assert.equal(check(line + '\n' + log), false);
  }
  assert.equal(check(head + '\n1234567 subject tag: fake'), false);
});

test('Actions は指定の push が成功したときだけ合格', () => {
  const pass = patch => judgePaste('actionsRun', JSON.stringify([{ headBranch: 'main', event: 'push', conclusion: 'success', ...patch }])).pass;
  assert.ok(pass({}));
  for (const patch of [{ event: 'pull_request' }, { headBranch: 'topic' }, { conclusion: null }, { conclusion: 'failure' }]) assert.equal(pass(patch), false);
});

test('Pages は公開済みの HTTPS だけ。保存用の事実に URL を入れない', () => {
  const check = (status, url) => judgePaste('pages', JSON.stringify({ status, html_url: url }));
  const url = 'https://demo.example.org/sample/';
  assert.equal(check('building', url).pass, false);
  assert.equal(check('built', 'file:///index.html').pass, false);
  assert.ok(check('built', url).pass);
  assert.ok(!JSON.stringify(check('built', url)).includes(url));
});

test('実地4種とも壊れた入力に合格を出さず、トークンを判定前に止める', () => {
  for (const kind of ['researchRepo', 'actionsRun', 'objects', 'pages']) {
    for (const s of ['', '{}', 'null', 'invalid']) assert.equal(judgePaste(kind, s).pass, false);
    assert.ok(judgePaste(kind, 'ghp_' + 'x'.repeat(30)).blocked);
  }
});

test('台帳の記録は模型から実地判定に渡せる。改行が違えば番号も違う', async () => {
  const sb = await scene('ch9', 1);
  const outputs = [];
  for (const cmd of ['cat-file -t HEAD', 'cat-file -t HEAD^{tree}', 'cat-file -t HEAD:note.txt', 'hash-object note.txt']) {
    outputs.push((await run(sb, 'git ' + cmd)).text);
  }
  assert.ok(judgePaste('objects', outputs.join('\n')).pass, outputs.join('\n'));
  assert.equal(judgePaste('objects', outputs.slice(0, 3).join('\n')).pass, false);
  assert.equal((await run(sb, 'git hash-object copy.txt')).text, outputs[3]);
  assert.notEqual((await run(sb, 'git cat-file -p HEAD:missing')).code, 0);
});

test('サイズ制限の拒否では本社の札が動かない', async () => {
  const sb = await scene('ch7', 3);
  const before = JSON.stringify(sb.hub);
  assert.notEqual((await run(sb, 'git push')).code, 0);
  assert.equal(JSON.stringify(sb.hub), before);
});

test('注釈付きタグは本社へ送っても同名では作り直せない', async () => {
  const sb = await scene('ch7', 5);
  await runAll(sb, ['git tag -a sample -m "result"', 'git push origin sample']);
  assert.notEqual((await run(sb, 'git tag sample')).code, 0);
  assert.match((await run(sb, 'git tag')).text, /sample/);
});

test('未追跡の作業を退避し、再読み込み後に復元できる', async () => {
  const sb = await scene('ch9', 1);
  await runAll(sb, ['echo temp > scratch', 'git stash push -u']);
  assert.doesNotMatch((await run(sb, 'git status -sb')).text, /scratch/);
  const next = makeSandbox(JSON.parse(JSON.stringify(sb.toJSON())));
  await runAll(next, ['git stash pop']);
  assert.match((await run(next, 'cat scratch')).text, /temp/);
});

for (const op of ['rebase', 'cherry-pick']) {
  test(op + ' の衝突を保存後に中止し、元の駅と中身に戻せる', async () => {
    const sb = await scene('ch8', 5);
    await runAll(sb, ['git switch feature/price']);
    const before = (await run(sb, 'git rev-parse HEAD')).text;
    assert.notEqual((await run(sb, 'git ' + op + ' main')).code, 0);
    const next = makeSandbox(JSON.parse(JSON.stringify(sb.toJSON())));
    await runAll(next, ['git ' + op + ' --abort']);
    assert.equal((await run(next, 'git rev-parse HEAD')).text, before);
    assert.match((await run(next, 'cat price.txt')).text, /450/);
    assert.doesNotMatch((await run(next, 'cat price.txt')).text, /<<<<</);
  });
}

test('二分探索の reset は探索前の札に戻る', async () => {
  const sb = await scene('ch8', 7);
  const before = (await run(sb, 'git rev-parse HEAD')).text;
  await runAll(sb, ['git bisect start', 'git bisect bad', 'git bisect good HEAD~6', 'git bisect run npm test', 'git bisect reset']);
  assert.equal((await run(sb, 'git rev-parse HEAD')).text, before);
  assert.equal(sb.prompt().branch, 'main');
});

test('変更のある別の作業フォルダをうっかり外せない', async () => {
  const sb = await scene('ch8', 8);
  await runAll(sb, ['git worktree add ../hotfix main', 'cd ../hotfix', 'echo pending >> news.txt', 'cd ~/practice']);
  assert.notEqual((await run(sb, 'git worktree remove ../hotfix')).code, 0);
  assert.match((await run(sb, 'git worktree list')).text, /hotfix/);
});

test('点検失敗の申請は保護された本線に入れない', async () => {
  const sb = await scene('ch8', 11);
  assert.notEqual((await run(sb, 'gh pr checks 1')).code, 0);
  assert.notEqual((await run(sb, 'gh pr merge 1 --merge')).code, 0);
});

test('模型の Pages は作成前に未公開で、作成後は状態を照会できる', async () => {
  const sb = await scene('final', 4);
  const query = 'gh api repos/{owner}/{repo}/pages';
  assert.notEqual((await run(sb, query)).code, 0);
  await runAll(sb, ['gh api -X POST repos/{owner}/{repo}/pages -f "source[branch]=main" -f "source[path]=/"']);
  assert.ok(judgePaste('pages', (await run(sb, query)).text).pass);
});
