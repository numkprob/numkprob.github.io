// 段階3のテスト：本社（GitHub の模型）・remote・clone・fetch・pull・push・gh・実地ミッションの判定・公開 API の判定
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeSandbox, run, runAll } from './helpers.js';
import { Sandbox } from '../../games/branchline/js/git/shell.js';
import { parseHubUrl, closingRefs } from '../../games/branchline/js/git/hub.js';
import {
  checkRoundTrip, checkPullRequest, judgePaste, parseRemotes, parseGithubUrl,
} from '../../games/branchline/js/systems/realcheck.js';
import {
  parseRepoRef, readRepo, judgeRoundTrip, judgeGithubFlow, apiErrorText, clearApiCache,
} from '../../games/branchline/js/systems/hubapi.js';
import { checkGoals } from '../../games/branchline/js/systems/mission.js';

const URL = 'https://github.com/trainee/practice.git';

/** 駅を2つ建て、本社を作って push したところ */
async function pushed(sb = makeSandbox()) {
  await runAll(sb, [
    'git init', 'echo a > a.txt', 'git add a.txt', 'git commit -m "first"',
    'gh repo create practice --public', `git remote add origin ${URL}`, 'git push -u origin main',
  ]);
  return sb;
}

const hub = (sb) => sb.hub['trainee/practice'];
const hubMain = (sb) => hub(sb).repo.refs['refs/heads/main'];
const local = (sb, dir = '/home/trainee/practice') => sb.repos[dir];

// ------------------------------------------------------------
// URL
// ------------------------------------------------------------
test('本社の URL：HTTPS と SSH を同じ本社とみなし、github.com でないものは断る', () => {
  for (const u of [URL, 'https://github.com/trainee/practice', 'git@github.com:trainee/practice.git', 'ssh://git@github.com/Trainee/Practice.git']) {
    assert.equal(parseHubUrl(u)?.key, 'trainee/practice', u);
  }
  assert.equal(parseHubUrl('https://gitlab.com/trainee/practice.git'), null);
  assert.equal(parseHubUrl('../practice'), null);
});

// ------------------------------------------------------------
// remote・push
// ------------------------------------------------------------
test('git remote：登録・一覧・名前の変更・消す', async () => {
  const sb = makeSandbox();
  await runAll(sb, ['git init', `git remote add origin ${URL}`]);
  let r = await run(sb, 'git remote -v');
  assert.equal(r.text, `origin\t${URL} (fetch)\norigin\t${URL} (push)`);
  r = await run(sb, `git remote add origin ${URL}`);
  assert.equal(r.text, 'error: remote origin already exists.');
  await runAll(sb, ['git remote rename origin hq']);
  assert.equal((await run(sb, 'git remote')).text, 'hq');
  await runAll(sb, ['git remote remove hq']);
  assert.equal((await run(sb, 'git remote')).text, '');
});

test('git push：上流がないと断り、-u で届けて上流を覚える。本社が空なら最初の札が既定のブランチ', async () => {
  const sb = makeSandbox();
  await runAll(sb, ['git init', 'echo a > a.txt', 'git add a.txt', 'git commit -m "first"', 'gh repo create practice --public', `git remote add origin ${URL}`]);
  let r = await run(sb, 'git push');
  assert.equal(r.code, 128);
  assert.match(r.text, /has no upstream branch[\s\S]*git push --set-upstream origin main/);
  r = await run(sb, 'git push -u origin main');
  assert.equal(r.code, 0);
  assert.match(r.text, / \* \[new branch\] {6}main -> main/);
  assert.match(r.text, /branch 'main' set up to track 'origin\/main'\./);
  const repo = local(sb);
  assert.equal(hubMain(sb), repo.refs['refs/heads/main']);
  assert.equal(repo.refs['refs/remotes/origin/main'], repo.refs['refs/heads/main']);
  assert.equal(hub(sb).repo.head, 'ref: refs/heads/main');
  assert.match((await run(sb, 'git status')).text, /Your branch is up to date with 'origin\/main'\./);
  assert.equal((await run(sb, 'git push')).text, 'Everything up-to-date');
});

