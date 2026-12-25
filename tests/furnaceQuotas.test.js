import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newQuota, quotaDetails, furnaceForPath, quotaMonth, applicableQuota } from '../src/utils/furnaceQuotas.js'

const first = { year: '2026', effectiveMonth: 1, furnaceType: 'PART_BRASS', electricityShift: '211', ammoniaShift: '161', upliftPercent: '5' }
const july = { ...first, effectiveMonth: 7, electricityShift: '218.6' }
const rows = [{ quota: july }, { quota: first }]

test('三个菜单独立确定炉型，旧地址不再指向共用定额', () => {
  for (const [key, value] of Object.entries({ 'part-brass':'PART_BRASS','part-stainless':'PART_STAINLESS','valve-stainless':'VALVE_STAINLESS' })) {
    assert.equal(furnaceForPath('/base/furnace-quotas/' + key).type, value)
  }
  assert.equal(furnaceForPath('/base/furnaceShiftQuota'), undefined)
})
test('月中新增调整保留原值和上浮比例，明细不丢小数位', () => {
  assert.equal(quotaMonth(july),'2026-07')
  assert.equal(applicableQuota(rows, '2026-06'), first)
  assert.equal(applicableQuota(rows, '2026-07'), july)
  assert.equal(applicableQuota(rows, '2027-01'), undefined)
  assert.deepEqual(quotaDetails(july, first).map(x => x.key), ['effectiveMonth','electricityShift'])
  assert.equal(quotaDetails(july, first)[1].value, '218.6')
})
test('新增年度默认一月，价格留给财务填写', () => {
  const next = newQuota(rows, 'PART_BRASS')
  assert.equal(next.year, '2027')
  assert.equal(next.furnaceType, 'PART_BRASS')
  assert.equal(next.effectiveMonth, 1)
  assert.equal(next.electricityShift, undefined)
})
