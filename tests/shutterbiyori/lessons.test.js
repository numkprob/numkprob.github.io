import test from 'node:test';
import assert from 'node:assert/strict';
import { lessons } from '../../games/shutterbiyori/data/lessons.js';

test('加工の講座は第0〜5回が順に並び、各回に手順とニコンの出典がある', () => {
  assert.deepEqual(lessons.map(l => l.id), ['0','1','2','3','4','5']);
  for (const lesson of lessons) {
    assert.ok(lesson.title && lesson.steps.length >= 3 && lesson.steps.every(s => s.trim()));
    assert.match(new URL(lesson.source).hostname, /(^|\.)nikonimglib\.com$/);
  }
});

test('第3〜5回には操作別の解説があり、書き出し前に原版の保護を案内する', () => {
  for (const l of lessons.slice(3, 6)) {
    for (const url of [l.source, l.related[1]]) {
      assert.match(url, /^https:\/\/www\.nikonimglib\.com\/nxstdo\/onlinehelp\/ja\/.+\.html$/);
    }
  }
  const last = lessons[5];
  assert.match(last.warning, /元画像.*削除する］.*チェック.*外して/);
  assert.match(last.steps[0], /［画像］→［メタデータ］→［位置情報を削除］/);
  assert.ok(last.steps.some(step => step.includes('［撮影情報を削除する］にチェック')));
});
