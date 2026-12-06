import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { parse, babelParse } from '@vue/compiler-sfc'
import { computed } from 'vue'

// Exercise the page's actual loader with delayed reads: an unopened price tab must
// not hold the saved cost result or the calculation spinner hostage.
const source = parse(readFileSync(new URL('../src/pages/QuoteProductCostingWorkbenchPage.vue', import.meta.url), 'utf8')).descriptor.scriptSetup.content
const declarations = babelParse(source, { sourceType: 'module' }).program.body
const body = ['applyQuotationLock', 'prepareAndReload', 'loadWorkbench'].map(name => {
  const node = declarations.find(node => node.type === 'FunctionDeclaration' && node.id.name === name)
  return source.slice(node.start, node.end)
}).join('\n')
const ref = value => ({ value })
const pending = () => {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}
const flush = () => new Promise(resolve => setImmediate(resolve))

function pageComputed(name, deps) {
  const node = declarations.flatMap(node => node.declarations || []).find(node => node.id.name === name).init
  return new Function('computed', ...Object.keys(deps), `return ${source.slice(node.start, node.end)}`)(computed, ...Object.values(deps)).value
}

test('组好的图库计价树在正式报价物料生成前继续展示第 2 至 4 步', () => {
  const deps = {
    showDrawingBomPreview: ref(false), drawingBomAvailable: ref(true),
    inputTabsNeedRefresh: ref(false), composedDrawingAwaitingRows: ref(true),
    pricingBomReadyForNextStep: ref(false),
  }
  assert.equal(pageComputed('partialDrawing', deps), true)
  deps.pricingBomReadyForNextStep.value = true
  assert.equal(pageComputed('partialDrawing', deps), false)
  deps.pricingBomReadyForNextStep.value = false
  deps.drawingBomAvailable.value = false
  assert.equal(pageComputed('partialDrawing', deps), false, '历史入口或当前接收版本不匹配')
  deps.drawingBomAvailable.value = true
  deps.inputTabsNeedRefresh.value = true
  assert.equal(pageComputed('partialDrawing', deps), false, '已保存结果按原时机加载')
})

test('只使用本版图库的计价树，保留正式物料、替代预览和其他 BOM 来源', () => {
  const root = { sourceBomType: 'E_DRAWING', sourceBomBatchId: 'ED_DRAFT:60:abc' }
  const deps = {
    effectiveBom: ref({ nodes: [root] }), currentDrawingWorkspace: ref({ sourceVersionId: 60 }),
    effectiveBomPreviewActive: ref(false), bomRows: ref([]),
  }
  const visible = () => pageComputed('composedDrawingAwaitingRows', deps)
  assert.equal(visible(), true)
  root.sourceBomBatchId = 'SUPPLEMENT_VERSION:60'
  assert.equal(visible(), true)
  deps.bomRows.value = [{ materialCode: 'part' }]
  assert.equal(visible(), false)
  deps.bomRows.value = []
  deps.effectiveBomPreviewActive.value = true
  assert.equal(visible(), false)
  deps.effectiveBomPreviewActive.value = false
  root.sourceBomBatchId = 'ED_DRAFT:600:abc'
  assert.equal(visible(), false)
  root.sourceBomBatchId = 'SUPPLEMENT_VERSION:60'
  root.sourceBomType = 'U9'
  assert.equal(visible(), false)
})

test('deferred input reads do not turn an already calculated product into a false BOM or price gap', () => {
  assert.equal(pageComputed('showDrawingBomPreview', {
    inputTabsNeedRefresh: ref(true), drawingBomAvailable: ref(true),
    presentedEffectiveBom: ref({ nodes: [] }),
  }), false)
  const deps = { costRun: ref({ canStartTrial: true }), inputTabsNeedRefresh: ref(true),
    pricePrepareReady: ref(false), quotationWritesAllowed: ref(true) }
  assert.equal(pageComputed('canStartCostRun', deps), true)
  deps.costRun.value.canStartTrial = false
  assert.equal(pageComputed('canStartCostRun', deps), false, 'real server blockage still wins')
})

