import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findModule, isCompleteBomCovered, hasConfirmedTechnicalInput, needsGalleryDraftReview, moduleName as originalModuleName, TECHNICAL_DATA_MODULES } from '../src/utils/technicalDataWorkbench.js'
import { bomGroup, BOM_MODULE_CODES } from '../src/utils/technicalBomWorkbench.js'
import { readFileSync } from 'node:fs'
import { parse, babelParse } from '@vue/compiler-sfc'
const ref = value => ({ value })
function functions(path, names) {
  const source = parse(readFileSync(new URL(path, import.meta.url), 'utf8')).descriptor.scriptSetup.content
  const body = babelParse(source, { sourceType: 'module' }).program.body
  return names.map(name => { const node = body.find(node => node.type === 'FunctionDeclaration' && node.id.name === name); return source.slice(node.start, node.end) }).join('\n')
}
test('核算工作台的技术补录按整单和月份进入，返回定位原产品，专用价格入口仍定位单款', () => {
  const calls = [], router = { push: value => calls.push(value) }
  const open = new Function('router', 'oaNo', 'itemId', 'displayedPeriodMonth', 'activeTab',
    `${functions('../src/pages/QuoteProductCostingWorkbenchPage.vue', ['openProductSupplement', 'openDrawingPriceSupplement'])}
     openProductSupplement(); openDrawingPriceSupplement()`)
  open(router, ref('OA-1'), ref('19'), ref('2026-11'), ref('PRODUCT_DETAIL'))
  assert.deepEqual(calls[0], { path: '/collaboration/tasks',
    query: { oaNo: 'OA-1', returnItemId: '19', accountingMonth: '2026-11', returnTab: 'PRODUCT_DETAIL' } })
  assert.deepEqual(calls[1].query, { oaNo: 'OA-1', oaFormItemId: '19', accountingMonth: '2026-11',
    focusModule: 'PRICE', returnTab: 'PRICE_SOURCE_SUPPLEMENT' })
})
function harness(focus, overrides = {}) {
  const calls = [], deps = { sourceRefresh: { check: async () => {} }, generation: 0, loading: ref(false), accessDenied: ref(false), documentError: ref(''), persistState() {},
    route: { params: {} }, productFeeReturn: ref(null), fixedSubmission: ref(''), isEntry: ref(false), scopedOaNo: ref(focus ? 'OA-1' : ''),
    scopedItemId: ref(focus ? '19' : ''), scopedMonth: ref(focus ? '2026-11' : ''), fixedMonth: ref(focus ? '2026-11' : ''),
    appliedKeyword: ref(''), filters: { taskStatus: '', accountingMonth: '2026-10', keyword: '', current: 1 }, completeDispatchList: ref(false),
    workbenchTable: ref(null), clearPlan() {}, records: ref([]), total: ref(0), summary: ref({}), canViewSupplementOverview: ref(false), selected: ref([]), personalDocuments: ref([]),
    fetchTechnicalDataProducts: async params => { calls.push(params); return { records: [{ product: { oaFormItemId: 19 } }], total: 1, summary: { total: 1 }, canViewSupplementOverview: true } },
    showErrorOnce: failure => { throw failure }, emptySummary: () => ({}), ...overrides }
  const load = new Function(...Object.keys(deps), `${functions('../src/views/technical-data/tasks/index.vue', ['clearSelection', 'load'])};return load`)(...Object.values(deps))
  return { calls, deps, load }
}
test('focused view requests only the current product and ignores old global month filters', async () => {
  const h = harness(true); await h.load()
  assert.equal(h.calls.length, 1); assert.equal(h.calls[0].oaFormItemId, '19'); assert.equal(h.calls[0].accountingMonth, '2026-11'); assert.equal(h.calls[0].oaNo, 'OA-1')
  assert.equal(h.deps.records.value.length, 1); assert.equal(h.deps.loading.value, false)
})
test('从产品核算返回号发起的工作台查询没有产品过滤，锁定该单核算月', async () => {
  const h = harness(true, { scopedItemId: ref(''), returnItemId: ref('19') })
  await h.load()
  assert.equal(h.calls[0].oaFormItemId, undefined)
  assert.equal(h.calls[0].oaNo, 'OA-1')
  assert.equal(h.calls[0].accountingMonth, '2026-11')
})
test('只有旧核算页头的三参数地址主动请求整单，专用入口和个人任务始终按产品查询', async () => {
  const query = { oaNo: 'OA-1', oaFormItemId: '19', accountingMonth: '2026-11' }
  for (const extra of [{}, { focusModule: 'PRICE' }, { focusModule: 'BOM' }, { productFeeCode: 'TOOL' }, { supplement: '8' }]) {
    const h = harness(true, { route: { path: '/collaboration/tasks', params: {}, query: { ...query, ...extra } } })
    await h.load()
    assert.equal(h.calls[0].oaFormItemId, '19')
    assert.equal(Boolean(h.calls[0].fromCosting), Object.keys(extra).length === 0)
  }
  const personal = harness(true, { route: { path: '/collaboration/technical-data/forms/8', params: {}, query } })
  await personal.load()
  assert.equal(personal.calls[0].fromCosting, undefined)
})
test('旧核算链接由服务端核对归属后改成整单地址，返回仍定位原产品', async () => {
  const replaced = []
  const h = harness(true, {
    router: { replace: target => replaced.push(target) },
    route: { path: '/collaboration/tasks', params: {}, query: { oaNo: 'OA-1', oaFormItemId: '19', accountingMonth: '2026-11' } },
    fetchTechnicalDataProducts: async () => ({
      canViewSupplementOverview: true, returnItemId: 19, records: [], total: 0, summary: {},
    }),
  })
  await h.load()
  assert.deepEqual(replaced, [{ path: '/collaboration/tasks', query: {
    oaNo: 'OA-1', accountingMonth: '2026-11', returnItemId: '19', returnTab: 'PRODUCT_DETAIL',
  } }])
})