test('git status と -sb と branch -vv：本社より進んでいる数', async () => {
  const sb = await pushed();
  await runAll(sb, ['echo b >> a.txt', 'git commit -am "second"']);
  assert.match((await run(sb, 'git status')).text, /ahead of 'origin\/main' by 1 commit\.\n {2}\(use "git push" to publish your local commits\)/);
  assert.equal((await run(sb, 'git status -sb')).text, '## main...origin/main [ahead 1]');
  assert.match((await run(sb, 'git branch -vv')).text, /^\* main [0-9a-f]{7} \[origin\/main: ahead 1\] second$/);
  const v = await sb.view();
  assert.deepEqual(v.repo.upstream, { name: 'origin/main', gone: false, ahead: 1, behind: 0 });
});

test('本社がない・github.com でない URL は、本物に近い言葉で断る', async () => {
  const sb = makeSandbox();
  await runAll(sb, ['git init', 'echo a > a.txt', 'git add a.txt', 'git commit -m "first"', `git remote add origin ${URL}`]);
  let r = await run(sb, 'git push -u origin main');
  assert.match(r.text, /^remote: Repository not found\./);
  await runAll(sb, ['git remote set-url origin https://example.com/x/y.git']);
  r = await run(sb, 'git fetch');
  assert.match(r.text, /Could not resolve host/);
});

// ------------------------------------------------------------
// clone・fetch・pull
// ------------------------------------------------------------
test('git clone：丸ごと写して、上流と origin/HEAD も整う。空の本社なら警告だけ', async () => {
  const sb = await pushed();
  let r = await run(sb, `git clone ${URL} ~/lab`);
  assert.equal(r.code, 0);
  assert.match(r.text, /^Cloning into '\/home\/trainee\/lab'\.\.\./);
  const lab = local(sb, '/home/trainee/lab');
  assert.equal(lab.refs['refs/heads/main'], hubMain(sb));
  assert.equal(lab.config['branch.main.remote'], 'origin');
  assert.equal(sb.fs.read('/home/trainee/lab/a.txt'), 'a\n');
  await runAll(sb, ['cd ~/lab']);
  assert.match((await run(sb, 'git log --oneline --all')).text, /\(HEAD -> main, origin\/main, origin\/HEAD\) first/);
  r = await run(sb, `git clone ${URL} ~/lab`);
  assert.match(r.text, /already exists and is not an empty directory/);
  await runAll(sb, ['gh repo create empty --public', 'cd ~']);
  r = await run(sb, 'git clone https://github.com/trainee/empty.git');
  assert.match(r.text, /warning: You appear to have cloned an empty repository\./);
});

test('git fetch は origin/main だけを動かし、git pull は早送りで合わせる', async () => {
  const sb = await pushed();
  await runAll(sb, [`git clone ${URL} ~/lab`, 'cd ~/lab', 'echo c > c.txt', 'git add c.txt', 'git commit -m "from lab"', 'git push', 'cd ~/practice']);
  const repo = local(sb);
  const before = repo.refs['refs/heads/main'];
  assert.match((await run(sb, 'git status')).text, /up to date/, 'fetch するまでは写しが古い');
  const r = await run(sb, 'git fetch');
  assert.match(r.text, /^From https:\/\/github\.com\/trainee\/practice\n {3}[0-9a-f]{7}\.\.[0-9a-f]{7} {2}main {7}-> origin\/main$/);
  assert.equal(repo.refs['refs/heads/main'], before, '手元の main は動かない');
  assert.match((await run(sb, 'git status')).text, /behind 'origin\/main' by 1 commit, and can be fast-forwarded/);
  assert.match((await run(sb, 'git pull')).text, /Fast-forward/);
  assert.equal(repo.refs['refs/heads/main'], hubMain(sb));
  assert.equal(sb.fs.read('/home/trainee/practice/c.txt'), 'c\n');
});

