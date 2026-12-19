import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNewSave, importSave, exportSave } from '../games/tongtian/js/core/state.js';
import { answer, islands, skills, words, hasSeaPass, checkCihai } from '../games/tongtian/js/systems/cihai.js';
import { seaRoute, hasBossVocabulary, finishingQueue } from '../games/tongtian/js/systems/seaRoute.js';
import { campAction } from '../games/tongtian/js/ui/base.js';
import { pendingInvites, enterPlace } from '../games/tongtian/js/ui/invitations.js';

const make = () => {
  const s = createNewSave();
  s.story.flags.taotieDefeated = true;
  return s;
};
const list = id => words.filter(w => w.island === id);
function give(s, w, skill, correct = true) {
  s.cihai = answer(s.cihai, { queue: [{ id: w.id, skill }], index: 0 }, correct, 2500, 1000);
}
function learn(s, id, n) {
  for (const w of list(id).slice(0, n)) for (const k of skills) give(s, w, k);
}

test('旧通行証を保持。金印の点数や合計40語だけでは階段は開かない', () => {
  const s = make();
  learn(s, 'food', 5);
  assert.equal(hasSeaPass(s), true);
  assert.equal(seaRoute(s).ready, false);
  assert.equal(seaRoute(s).stops[0].charm, '湯気の小碗');
  for (const i of islands.slice(0, 3)) learn(s, i.id, 40);
  const r = seaRoute(importSave(exportSave(s)));
  assert.equal(r.book.total, 9);
  assert.equal(r.bronze, 3);
  assert.equal(r.ready, false);
  assert.equal(r.next.id, 'school');
  assert.equal(r.stops[3].charm, null);
});

for (const last of islands) test(last.name + 'が最後の島。5語で入場、15語で銀印。誤答・再読込で失わない', () => {
  let s = make();
  for (const i of islands) if (i !== last) learn(s, i.id, 15);
  learn(s, last.id, 4);
  const [fifth, fifteenth] = [list(last.id)[4], list(last.id)[14]];
  give(s, fifth, 'meaning');
  assert.equal(seaRoute(s).bronze, 7);
  assert.equal(seaRoute(s).ready, false);
  assert.equal(seaRoute(s).next.id, last.id);
  give(s, fifth, 'reading');
  s = importSave(exportSave(s));
  assert.equal(seaRoute(s).ready, true);
  assert.equal(seaRoute(s).stops.filter(i => i.charm).length, 8);
  assert.deepEqual(seaRoute(s).params, { entrance: true });
  learn(s, last.id, 14);
  give(s, fifteenth, 'reading');
  assert.equal(hasBossVocabulary(s), false);
  give(s, fifteenth, 'meaning');
  give(s, fifth, 'reading', false);
  assert.ok(hasBossVocabulary(importSave(exportSave(s))));
  s.story.flags.taotieDefeated = false;
  assert.equal(seaRoute(s), null);
  assert.equal(hasBossVocabulary(s), false);
});

test('復習期限前も不足分だけ。未着手を混ぜず、途中再開・期限・旧セーブ形式を維持', () => {
  const s = make();
  const [a, b] = list('garden');
  give(s, a, 'reading', false);
  give(s, b, 'reading');
  give(s, b, 'meaning', false);
  const due = s.cihai.records[b.id].meaning.due;
  assert.ok(due > 1001);
  const queue = finishingQueue(s.cihai.records, 'garden');
  assert.deepEqual(queue, [{ id: b.id, skill: 'meaning' }, { id: a.id, skill: 'meaning' }]);
  const legacyQueue = [...queue, { id: a.id, skill: 'reading' }];
  s.version = 4;
  s.cihai.session = { queue: legacyQueue, mode: 'review', index: 0 };
  checkCihai(s.cihai);
  const restored = importSave(exportSave(s));
  assert.deepEqual(restored.cihai.session.queue, legacyQueue);
  assert.deepEqual(seaRoute(restored).params, { study: true });
  const next = answer(s.cihai, s.cihai.session, true, 2000, 1001);
  assert.equal(next.records[b.id].meaning.due, due);
  assert.equal(next.session.index, 1);
  assert.equal(finishingQueue(next.records, 'garden').length, 1);
  assert.equal(finishingQueue(next.records, 'market').length, 0);
});

test('未読の後日談を消さず词海へ。未解放や利用済みの施設には新着を付けない', () => {
  const s = make();
  const c = JSON.parse(readFileSync(new URL('../games/tongtian/data/floor1/dialogues/epilogue.json', import.meta.url)));
  const before = JSON.stringify(s);
  assert.equal(campAction(s, {}, c).screen, 'cihai');
  assert.equal(JSON.stringify(s), before);
  const game = { state: s, save: () => true, go: () => assert.fail('未解放') };
  enterPlace(game, 'toneFarm');
  assert.deepEqual(pendingInvites(s), []);
  Object.assign(s.story.flags, { suyunJoined: true, gumoJoined: true, a4Arrived: true });
  assert.deepEqual(pendingInvites(s), ['toneFarm','glyphForge','market']);
  game.go = screen => assert.equal(screen, 'forge');
  enterPlace(game, 'glyphForge');
  assert.ok(pendingInvites(s).includes('glyphForge'));
  s.minigames.glyphForge.forms = { a: 1 };
  s.minigames.toneFarm.plots = [{ crop: 'a' }];
  s.minigames.market = { served: 1 };
  assert.deepEqual(pendingInvites(importSave(exportSave(s))), []);
});