test('ordinary workbench keeps all-products behavior and its selected month', async () => {
  const h = harness(false); await h.load()
  assert.equal(h.calls[0].oaFormItemId, undefined); assert.equal(h.calls[0].oaNo, undefined); assert.equal(h.calls[0].accountingMonth, '2026-10')
})

test('分派提醒跟随已查询的清单，手动删掉关键词还未查询时不能把筛选结果当成整单', async () => {
  const h = harness(false)
  const { filters, completeDispatchList } = h.deps
  filters.keyword = '产品甲'
  const filtered = h.load()
  filters.keyword = ''
  await filtered
  assert.equal(h.calls[0].keyword, '产品甲')
  assert.equal(completeDispatchList.value, false)
  await h.load()
  assert.equal(completeDispatchList.value, true)
  const focused = harness(true)
  await focused.load()
  assert.equal(focused.deps.completeDispatchList.value, false)
})

test('翻页与整单检查结束后的自动刷新只沿用已经查询的关键词', async () => {
  const { deps, calls, load } = harness(false)
  deps.filters.keyword = '  产品甲  '
  await load()
  deps.filters.keyword = '产品乙'
  deps.filters.current = 2
  await load(true, true)
  await load(false, true)
  assert.deepEqual(calls.map(q => [q.current, q.keyword]), [[1, '产品甲'], [2, '产品甲'], [2, '产品甲']])
  deps.filters.current = 1
  await load()
  assert.equal(calls.at(-1).keyword, '产品乙')
})

test('翻页保留已勾选的产品和分工，工作台刷新一起清空', async () => {
  let clears = 0, planClears = 0
  const h = harness(false, { selected: ref([{ taskId: 3 }]), workbenchTable: ref({ clearSelection() { clears++ } }),
    clearPlan() { planClears++ } })
  h.deps.filters.current = 2
  await h.load(true, true)
  assert.deepEqual(h.deps.selected.value, [{ taskId: 3 }])
  assert.equal(clears, 0)
  assert.equal(planClears, 0)
  await h.load()
  assert.equal(clears, 1)
  assert.equal(planClears, 1)
  assert.deepEqual(h.deps.selected.value, [])
})

