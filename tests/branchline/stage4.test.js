// 段階4のテスト：自分の路線網（tools/git-map.py の出力の読み込み・路線網・診断・実地ミッションの判定）と、
// 6章のために模型に足した gh repo create --source . --push・gh repo edit --default-branch。
// 路線網の例は作り物（fixtures/git-map-pc.json・git-map-lab.json）。作者の環境の情報は入れない。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, readdirSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { makeSandbox, run, runAll } from './helpers.js';
import {
  parseMap, normalizeMap, loadMap, removeMachine, resetStart, ensureNet, buildNetwork, diagnose, guessOwner,
  compareStart, judgeNetmap, cdCmd, cleanMachine, LEVELS,
} from '../../games/branchline/js/systems/netmap.js';
import { CHAPTERS } from '../../games/branchline/js/core/catalog.js';
import { createNewSave } from '../../games/branchline/js/core/state.js';

const FIX = resolve(import.meta.dirname, 'fixtures');
const ROOT = resolve(import.meta.dirname, '../..');
const raw = (name) => readFileSync(join(FIX, name), 'utf8');
const PC = () => parseMap(raw('git-map-pc.json')).map;
const LAB = () => parseMap(raw('git-map-lab.json')).map;
const find = (list, id, path = undefined, machine = undefined) => list.find((d) => d.id === id
  && (path === undefined || d.path === path) && (machine === undefined || d.machine === machine));

// ------------------------------------------------------------
// 読み込み
// ------------------------------------------------------------
test('parseMap：空・JSON でない・道具の出力でない・新しすぎる形は断る', () => {
  assert.equal(parseMap('').ok, false);
  assert.match(parseMap('{ not json').error, /JSON/);
  assert.match(parseMap('{"repos": []}').error, /git-map/);
  assert.match(parseMap('{"tool": "git-map", "format": 99, "repos": []}').error, /新しい形/);
});

test('parseMap：鍵らしい文字列があれば読み込まない（中身は返さない）', () => {
  const text = raw('git-map-pc.json').replace('https://github.com/trainee/lab-notes.git', `https://x:ghp_${'a'.repeat(36)}@github.com/trainee/lab-notes.git`);
  const r = parseMap(text);
  assert.equal(r.ok, false);
  assert.equal(r.error, 'secrets');
  assert.ok(r.secrets.length >= 1);
  assert.ok(!JSON.stringify(r).includes('a'.repeat(36)), '見つけた中身は返さない');
});

test('normalizeMap：足りない項目を補い、文字だけの書き方も読む。計算機の名前は英数字だけ', () => {
  const m = normalizeMap({
    tool: 'git-map', machine: 'my pc<script>', repos: [{ path: '~/a', remotes: ['git@github.com:trainee/a.git'], branches: ['main'] }],
    untracked: ['~/b'],
  });
  assert.equal(m.machine, 'mypcscript');
  assert.equal(m.repos[0].name, 'a');
  assert.equal(m.repos[0].remotes[0].repo, 'trainee/a');
  assert.equal(m.repos[0].remotes[0].protocol, 'ssh');
  assert.equal(m.repos[0].branches[0].name, 'main');
  assert.deepEqual(m.untracked[0].name, 'b');
  assert.equal(cleanMachine(''), 'pc');
});

test('loadMap：計算機ごとに最初の読み込みを出発点に残す。消す・出発点にし直す', () => {
  const net = ensureNet({ netmap: { start: null, latest: null } }); // 古いセーブの形
  assert.deepEqual(loadMap(net, PC()), { first: true, replaced: false });
  const again = { ...PC(), scannedAt: '2026-12-20T10:00:00' };
  assert.deepEqual(loadMap(net, again), { first: false, replaced: true });
  assert.equal(net.start.pc.scannedAt, '2026-12-14T10:00:00');
  assert.equal(net.latest.pc.scannedAt, '2026-12-20T10:00:00');
  resetStart(net, 'pc');
  assert.equal(net.start.pc.scannedAt, '2026-12-20T10:00:00');
  net.ignore['pc|~/x'] = true;
  removeMachine(net, 'pc');
  assert.deepEqual([net.start, net.latest, net.ignore], [{}, {}, {}]);
  assert.deepEqual(createNewSave(0).netmap, ensureNet({ netmap: {} }));
});