function harness(overrides = {}) {
  const calls = []
  const record = name => async () => { calls.push(name) }
  const deps = {
    oaNo: ref('OA-1'), itemId: ref('1'), loading: ref(false),
    workbench: ref({ item: { id: 1 }, periodMonth: '2026-10' }),
    workbenchLoadError: ref(''), inputTabsNeedRefresh: ref(false),
    historyViewMode: ref(false), activeTab: ref('COST_RUN'),
    effectiveBom: ref({ state: 'READY', nodes: [{ id: 1 }] }),
    fetchQuoteCostingWorkbench: async () => ({ header: { oaNo: 'OA-1' }, item: { id: 1 }, periodMonth: '2026-10', quotationBlockedByReprice: false }),
    loadCostRun: record('cost'),
    clearEffectiveBom: record('clearBom'), loadEffectiveBom: record('bom'),
    refreshAllTabData: record('allTabs'), materials: { refresh: record('materials') },
    loadPartialBomPrices: record('partialPrices'),
    isWaitingForBom: () => false, applyInputGapGuide: record('guide'),
    ensurePriceSourceChecked: async () => {},
    ElMessage: { error: record('error') }, ...overrides,
  }
  for (const name of ['quotationWritesAllowed', 'costRunRepriceLocked']) {
    deps[name] = { get value() { return pageComputed(name, deps) } }
  }
  const load = new Function(...Object.keys(deps), `${body}; return loadWorkbench`)(...Object.values(deps))
  return { deps, calls, load }
}

test('partial BOM price summary loads once when the drawing arrives and belongs to the current product', () => {
  const functions = ['loadPartialBomPrices', 'readPartialPricesWhenReady'].map(name => {
    const node = declarations.find(entry => entry.type === 'FunctionDeclaration' && entry.id.name === name)
    return source.slice(node.start, node.end)
  }).join('\n')
  const deps = { workbench: ref({ header: { oaNo: 'OA' }, item: { id: 1 } }), oaNo: ref('OA'),
    itemId: ref('1'), partialDrawing: ref(false), submittedPriceModule: ref(false), historyViewMode: ref(false),
    loadPricePrepare: () => { reads++ } }
  let reads = 0
  const [load, ready] = new Function(...Object.keys(deps),
    `let pendingPartialPricesFor = null; ${functions}; return [loadPartialBomPrices, readPartialPricesWhenReady]`)(...Object.values(deps))
  load()
  assert.equal(reads, 0)
  deps.partialDrawing.value = true
  ready(); ready()
  assert.equal(reads, 1)
  load(); ready()
  assert.equal(reads, 2)
  deps.partialDrawing.value = false
  load()
  deps.itemId.value = '2'
  deps.submittedPriceModule.value = true
  ready()
  assert.equal(reads, 2)
})

test('successful costing waits only for the result/header and preserves the visible BOM', async () => {
  const header = pending(), result = pending()
  const h = harness({ fetchQuoteCostingWorkbench: () => header.promise, loadCostRun: () => result.promise })
  let finished = false
  const request = h.load({ costResultOnly: true }).then(() => { finished = true })
  result.resolve()
  await flush()
  assert.equal(finished, false, 'header read is still outstanding')
  header.resolve({ item: { id: 1 }, periodMonth: '2026-10' })
  await request
  assert.deepEqual(h.calls, [])
  assert.equal(h.deps.loading.value, false)
  assert.equal(h.deps.inputTabsNeedRefresh.value, true)
  assert.equal(h.deps.effectiveBom.value.state, 'READY')
})

test('direct result entry reads the quote month before requesting its cost', async () => {
  const header = pending(), months = []
  const h = harness({ workbench: ref({ item: {} }), fetchQuoteCostingWorkbench: () => header.promise,
    loadCostRun: async (_, month) => { months.push(month) } })
  const request = h.load({ costResultOnly: true })
  await flush()
  assert.deepEqual(months, [])
  header.resolve({ item: { id: 1 }, periodMonth: '2025-12' })
  await request
  assert.deepEqual(months, ['2025-12'])
  assert.deepEqual(h.calls, [])
})