test('核算未结束或已换单时不会刷新分工，结束后保留选择按原单重读', async () => {
  const calls = [], orderBatch = ref({ active: true, oaNo: 'OA-1', periodMonth: '2026-11' })
  const trackedOrder = ref('OA-1'), fixedMonth = ref('2026-11')
  const refresh = new Function('orderBatch', 'trackedOrder', 'fixedMonth', 'load',
    `${functions('../src/views/technical-data/tasks/index.vue', ['refreshFinishedOrder'])};return refreshFinishedOrder`)(
    orderBatch, trackedOrder, fixedMonth, (...args) => calls.push(args))
  const current = { isCurrent: () => true }
  await refresh(current)
  orderBatch.value.active = false
  await refresh({ isCurrent: () => false })
  trackedOrder.value = 'OA-2'
  await refresh(current)
  trackedOrder.value = 'OA-1'
  fixedMonth.value = '2026-12'
  await refresh(current)
  assert.deepEqual(calls, [])
  fixedMonth.value = '2026-11'
  await refresh(current)
  assert.deepEqual(calls, [[false, true]])
})


test('editor refresh failure preserves the loaded task and input component while disabling submission', async () => {
  const task = ref({ id: 25, products: [{ id: 34, rowVersion: 3 }] }), workflow = ref({ editableModules: ['PROFILE'] })
  const originalTask = task.value, originalWorkflow = workflow.value, messages = []
  const deps = { generation: 0, loading: ref(false), task, workflow, props: { taskId: 25 }, confirmationReady: ref(true), refreshError: ref(''),
    fetchTechnicalDataTask: async () => { throw new Error('离线') }, fetchTechnicalDataWorkflow: async () => ({}),
    showErrorOnce: (...args) => messages.push(args) }
  const load = new Function(...Object.keys(deps), `${functions('../src/components/technical-data/TechnicalDataProductEditor.vue', ['load'])}; return load`)(...Object.values(deps))
  assert.equal(await load(false), false)
  assert.equal(task.value, originalTask); assert.equal(workflow.value, originalWorkflow)
  assert.equal(deps.confirmationReady.value, false); assert.equal(deps.loading.value, false)
  assert.match(deps.refreshError.value, /资料已保留.*刷新失败/)
})

test('旧任务仅剩已分派的真空炉用电时，打开辅料也要先核对 CMS 电费', async () => {
  let checks = 0
  const h = openAssignedEditor({ reconcile: async () => { checks++; return [] } })
  h.detail.products[0].modules = [{ moduleType: 'AUXILIARY', required: true,
    moduleStatus: 'PENDING', assigneeUserId: 23, requirementReasonCode: 'PLATE_VACUUM_ONLY' }]
  await h.load(false, true)
  assert.equal(checks, 1)
})

function openAssignedEditor({ lookup, reconcile }) {
  const detail = { id: 88, externalTaskStatus: 'PUBLISHED', products: [{ id: 88, modules: [
    { moduleType: 'PROFILE', required: false }, { moduleType: 'AUXILIARY', required: true, currentVersionId: 122 },
  ] }] }
  const state = { editableModules: ['AUXILIARY'] }
  const errors = []
  const deps = { generation: 0, loading: ref(false), task: ref(null), workflow: ref(null), props: { taskId: 88 },
    confirmationReady: ref(false), refreshError: ref(''), directEntry: ref(false), activeModule: ref('AUXILIARY'),
    editableScope: ref(['AUXILIARY']), product: ref(detail.products[0]),
    findModule: (product, code) => product.modules.find(m => m.moduleType === code),
    visibleScope: ref(['AUXILIARY']), fetchTechnicalDataTask: lookup || (async () => detail),
    fetchTechnicalDataWorkflow: async () => state, openTechnicalMaterialGaps: reconcile, needsGalleryDraftReview, hasConfirmedTechnicalInput,
    showErrorOnce: error => errors.push(error) }
  const load = new Function(...Object.keys(deps), `${functions('../src/components/technical-data/TechnicalDataProductEditor.vue', ['load'])}; return load`)(...Object.values(deps))
  return { load, deps, detail, state, errors }
}

test('可直接提交的产品先于列表权限加载时保留草稿检查结果，提交仍受权限限制', async () => {
  const h = openAssignedEditor({ reconcile: async () => [] })
  h.detail.taskStatus = 'UNASSIGNED'
  h.detail.products[0].modules[1].moduleStatus = 'READY'
  await h.load(false)
  assert.equal(h.deps.directEntry.value, false)
  assert.equal(h.deps.confirmationReady.value, true)
  h.detail.products[0].modules[1].moduleStatus = 'EDITING'
  await h.load(false)
  assert.equal(h.deps.confirmationReady.value, false)
})

