import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cupAmounts, targetSide } from '../games/issho/drink.js'
import { readCount } from '../progress.js'

test('飲みゲーモードは0.5杯から5杯まで選べる', () => {
  assert.deepEqual(cupAmounts, [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5])
})

test('多数派・少数派はAとBのどちら側でも判定する', () => {
  assert.equal(targetSide([3, 1], 'majority'), 'a')
  assert.equal(targetSide([1, 3], 'majority'), 'b')
  assert.equal(targetSide([3, 1], 'minority'), 'b')
  assert.equal(targetSide([1, 3], 'minority'), 'a')
})

test('同票は全員、全員一致は多数設定なら全員で少数設定なら該当なし', () => {
  for (const rule of ['majority', 'minority']) {
    assert.equal(targetSide([2, 2], rule), 'all')
  }
  for (const votes of [[4, 0], [0, 4]]) {
    assert.equal(targetSide(votes, 'majority'), 'all')
    assert.equal(targetSide(votes, 'minority'), 'none')
  }
})

test('旧プレイ記録の読み取りを維持し、ゲーム起動時の自動同期を呼ばない', () => {
  const storage = new Map([['issho.plays.v1', '4']])
  assert.equal(readCount('issho', { getItem: key => storage.get(key) }), 4)
  const html = readFileSync(new URL('../games/issho/index.html', import.meta.url), 'utf8')
  assert.doesNotMatch(html, /prepareAppSync|app-sync\.js/)
})
