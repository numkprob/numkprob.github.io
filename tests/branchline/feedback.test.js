import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLAYABLE } from '../../games/branchline/js/systems/progress.js';
import { reviews } from '../../games/branchline/js/ui/review.js';

function real(id) {
  const path = new URL('../../games/branchline/data/chapters/' + id + '.json', import.meta.url);
  return JSON.parse(readFileSync(path, 'utf8')).scenes.at(-1);
}

test('全章に実践の問い・異なる選択肢・解説がある', () => {
  for (const id of PLAYABLE) {
    const row = reviews[id];
    assert.equal(row.length, 4);
    assert.ok(row.every(Boolean));
    assert.notEqual(row[1], row[2]);
  }
});

test('実地のコピー欄は1操作ずつ。PowerShell が解釈する波括弧を保護する', () => {
  for (const id of PLAYABLE) {
    for (const { cmd = '' } of real(id).steps) {
      assert.ok(!cmd.includes('&&'));
      if (cmd.includes('{')) assert.match(cmd, /'[^']*[{][^']*'/);
    }
  }
  const steps = real('ch2').steps.map(s => s.cmd);
  assert.ok(steps.indexOf('git reflog') > 0);
  assert.ok(steps.indexOf("git reset --hard 'HEAD@{1}'") > steps.indexOf('git reflog'));
});
