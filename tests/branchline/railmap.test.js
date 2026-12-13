// 路線図の配置（画面に触らない計算の部分）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runAll, withFirstCommit, makeSandbox } from './helpers.js';
import { layoutRail } from '../../games/branchline/js/ui/railmap.js';

async function layout(sb) {
  return layoutRail((await sb.view()).repo);
}

const byMsg = (L, subject) => L.nodes.find((n) => n.subject === subject);

test('本線は一番上の線。分かれた札は別の線で、古い駅ほど左', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['git switch -c feature', 'echo f > f.txt', 'git add .', 'git commit -m f', 'git switch main', 'echo m > m.txt', 'git add .', 'git commit -m m']);
  const L = await layout(sb);
  const first = byMsg(L, 'first');
  const f = byMsg(L, 'f');
  const m = byMsg(L, 'm');
  assert.equal(first.lane, 0);
  assert.equal(m.lane, 0);
  assert.equal(f.lane, 1);
  assert.ok(first.x < f.x && f.x < m.x);
  assert.equal(L.lanes[0].color, 'main');
  assert.equal(L.lanes[1].name, 'feature');
  // 列車（HEAD）は main の札と同じ駅にいる
  assert.deepEqual(m.labels.map((l) => l.kind), ['branch', 'head']);
  // 本線の札は駅の上、ほかの線の札は駅の下
  assert.ok(m.labels.every((l) => l.y < m.y));
  assert.ok(f.labels.every((l) => l.y > f.y));
});

test('合流駅は親が2つで、線路も2本つながる', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['git switch -c feature', 'echo f > f.txt', 'git add .', 'git commit -m f', 'git switch main', 'echo m > m.txt', 'git add .', 'git commit -m m', 'git merge feature']);
  const L = await layout(sb);
  const merge = L.nodes.find((n) => n.merge);
  assert.ok(merge);
  assert.equal(merge.lane, 0);
  assert.equal(L.edges.filter((e) => e.merge).length, 1);
  assert.equal(L.edges.length, 4); // first→f、first→m、m→merge、f→merge
});

test('reset で札から外れた駅は、迷子の線（lost）に点線で描く', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['echo 2 >> a.txt', 'git commit -am two', 'git reset --hard HEAD~1']);
  const L = await layout(sb);
  const two = byMsg(L, 'two');
  assert.equal(two.lost, true);
  assert.equal(L.lanes[two.lane].color, 'lost');
  assert.ok(L.edges.some((e) => e.lost));
});

test('札なし運行：HEAD の印は「札なし」になる', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['echo 2 >> a.txt', 'git commit -am two', 'git checkout HEAD~1']);
  const L = await layout(sb);
  assert.deepEqual(byMsg(L, 'first').labels.map((l) => l.kind), ['detached']);
});

test('となりの駅の札どうしは重ならない（重なるなら段を変える）', async () => {
  const sb = await withFirstCommit();
  await runAll(sb, ['echo 2 >> a.txt', 'git commit -am two', 'git branch a-very-long-branch-name HEAD~1', 'git branch another-long-name']);
  const L = await layout(sb);
  const pills = L.nodes.filter((n) => n.lane === 0).flatMap((n) => n.labels);
  for (let i = 0; i < pills.length; i++) {
    for (let j = i + 1; j < pills.length; j++) {
      const a = pills[i];
      const b = pills[j];
      const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + 18 && b.y < a.y + 18;
      assert.ok(!overlap, `${a.text} と ${b.text} が重なっている`);
    }
  }
});

test('ステージに変更があれば「工事中」の駅を出す（まだ駅がないときも）', async () => {
  const sb = makeSandbox();
  await runAll(sb, ['git init', 'echo a > a.txt', 'git add .']);
  let L = await layout(sb);
  assert.ok(L.ghost);
  assert.equal(L.ghost.labels[0].kind, 'head');
  await runAll(sb, ['git commit -m a']);
  L = await layout(sb);
  assert.equal(L.ghost, null);
});
