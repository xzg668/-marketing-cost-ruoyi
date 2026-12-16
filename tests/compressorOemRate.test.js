import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseCompressorPercent, formatCompressorPercent } from '../src/pages/compressorOemRate.js'

test('压缩机费率输入按百分数解释，1 表示 1%，明确的 0 和四位小数能往返保存', () => {
  for (const [input, value, shown] of [
    ['4', 0.04, '4'], ['4%', 0.04, '4'], [' 1％ ', 0.01, '1'], ['0', 0, '0'],
    ['0.04', 0.0004, '0.04'], ['5.2345', 0.052345, '5.2345'], ['100', 1, '100'],
  ]) {
    assert.equal(parseCompressorPercent(input), value)
    assert.equal(formatCompressorPercent(value), shown)
  }
})

test('压缩机费率拒绝空值、负数、超过 100%、超精度和非数字', () => {
  for (const input of [null, '', ' ', '%', 'abc', '1e1', '4%%', '-4', '100.001', '1.00001']) {
    assert.equal(parseCompressorPercent(input), null)
  }
})
