// 段階2で足した部品のテスト：git revert・実地ミッションの判定・用語カード・運用ルール帳・進み具合・共通の間隔反復
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeSandbox, run, runAll, readFile, repoOf } from './helpers.js';
import {
  detectSecrets, parseConfigList, checkConfig, parseOneline, checkFiveCommits, parseReflog, checkRescue, checkMerge, judgePaste,
} from '../../games/branchline/js/systems/realcheck.js';
import { makeQuestion, unlockTerms, skillsOf } from '../../games/branchline/js/systems/glossary.js';
import { toMarkdown, choiceTexts } from '../../games/branchline/js/systems/rulebook.js';
import {
  clearChapter, passReal, clearIncident, isRuleUnlocked, chapterStatus, chapterRecord,
} from '../../games/branchline/js/systems/progress.js';
import { createNewSave } from '../../games/branchline/js/core/state.js';
import * as shared from '../../games/_shared/srs.js';
import * as tongtian from '../../games/tongtian/js/core/srs.js';

// ------------------------------------------------------------
// git revert
// ------------------------------------------------------------
async function timetable() {
  const sb = makeSandbox();
  await runAll(sb, [
    'git init',
    'echo "始発 6:00" > t.txt', 'git add t.txt', 'git commit -m "作る"',
    'echo "終電 23:00" >> t.txt', 'git commit -am "終電を足す"',
    'echo "駅員" > s.txt', 'git add s.txt', 'git commit -m "駅員"',
  ]);
  return sb;
}

test('git revert：打ち消しの駅を建て、元の駅は残す', async () => {
  const sb = await timetable();
  const r = await run(sb, 'git revert HEAD~1');
  assert.equal(r.code, 0, r.text);
  assert.match(r.text, /^\[main [0-9a-f]{7}\] Revert "終電を足す"\n 1 file changed, 1 deletion\(-\)$/);
  assert.equal(readFile(sb, 't.txt'), '始発 6:00\n');
  assert.equal(readFile(sb, 's.txt'), '駅員\n');
  const log = await run(sb, 'git log --oneline');
  assert.deepEqual(log.text.split('\n').map((l) => l.slice(8)), ['(HEAD -> main) Revert "終電を足す"', '駅員', '終電を足す', '作る']);
  const show = await run(sb, 'git log -1');
  assert.match(show.text, /This reverts commit [0-9a-f]{40}\./);
  const reflog = await run(sb, 'git reflog -1');
  assert.match(reflog.text, /revert: Revert "終電を足す"/);
});

test('git revert -n：打ち消しをステージに載せるだけで、駅は建てない', async () => {
  const sb = await timetable();
  const head = repoOf(sb).refs['refs/heads/main'];
  const r = await run(sb, 'git revert -n HEAD~1');
  assert.equal(r.code, 0, r.text);
  assert.equal(readFile(sb, 't.txt'), '始発 6:00\n');
  const st = await run(sb, 'git status -s');
  assert.equal(st.text, 'M  t.txt');
  assert.equal(repoOf(sb).refs['refs/heads/main'], head);
});

test('git revert：ステージに変更があると止まる・衝突するなら何も変えない・合流駅は -m がいる', async () => {
  const sb = await timetable();
  await runAll(sb, ['echo x >> s.txt', 'git add s.txt']);
  let r = await run(sb, 'git revert HEAD~1');
  assert.equal(r.code, 128);
  assert.match(r.text, /your local changes would be overwritten by revert/);
  await runAll(sb, ['git reset --hard']);

  // 打ち消す駅のあとで同じ行が書き換わっている → 衝突
  await runAll(sb, ['echo "始発 6:00" > t.txt', 'echo "終電 24:00" >> t.txt', 'git commit -am "終電を 24:00 に"']);
  r = await run(sb, 'git revert HEAD~2');
  assert.equal(r.code, 1);
  assert.match(r.text, /衝突する revert はまだ扱えません/);
  assert.equal(readFile(sb, 't.txt'), '始発 6:00\n終電 24:00\n');

  await runAll(sb, ['git switch -c side', 'echo y > y.txt', 'git add y.txt', 'git commit -m y', 'git switch main', 'echo z > z.txt', 'git add z.txt', 'git commit -m z', 'git merge side']);
  r = await run(sb, 'git revert HEAD');
  assert.equal(r.code, 128);
  assert.match(r.text, /is a merge but no -m option was given/);
});