// ------------------------------------------------------------
// 路線網
// ------------------------------------------------------------
test('buildNetwork：本社でつながった写し・借りた路線・名前が同じだけの写し', () => {
  const net = buildNetwork([PC(), LAB()]);
  assert.equal(net.owner, 'trainee');
  assert.equal(guessOwner([PC(), LAB()]), 'trainee');
  const notes = net.hub.find((x) => x.key === 'trainee/lab-notes');
  assert.deepEqual(notes.copies.map((c) => c.machine).sort(), ['lab', 'pc']);
  assert.equal(net.hub.find((x) => x.key === 'someone-else/shared-lib').borrowed, true);
  // PC の thesis-analysis（Git あり・本社なし）と研究室の thesis-analysis（Git なし）
  assert.equal(net.loose.length, 1);
  assert.deepEqual(net.loose[0].items.map((i) => `${i.machine}:${i.type}`).sort(), ['lab:folder', 'pc:repo']);
});

// ------------------------------------------------------------
// 診断
// ------------------------------------------------------------
test('診断：作り物の2台の路線網に、決めた印が付く', () => {
  const d = diagnose([PC(), LAB()]);
  const high = (id, path, m) => assert.equal(find(d, id, path, m)?.level, 'high', `${id} ${path ?? ''} は「先に直す」`);
  const has = (id, path, m) => assert.ok(find(d, id, path, m), `${id} ${path ?? ''} ${m ?? ''}`);
  high('no-remote', '~/research/thesis-analysis');
  high('local-branch', '~/research/exercises');
  assert.match(find(d, 'local-branch').title, /task2.*3/);
  high('big-files', '~/research/exercises'); // 210 MB は GitHub が断る大きさ
  high('secret-files', '~/dev/portfolio-site');
  assert.equal(find(d, 'secret-files').incident, 'secret-committed');
  high('unpushed', '~/dev/portfolio-site');
  high('unpushed', '~/lab-notes', 'lab');
  high('unknown-canonical');
  has('behind', '~/research/lab-notes', 'pc');
  has('master-branch', '~/research/thesis-analysis');
  has('email-history', '~/research/thesis-analysis');
  has('email-history', '~/research/exercises');
  has('risky-files', '~/research/thesis-analysis');
  has('merged-branch', '~/research/exercises');
  has('gone', '~/research/exercises');
  has('stale-fetch', '~/research/exercises');
  has('stash', '~/research/lab-notes');
  has('dirty', '~/dev/portfolio-site');
  has('default-branch', null, 'pc');
  has('default-branch', null, 'lab');
  has('email-config', null, 'lab');
  assert.equal(find(d, 'email-config', null, 'pc'), undefined, 'PC のメールは公開用');
  has('editor', null, 'pc');
  has('login-mix', null, 'pc'); // toy-game が SSH
  has('login-mix', null, 'lab'); // ホストの別名で SSH
  has('untracked', '~/research/theme-b');
  assert.equal(find(d, 'untracked', '~/research/theme-b').level, 'mid', 'コードのあるフォルダは「直すとよい」');
  assert.equal(find(d, 'untracked', '~/research/slides').level, 'info', '資料の置き場は「知っておく」');
  has('broken-git', '~', 'lab');
  // 計算機（server）の Git なしのフォルダには、動いている計算を確かめる注意が付く
  assert.match(find(d, 'untracked', '~/research/thesis-analysis', 'lab').note, /qstat/);
  // 並びは重い順
  const order = d.map((x) => LEVELS[x.level].order);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  // 鍵は重ならない
  assert.equal(new Set(d.map((x) => x.key)).size, d.length);
});

test('診断：借りた路線には、手直しの記録だけを勧める', () => {
  const d = diagnose([PC(), LAB()]);
  const shared = d.filter((x) => x.path === '~/research/thesis-analysis/external/shared-lib');
  assert.deepEqual(shared.map((x) => x.id), ['borrowed-edits']);
  // 自分の名前を変えると、見え方が入れ替わる
  const d2 = diagnose([PC(), LAB()], { owner: 'someone-else' });
  assert.ok(find(d2, 'detached', '~/research/thesis-analysis/external/shared-lib'), '自分のものなら札なし運行の印');
  assert.ok(!find(d2, 'unpushed', '~/dev/portfolio-site'), 'trainee のものは借りた路線になる');
});