test('opening inputs after costing refreshes the BOM and price tabs', async () => {
  const h = harness({ inputTabsNeedRefresh: ref(true) })
  await h.load({ resetTab: false, loadChildren: true })
  assert.deepEqual(h.calls, ['clearBom', 'materials', 'bom', 'allTabs', 'guide'])
  assert.equal(h.deps.inputTabsNeedRefresh.value, false)
  assert.equal(h.deps.loading.value, false)
})

test('旧单回读不能替换当前产品或提前结束其加载', async () => {
  const original = pending()
  const h = harness({ fetchQuoteCostingWorkbench: () => original.promise })
  const first = h.load()
  h.deps.itemId.value = '2'
  const next = { header: { oaNo: 'OA-1' }, item: { id: 2 }, quotationBlockedByReprice: true }
  h.deps.workbench.value = next
  original.resolve({ header: { oaNo: 'OA-1' }, item: { id: 1 }, quotationBlockedByReprice: false })
  await first
  assert.equal(h.deps.workbench.value, next)
  assert.equal(h.deps.loading.value, true)
  assert.equal(h.calls.includes('bom'), false)
})

test('missing bare-product packaging still loads the existing body BOM and keeps downstream inputs blocked', async () => {
  const bodyBom = { state: 'DRAFT', nodes: Array.from({ length: 6 }, (_, id) => ({ id })) }
  let queried = false
  const h = harness({
    isWaitingForBom: () => true,
    applyStoredBomGap: () => { h.deps.effectiveBom.value = { state: 'BLOCKED', nodes: [] } },
    resetCurrentInputTabs: () => {}, resetCostRunResult: () => {},
    loadEffectiveBom: async () => { queried = true; h.deps.effectiveBom.value = bodyBom },
  })

  await h.load({ resetTab: true })

  assert.equal(queried, true, 'WAIT_BOM must not hide a usable body BOM returned by the real endpoint')
  assert.equal(h.deps.effectiveBom.value.nodes.length, 6)
  assert.equal(h.calls.includes('allTabs'), false, 'displaying the body does not authorize costing')
})

function repriceHarness({ locked = true, model, bom, status = 'WAIT_BOM' } = {}) {
  const writes = []
  const data = {
    header: { oaNo: 'OA-1', businessUnitType: 'COMMERCIAL' }, item: { id: 1 },
    quotationBlockedByReprice: locked, periodMonth: '2026-12', modelBomMatch: model,
    costingWorkspace: { workspaceStatus: status },
  }
  const h = harness({
    fetchQuoteCostingWorkbench: async () => data,
    hasCostRunPermission: ref(true),
    effectiveBom: ref(bom), isWaitingForBom: () => status === 'WAIT_BOM',
    effectiveBomCanPrepare: value => value.state === 'DRAFT' && value.nodes.length > 0,
    canPrepareModel: ref(true), awaitingModelProduct: ref(Boolean(model && !model.selected)),
    resetCurrentInputTabs() {}, resetCostRunResult() {},
    applyStoredBomGap() { h.deps.effectiveBom.value = { state: 'BLOCKED', nodes: [], warnings: [] } },
    prepareQuoteModelProduct: async () => writes.push('model/prepare'),
    checkTechnicalDataSources: async () => writes.push('technical/check'),
  })
  return { ...h, writes }
}

