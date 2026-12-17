import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { choose, nodeOf, replyEntries } from '../games/tongtian/js/systems/chat.js';
import { createNewSave, exportSave, importSave } from '../games/tongtian/js/core/state.js';

test('3択の全6順と2択の両方の順序を網羅する', () => {
  const orders = new Set();
  for (const a of [0, 0.4, 0.8]) for (const b of [0, 0.6]) {
    const draws = [a, b];
    const shown = replyEntries(['A', 'B', 'C'], () => draws.shift());
    orders.add(shown.map(([, c]) => c).join(''));
  }
  assert.equal(orders.size, 6);
  assert.deepEqual(replyEntries(['A', 'B'], () => 0.49), [[1, 'B'], [0, 'A']]);
  assert.deepEqual(replyEntries(['A', 'B'], () => 0.5), [[0, 'A'], [1, 'B']]);
});

for (const size of [2, 3]) test(`第1層の全${size}択で表示した返事・分岐・親密度・セーブ復元後の履歴が元の台本と一致`, () => {
  const dir = new URL('../games/tongtian/data/floor1/dialogues/', import.meta.url);
  const counts = { chat: 0, scene: 0 };
  for (const file of readdirSync(dir).filter(f => f.endsWith('.json'))) {
    const chapter = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    for (const [tid, thread] of Object.entries(chapter.threads)) {
      for (const [nid, node] of Object.entries(thread.nodes)) {
        if (node.choices?.length !== size) continue;
        counts[thread.style === 'scene' ? 'scene' : 'chat']++;
        const original = structuredClone(node.choices);
        for (const [index, shown] of replyEntries(nodeOf(chapter, tid, nid).choices, () => 0)) {
          const s = createNewSave();
          s.chat.threads[tid] = { awaiting: nid, log: [] };
          assert.deepEqual(choose(s, chapter, tid, index).choice, shown);
          const restored = importSave(exportSave(s));
          const th = restored.chat.threads[tid];
          assert.equal(th.at, shown.next);
          assert.equal(restored.companions[node.speaker]?.affinity ?? 0, shown.affinity ?? 0);
          assert.deepEqual(th.log, [{ n: nid, c: index }]);
          assert.deepEqual(nodeOf(chapter, tid, th.log[0].n).choices[th.log[0].c], shown);
        }
        assert.deepEqual(node.choices, original);
      }
    }
  }
  assert.deepEqual(counts, size === 2 ? { chat: 7, scene: 8 } : { chat: 10, scene: 21 });
});