test('診断：対象外・決めた正本・ログインの方式で変わる', () => {
  const base = diagnose([PC(), LAB()]);
  const ign = diagnose([PC(), LAB()], { ignore: { 'pc|~/research/slides': true } });
  assert.ok(find(base, 'untracked', '~/research/slides'));
  assert.ok(!find(ign, 'untracked', '~/research/slides'));
  const g = buildNetwork([PC(), LAB()]).loose[0];
  const planned = diagnose([PC(), LAB()], { plan: { [g.key]: { canonical: 'lab|~/research/thesis-analysis' } } });
  assert.equal(find(planned, 'unknown-canonical').level, 'info');
  assert.match(find(planned, 'unknown-canonical').detail, /正本：lab の ~\/research\/thesis-analysis/);
  const ssh = diagnose([PC()], { login: 'ssh' });
  assert.match(find(ssh, 'login-mix', null, 'pc').title, /SSH/);
  assert.match(find(ssh, 'login-mix', null, 'pc').fix[0].cmd, /git@github\.com:trainee\//);
});

test('診断：どれにも手順書（確かめる・直す）が付き、章は実在する。コマンドに undefined・null が混ざらない', () => {
  const ids = CHAPTERS.map((c) => c.id);
  for (const d of diagnose([PC(), LAB()])) {
    assert.ok(d.title && d.detail, d.key);
    assert.ok(d.check.length && (d.fix.length || d.id === 'stale-fetch'), `${d.key} に手順`);
    for (const c of d.chapters) assert.ok(ids.includes(c), `${d.key} の章 ${c}`);
    for (const st of [...d.check, ...d.fix, ...d.undo]) {
      assert.ok(st.text || st.cmd, d.key);
      if (st.cmd) assert.doesNotMatch(st.cmd, /undefined|null|\[object/, `${d.key}：${st.cmd}`);
    }
  }
});

test('diagnose：Windows の計算機には PowerShell の、計算機（Linux）には bash のコマンド', () => {
  const d = diagnose([PC(), LAB()]);
  assert.match(find(d, 'untracked', '~/research/theme-b').undo[0].cmd, /^Remove-Item/);
  assert.match(find(d, 'untracked', '~/research/lecture-notes', 'lab').undo[0].cmd, /^rm -rf \.git$/);
  assert.equal(find(d, 'broken-git', '~').fix[0].cmd, 'rmdir ~/.git');
});

test('cdCmd：PowerShell と bash の両方で通る書き方', () => {
  assert.equal(cdCmd('~/research/研究ログ'), 'cd ~/research/研究ログ');
  assert.equal(cdCmd('~/my work/a'), "cd ~/'my work/a'");
  assert.equal(cdCmd("~/it's"), "cd ~/'it''s'");
  assert.equal(cdCmd('/data/x y'), "cd '/data/x y'");
});

// ------------------------------------------------------------
// 出発点との比べと、6章の実地ミッション
// ------------------------------------------------------------
test('judgeNetmap：読み込み直して診断が減ったら合格。残すのは数だけ', () => {
  const net = ensureNet({});
  assert.equal(judgeNetmap(net).pass, false);
  loadMap(net, PC());
  let r = judgeNetmap(net);
  assert.equal(r.pass, false, '読み込み直していない');
  assert.ok(r.items.some((i) => i.level === 'warn' && /ほかの計算機/.test(i.text)));
  // thesis-analysis に本社を付け、エディタを決めて、読み込み直した
  const fixed = PC();
  fixed.scannedAt = '2026-12-21T10:00:00';
  fixed.config.editor = 'code --wait';
  const t = fixed.repos.find((x) => x.name === 'thesis-analysis');
  t.remotes = [{ name: 'origin', url: 'https://github.com/trainee/thesis-analysis.git', host: 'github.com', repo: 'trainee/thesis-analysis', protocol: 'https' }];
  t.branches[0].upstream = 'origin/master';
  t.branches[0].unpushed = 0;
  t.lastFetch = '2026-12-21';
  loadMap(net, fixed);
  const c = compareStart(net);
  assert.ok(c.fixed.some((d) => d.id === 'no-remote'));
  assert.ok(c.fixed.some((d) => d.id === 'editor'));
  r = judgeNetmap(net);
  assert.equal(r.pass, true);
  assert.deepEqual(Object.keys(r.facts).sort(), ['fixed', 'machines', 'nowCount', 'startCount']);
  assert.ok(!JSON.stringify(r.facts).includes('~'), '置き場所は残さない');
});

// ------------------------------------------------------------
// 模型：6章で使う gh の操作
// ------------------------------------------------------------
test('gh repo create --source . --push：本社を作り、origin を登録して届ける', async () => {
  const sb = makeSandbox();
  await runAll(sb, ['git init', 'echo a > a.txt', 'git add .', 'git commit -m first']);
  let r = await run(sb, 'gh repo create practice --private --push');
  assert.equal(r.code, 1);
  assert.match(r.text, /no `--source`/);
  r = await run(sb, 'gh repo create practice --private --source . --push');
  assert.equal(r.code, 0, r.text);
  assert.equal((await run(sb, 'git status -sb')).text, '## main...origin/main');
  assert.equal(sb.hub['trainee/practice'].visibility, 'private');
  r = await run(sb, 'gh repo create other --public --source .');
  assert.match(r.text, /Unable to add remote "origin"/);
});

test('gh repo edit --default-branch：本社の既定を変える。ない札は断る。既定でなくなった札は消せる', async () => {
  const sb = makeSandbox();
  await runAll(sb, ['git config --global init.defaultBranch master', 'git init', 'echo a > a.txt', 'git add .', 'git commit -m first',
    'gh repo create practice --private --source . --push', 'git branch -m master main']);
  assert.match((await run(sb, 'git push origin --delete master')).text, /refusing to delete the current branch/);
  assert.match((await run(sb, 'gh repo edit --default-branch main')).text, /does not exist/);
  await runAll(sb, ['git push -u origin main', 'gh repo edit --default-branch main', 'git push origin --delete master']);
  assert.match((await run(sb, 'gh repo view')).text, /既定のブランチ：main/);
});

// ------------------------------------------------------------
// tools/git-map.py：テスト用の小さなリポジトリをその場で作って動かす
// ------------------------------------------------------------
const PY = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
const HAS_GIT = spawnSync('git', ['--version']).status === 0;

/** フォルダの中の全部のファイルの大きさと時刻（読むだけだったかを比べる） */
function snapshot(dir) {
  const out = {};
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else out[p] = `${st.size}:${st.mtimeMs}`;
    }
  };
  walk(dir);
  return out;
}