test('git revert：もう段階待ちの案内は出ない', async () => {
  const sb = makeSandbox();
  const r = await run(sb, 'git revert');
  assert.doesNotMatch(r.text, /段階/);
});

// ------------------------------------------------------------
// 実地ミッションの判定
// ------------------------------------------------------------
test('鍵らしい文字列を見つける（中身は返さない）', () => {
  assert.deepEqual(detectSecrets('user.name=a\nuser.email=b@example.com'), []);
  assert.equal(detectSecrets(`token ghp_${'a'.repeat(36)}`).length, 1);
  assert.equal(detectSecrets(`gho_${'B'.repeat(36)}`).length, 1);
  assert.equal(detectSecrets(`github_pat_${'c'.repeat(40)}`).length, 1);
  const k = detectSecrets('-----BEGIN OPENSSH PRIVATE KEY-----\nabc\n-----END OPENSSH PRIVATE KEY-----');
  assert.deepEqual(k, ['秘密鍵（-----BEGIN … PRIVATE KEY-----）']);
  assert.equal(detectSecrets('remote.origin.url=https://user:secretpass@github.com/x/y.git').length, 1);
  assert.equal(judgePaste('config', `ghp_${'z'.repeat(36)}`).blocked, true);
});

test('0章：git config --global --list を読む（--show-origin の形・改行・プロンプトの行も）', () => {
  const text = [
    'PS C:\\Users\\x> git config --global --list',
    'user.name=Trainee',
    'user.email=12345678+trainee@users.noreply.github.com',
    'init.defaultbranch=main',
    'core.autocrlf=true',
  ].join('\r\n');
  const cfg = parseConfigList(text);
  assert.equal(cfg['user.name'], 'Trainee');
  assert.equal(cfg['init.defaultbranch'], 'main');
  const r = checkConfig(text);
  assert.equal(r.pass, true);
  assert.deepEqual(r.facts, { emailPublic: true, defaultBranch: 'main', hasName: true, hasEmail: true });
  assert.ok(r.items.every((i) => i.level === 'ok'));
  // セーブに残す要点に、名前やメールそのものは入らない
  assert.doesNotMatch(JSON.stringify(r.facts), /Trainee|noreply/);

  const origin = parseConfigList('file:C:/Users/x/.gitconfig\tuser.name=A\nfile:C:/Users/x/.gitconfig\tuser.email=a@example.com');
  assert.equal(origin['user.email'], 'a@example.com');
});

test('0章：公開用でないメール・master は「直すとよいこと」、足りない項目は不合格', () => {
  const r = checkConfig('user.name=A\nuser.email=a@example.com\ninit.defaultBranch=master');
  assert.equal(r.pass, true);
  assert.deepEqual(r.items.map((i) => i.level), ['ok', 'warn', 'warn']);
  assert.equal(r.facts.emailPublic, false);
  const r2 = checkConfig('user.name=A');
  assert.equal(r2.pass, false);
  assert.ok(r2.items.some((i) => i.level === 'ng' && i.fix.includes('init.defaultBranch')));
  assert.equal(checkConfig('').pass, false);
});

test('1章：git log --oneline で5駅を数える', () => {
  const five = [
    'a1b2c3d (HEAD -> main) 駅の一覧に川辺を足す',
    'b2c3d4e 駅の一覧を作る',
    'c3d4e5f データとログを Git に入れない',
    'd4e5f6a README に説明を足す',
    'e5f6a7b 最初の駅：README を置く',
  ].join('\n');
  assert.equal(parseOneline(five).length, 5);
  assert.deepEqual(parseOneline(five)[0].refs, ['HEAD -> main']);
  const r = checkFiveCommits(five);
  assert.equal(r.pass, true);
  assert.equal(r.facts.commits, 5);
  const four = five.split('\n').slice(1).join('\n');
  assert.equal(checkFiveCommits(four).pass, false);
  const vague = checkFiveCommits(`${five}\nf6a7b8c 修正`);
  assert.ok(vague.items.some((i) => i.level === 'warn'));
});

