import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { formatPercent, supplierRatioPercentInput } from '../src/utils/supplierSupplyRatio.js'

const script = readFileSync(new URL('../src/components/SupplierPriceReviewPanel.vue', import.meta.url), 'utf8')
  .match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm, '')
const workbench = { oaNo: 'OA-024', oaFormItemId: 217, periodMonth: '2026-11', readiness: { status: 'READY' } }

function fixture({ save, choose, generate, reprice, pending = async () => [], pollResult } = {}) {
  const review = { scopeKey: 'scope', fingerprint: 'fp', status: 'PENDING', scope: { materialCode: '9810000081224', pricingDate: '2026-11-17' } }
  const props = { oaNo: 'OA-024', itemId: 217, periodMonth: '2026-11', reviews: [review], materials: [], readonly: false, canConfirm: true }
  const messages = [], events = [], saves = [], reprices = []
  const saveApi = async (oa, item, requests) => {
    saves.push([oa, item, requests])
    return save ? save(oa, item, requests) : requests.map((row, index) => ({ ...row, decisionId: 43 + index, decision: row.hasNewApproval ? 'WAIT_IMPORT' : 'FALLBACK_HIGH' }))
  }
  const choices = [], generations = []
  const generateApi = async (...args) => { generations.push(args); return generate ? generate(...args) : workbench }
  const selectApi = async (oa, item, request) => {
    choices.push([oa, item, request])
    return choose ? choose(oa, item, request) : { ...request, decisionId: 88, decision: 'QUOTE_SELECT' }
  }
  const repriceApi = async (oa, item, ids) => {
    reprices.push([oa, item, ids])
    return reprice ? reprice(oa, item, ids) : { repriceStatus: 'COMPLETED', workbench }
  }
  const panel = new Function('computed', 'ref', 'watch', 'onUnmounted', 'defineProps', 'defineEmits',
    'saveSupplierPriceReviews', 'repriceSavedSupplierReviews', 'fetchPendingSupplierReprice', 'fetchQuotePricePrepare', 'selectQuoteSupplier', 'generateQuotePricePrepare', 'formatPercent', 'supplierRatioPercentInput', 'ElMessage', 'setTimeout',
    `${script};return {purchasePriceType,isPurchaseReview,openReview,openBatch,checkedRows,confirm,choice,confirmVisible,saving,repricing,tableRows,importVisible,confirmationNotice,retryReprice,restorePendingReprice,poll,quickReview,supplierCode,chooseRow,previewRatio,showBatch,beginImport,onImported,refreshing}`)(
    fn => ({ get value() { return fn() } }), value => ({ value }), () => {}, () => {}, () => props,
    () => (...args) => events.push(args), saveApi, repriceApi, pending, async () => pollResult, selectApi, generateApi, formatPercent, supplierRatioPercentInput,
    Object.fromEntries(['success', 'warning', 'error'].map(type => [type, message => messages.push({ type, message })])), () => {})
  panel.openReview(review)
  panel.choice.value = false
  return { panel, props, messages, events, saves, reprices, choices, generations }
}

test('a saved single choice closes the dialog before the price response and continues costing only on completion', async () => {
  let complete
  const f = fixture({ reprice: () => new Promise(resolve => { complete = resolve }) })
  const followUp = f.panel.confirm()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(f.panel.confirmVisible.value, false)
  assert.equal(f.panel.saving.value, false)
  assert.equal(f.panel.repricing.value, true)
  assert.equal(f.panel.tableRows.value[0].status, 'FALLBACK_HIGH')
  assert.deepEqual(f.events, [])
  complete({ repriceStatus: 'COMPLETED', workbench })
  await followUp
  assert.deepEqual(f.events, [['updated', workbench]])
})

test('failure before saving keeps the dialog open', async () => {
  const f = fixture({ save: async () => { throw new Error('候选价格或供货比率已变化') } })
  await f.panel.confirm()
  assert.equal(f.panel.confirmVisible.value, true)
  assert.equal(f.panel.tableRows.value[0].status, 'PENDING')
  assert.equal(f.messages[0].type, 'error')
  assert.deepEqual(f.reprices, [])
})

test('a failed follow-up can be retried using the existing decision', async () => {
  let retried = false
  const f = fixture({ reprice: async () => {
    if (!retried) throw new Error('CMS 工资待补')
    return { repriceStatus: 'COMPLETED', workbench }
  } })
  await f.panel.confirm()
  assert.match(f.panel.confirmationNotice.value, /选择已保存.*工资待补/)
  assert.equal(f.panel.confirmVisible.value, false)
  assert.deepEqual(f.events, [['refresh-gaps']])
  retried = true
  await f.panel.retryReprice()
  assert.equal(f.saves.length, 1)
  assert.deepEqual(f.reprices, [['OA-024', 217, [43]], ['OA-024', 217, [43]]])
  assert.deepEqual(f.events, [['refresh-gaps'], ['updated', workbench]])
})