test('assigned technician can open the saved task when the API has no optional gap reconciliation endpoint', async () => {
  const h = openAssignedEditor({ reconcile: async () => { throw Object.assign(new Error('资源不存在'), { httpStatus: 404 }) } })
  await h.load(false, true)
  assert.equal(h.deps.task.value, h.detail)
  assert.equal(h.deps.workflow.value, h.state)
  assert.deepEqual(h.errors, [])
})

test('a missing task still fails before optional gap reconciliation can run', async () => {
  const missing = Object.assign(new Error('资源不存在'), { httpStatus: 404 })
  let reconciliations = 0
  const h = openAssignedEditor({ lookup: async () => { throw missing }, reconcile: async () => { reconciliations++; return [] } })
  assert.equal(await h.load(false, true), false)
  assert.equal(h.deps.task.value, null)
  assert.deepEqual(h.errors, [missing])
  assert.equal(reconciliations, 0)
})

test('gap reconciliation keeps authorization and domain errors visible', async () => {
  for (const failure of [Object.assign(new Error('无权处理'), { httpStatus: 403 }),
    Object.assign(new Error('补录任务不存在'), { resultCode: 404 })]) {
    const h = openAssignedEditor({ reconcile: async () => { throw failure } })
    assert.equal(await h.load(false, true), false)
    assert.deepEqual(h.errors, [failure])
  }
})

test('a supported reconciliation that adds a module reloads the assigned task and workflow', async () => {
  let reconciliations = 0
  let loads = 0
  const h = openAssignedEditor({
    lookup: async () => ++loads === 1 ? h.detail : expanded,
    reconcile: async () => { reconciliations++; return ['PROFILE'] },
  })
  const expanded = { ...h.detail, products: [{ id: 88, modules: [{ moduleType: 'PROFILE', required: true }] }] }
  await h.load(false, true)
  assert.equal(h.deps.task.value, expanded)
  assert.equal(reconciliations, 1)
  assert.deepEqual(h.errors, [])
})

test('a technician can open the product while its document submission status is loading', async () => {
  let release
  const pending = new Promise(resolve => { release = resolve })
  const doc = { formId: 3, tasks: [] }
  const row = { taskId: 9, oaNo: 'OA-1', product: { oaFormItemId: 19 } }
  const h = harness(true, {
    fetchTechnicalDataProducts: async () => ({ records: [row], total: 1, summary: {}, canViewSupplementOverview: false }),
    fetchTechnicalDataTask: async () => ({ oaFormId: 3 }),
    fetchTechnicalDataDocument: () => pending,
  })
  h.deps.personalDocuments.value = [{ formId: 2 }]
  const loaded = h.load()
  await new Promise(resolve => setImmediate(resolve))
  try {
    assert.deepEqual(h.deps.records.value, [row])
    assert.equal(h.deps.loading.value, false)
    assert.deepEqual(h.deps.personalDocuments.value, [])
  } finally { release(doc); await loaded }
  assert.deepEqual(h.deps.personalDocuments.value, [doc])
})

test('returning to the current product refreshes its tree and step status once; a historical cost is kept intact', async () => {
  const calls = []
  const deps = { document: { visibilityState: 'visible' }, historyViewMode: ref(false), initializingWorkbench: false,
    oaNo: ref('OA-1'), itemId: ref('19'), refreshWorkbench() { calls.push('refresh') } }
  const run = new Function(...Object.keys(deps), `let leftProductPage = false, lastDrawingState = 'previous';
    ${functions('../src/pages/QuoteProductCostingWorkbenchPage.vue', ['resumeProductPage'])};
    return resumeProductPage`)(...Object.values(deps))
  run({})
  assert.deepEqual(calls, [])
  deps.document.visibilityState = 'hidden'
  run({})
  deps.document.visibilityState = 'visible'
  run({}); run({})
  assert.deepEqual(calls, ['refresh'])
  deps.historyViewMode.value = true
  run({ persisted: true })
  assert.deepEqual(calls, ['refresh'])
})

test('从新品费用链接打开技术台时只读进度，不因旧 U9 缺口触发资料重查', async () => {
  const row = { product: { oaFormItemId: 19, materialNo: 'P', modules: [{ moduleType: 'PROFILE', required: true, requirementReasonCode: 'U9_ORIGINAL_NOT_FOUND' }] }, accountingMonth: '2026-11' }
  let checks = 0
  const h = harness(true, { productFeeReturn: ref({}), fetchTechnicalDataProducts: async () => ({ records: [row], total: 1, canViewSupplementOverview: true }),
    checkTechnicalDataSources: async () => { checks++ } })
  await h.load()
  assert.equal(checks, 0)
  assert.deepEqual(h.deps.records.value, [row])
})

