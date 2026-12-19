import test from 'node:test';
import assert from 'node:assert/strict';
import { createNewSave, importSave, exportSave, loadGame, saveGame, SAVE_KEY, SAVE_VERSION } from '../games/tongtian/js/core/state.js';

test('v1 の進捗・復習・装備・実績を維持してアイコンを選択、保存・復元', () => {
  const old = createNewSave();
  old.version = 1;
  delete old.player.avatar;
  old.player.name = '旅人';
  old.inventory.coins = 125;
  old.inventory.equipment.push({ id: 'test', level: 5 });
  old.srs.word = { meaning: { stage: 0, due: 1670000000, hist: [] } };
  old.achievements.first = 1234;
  old.chat.threads.bai = { at: 'chapter2' };
  const data = new Map([[SAVE_KEY, JSON.stringify(old)]]);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: data });
  data.getItem = data.get;
  data.setItem = data.set;
  const { state } = loadGame();
  assert.deepEqual(state, { ...old, version: SAVE_VERSION, player: { ...old.player, avatar: 'sora' } });
  assert.equal(data.get(SAVE_KEY), JSON.stringify(old));
  state.player.avatar = 'rin';
  assert.ok(saveGame(state));
  assert.deepEqual(loadGame().state, state);
  assert.deepEqual(importSave(exportSave(state)), state);
  for (const version of [1, 999]) {
    const invalid = JSON.stringify({ version, player: null });
    data.set(SAVE_KEY, invalid);
    assert.ok(loadGame().error);
    assert.equal(data.get(SAVE_KEY), invalid);
  }
});