test('old product responses cannot affect the new product or its import dialog', async () => {
  let resolve
  const f = fixture({ save: () => new Promise(done => { resolve = done }) })
  f.panel.choice.value = true
  const pending = f.panel.confirm()
  f.props.itemId = 218
  resolve([{ decisionId: 43, scopeKey: 'scope', fingerprint: 'fp', decision: 'WAIT_IMPORT' }])
  await pending
  assert.deepEqual(f.reprices, [['OA-024', 217, [43]]])
  assert.deepEqual(f.events, [])
  assert.equal(f.panel.importVisible.value, false)
})

test('batch confirmation saves two reviewed scopes and reprices once', async () => {
  const f = fixture()
  const second = { scopeKey: 'second', fingerprint: 'fp2', status: 'PENDING', scope: { pricingDate: '2026-11-17' } }
  f.props.reviews.push(second)
  f.panel.checkedRows.value = f.props.reviews
  f.panel.openBatch()
  f.panel.choice.value = false
  await f.panel.confirm()
  assert.deepEqual(f.saves[0][2].map(row => row.scopeKey), ['scope', 'second'])
  assert.deepEqual(f.reprices, [['OA-024', 217, [43, 44]]])
  assert.deepEqual(f.panel.tableRows.value.map(row => row.status), ['FALLBACK_HIGH', 'FALLBACK_HIGH'])
  f.props.reviews[0].fingerprint = 'changed'
  assert.equal(f.panel.tableRows.value[0].status, 'PENDING')
})

test('a saved repricing action resumes after reopening the page without saving again', async () => {
  const f = fixture({ pending: async () => [{ decisionId: 43, scopeKey: 'scope', fingerprint: 'fp', decision: 'FALLBACK_HIGH' }] })
  await f.panel.restorePendingReprice()
  assert.deepEqual(f.saves, [])
  assert.deepEqual(f.reprices, [['OA-024', 217, [43]]])
})

test('已有供货确认的查询返回前本单进入调价时，不续取价格', async () => {
  let finish
  const f = fixture({ pending: () => new Promise(resolve => { finish = resolve }) })
  const result = f.panel.restorePendingReprice()
  f.props.canConfirm = false
  finish([{ decisionId: 43, scopeKey: 'scope', fingerprint: 'fp', decision: 'FALLBACK_HIGH' }])
  await result
  assert.deepEqual(f.reprices, [])
})

test('a replayed completed decision refreshes the page without continuing costing again', async () => {
  const f = fixture({ reprice: async () => ({ repriceStatus: 'CURRENT', workbench }) })
  await f.panel.confirm()
  assert.deepEqual(f.events, [['updated', workbench, false]])
})

test('polling an unprepared 008 price summary leaves the five live gaps visible', async () => {
  const f = fixture({ pollResult: {
    readiness: { status: 'PARTIAL', gapCount: 5, prepareNo: null },
    gaps: { records: [] },
    supplierPriceReviews: [],
  } })
  f.props.reviews[0].status = 'WAIT_IMPORT'
  f.panel.confirmVisible.value = false
  await f.panel.poll()
  assert.deepEqual(f.events, [], 'the saved summary must not replace the live price check')
})

test('polling publishes a newly saved price preparation result', async () => {
  const saved = { ...workbench, readiness: { status: 'PARTIAL', prepareNo: 'PP-008' }, supplierPriceReviews: [] }
  const f = fixture({ pollResult: saved })
  f.props.reviews[0].status = 'WAIT_IMPORT'
  f.panel.confirmVisible.value = false
  await f.panel.poll()
  assert.deepEqual(f.events, [['updated', saved]])
})

test('the workbench continues costing only for a completed ready result', async () => {
  const page = readFileSync(new URL('../src/pages/QuoteProductCostingWorkbenchPage.vue', import.meta.url), 'utf8')
  const handler = page.slice(page.indexOf('async function completePriceSourceMaintenance('), page.indexOf('async function loadPricePrepare('))
  let costs = 0
  const allowed = { value: true }
  const call = new Function('historyViewMode','quotationWritesAllowed','costRunActionLoading','oaNo','itemId','workbench','pricePrepare','submitProductCosting','loadWorkbench','loadCostRun','activeTab',`${handler};return completePriceSourceMaintenance`)(
    {value:false},allowed,{value:false},{value:'OA-024'},{value:'217'},{value:{periodMonth:'2026-11'}},{value:null},async()=>costs++,async()=>{},async()=>{},{value:''})
  await call(workbench, false)
  await call({ ...workbench, readiness: { status: 'PARTIAL' } })
  assert.equal(costs, 0)
  await call(workbench)
  assert.equal(costs, 1)
  allowed.value = false
  await call(workbench)
  assert.equal(costs, 1, '调价中可更新价格检查显示，不能续算')
})