test('git-map.py：小さなリポジトリを読み、決めた形で出す。何も書き換えない。鍵の中身もメールも出さない', { skip: !PY || !HAS_GIT ? 'python か git がない' : false }, () => {
  const home = mkdtempSync(join(tmpdir(), 'git-map-'));
  try {
    const env = {
      ...process.env, HOME: home, USERPROFILE: home, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: join(home, '.gitconfig'),
      GIT_AUTHOR_DATE: '2026-12-14T10:00:00', GIT_COMMITTER_DATE: '2026-12-14T10:00:00',
    };
    const git = (cwd, ...args) => {
      const r = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
      assert.equal(r.status, 0, `git ${args.join(' ')}：${r.stderr}`);
      return r.stdout;
    };
    git(home, 'config', '--global', 'user.name', 'Trainee');
    git(home, 'config', '--global', 'user.email', '12345+trainee@users.noreply.github.com');
    git(home, 'config', '--global', 'init.defaultBranch', 'main');
    // SSH の設定と、作り物の鍵（中身を読まないことを確かめる）
    mkdirSync(join(home, '.ssh'));
    writeFileSync(join(home, '.ssh', 'config'), 'Host github-notes\n  HostName github.com\n  IdentityFile ~/.ssh/id_ed25519_notes\n\nHost *\n  ServerAliveInterval 60\n');
    writeFileSync(join(home, '.ssh', 'id_ed25519_notes'), '-----BEGIN OPENSSH PRIVATE KEY-----\nFAKE\n-----END OPENSSH PRIVATE KEY-----\n');
    writeFileSync(join(home, '.ssh', 'id_ed25519_notes.pub'), 'ssh-ed25519 AAAAFAKE test\n');

    const work = join(home, 'work');
    // a：本社あり（URL にユーザー名とパスワード）。大きいファイル・PDF・仮のメール・未コミットの変更・手元だけの札
    const a = join(work, 'alpha');
    mkdirSync(a, { recursive: true });
    git(a, 'init');
    writeFileSync(join(a, 'main.py'), 'print(1)\n');
    writeFileSync(join(a, 'paper.pdf'), 'x'.repeat(20000));
    git(a, 'add', '.');
    git(a, 'commit', '-m', 'first');
    git(a, '-c', 'user.email=you@example.com', 'commit', '--allow-empty', '-m', 'placeholder');
    git(a, 'switch', '-c', 'feature');
    git(a, 'commit', '--allow-empty', '-m', 'local only');
    git(a, 'switch', 'main');
    git(a, 'remote', 'add', 'origin', 'https://someone:hunter2@github.com/trainee/alpha.git');
    writeFileSync(join(a, 'main.py'), 'print(2)\n');
    // b：SSH の別名でつないだリポジトリ（本当のホストに読み替える）
    const b = join(work, 'beta');
    mkdirSync(b, { recursive: true });
    git(b, 'init');
    writeFileSync(join(b, 'x.txt'), 'x\n');
    git(b, 'add', '.');
    git(b, 'commit', '-m', 'b');
    git(b, 'remote', 'add', 'origin', 'git@github-notes:trainee/beta.git');
    // Git のないフォルダ（コードあり）と、中身のない .git
    mkdirSync(join(work, 'gamma', 'src'), { recursive: true });
    writeFileSync(join(work, 'gamma', 'src', 'run.py'), 'print(3)\n');
    mkdirSync(join(work, 'delta', '.git'), { recursive: true });

    const before = snapshot(home);
    const r = spawnSync(PY, [join(ROOT, 'tools', 'git-map.py'), work, '--name', 'test', '--big-mb', '0.01', '--out', '-'], { env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(snapshot(home), before, 'どのファイルも変わっていない（読むだけ）');
    assert.doesNotMatch(r.stdout, /BEGIN|FAKE|hunter2|someone|noreply\.github|example\.com/, '鍵の中身・パスワード・メールを出さない');

    const p = parseMap(r.stdout);
    assert.ok(p.ok, p.error);
    const m = p.map;
    assert.equal(m.machine, 'test');
    assert.equal(m.config.defaultBranch, 'main');
    assert.equal(m.config.emailIsNoreply, true);
    assert.deepEqual(m.ssh.hosts, [{ alias: 'github-notes', hostName: 'github.com', keyFile: 'id_ed25519_notes', github: true }]);
    assert.deepEqual(m.ssh.keyFiles, ['id_ed25519_notes']);
    const ra = m.repos.find((x) => x.name === 'alpha');
    assert.equal(ra.path, '~/work/alpha');
    assert.equal(ra.branch, 'main');
    assert.deepEqual(ra.remotes[0], { name: 'origin', url: 'https://github.com/trainee/alpha.git', host: 'github.com', repo: 'trainee/alpha', protocol: 'https', alias: null });
    assert.equal(ra.dirty, 1);
    assert.equal(ra.commits, 2);
    assert.deepEqual(ra.authorEmails, { noreply: 2, placeholder: 1, other: 0, otherKinds: 0 });
    assert.ok(ra.bigFiles.some((f) => f.path === 'paper.pdf' && f.inHead));
    assert.ok(ra.riskyFiles.some((f) => f.path === 'paper.pdf' && f.kind === 'document'));
    assert.equal(ra.branches.find((x) => x.name === 'feature').unpushed, 3, '本社の写しがないので、全部の駅が手元だけ');
    const rb = m.repos.find((x) => x.name === 'beta');
    assert.equal(rb.remotes[0].host, 'github.com');
    assert.equal(rb.remotes[0].alias, 'github-notes');
    assert.equal(rb.remotes[0].protocol, 'ssh');
    assert.deepEqual(m.untracked.map((u) => [u.name, u.codeFiles]), [['gamma', true]]);
    assert.deepEqual(m.brokenGit.map((x) => x.path), ['~/work/delta']);
    // そのまま診断できる
    const d = diagnose([m]);
    assert.ok(find(d, 'local-branch', '~/work/alpha'));
    assert.ok(find(d, 'login-mix', null, 'test'), 'beta が SSH');
    assert.ok(find(d, 'broken-git', '~/work/delta'));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