test('2章：reflog から救った跡を見つける', () => {
  const rescued = [
    'a1b2c3d (HEAD -> main) HEAD@{0}: reset: moving to HEAD@{1}',
    'b2c3d4e HEAD@{1}: reset: moving to HEAD~1',
    'a1b2c3d (HEAD -> main) HEAD@{2}: commit: 5つめ',
    'b2c3d4e HEAD@{3}: commit: 4つめ',
    'c3d4e5f HEAD@{4}: commit (initial): 最初の駅',
  ].join('\n');
  const e = parseReflog(rescued);
  assert.equal(e.length, 5);
  assert.equal(e[4].action, 'commit');
  assert.equal(checkRescue(rescued).pass, true);

  const notYet = rescued.split('\n').slice(1).join('\n');
  const r = checkRescue(notYet);
  assert.equal(r.pass, false);
  assert.match(r.items[0].text, /戻った跡が見つかりません/);
  assert.equal(checkRescue('b2c3d4e HEAD@{0}: commit: x').pass, false);
});

test('3章：--graph の出力から合流駅を見つける', () => {
  const merged = [
    '*   a1b2c3d (HEAD -> main) Merge branch \'feature/hello\'',
    '|\\  ',
    '| * b2c3d4e (feature/hello) README の1行目を変える（支線）',
    '* | c3d4e5f README の1行目を変える（本線）',
    '|/  ',
    '* d4e5f6a 最初の駅',
  ].join('\n');
  const r = checkMerge(merged);
  assert.equal(r.pass, true);
  assert.equal(r.facts.merges, 1);
  const linear = '* a1b2c3d (HEAD -> main) 2\n* b2c3d4e 1';
  assert.equal(checkMerge(linear).pass, false);
  // メッセージを変えた合流駅も、線の形で見つける
  assert.equal(checkMerge(merged.replace("Merge branch 'feature/hello'", '衝突を解く')).pass, true);
});

// ------------------------------------------------------------
// 用語カード・運用ルール帳・進み具合
// ------------------------------------------------------------
const TERMS = [
  { id: 'a', ch: 'ch1', term: 'A', meaning: 'a の意味', rail: 'a', cmd: 'git a', task: 'a したい' },
  { id: 'b', ch: 'ch1', term: 'B', meaning: 'b の意味', rail: 'b', cmd: 'git b', task: 'b したい' },
  { id: 'c', ch: 'ch1', term: 'C', meaning: 'c の意味', rail: 'c' },
  { id: 'd', ch: 'ch2', term: 'D', meaning: 'd の意味', rail: 'd', cmd: 'git d', task: 'd したい' },
  { id: 'e', ch: 'ch3', term: 'E', meaning: 'e の意味', rail: 'e', cmd: 'git e', task: 'e したい' },
];

test('用語カード：4択の問題を作る（正解は1つ・重なりなし）', () => {
  let seed = 1;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const skill of ['meaning', 'command']) {
    const q = makeQuestion(TERMS[0], skill, TERMS, rand);
    assert.equal(q.choices.length, 4);
    assert.equal(new Set(q.choices).size, 4);
    assert.equal(q.choices[q.answer], skill === 'command' ? 'git a' : 'a の意味');
    assert.equal(q.prompt, skill === 'command' ? 'a したい' : 'A');
  }
  assert.deepEqual(skillsOf(TERMS[2]), ['meaning']);
});

test('用語カード：加えたカードはすぐ復習でき、二度加えない', () => {
  const gl = {};
  assert.equal(unlockTerms(gl, TERMS.slice(0, 3), 1000), 5);
  assert.equal(gl.a.meaning.due, 1000);
  assert.equal(unlockTerms(gl, TERMS.slice(0, 3), 2000), 0);
  assert.equal(shared.countDue(gl, 1000), 5);
});