function quickFixture(count, shares, options) {
  const f = fixture(options)
  const review = f.props.reviews[0]
  review.scope.priceType = 'SRM_PURCHASE'
  review.status = 'WAIT_IMPORT'
  review.candidates = Array.from({ length: count }, (_, i) => ({
    price: { supplierCode: 'S' + i, supplierName: '供应商' + i, unitPrice: 2 + i }, supplyRatio: null,
  }))
  f.props.materials.push({ scopeKey: 'scope', quickRatios: shares })
  f.panel.openReview(f.panel.tableRows.value[0])
  return f
}

test('快选无默认项，切换主供只预览，确认只发送一家供应商代码并自动取价', async () => {
  const f = quickFixture(2, { selected: 0.51, other: 0.49 })
  const p = f.panel
  const rows = p.quickReview.value.candidates
  assert.equal(p.showBatch.value, false)
  assert.equal(p.previewRatio(rows[0]), '未填写')
  await p.confirm()
  assert.deepEqual(f.choices, [])
  p.chooseRow(rows[0])
  assert.deepEqual(rows.map(p.previewRatio), ['51%', '49%'])
  p.chooseRow(rows[1])
  assert.deepEqual(rows.map(p.previewRatio), ['49%', '51%'])
  assert.deepEqual(f.choices, [])
  await Promise.all([p.confirm(), p.confirm()])
  assert.deepEqual(f.choices, [['OA-024', 217, { scopeKey: 'scope', fingerprint: 'fp',
    pricingDate: '2026-11-17', periodMonth: '2026-11', supplierCode: 'S1' }]])
  assert.deepEqual(f.saves, [])
  assert.deepEqual(f.reprices, [['OA-024', 217, [88]]])
  assert.deepEqual(f.events, [['updated', workbench]])
  assert.equal(p.importVisible.value, false)
  assert.equal(p.tableRows.value[0].status, 'QUOTE_SELECT')
})

test('三家及以上按服务端比率预览，重新打开时清除选择，权限变化后禁止提交', async () => {
  for (const [count, selected, other] of [[3, .34, .33], [4, .2575, .2475], [7, .1516, .1414]]) {
    const f = quickFixture(count, { selected, other })
    const p = f.panel
    const rows = p.quickReview.value.candidates
    p.chooseRow(rows[0])
    assert.equal(p.previewRatio(rows[0]), supplierRatioPercentInput(selected) + '%')
    assert.ok(rows.slice(1).every(row => p.previewRatio(row) === supplierRatioPercentInput(other) + '%'))
    p.openReview(p.tableRows.value[0])
    assert.equal(p.previewRatio(rows[0]), '未填写')
    p.chooseRow(rows[0])
    f.props.canConfirm = false
    await p.confirm()
    assert.deepEqual(f.choices, [])
    assert.deepEqual(f.saves, [])
  }
})

test('无快选条件的采购缺口保留导入，不能走最高价，提交时校验当前指纹', async () => {
  const f = quickFixture(2, null)
  f.panel.choice.value = false
  await f.panel.confirm()
  assert.deepEqual(f.saves, [])
  assert.deepEqual(f.choices, [])
  const g = quickFixture(2, { selected: .51, other: .49 })
  g.panel.chooseRow(g.panel.quickReview.value.candidates[1])
  g.props.reviews[0].fingerprint = 'new'
  await g.panel.confirm()
  assert.deepEqual(g.choices, [])
  assert.match(g.messages[0].message, /变化/)
})

test('快选后取价失败只重试取价，不重复写比率', async () => {
  const f = quickFixture(3, { selected: .34, other: .33 }, { reprice: async () => { throw Error('稍后重试') } })
  const p = f.panel
  p.chooseRow(p.quickReview.value.candidates[2])
  await p.confirm()
  assert.match(p.confirmationNotice.value, /已保存/)
  assert.match(p.tableRows.value[0].message, /业务自行选择/)
  await p.retryReprice()
  assert.equal(f.choices.length, 1)
  assert.equal(f.reprices.length, 2)
  assert.equal(p.importVisible.value, false)
})


test('采购缺口直接导入没有旧审核记录，也会重新取价一次', async () => {
  const f = quickFixture(2, { selected: .51, other: .49 })
  f.panel.confirmVisible.value = false
  f.panel.beginImport(f.panel.tableRows.value[0])
  await f.panel.onImported()
  assert.deepEqual(f.generations, [['OA-024', 217, { periodMonth: '2026-11' }]])
  assert.equal(f.panel.refreshing.value, false)
  assert.deepEqual(f.events, [['updated', workbench]])
  assert.equal(f.choices.length + f.saves.length, 0)
})