test('reopening an existing link picks up packaging even if all other modules already have content', async () => {
  for (const gap of [
    { required: false, requirementReasonCode: 'SHARED_MODULE_SAVED' },
    { required: true, sourceAvailability: 'MISSING', moduleStatus: 'PENDING' },
  ]) {
    const loads = []
    const h = openAssignedEditor({
      lookup: async (_id, options) => { loads.push(options.fresh); return h.detail },
      reconcile: async () => ['PACKAGE'],
    })
    h.detail.products[0].modules = [
      { moduleType: 'AUXILIARY', required: true, currentVersionId: 122 },
      { moduleType: 'PACKAGE', ...gap },
    ]
    await h.load(false, true)
    assert.deepEqual(loads, [false, true])
    assert.deepEqual(h.errors, [])
  }
})

test('旧图库任务上次已查价，进入本人草稿时仍要核对焊料是否已由 BOM 带出', async () => {
  let checks = 0
  const h = openAssignedEditor({ reconcile: async () => { checks++; return [] } })
  const solder = { moduleType: 'SOLDER', required: true, moduleStatus: 'READY', currentVersionId: 402,
    assigneeUserId: 23, requirementReasonCode: 'BARE_GALLERY_MATERIAL_MISSING' }
  h.detail.products[0].modules = [solder, { moduleType: 'PRICE', required: false, moduleStatus: 'NOT_REQUIRED',
    requirementReasonCode: 'TECHNICAL_BOM_PRICE_CHECKED' }]
  h.state.editableModules = ['PROFILE']
  await h.load(false, true)
  assert.equal(checks, 0)
  h.state.editableModules.push('SOLDER')
  await h.load(false, true)
  assert.equal(checks, 1)
  solder.moduleStatus = 'SUBMITTED'
  await h.load(false, true)
  assert.equal(checks, 1)
})

function stepAction(module, active, plateMaterial = {}) {
  const source = parse(readFileSync(new URL('../src/components/technical-data/TechnicalDataProductEditor.vue', import.meta.url), 'utf8')).descriptor.scriptSetup.content
  const decisions = babelParse(source, { sourceType: 'module' }).program.body
    .filter(node => node.declarations?.some(d => ['returnedDraft', 'moduleDraftSaved', 'needsSave', 'nextActionLabel'].includes(d.id.name)))
    .map(node => source.slice(node.start, node.end)).join('\n')
  const deps = { computed: fn => ({ get value() { return fn() } }), findModule, hasConfirmedTechnicalInput,
    activeState: ref(module), currentModule: ref(null), activeModule: ref(active), product: ref({ modules: [module], profile: { plateMaterial } }),
    directEntry: ref(false), editableScope: ref([module.moduleType]), dirty: ref(false), nextModule: ref(null),
    isBomModule: type => ['DRAWING_BOM', 'MANUFACTURING'].includes(type),
    coveredState: { get value() { return isCompleteBomCovered(module) } }, formRef: ref({}) }
  const action = new Function(...Object.keys(deps), decisions + ';return nextActionLabel')(...Object.values(deps))
  return { action, deps }
}

test('002 辅料等已失效的 BOM 引用不能藏起输入框，原草稿没有改动也要保存再继续', () => {
  for (const moduleType of ['AUXILIARY', 'SOLDER', 'PACKAGE']) {
    const module = { moduleType, required: true, moduleStatus: 'EDITING', currentVersionId: 399,
      requirementReasonCode: 'TECH_BOM_COVERED', sourceAvailability: 'MISSING' }
    const { action, deps } = stepAction(module, moduleType)
    deps.nextModule.value = 'SALARY'
    assert.equal(isCompleteBomCovered(module), false)
    assert.equal(action.value, '保存并下一步')
    module.moduleStatus = 'READY'
    assert.equal(isCompleteBomCovered(module), true)
    assert.equal(action.value, '下一步')
    module.moduleStatus = 'PENDING'
    module.currentVersionId = null
    assert.equal(isCompleteBomCovered(module), false)
    assert.equal(action.value, '保存并下一步')
  }
})

