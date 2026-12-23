import test from 'node:test'
import assert from 'node:assert/strict'
import { dateStamp, nextSequence, projectFolderName } from '../lib/naming.js'

test('dateStamp 使用本地日期并补零', () => {
  assert.equal(dateStamp(new Date(2026, 11, 22, 23, 59)), '20261222')
  assert.equal(dateStamp(new Date(2027, 0, 2, 0, 0)), '20270102')
})

test('projectFolderName 生成日期加 projectX', () => {
  assert.equal(projectFolderName(new Date(2026, 11, 22), 1), '20261222project1')
  assert.equal(projectFolderName(new Date(2026, 11, 22), 12), '20261222project12')
  assert.throws(() => projectFolderName(new Date(2026, 11, 22), 0), RangeError)
})

test('nextSequence 只看当天、合法 projectN，并返回最大号加一', () => {
  const day = new Date(2026, 11, 22)
  const names = [
    '20261222project1',
    '20261222project3',
    '20261222project8',
    '20261222project0',
    '20261222project999999999999999999999',
    '20261221project99',
    '20261222project4.bak',
    '20261222projectX',
    '20261222project1-copy',
    'other',
  ]
  assert.equal(nextSequence(names, day), 9)
  assert.equal(nextSequence([], day), 1)
  assert.equal(nextSequence(['20261221project12'], day), 1)
})
