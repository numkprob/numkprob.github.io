import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { illustratedIds, encounterArt } from '../games/tongtian/js/ui/encounterArt.js';

const { areas } = JSON.parse(readFileSync(new URL('../games/tongtian/data/floor1/map.json', import.meta.url)));
const events = areas.flatMap(area => area.objects).filter(o => o.type === 'event' || o.type === 'puzzle');

test('第1層の言と謎解きにはそれぞれ専用の絵がある', () => {
  assert.deepEqual([...illustratedIds].sort(), events.map(o => o.id).sort());
  for (const o of events) assert.ok(o.text?.trim(), o.id + ' に情景説明が必要');
});

test('挿絵がない場面は説明文で表示できる', () => {
  assert.equal(encounterArt({ id: 'next-floor' }), null);
  assert.equal(encounterArt({ id: 'constructor' }), null);
});
