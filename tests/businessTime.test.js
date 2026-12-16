import test from 'node:test'
import assert from 'node:assert/strict'
import { businessDate, businessPricingMonth, businessYear } from '../src/utils/businessTime.js'
import { currentPricingMonth } from '../src/pages/priceLinkedType2PreviewUtils.js'
import { currentPriceMonth } from '../src/pages/scrapPriceUtils.js'
import { nextMonthValue } from '../src/utils/materialQuoteShapePolicy.js'

test('北京时间跨年午夜同时切换 BOM 日期、价格月份、年度，形态默认下个月', () => {
  const justBefore = new Date('2026-12-31T15:59:59.999Z')
  const midnight = new Date('2026-12-31T16:00:00Z')
  for (const month of [businessPricingMonth, currentPricingMonth, currentPriceMonth]) {
    assert.equal(month(justBefore), '2026-12')
    assert.equal(month(midnight), '2027-01')
  }
  assert.equal(businessDate(justBefore), '2026-12-31')
  assert.equal(businessDate(midnight), '2027-01-01')
  assert.equal(businessYear(justBefore), 2026)
  assert.equal(businessYear(midnight), 2027)
  assert.equal(nextMonthValue(justBefore), '2027-01')
  assert.equal(nextMonthValue(midnight), '2027-02')
})

test('同一个时刻有不同的偏移写法时，默认业务日期一致', () => {
  assert.equal(businessDate(new Date('2028-02-29T00:00:01+08:00')), '2028-02-29')
  assert.equal(businessDate(new Date('2028-02-28T08:00:01-08:00')), '2028-02-29')
})
