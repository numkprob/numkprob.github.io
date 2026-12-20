import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { portable } from '../../cloud-local.js';
import { BACKUP_STORES } from '../../games/climbtrack/js/core/backup.js';

test('クラウド対象の体調・痛みと端末の画像・動画を区別する', () => {
  const source = Object.fromEntries(BACKUP_STORES.map(name => [name, []]));
  source.wellness.push({id: 'a'});
  source.pain.push({id: 'b'});
  source.problems.push({id: 'c', wall: 'photo'});
  source.posts.push({id: 'd', videoId: 'movie'});
  const {stores} = JSON.parse(portable(source));
  assert.deepEqual(stores.wellness, source.wellness);
  assert.deepEqual(stores.pain, source.pain);
  assert.deepEqual(stores.problems, [{id: 'c'}]);
  assert.deepEqual(stores.posts, [{id: 'd'}]);
  assert.equal(source.posts[0].videoId, 'movie');
  const ui = readFileSync(new URL('../../games/climbtrack/js/ui/settings.js', import.meta.url), 'utf8');
  assert.match(ui, /クラウド保存や自動同期には体調・痛み/);
  assert.match(ui, /壁の写真と動画はクラウドに送りません/);
  assert.match(ui, /portfolio-sync-summary/);
});
