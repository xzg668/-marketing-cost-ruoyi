import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newQuota, wholeYuan, quotaDetails } from '../src/utils/furnaceQuotas.js'

test('原表先分班，页面显示整元，精确数值留在明细', () => {
  assert.deepEqual(['984.511638', '683.358', '328.170546', '227.786', '274.284981666667', '0', '0.5'].map(wholeYuan),
    ['985', '683', '328', '228', '274', '0', '1'])
  assert.equal(wholeYuan('1000000.499999999999'), '1000000')
  assert.equal(wholeYuan(null), '—')
})
test('年度更改记录只显示有差异的原始和计算字段，修改不能改变旧版', () => {
  const previous = { input: { year: '2027', electricityPrice: '0.54' }, electricityShift: '328.170546' }
  const next = { input: { year: '2027', electricityPrice: '0.6' }, electricityShift: '364.63394' }
  assert.deepEqual(quotaDetails(next, previous).map(x => x.key), ['electricityPrice', 'electricityShift'])
  assert.equal(quotaDetails(next, previous)[1].old, '328.170546')
})
test('新增年度从最新年往后推，不代填上一年价格', () => {
  const next = newQuota([{ quota: { input: { year: '2027', electricityPrice: '0.54' } } }])
  assert.equal(next.year, '2028')
  assert.equal(next.electricityPrice, undefined)
})