test('九个板块有草稿仍在填写中时不能跳过保存，就绪及未改退回资料可以直接继续', () => {
  for (const type of ['PROFILE','DRAWING_BOM','MANUFACTURING','PACKAGE','AUXILIARY','SOLDER','SALARY','NET_LOSS','PRICE']) {
    const active = ['DRAWING_BOM','MANUFACTURING'].includes(type) ? 'BOM' : type
    const module = { moduleType: type, required: true, currentVersionId: 399, moduleStatus: 'EDITING' }
    const { action, deps } = stepAction(module, active)
    assert.equal(action.value, '保存并返回列表', type)
    deps.nextModule.value = 'NEXT'
    assert.equal(action.value, '保存并下一步', type)
    for (const status of ['READY','RETURNED']) {
      module.moduleStatus = status
      assert.equal(action.value, '下一步', type)
    }
  }
})

test('退回可继续沿用原提交，改过、缺草稿或首次板片材质有变化时要求保存', () => {
  const module = { moduleType: 'PROFILE', moduleStatus: 'RETURNED', currentVersionId: 14 }
  const plateMaterial = { sourceChanged: false }
  const { action, deps } = stepAction(module, 'PROFILE', plateMaterial)
  assert.equal(action.value, '检查资料')
  deps.nextModule.value = 'PACKAGE'
  assert.equal(action.value, '下一步')
  deps.dirty.value = true
  assert.equal(action.value, '保存并下一步')
  deps.dirty.value = false
  plateMaterial.sourceChanged = true
  assert.equal(action.value, '下一步')
  module.moduleStatus = 'READY'
  assert.equal(action.value, '保存并下一步')
  module.moduleStatus = 'RETURNED'
  plateMaterial.sourceChanged = false
  module.currentVersionId = null
  assert.equal(action.value, '保存并下一步')
})

test('退回资料点下一步不写草稿，主动点保存时可保存相同值或采用当前材质', async () => {
  const calls = []
  const deps = {
    editable: ref(true), loading: ref(false), busy: ref(false), needsSave: ref(false),
    sourceGeneration: 0, checkingSources: ref(false),
    formRef: ref({ canSave: true, save: async next => calls.push(['save', next]) }),
    afterSave: async ({ next }) => calls.push(['check', next])
  }
  const save = new Function(...Object.keys(deps), functions('../src/components/technical-data/TechnicalDataProductEditor.vue', ['save']) + ';return save')(...Object.values(deps))
  await save(true)
  await save(false, true)
  assert.deepEqual(calls, [['check', true], ['save', false]])
})

test('已派发的图库配方只复查本人未填写的旧要求，技术员真实制造用料仍保留', () => {
  const module = { moduleType: 'MANUFACTURING', required: true, moduleStatus: 'PENDING',
    requirementReasonCode: 'DRAWING_RECIPE_NEEDED' }
  const check = (changes = {}, allowed = ['MANUFACTURING']) =>
    needsGalleryDraftReview({ modules: [{ ...module, ...changes }] }, allowed)
  assert.equal(check(), true)
  assert.equal(check({}, ['PROFILE']), false)
  assert.equal(check({ currentVersionId: 333 }), false)
  assert.equal(check({ moduleStatus: 'SUBMITTED' }), false)
  assert.equal(check({ requirementReasonCode: 'MANUFACTURING_RAW_MISSING' }), false)
})

test('来源复核已失效的工资不能仅凭 READY 跳过，未修改的退回资料仍交提交校验核实', () => {
  const row = { moduleType: 'SALARY', required: true, currentVersionId: 399, moduleStatus: 'READY' }
  const { action, deps } = stepAction(row, 'SALARY')
  deps.currentModule.value = { reasonCode: 'SAVED_INPUT_INVALID' }
  deps.nextModule.value = 'NET_LOSS'
  assert.equal(action.value, '保存并下一步')
  row.moduleStatus = 'RETURNED'
  assert.equal(action.value, '下一步')
})