test('分かれたとき：push は fetch first で断られ、pull は合わせ方を聞いて止まり、--no-rebase で合流駅', async () => {
  const sb = await pushed();
  await runAll(sb, [`git clone ${URL} ~/lab`, 'cd ~/lab', 'echo c > c.txt', 'git add c.txt', 'git commit -m "from lab"', 'git push', 'cd ~/practice',
    'echo d > d.txt', 'git add d.txt', 'git commit -m "from practice"']);
  const hubBefore = hubMain(sb);
  let r = await run(sb, 'git push');
  assert.equal(r.code, 1);
  assert.match(r.text, / ! \[rejected\] {8}main -> main \(fetch first\)/);
  assert.match(r.text, /hint: Updates were rejected because the remote contains work that you do not/);
  assert.equal(hubMain(sb), hubBefore, '本社は変わらない');
  r = await run(sb, 'git pull');
  assert.equal(r.code, 128);
  assert.match(r.text, /fatal: Need to specify how to reconcile divergent branches\./);
  // 2回目の push は、写しに本社の駅があるので non-fast-forward
  r = await run(sb, 'git push');
  assert.match(r.text, /\(non-fast-forward\)/);
  r = await run(sb, 'git pull --no-rebase');
  assert.equal(r.code, 0);
  const repo = local(sb);
  const head = repo.objects[repo.refs['refs/heads/main']];
  assert.equal(head.parents.length, 2);
  assert.equal(head.message, "Merge branch 'main' of https://github.com/trainee/practice\n");
  await runAll(sb, ['git push']);
  assert.equal(hubMain(sb), repo.refs['refs/heads/main']);
  // pull.ff only なら止まる
  await runAll(sb, ['git config pull.ff only']);
  assert.equal((await run(sb, 'git pull')).text, 'Already up to date.');
});

test('git pull --rebase は付け替えてまっすぐにする（段階5）、--force は押し通す（本社の駅が消える）', async () => {
  let sb = await pushed();
  await runAll(sb, [`git clone ${URL} ~/lab`, 'cd ~/lab', 'git commit --allow-empty -m "lab"', 'git push', 'cd ~/practice', 'git commit --allow-empty -m "mine"']);
  const rb = await run(sb, 'git pull --rebase');
  assert.match(rb.text, /Successfully rebased and updated refs\/heads\/main\./);
  const repo = sb.repos['/home/trainee/practice'];
  const tip = repo.objects[repo.refs['refs/heads/main']];
  assert.equal(tip.message, 'mine\n');
  assert.equal(tip.parents.length, 1);
  assert.equal(repo.objects[tip.parents[0]].message, 'lab\n', 'lab の駅の先に付け替わる');

  sb = await pushed();
  await runAll(sb, [`git clone ${URL} ~/lab`, 'cd ~/lab', 'git commit --allow-empty -m "lab"', 'git push', 'cd ~/practice', 'git commit --allow-empty -m "mine"']);
  const r = await run(sb, 'git push --force');
  assert.match(r.text, / \+ [0-9a-f]{7}\.\.\.[0-9a-f]{7} main -> main \(forced update\)/);
  const msgs = Object.values(hub(sb).repo.objects).filter((o) => o.type === 'commit');
  assert.ok(msgs.length >= 3, '台帳には残っている');
  assert.equal(hub(sb).repo.objects[hubMain(sb)].message, 'mine\n');
});

test('git switch で本社の札から手元の札を作る・fetch --prune・branch -a/-r', async () => {
  const sb = await pushed();
  await runAll(sb, [`git clone ${URL} ~/lab`, 'cd ~/lab', 'git switch -c feature/x', 'git commit --allow-empty -m "x"', 'git push -u origin feature/x', 'cd ~/practice', 'git fetch']);
  let r = await run(sb, 'git switch feature/x');
  assert.match(r.text, /branch 'feature\/x' set up to track 'origin\/feature\/x'\./);
  assert.match(r.text, /Switched to a new branch 'feature\/x'/);
  await runAll(sb, ['git switch main']);
  assert.equal((await run(sb, 'git branch -r')).text, '  origin/HEAD -> origin/main\n  origin/feature/x\n  origin/main');
  sb.hub['trainee/practice'].repo.refs['refs/heads/feature/x'] = undefined;
  delete sb.hub['trainee/practice'].repo.refs['refs/heads/feature/x'];
  r = await run(sb, 'git fetch --prune');
  assert.match(r.text, / - \[deleted\] {9}\(none\) {5}-> origin\/feature\/x/);
  assert.match((await run(sb, 'git branch -vv')).text, /feature\/x [0-9a-f]{7} \[origin\/feature\/x: gone\] x/);
});

