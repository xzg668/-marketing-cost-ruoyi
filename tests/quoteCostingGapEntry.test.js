import assert from 'node:assert/strict'
import { test } from 'node:test'
import { rememberQuoteGap, takeQuoteGap } from '../src/utils/quoteCostingGapEntry.js'

const user = { userId: 7, businessUnitType: 'COMMERCIAL', token: 'local-session' }
const row = { id: 740, sunlModel: 'YCQC06H802', costingWorkspace: { periodMonth: '2026-12', lastErrorMessage: '仍有 6 个物料需要选择 U9 料号' } }

test('缺口只随当前点击传递一次，历史记录只保存导航标记', () => {
  const state = rememberQuoteGap('001', row, user)
  assert.deepEqual(Object.keys(state), ['quoteGapEntry'])
  assert.deepEqual(takeQuoteGap(state.quoteGapEntry, '001', '740', user),
    { product: row.sunlModel, month: '2026-12', message: row.costingWorkspace.lastErrorMessage })
  assert.equal(takeQuoteGap(state.quoteGapEntry, '001', '740', user), null)
})

test('单据、产品、账号、业务单元或登录会话变化后不会显示原缺口', () => {
  for (const args of [
    ['002', 740, user], ['001', 741, user], ['001', 740, { ...user, userId: 8 }],
    ['001', 740, { ...user, businessUnitType: 'HOUSEHOLD' }], ['001', 740, { ...user, token: 'new-session' }],
  ]) {
    const state = rememberQuoteGap('001', row, user)
    assert.equal(takeQuoteGap(state.quoteGapEntry, ...args), null)
  }
  const old = rememberQuoteGap('001', row, user)
  assert.equal(rememberQuoteGap('001', { id: 741 }, user), undefined)
  assert.equal(takeQuoteGap(old.quoteGapEntry, '001', 740, user), null)
})