test('運用ルール帳：書いた項目だけを Markdown にする', () => {
  const rules = [
    { id: 'x', title: 'X の決まり', options: [{ id: 'p', text: 'P にする' }, { id: 'q', text: 'Q にする' }] },
    { id: 'y', title: 'Y の決まり', multi: true, options: [{ id: 'p', text: 'P' }, { id: 'q', text: 'Q' }] },
    { id: 'z', title: 'Z の決まり', options: [{ id: 'p', text: 'P' }] },
  ];
  const md = toMarkdown({ id: 'dev', name: '個人開発用' }, rules, {
    x: { choice: 'q', note: '理由\n2行め' }, y: { choice: ['p', 'q'] },
  }, { date: '2026-12-13' });
  assert.equal(md, [
    '# 自分の Git 運用ルール（個人開発用）', '',
    '2026-12-13 に Branch Line の運用ルール帳から書き出した。', '',
    '## X の決まり', '', '- Q にする', '- メモ：理由', '- メモ：2行め', '',
    '## Y の決まり', '', '- P', '- Q', '',
  ].join('\n'));
  assert.deepEqual(choiceTexts(rules[0], { choice: 'nope' }), []);
  assert.match(toMarkdown({ name: '研究用' }, rules, {}), /まだ何も書いていない/);
});

test('進み具合：章のクリアで用語が加わり、ルール帳の項目が開く。実地ミッションと事故対応も記録する', () => {
  const state = createNewSave(0);
  const ch = { id: 'ch1', terms: ['a', 'b', 'c'] };
  assert.equal(chapterStatus(state, 'ch1'), 'new');
  chapterRecord(state, 'ch1').scene = 3;
  assert.equal(chapterStatus(state, 'ch1'), 'playing');
  const r = clearChapter(state, ch, TERMS, 5000);
  assert.deepEqual(r, { first: true, added: 5 });
  assert.equal(clearChapter(state, ch, TERMS, 6000).first, false);
  assert.equal(state.chapters.ch1.clearedAt, 5000);
  assert.equal(chapterStatus(state, 'ch1'), 'cleared');
  assert.equal(passReal(state, 'ch1', { commits: 5 }, 7000), true);
  assert.equal(chapterStatus(state, 'ch1'), 'plaque');
  assert.equal(isRuleUnlocked({ ch: 'ch1' }, state), true);
  assert.equal(isRuleUnlocked({ ch: 'ch2' }, state), false);
  assert.equal(isRuleUnlocked({ ch: 'incidents' }, state), false);
  assert.equal(clearIncident(state, 'x', 4, 1), true);
  assert.equal(clearIncident(state, 'x', 7, 2), false);
  assert.equal(state.incidents.x.best, 4);
  assert.equal(isRuleUnlocked({ ch: 'incidents' }, state), true);
});

test('共通の間隔反復（_shared/srs.js）は、通天塔の srs.js と同じ計算をする', () => {
  const now = 1_000_000;
  let a = shared.newRecord(now);
  let b = tongtian.newRecord(now);
  assert.deepEqual(a, b);
  for (const [correct, ms] of [[true, 5000], [true, 1000], [false, 5000], [true, 9000]]) {
    a = shared.review(a, { correct, ms, now });
    b = tongtian.review(b, { correct, ms, now });
    assert.deepEqual(a, b);
  }
  assert.deepEqual(shared.INTERVALS, tongtian.INTERVALS);
  const srs = { x: { meaning: a }, y: { meaning: shared.newRecord(0) } };
  assert.deepEqual(shared.buildQueue(srs, now + 10 ** 10), tongtian.buildQueue(srs, now + 10 ** 10));
});

test('repoOf が使える（helpers の確認）', async () => {
  const sb = makeSandbox();
  await run(sb, 'git init');
  assert.ok(repoOf(sb));
});