// ------------------------------------------------------------
// gh と保護
// ------------------------------------------------------------
test('gh：Issue と申請書は通し番号。自分では承認できない。マージで Closes の Issue が閉じる', async () => {
  const sb = await pushed();
  await runAll(sb, ['gh issue create --title "typo" --body "x"', 'git switch -c fix/t', 'git commit --allow-empty -m "fix"']);
  let r = await run(sb, 'gh pr create --title "Fix" --body "Closes #1"');
  assert.match(r.text, /must first push the current branch/);
  await runAll(sb, ['git push -u origin fix/t']);
  r = await run(sb, 'gh pr create --title "Fix" --body "Closes #1"');
  assert.match(r.text, /https:\/\/github\.com\/trainee\/practice\/pull\/2$/);
  r = await run(sb, 'gh pr review 2 --approve');
  assert.match(r.text, /Can not approve your own pull request/);
  r = await run(sb, 'gh pr merge 2');
  assert.match(r.text, /--merge（合流駅を建てる）か --squash/);
  r = await run(sb, 'gh pr merge 2 --merge --delete-branch');
  assert.match(r.text, /Merged pull request trainee\/practice#2 \(Fix\)[\s\S]*Closed issue trainee\/practice#1[\s\S]*Deleted remote branch fix\/t/);
  const h = hub(sb);
  assert.equal(h.issues[0].state, 'closed');
  assert.equal(h.pulls[0].state, 'merged');
  assert.equal(h.repo.objects[hubMain(sb)].message, 'Merge pull request #2 from trainee/fix/t\n\nFix\n');
  assert.equal(h.repo.objects[hubMain(sb)].parents.length, 2);
  assert.deepEqual(closingRefs('Fixes #3 and resolves #4, close #3'), [3, 4]);
});

test('gh pr merge --squash は1つの駅にまとめる。衝突する申請書はマージできない', async () => {
  const sb = await pushed();
  await runAll(sb, ['git switch -c s', 'echo s1 > s.txt', 'git add s.txt', 'git commit -m "s1"', 'echo s2 >> s.txt', 'git commit -am "s2"', 'git push -u origin s',
    'gh pr create --title "S" --body "s"', 'gh pr merge --squash']);
  const h = hub(sb);
  const tip = h.repo.objects[hubMain(sb)];
  assert.equal(tip.parents.length, 1);
  assert.equal(tip.message, 'S (#1)\n\n* s1\n* s2\n');
  await runAll(sb, ['git switch main', 'git pull', 'git switch -c c', 'echo mine > a.txt', 'git commit -am "c"', 'git push -u origin c',
    'gh pr create --title "C" --body "c"']);
  h.repo.refs['refs/heads/main'] = h.repo.refs['refs/heads/main']; // そのまま
  const { applyHubStep } = await import('../../games/branchline/js/git/hub.js');
  await applyHubStep(sb, { hub: 'edit', branch: 'main', files: { 'a.txt': 'theirs\n' }, message: 'edit on web' });
  const r = await run(sb, 'gh pr merge 2 --merge');
  assert.match(r.text, /is not mergeable/);
  assert.equal(h.pulls[1].state, 'open');
});

test('保護された札には直接 push できない（GH006）が、申請書なら入る', async () => {
  const sb = await pushed();
  sb.hub['trainee/practice'].protected.push('main');
  await runAll(sb, ['git commit --allow-empty -m "direct"']);
  const r = await run(sb, 'git push');
  assert.equal(r.code, 1);
  assert.match(r.text, /GH006: Protected branch update failed for refs\/heads\/main\./);
  assert.match(r.text, /\[remote rejected\] main -> main \(protected branch hook declined\)/);
  await runAll(sb, ['git switch -c docs/d', 'git push -u origin docs/d', 'gh pr create --title "D" --body "d"', 'gh pr merge --merge']);
  assert.equal(hub(sb).pulls[0].state, 'merged');
});

test('セーブ：本社も含めて JSON にして戻せる。本社の目標も判定できる', async () => {
  const sb = await pushed();
  await runAll(sb, ['gh issue create --title "x"']);
  const back = new Sandbox(JSON.parse(JSON.stringify(sb.toJSON())));
  assert.equal(back.hub['trainee/practice'].issues.length, 1);
  assert.match((await run(back, 'git status')).text, /up to date with 'origin\/main'/);
  const res = await checkGoals(back, [
    { type: 'hubSame', branch: 'main' },
    { type: 'remote', name: 'origin', url: 'git@github.com:trainee/practice.git' },
    { type: 'upstream', branch: 'main', value: 'origin/main' },
    { type: 'tracking', ref: 'origin/main', same: true },
    { type: 'hubIssue', state: 'open' },
    { type: 'hubPull', state: 'open' },
    { type: 'hubBranch', name: 'nope', exists: false },
  ]);
  assert.deepEqual(res, [true, true, true, true, true, false, true]);
  // 古いセーブ（hub がない）でも動く
  const old = sb.toJSON();
  delete old.hub;
  assert.deepEqual(new Sandbox(old).hub, {});
});

// ------------------------------------------------------------
// 実地ミッション：貼り付け
// ------------------------------------------------------------
const REMOTE_V = 'origin\thttps://github.com/someone/branchline-practice.git (fetch)\norigin\thttps://github.com/someone/branchline-practice.git (push)';
const LOG5 = [
  'a1b2c3d (HEAD -> main, origin/main, origin/HEAD) 支社2から：往復の確認',
  'b2c3d4e 合流する',
  'c3d4e5f README を書く',
].join('\n');

test('4章の判定：remote -v と log を続けて貼ると往復を確かめる。名前は事実に残さない', () => {
  assert.deepEqual(parseRemotes(REMOTE_V).map((r) => r.kind), ['fetch', 'push']);
  assert.equal(parseGithubUrl('git@github.com:someone/branchline-practice.git').protocol, 'ssh');
  let r = checkRoundTrip(`$ git remote -v\n${REMOTE_V}\n$ git log --oneline -5\n${LOG5}`);
  assert.equal(r.pass, true);
  assert.deepEqual(r.facts, { protocol: 'https', roundTrip: true });
  assert.equal(r.repoRef, 'someone/branchline-practice');
  assert.ok(!JSON.stringify(r.facts).includes('someone'));
  r = checkRoundTrip(LOG5);
  assert.equal(r.pass, false, 'remote -v がない');
  r = checkRoundTrip(`${REMOTE_V}\nb2c3d4e (HEAD -> main) 合流する`);
  assert.equal(r.pass, false, '往復の駅がない');
  assert.ok(r.items.some((i) => i.level === 'warn' && /ずれて/.test(i.text)));
});

test('4章の判定：URL にトークンが入っていたら、判定せずに止める', () => {
  const r = judgePaste('roundTrip', `origin\thttps://someone:ghp_${'a'.repeat(36)}@github.com/someone/branchline-practice.git (fetch)`);
  assert.equal(r.blocked, true);
});

test('5章の判定：申請書をマージした駅を見つける（合流でもスカッシュでも）', () => {
  let r = checkPullRequest([
    '*   d4e5f6a (HEAD -> main, origin/main, origin/HEAD) Merge pull request #2 from someone/docs/readme',
    '|\\',
    '| * e5f6a7b README に説明を足す',
    '|/',
    '* f6a7b8c 支社2から：往復の確認',
  ].join('\n'));
  assert.equal(r.pass, true);
  assert.deepEqual(r.facts, { mergedPr: true, squash: false });
  r = checkPullRequest('* 1234567 (HEAD -> main, origin/main) README に説明を足す (#2)\n* 2345678 前の駅');
  assert.equal(r.pass, true);
  assert.equal(r.facts.squash, true);
  r = checkPullRequest('* 1234567 (HEAD -> docs/readme, origin/docs/readme) README に説明を足す');
  assert.equal(r.pass, false);
  assert.ok(r.items.some((i) => /docs\/readme に乗って/.test(i.text)));
});

// ------------------------------------------------------------
// 実地ミッション：公開 API
// ------------------------------------------------------------
test('公開 API：入力は URL か 持ち主/名前 だけを通す', () => {
  assert.deepEqual(parseRepoRef('someone/branchline-practice'), { owner: 'someone', repo: 'branchline-practice' });
  assert.deepEqual(parseRepoRef('https://github.com/someone/branchline-practice.git'), { owner: 'someone', repo: 'branchline-practice' });
  assert.deepEqual(parseRepoRef('git@github.com:someone/branchline-practice.git'), { owner: 'someone', repo: 'branchline-practice' });
  for (const bad of ['', 'someone', 'someone/repo/extra', '../etc/passwd', 'some one/repo', 'someone/re?po', '-bad/repo']) {
    assert.equal(parseRepoRef(bad), null, bad);
  }
});

function fakeFetch(routes, calls) {
  return async (url, init) => {
    calls.push({ url, init });
    const path = url.replace('https://api.github.com', '');
    const hit = routes[path];
    const status = hit?.status ?? (hit ? 200 : 404);
    const headers = new Map(Object.entries(hit?.headers ?? { 'x-ratelimit-remaining': '57', 'x-ratelimit-reset': '1800000000' }));
    return { status, ok: status >= 200 && status < 300, headers: { get: (k) => headers.get(k) ?? null }, json: async () => hit?.body ?? { message: 'Not Found' } };
  };
}

test('公開 API：4章は2回だけ読み、鍵を送らず、1分は覚えておく', async () => {
  clearApiCache();
  const calls = [];
  const routes = {
    '/repos/someone/branchline-practice': { body: { full_name: 'someone/branchline-practice', private: false, default_branch: 'main' } },
    '/repos/someone/branchline-practice/commits?sha=main&per_page=30': {
      body: ['支社2から：往復の確認', '合流する', 'a', 'b', 'c', 'd'].map((m) => ({ commit: { message: `${m}\n` } })),
    },
  };
  const ref = parseRepoRef('someone/branchline-practice');
  const res = await readRepo('roundTrip', ref, { fetchFn: fakeFetch(routes, calls), now: 1000 });
  assert.equal(res.ok, true);
  assert.equal(res.remaining, 57);
  assert.equal(calls.length, 2);
  for (const c of calls) {
    assert.equal(c.init.credentials, 'omit');
    assert.ok(!('Authorization' in c.init.headers));
  }
  const j = judgeRoundTrip(res.data);
  assert.equal(j.pass, true);
  assert.deepEqual(j.facts, { roundTrip: true, public: true, via: 'api' });
  await readRepo('roundTrip', ref, { fetchFn: fakeFetch(routes, calls), now: 30000 });
  assert.equal(calls.length, 2, '1分以内は読み直さない');
  await readRepo('roundTrip', ref, { fetchFn: fakeFetch(routes, calls), now: 70000 });
  assert.equal(calls.length, 4);
});

test('公開 API：見つからない（非公開）・上限・つながらない を言い分ける', async () => {
  clearApiCache();
  const ref = parseRepoRef('someone/hidden');
  let r = await readRepo('roundTrip', ref, { fetchFn: fakeFetch({}, []) });
  assert.equal(r.error, 'not-found');
  assert.match(apiErrorText(r), /公開（Public）/);
  const limited = { '/repos/someone/hidden': { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1000' } } };
  r = await readRepo('roundTrip', ref, { fetchFn: fakeFetch(limited, []) });
  assert.equal(r.error, 'rate-limit');
  assert.match(apiErrorText(r, 0), /60回/);
  r = await readRepo('roundTrip', ref, { fetchFn: async () => { throw new Error('offline'); } });
  assert.equal(r.error, 'network');
});

test('公開 API：5章はマージした申請書と閉じた Issue を見る', () => {
  let j = judgeGithubFlow([
    [{ number: 2, merged_at: '2026-12-14T00:00:00Z', body: 'Closes #1' }, { number: 3, merged_at: null, body: '' }],
    [{ number: 1, state: 'closed' }, { number: 2, state: 'closed', pull_request: {} }],
  ]);
  assert.equal(j.pass, true);
  assert.equal(j.facts.linked, true);
  j = judgeGithubFlow([[{ number: 3, merged_at: null }], []]);
  assert.equal(j.pass, false);
  j = judgeGithubFlow([[{ number: 2, merged_at: 'x', body: '' }], [{ number: 1, state: 'closed' }]]);
  assert.equal(j.pass, true);
  assert.ok(j.items.some((i) => i.level === 'warn' && /Closes/.test(i.text)));
});
