// ピンインの道具のテスト（npm test で実行）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  markSyllable, numToMarked, parseMarked, parseNum, toneVariants, unmarkSyllable,
} from '../games/tongtian/js/core/pinyin.js';

test('声調記号を付ける場所の決まり（a・e が先、ou は o、それ以外は最後の母音）', () => {
  assert.equal(markSyllable('hao', 3), 'hǎo');
  assert.equal(markSyllable('xie', 4), 'xiè');
  assert.equal(markSyllable('dou', 1), 'dōu');
  assert.equal(markSyllable('gui', 4), 'guì');   // ui は i に
  assert.equal(markSyllable('liu', 2), 'liú');   // iu は u に
  assert.equal(markSyllable('nv', 3), 'nǚ');     // v は ü として書ける
  assert.equal(markSyllable('lu:e', 4), 'lüè');
  assert.equal(markSyllable('ma', 5), 'ma');     // 軽声は記号なし
  assert.equal(markSyllable('Ni', 3), 'Nǐ');     // 大文字はそのまま
});

test('数字つき → 記号つき', () => {
  assert.equal(numToMarked('ni3 hao3'), 'nǐ hǎo');
  assert.equal(numToMarked('xie4 xie5'), 'xiè xie');
  assert.equal(numToMarked('Ni3 hao3! Wo3 shi4 Lin2 Xiao3yang2.'), 'Nǐ hǎo! Wǒ shì Lín Xiǎoyáng.');
  assert.equal(numToMarked('dui4bu5qi3'), 'duìbuqǐ');
});

test('記号を外す', () => {
  assert.deepEqual(unmarkSyllable('hǎo'), { base: 'hao', tone: 3 });
  assert.deepEqual(unmarkSyllable('xie'), { base: 'xie', tone: 5 });
  assert.deepEqual(parseMarked('Nǐ hǎo!'), [{ base: 'ni', tone: 3 }, { base: 'hao', tone: 3 }]);
  assert.deepEqual(parseNum('nv3 ma5'), [{ base: 'nü', tone: 3 }, { base: 'ma', tone: 5 }]);
});

test('声調だけ違う選択肢：正解と同じものは出ず、文字は変わらない', () => {
  let seed = 1;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const v = toneVariants('ni3 hao3', 3, rand);
  assert.equal(v.length, 3);
  assert.equal(new Set(v).size, 3);
  for (const s of v) {
    assert.notEqual(s, 'nǐ hǎo');
    assert.deepEqual(parseMarked(s).map((x) => x.base), ['ni', 'hao']);
  }
});

test('軽声だけの語は変えない', () => {
  assert.deepEqual(toneVariants('ma5', 3), []);
});

test('1音節なら最大3通り', () => {
  const v = toneVariants('ma1', 5);
  assert.equal(v.length, 3);
  assert.deepEqual(new Set(v), new Set(['má', 'mǎ', 'mà']));
});