test('写入条件只接受当前单据与产品明确的放行状态，历史和未读数据可浏览', () => {
  const deps = { oaNo: ref('OA-1'), itemId: ref('1'), historyViewMode: ref(false), workbenchLoadError: ref(''),
    workbench: ref({ header: { oaNo: 'OA-1' }, item: { id: 1 } }) }
  const allowed = () => pageComputed('quotationWritesAllowed', deps)
  assert.equal(allowed(), false)
  deps.workbench.value.quotationBlockedByReprice = false
  assert.equal(allowed(), true)
  deps.workbenchLoadError.value = '报价状态读取失败'
  assert.equal(allowed(), false)
  deps.workbenchLoadError.value = ''
  deps.historyViewMode.value = true
  assert.equal(allowed(), false)
  deps.historyViewMode.value = false
  deps.oaNo.value = 'OTHER'
  assert.equal(allowed(), false)
  deps.oaNo.value = 'OA-1'
  deps.itemId.value = '2'
  assert.equal(allowed(), false)
  deps.itemId.value = '1'
  deps.workbench.value.quotationBlockedByReprice = true
  assert.equal(allowed(), false)
})

test('锁定单据打开和刷新时可看 U9 草稿和已存成本，不自动准备型号或重写资料检查', async () => {
  const draft = { state: 'DRAFT', nodes: [{ sourceBomType: 'U9' }], blockIssues: [] }
  const h = repriceHarness({ model: { selected: 'P', model: 'M' }, bom: draft })
  await h.load({ resetTab: true })
  await h.load()
  assert.deepEqual(h.writes, [])
  assert.equal(h.deps.effectiveBom.value, draft)
  assert.equal(h.calls.filter(name => name === 'allTabs').length, 2)
})

test('锁定期间未准备的 BOM 保留服务端说明，并读取已有结果', async () => {
  const empty = { state: 'NOT_PREPARED', nodes: [], blockIssues: [], warnings: ['待调价确认后准备'] }
  const h = repriceHarness({ bom: empty })
  await h.load()
  assert.equal(h.deps.effectiveBom.value, empty)
  assert.ok(h.calls.includes('allTabs'))
  assert.deepEqual(h.writes, [])
})

test('锁定期间尚未选择型号仍可查看已有 BOM 和成本', async () => {
  const h = repriceHarness({ model: { candidates: [{ materialCode: 'P1' }, { materialCode: 'P2' }] },
    bom: { state: 'NOT_PREPARED', nodes: [], blockIssues: [] } })
  await h.load()
  assert.ok(h.calls.includes('bom'))
  assert.ok(h.calls.includes('allTabs'))
  assert.deepEqual(h.writes, [])
})

test('同样的型号与 U9 资料在未锁定业务单元仍按原流程准备', async () => {
  const h = repriceHarness({ locked: false, model: { selected: 'P', model: 'M' },
    bom: { state: 'DRAFT', nodes: [{ sourceBomType: 'U9' }], blockIssues: [] } })
  await h.load()
  assert.deepEqual(h.writes, ['model/prepare', 'technical/check'])
})

test('读完工作台后调价才开始，自动准备返回 423 时仍展示只读 BOM', async () => {
  const data = { header: { oaNo: 'OA-1' }, item: { id: 1 }, periodMonth: '2026-12',
    quotationBlockedByReprice: false, modelBomMatch: { model: 'M', selected: 'P' } }
  const h = harness({
    fetchQuoteCostingWorkbench: async () => data,
    awaitingModelProduct: ref(false), canPrepareModel: ref(true),
    prepareQuoteModelProduct: async () => { throw Object.assign(new Error('业务总监确认后才能报价'), { resultCode: 423 }) },
    effectiveBom: ref({ state: 'DRAFT', nodes: [{ sourceBomType: 'U9' }] }),
  })
  await h.load()
  assert.equal(h.deps.workbench.value.quotationBlockedByReprice, true)
  assert.equal(h.deps.workbenchLoadError.value, '')
  assert.ok(h.calls.includes('bom'))
  assert.ok(h.calls.includes('allTabs'))
})

test('a failed result header read releases loading and does not replace valid BOM with a false gap', async () => {
  const h = harness({ fetchQuoteCostingWorkbench: async () => { throw new Error('读取失败') } })
  await h.load({ costResultOnly: true })
  assert.equal(h.deps.loading.value, false)
  assert.equal(h.deps.workbenchLoadError.value, '读取失败')
  assert.equal(h.deps.effectiveBom.value.state, 'READY')
  assert.equal(h.calls.includes('allTabs'), false)
})