test('004 分派后恢复公共来源，本人未保存的必办项仍在当前待填中，已确认和免填项不重复要求', () => {
  const path = '../src/components/technical-data/TechnicalDataProductEditor.vue'
  const source = parse(readFileSync(new URL(path, import.meta.url), 'utf8')).descriptor.scriptSetup.content
  const decisions = babelParse(source, { sourceType: 'module' }).program.body
    .filter(node => node.declarations?.some(d => ['hasCmsPower', 'editorModules', 'currentMissing', 'currentModule'].includes(d.id.name)))
    .map(node => source.slice(node.start, node.end)).join('\n')
  const deps = { computed: fn => ({ get value() { return fn() } }), props: {}, readOnly: ref(false),
    findModule, hasConfirmedTechnicalInput, isCompleteBomCovered, originalModuleName, bomGroup, BOM_MODULE_CODES,
    product: ref({}), currentCheck: ref({}), activeModule: ref('AUXILIARY'), editableScope: ref([]), formRef: ref({}) }
  const view = new Function(...Object.keys(deps), decisions + '\n' + functions(path, ['tabNeedsInput'])
    + ';return {currentMissing, currentModule, tabNeedsInput}')(...Object.values(deps))
  for (const { code } of TECHNICAL_DATA_MODULES) {
    const saved = { moduleType: code, moduleStatus: 'PENDING', required: true }
    const current = { type: code, editable: true, state: code === 'PRICE' ? 'INPUT_COMPLETE' : 'AVAILABLE' }
    deps.product.value.modules = [saved]
    deps.currentCheck.value.modules = [current]
    deps.activeModule.value = code
    deps.editableScope.value = [code]
    const [tab] = bomGroup([code])
    for (const status of ['PENDING', 'EDITING']) {
      saved.moduleStatus = status
      assert.deepEqual(view.currentMissing.value, [tab], code)
      assert.equal(view.tabNeedsInput(tab), true, code)
      assert.equal(view.currentModule.value.reasonCode, 'SAVED_INPUT_NEEDS_SAVE')
      assert.match(view.currentModule.value.message, /保存/)
      assert.equal(current.reasonCode, undefined, '不改写服务端来源检查结果')
      saved.currentVersionId = 403
    }
    for (const status of ['READY', 'RETURNED', 'FROZEN', 'SUBMITTED', 'APPROVED']) {
      saved.moduleStatus = status
      assert.deepEqual(view.currentMissing.value, [], code)
      assert.equal(view.currentModule.value, current)
    }
    if (code === 'NET_LOSS') {
      saved.moduleStatus = 'READY'
      deps.formRef.value = { needsPublicConfirmation: true }
      assert.deepEqual(view.currentMissing.value, [code])
      assert.equal(view.currentModule.value.reasonCode, 'SAVED_INPUT_NEEDS_SAVE')
      assert.match(view.currentModule.value.message, /公共净损失率并保存/)
      current.state = 'ERROR'
      assert.equal(view.currentModule.value, current)
      deps.formRef.value = {}
    }
    saved.moduleStatus = 'PENDING'
    for (const state of ['WAITING', 'ERROR', 'NOT_APPLICABLE', 'MISSING']) {
      current.state = state
      assert.equal(view.currentModule.value, current)
    }
    current.state = 'AVAILABLE'
    if (code === 'PRICE') assert.equal(view.currentModule.value, current, '已取价或仅待财务比率不提示技术补价')
    if (code === 'AUXILIARY') {
      saved.requirementReasonCode = 'CMS_AUXILIARY_WITH_POWER'
      assert.equal(view.currentModule.value, current)
      delete saved.requirementReasonCode
    }
    saved.required = false
    assert.equal(view.currentModule.value, current)
    saved.required = true
    current.editable = false
    assert.equal(view.currentModule.value, current)
    current.editable = true
    deps.editableScope.value = []
    assert.equal(view.currentModule.value, current)
  }
})

test('保存进入下一项后立即切回，等新版本复核时不显示上一次的保存要求', () => {
  const inputPending = ref(false), product = ref({ rowVersion: 22 })
  const deps = { inputPending, product, currentCheck: ref({ identity: { productVersion: 22 } }),
    inputCheckTimer: null, clearTimeout() {}, setTimeout() {} }
  const queue = new Function(...Object.keys(deps),
    functions('../src/components/technical-data/TechnicalDataProductEditor.vue', ['queueInputCheck'])
    + ';return queueInputCheck')(...Object.values(deps))
  queue()
  assert.equal(inputPending.value, false)
  product.value.rowVersion++
  queue()
  assert.equal(inputPending.value, true)
})