test('采购导入后切换到其他产品或失去核算权限时不发起取价', async () => {
  for (const change of [{ itemId: 218 }, { canConfirm: false }, { readonly: true }]) {
    const f = quickFixture(2, null)
    f.panel.confirmVisible.value = false
    f.panel.beginImport(f.panel.tableRows.value[0])
    Object.assign(f.props, change)
    await f.panel.onImported()
    assert.deepEqual(f.generations, [])
    assert.deepEqual(f.events, [])
  }
})

test('采购导入取价出错不误报成功或继续等待，刷新旧结果不回填其他产品', async () => {
  const f = quickFixture(2, null, { generate: async () => { throw Error('工资待补') } })
  f.panel.confirmVisible.value = false
  f.panel.beginImport(f.panel.tableRows.value[0])
  await f.panel.onImported()
  assert.match(f.panel.confirmationNotice.value, /已导入.*工资待补/)
  assert.equal(f.panel.refreshing.value, false)
  assert.deepEqual(f.events, [])
  let finish
  const g = quickFixture(2, null, { generate: () => new Promise(resolve => { finish = resolve }) })
  g.panel.confirmVisible.value = false
  g.panel.beginImport(g.panel.tableRows.value[0])
  const pending = g.panel.onImported()
  g.props.itemId = 218
  finish(workbench)
  await pending
  assert.deepEqual(g.events, [])
})

test('SRM 主供快选和只读查看都显示真实价格类型、来源与审批日，旧快照不猜来源', () => {
  const template = readFileSync(new URL('../src/components/SupplierPriceReviewPanel.vue', import.meta.url), 'utf8')
  for (const title of ['价格类型', '来源单据（source）', '审批日期']) {
    assert.ok(template.includes('v-if="isPurchaseReview(review)" label="' + title + '"'))
  }
  assert.ok(template.includes("row.price.source || '—'"))
  assert.ok(template.includes("row.price.approvalDate || '—'"))
  for (const shares of [null, { selected: .51, other: .49 }]) {
    const { panel } = quickFixture(2, shares)
    assert.ok(panel.isPurchaseReview(panel.tableRows.value[0]))
    assert.deepEqual(['FIXED', 'ORDER', 'TIER', undefined].map(panel.purchasePriceType),
      ['固定采购价', '订单价', '阶梯价', '—'])
  }
  const { panel } = fixture()
  assert.equal(panel.isPurchaseReview(panel.tableRows.value[0]), false)
})

test('最高价明确说明按事业部和料号保存规则，重取受阻只重查缺项', async () => {
  const f = fixture({ reprice: async () => { throw new Error('待补焊料和工资') } })
  f.props.materials.push({ scopeKey: 'scope', quickRatios: { highestSupplierCode: 'B', selected: .51, other: .49 } })
  const review = f.panel.tableRows.value[0]
  f.panel.openReview(review)
  const rows = ['A', 'B'].map(supplierCode => ({ price: { supplierCode } }))
  assert.equal(f.panel.previewRatio(rows[0], review), '未填写')
  f.panel.choice.value = false
  assert.deepEqual(rows.map(row => f.panel.previewRatio(row, review)), ['49%', '51%'])
  f.panel.choice.value = true
  assert.equal(f.panel.previewRatio(rows[1], review), '未填写')
  f.panel.choice.value = false
  await f.panel.confirm()
  assert.equal(f.panel.tableRows.value[0].status, 'FALLBACK_HIGH')
  assert.match(f.panel.confirmationNotice.value, /供货比率表.*待补焊料和工资/)
  assert.deepEqual(f.events, [['refresh-gaps']])
  const page = readFileSync(new URL('../src/pages/QuoteProductCostingWorkbenchPage.vue', import.meta.url), 'utf8')
  assert.match(page, /@refresh-gaps="refreshSupplierPriceSources"/)
  assert.match(page, /Promise\.all\(\[loadPriceType\(false\), runPriceSourceCheck\('', true\)\]\)/)
  f.props.reviews[0].status = 'FALLBACK_HIGH'
  f.props.reviews[0].message = '已按确认时最高价设置主供：江苏敏佳'
  assert.equal(f.panel.tableRows.value[0].message, '已按确认时最高价设置主供：江苏敏佳')
  const dialog = readFileSync(new URL('../src/components/SupplierPriceReviewPanel.vue', import.meta.url), 'utf8')
  assert.match(dialog, /最高价.*主供.*本事业部.*供货比率表/)
})