test('recalculation keeps the result tab on refresh and opens the new saved sheet directly', async () => {
  const replacements = [], destinations = []
  const deps = {
    oaNo: ref('OA-1'), itemId: ref('6'), historyViewMode: ref(false),
    costRunActionLoading: ref(false), costRunLoading: ref(false), costRunError: ref(''),
    quotationWritesAllowed: ref(true), workbench: ref({ periodMonth: '2026-10' }),
    classificationRevision: ref(0), activeTab: ref('PRODUCT_DETAIL'),
    ensurePriceSourceChecked: async () => {},
    workbenchLoadError: ref(''), localWorkflowGuideText: ref('old gap'),
    materials: { submit: async () => ({ product: { pipelineStatus: 'SUCCESS', costVersionId: 42 } }) },
    drawingContinuation: { remember: async () => {} },
    route: { query: { tab: 'PRODUCT_DETAIL', guide: 'costing-input-gap', returnItemId: '6' } },
    router: { replace: async target => replacements.push(target), push: target => destinations.push(target) },
    costRun: ref({ currentDisplayVersion: { id: 41, costRunNo: 'COST-OLD' } }),
    header: ref({}), item: ref({ productName: '测试产品' }), costingProductCode: ref('P-6'),
    ElMessage: { success: () => {}, warning: () => assert.fail('unexpected warning'), error: error => assert.fail(error) },
  }
  deps.loadWorkbench = async options => {
    assert.deepEqual(options, { costResultOnly: true })
    deps.costRun.value = { currentDisplayVersion: { id: 42, costRunNo: 'COST-NEW', versionNo: 'V2' } }
  }
  const functions = ['submitProductCosting', 'openCostRunDetail'].map(name => {
    const node = declarations.find(node => node.type === 'FunctionDeclaration' && node.id.name === name)
    return source.slice(node.start, node.end)
  }).join('\n')
  const page = new Function(...Object.keys(deps), `${functions}; return { submitProductCosting, openCostRunDetail }`)(...Object.values(deps))
  await page.submitProductCosting()
  assert.equal(deps.activeTab.value, 'COST_RUN')
  assert.deepEqual(replacements, [{ query: { tab: 'COST_RUN', returnItemId: '6' } }])
  assert.equal(deps.costRunActionLoading.value, false)
  page.openCostRunDetail()
  assert.equal(destinations.length, 1)
  assert.equal(destinations[0].name, 'cost-run-detail')
  assert.deepEqual(destinations[0].params, { oaNo: 'OA-1', itemId: '6' })
  assert.equal(destinations[0].query.versionId, 42)
  assert.equal(destinations[0].query.costRunNo, 'COST-NEW')
})


test('reloading an active gap tab checks details after the summary load ends', async () => {
  let checked = 0
  const h = harness({ activeTab: ref('PRICE_SOURCE_SUPPLEMENT'), ensurePriceSourceChecked: async () => {
    assert.equal(h.deps.loading.value, false)
    checked++
  } })
  await h.load({ loadChildren: true })
  assert.equal(checked, 1)
})

test('opening input tabs reveals the ready BOM while price details are still loading', async () => {
  const prices = pending()
  const h = harness({ inputTabsNeedRefresh: ref(true), refreshAllTabData: () => prices.promise })
  let finished = false
  const task = h.load({ resetTab: false, loadChildren: true, revealInputsEarly: true }).then(() => { finished = true })
  await flush()
  assert.equal(finished, false, 'the remaining reads are still in flight')
  assert.equal(h.deps.loading.value, false, 'unopened price detail must not mask the ready BOM')
  assert.equal(h.deps.inputTabsNeedRefresh.value, true, 'incomplete prices must not turn saved success into a false gap')
  prices.resolve(); await task
  assert.equal(h.deps.inputTabsNeedRefresh.value, false)
})

