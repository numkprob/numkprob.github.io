import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { choose, nodeOf, replyEntries } from '../games/tongtian/js/systems/chat.js';
import { createNewSave, exportSave, importSave } from '../games/tongtian/js/core/state.js';

test('3択の全6順を網羅し、2択の順序は変えない', () => {
  const orders = new Set();
  for (const a of [0, 0.4, 0.8]) for (const b of [0, 0.6]) {
    const draws = [a, b];
    const shown = replyEntries(['A', 'B', 'C'], () => draws.shift());
    orders.add(shown.map(([, c]) => c).join(''));
  }
  assert.equal(orders.size, 6);
  assert.deepEqual(replyEntries(['A', 'B'], () => 0), [[0, 'A'], [1, 'B']]);
});

test('第1層の全3択で表示した返事・分岐・親密度・セーブ復元後の履歴が元の台本と一致', () => {
  const dir = new URL('../games/tongtian/data/floor1/dialogues/', import.meta.url);
  const counts = { chat: 0, scene: 0 };
  for (const file of readdirSync(dir).filter(f => f.endsWith('.json'))) {
    const chapter = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    for (const [tid, thread] of Object.entries(chapter.threads)) {
      for (const [nid, node] of Object.entries(thread.nodes)) {
        if (node.choices?.length !== 3) continue;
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
  assert.deepEqual(counts, { chat: 10, scene: 21 });
});