test('switching while other inputs load does not start a second full refresh', async () => {
  const node = declarations.find(node => node.type === 'ExpressionStatement' && node.expression?.callee?.name === 'watch' && node.expression.arguments[0]?.name === 'activeTab')
  const callback = node.expression.arguments[1]
  let refreshes=0, priceReads=0, checks=0
  const deps={initializingWorkbench:false,loading:ref(false),historyViewMode:ref(false),inputTabsNeedRefresh:ref(true),
    refreshingTabs:ref(true),pricingBomReadyForNextStep:ref(true),canReviewConfirmedFees:ref(false),
    priceTypeLoading:ref(false),isCostRunTab:()=>false,isPriceTypeTab:()=>true,
    loadWorkbench:async()=>{refreshes++},loadPriceType:async()=>{priceReads++},ensurePriceSourceChecked:async()=>{checks++}}
  const change=new Function(...Object.keys(deps),`return ${source.slice(callback.start,callback.end)}`)(...Object.values(deps))
  await change('PRICE_TYPE_CONFIRMATION')
  assert.equal(refreshes,0);assert.equal(priceReads,0)
  deps.refreshingTabs.value=false;deps.inputTabsNeedRefresh.value=false
  await change('PRICE_TYPE_CONFIRMATION');assert.equal(priceReads,1,'reopening sources still gets a fresh projection')
  deps.pricingBomReadyForNextStep.value=false
  await change('PRICE_TYPE_CONFIRMATION');assert.equal(priceReads,1,'unprepared inputs keep the source gate')
  deps.canReviewConfirmedFees.value=true
  await change('PRICE_TYPE_CONFIRMATION');assert.equal(priceReads,2,'same-BOM confirmed fees can be reviewed while stale')
})

test('price-source check waits for input refresh but is not skipped once that refresh finishes', async () => {
  const node=declarations.find(node=>node.type==='FunctionDeclaration' && node.id.name==='ensurePriceSourceChecked')
  let reads=0
  const deps={activeTab:ref('PRICE_SOURCE_SUPPLEMENT'),partialDrawing:ref(false),loading:ref(false),refreshingTabs:ref(true),pricePrepareLoading:ref(true),
    route:{query:{}},returnPriceSourceRefreshing:ref(false),costRunActionLoading:ref(false),currentPriceSourceTab:()=>({}),isBlockedTab:()=>false,
    priceSourceAutoCheckKey:()=> 'OA|1|2026-11',autoPriceSourceCheckedKey:ref(''),runPriceSourceCheck:async()=>{reads++;return {ready:true}}}
  const check=new Function(...Object.keys(deps),`${source.slice(node.start,node.end)};return ensurePriceSourceChecked`)(...Object.values(deps))
  await check();assert.equal(reads,0)
  deps.refreshingTabs.value=false;deps.pricePrepareLoading.value=false
  await check();assert.equal(reads,1);assert.equal(deps.autoPriceSourceCheckedKey.value,'OA|1|2026-11')
})

test('仅有报价查看权限时显示已保存的价格，不调用要求核算权限的价格预览', async () => {
  let requests = 0
  const saved = { readiness: { status: 'READY' } }
  const deps = {
    canCheckGapMaterials: ref(false), priceSourceAutoCheckKey: () => 'OA-R|3|2026-12', historyViewMode: ref(false), pricePrepareActionLoading: ref(false), autoPriceSourceChecking: ref(false),
    priceSourceCheckError: ref(''), pricePrepare: ref(saved), oaNo: ref('OA-R'), itemId: ref('3'),
    workbench: ref({ periodMonth: '2026-12' }), ElMessage: { success() {} },
    fetchQuoteGapMaterials: async () => { requests++; return { readiness: { status: 'READY' } } },
  }
  const node = declarations.find(n => n.type === 'FunctionDeclaration' && n.id.name === 'runPriceSourceCheck')
  const check = new Function(...Object.keys(deps), source.slice(node.start, node.end) + '; return runPriceSourceCheck')(...Object.values(deps))
  await check()
  assert.equal(requests, 0)
  assert.equal(deps.pricePrepare.value, saved)
  deps.canCheckGapMaterials.value = true
  await check()
  assert.equal(requests, 1)
})
