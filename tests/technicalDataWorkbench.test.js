import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { needsBomPriceCheck, unassignedModulePresentation, modulePresentation, nextTechnicalModule, validateTechnicalDataProfile, technicalEntryProgress, technicalModuleSummary, isTechnicalModuleStatusOnly } from '../src/utils/technicalDataWorkbench.js'

test('current price failure explains the affected material despite a previous no-price-needed result', () => {
  const price = { moduleType: 'PRICE', moduleStatus: 'NOT_REQUIRED', sourceAvailability: 'AVAILABLE' }
  const current = { type: 'PRICE', state: 'ERROR', message: 'BALL（克）价格依据不一致' }
  const product = { oaFormItemId: 11, accountingMonth: '2026-12', modules: [price],
    currentCheck: { identity: { quoteItemId: 11, month: '2026-12' }, modules: [current] } }
  assert.equal(isTechnicalModuleStatusOnly(product, 'PRICE'), false)
  assert.equal(technicalModuleSummary(product, 'PRICE'), current.message)
  assert.equal(modulePresentation(product, 'PRICE').label, '检查失败')
  current.state = 'AVAILABLE'
  assert.equal(isTechnicalModuleStatusOnly(product, 'PRICE'), true)
  current.state = 'ERROR'
  product.currentCheck.identity.quoteItemId = 12
  assert.equal(isTechnicalModuleStatusOnly(product, 'PRICE'), true)
})

test('source check errors display the business reason and retain a fallback for missing explanations', () => {
  const row = { moduleType: 'PROFILE', sourceAvailability: 'ERROR', requirementReason: '产品 1053900000078 的料品档案名称不一致，请核实后重查' }
  assert.equal(technicalModuleSummary({ modules: [row] }, 'PROFILE'), row.requirementReason)
  assert.equal(technicalModuleSummary({ modules: [{ ...row, requirementReason: '' }] }, 'PROFILE'), '查询失败，请核实后重查')
})
import { workbenchRowKey, canDispatchWorkbenchRow, firstRequiredTechnicalModule, workbenchDispatchRow, dispatchPreviewModules } from '../src/utils/technicalDataWorkbench.js'

const taskList = readFileSync(new URL('../src/views/technical-data/tasks/index.vue', import.meta.url), 'utf8')

test('costing gaps can be dispatched before a task exists without confusing quote and task identities', () => {
  const row = { taskId: null, taskStatus: 'UNASSIGNED', oaNo: 'QUOTE-1', accountingMonth: '2026-09',
    product: { oaFormItemId: 123, materialNo: 'M-1', modules: [{ required: true }] }, sourceCheck: { sharedModules: [] } }
  assert.equal(canDispatchWorkbenchRow(row), true)
  assert.equal(workbenchRowKey(row), 'quote:123:2026-09')
  assert.equal(workbenchDispatchRow(row).id, 123)
  assert.equal(workbenchDispatchRow(row).costingWorkspace.periodMonth, '2026-09')
  assert.equal(workbenchDispatchRow(row).oaNo, 'QUOTE-1')
  assert.equal(canDispatchWorkbenchRow({ ...row, taskId: 123 }), true)
  assert.equal(canDispatchWorkbenchRow({ ...row, taskId: 123, taskStatus: 'PENDING' }), false)
  assert.equal(canDispatchWorkbenchRow({ ...row, sourceCheck: { sharedModules: [{ status: 'IN_PROGRESS' }] } }), true)
  assert.equal(canDispatchWorkbenchRow({ ...row, product: { modules: [{ required: false }] } }), false)
  assert.equal(canDispatchWorkbenchRow(null), false)
  assert.notEqual(workbenchRowKey(row), workbenchRowKey({ ...row, taskId: 123 }))
})

test('unassigned products identify missing modules without creating a task on entry', () => {
  const data = { modules: [
    { moduleType: 'PROFILE', required: false },
    { moduleType: 'PACKAGE', required: true },
    { moduleType: 'PRICE', required: true },
  ] }
  assert.equal(firstRequiredTechnicalModule(data), 'PACKAGE')
  assert.equal(firstRequiredTechnicalModule({ modules: [] }), null)
  assert.doesNotMatch(taskList, /prepareTechnicalDataTask/)
  assert.doesNotMatch(taskList, /const check = await checkTechnicalDataSources[\s\S]*prepareTechnicalDataTask/)
})

test('an existing split assignment keeps the independent handling of a new gap', () => {
  const old = { moduleType: 'SALARY', required: true, moduleStatus: 'SUBMITTED', currentVersionId: 10,
    assigneeUserId: 101, sourceAvailability: 'MISSING' }
  const added = { moduleType: 'PRICE', required: true, moduleStatus: 'PENDING', currentVersionId: null,
    assigneeUserId: null, sourceAvailability: 'MISSING' }
  const second = { ...old, moduleType: 'PROFILE', assigneeUserId: 102 }
  const row = { taskId: 1, taskStatus: 'PENDING', product: { modules: [old, second, added] } }
  assert.equal(canDispatchWorkbenchRow(row), true)
  const preview = { ...workbenchDispatchRow(row), check: { modules: [old, added] } }
  assert.deepEqual(dispatchPreviewModules(preview).map(module => module.moduleType), ['PRICE'])
  assert.equal(canDispatchWorkbenchRow({ ...row, taskStatus: 'SUBMITTED' }), true)
  assert.equal(canDispatchWorkbenchRow({ ...row, taskStatus: 'PREPARED' }), false)
  for (const patch of [{ assigneeUserId: 101 }, { currentVersionId: 11 }, { sourceAvailability: 'UNCONFIRMED' },
    { sourceAvailability: 'ERROR' }, { moduleStatus: 'SUBMITTED' }, { required: false }]) {
    assert.equal(canDispatchWorkbenchRow({ ...row, product: { modules: [old, second, { ...added, ...patch }] } }), false)
  }
})

const product = (states) => ({ modules: Object.entries(states).map(([moduleType, moduleStatus]) => ({ moduleType, moduleStatus, required: true, sourceAvailability: 'MISSING' })) })

test('received drawing details are present while manufacturing inputs remain a separate gap', () => {
  const drawing = { moduleType: 'DRAWING_BOM', moduleStatus: 'NOT_REQUIRED', required: false,
    sourceAvailability: 'AVAILABLE', requirementReasonCode: 'DRAWING_SOURCE_AVAILABLE' }
  const data = { modules: [drawing, { moduleType: 'MANUFACTURING', moduleStatus: 'PENDING',
    required: true, sourceAvailability: 'MISSING', requirementReasonCode: 'MANUFACTURING_RAW_MISSING' }] }
  assert.equal(modulePresentation(data, 'DRAWING_BOM').label, '已有资料')
  assert.equal(isTechnicalModuleStatusOnly(data, 'DRAWING_BOM'), false)
  assert.equal(technicalModuleSummary(data, 'DRAWING_BOM'), '已有电子图库明细表')
  assert.equal(modulePresentation(data, 'MANUFACTURING').label, '待补录')
  assert.equal(firstRequiredTechnicalModule(data), 'MANUFACTURING')
  assert.equal(nextTechnicalModule(data, { editableModules: ['DRAWING_BOM', 'MANUFACTURING'] }), 'MANUFACTURING')
  assert.deepEqual(technicalEntryProgress(data, ['DRAWING_BOM', 'MANUFACTURING']), { total: 1, complete: 0, remaining: 1 })
})

test('drawing absence is distinct from source errors, unknown state and U9 not requiring a drawing', () => {
  const drawing = { moduleType: 'DRAWING_BOM', moduleStatus: 'PENDING', required: true,
    sourceAvailability: 'MISSING', requirementReasonCode: 'U9_ORIGINAL_NOT_FOUND' }
  assert.equal(technicalModuleSummary({ modules: [drawing] }, 'DRAWING_BOM'), 'BOM资料待处理，查看当前来源')
  for (const [sourceAvailability, label] of [['ERROR', '检查失败'], ['UNCONFIRMED', '待检查']]) {
    const data = { modules: [{ ...drawing, sourceAvailability, requirementReason: '图库查询待核实' }] }
    assert.equal(modulePresentation(data, 'DRAWING_BOM').label, label)
    assert.equal(technicalModuleSummary(data, 'DRAWING_BOM'), '图库查询待核实')
  }
  const u9 = { modules: [{ ...drawing, moduleStatus: 'NOT_REQUIRED', required: false,
    sourceAvailability: 'AVAILABLE', requirementReasonCode: 'U9_ORIGINAL_AVAILABLE' }] }
  assert.equal(modulePresentation(u9, 'DRAWING_BOM').label, '无需补录')
  assert.equal(technicalModuleSummary(u9, 'DRAWING_BOM'), 'U9 已有 BOM，本次无需补录')
})

test('start opens the first actual unfinished module assigned to the current person', () => {
  const data = product({ PROFILE: 'READY', DRAWING_BOM: 'PENDING', AUXILIARY: 'PENDING', SALARY: 'PENDING' })
  assert.equal(nextTechnicalModule(data, { editableModules: ['PROFILE', 'DRAWING_BOM', 'AUXILIARY'] }), 'DRAWING_BOM')
  assert.equal(nextTechnicalModule(data, { editableModules: ['SALARY'] }), 'SALARY')
})

test('next skips completed and other-person modules while following the business order', () => {
  const data = product({ PROFILE: 'READY', DRAWING_BOM: 'READY', PACKAGE: 'PENDING', AUXILIARY: 'EDITING', SALARY: 'PENDING' })
  const workflow = { editableModules: ['PROFILE', 'DRAWING_BOM', 'AUXILIARY', 'SALARY'] }
  assert.equal(nextTechnicalModule(data, workflow, 'DRAWING_BOM'), 'AUXILIARY')
  assert.equal(nextTechnicalModule(data, workflow, 'AUXILIARY'), 'SALARY')
  data.modules.find(module => module.moduleType === 'AUXILIARY').moduleStatus = 'READY'
  assert.equal(nextTechnicalModule(data, workflow, 'SALARY'), null)
})

test('admin continuous entry stays in the explicitly chosen person scope', () => {
  const data = product({ PROFILE: 'PENDING', PACKAGE: 'PENDING', SALARY: 'PENDING', PRICE: 'PENDING' })
  const workflow = { editableModules: ['PROFILE', 'PACKAGE', 'SALARY', 'PRICE'] }
  assert.equal(nextTechnicalModule(data, workflow, null, ['SALARY', 'PRICE']), 'SALARY')
  assert.equal(nextTechnicalModule(data, workflow, 'SALARY', ['SALARY', 'PRICE']), 'PRICE')
})

test('returned modules reopen in order; other approved submissions are not re-entered', () => {
  const data = product({ PROFILE: 'RETURNED', PACKAGE: 'RETURNED', SALARY: 'APPROVED' })
  const workflow = { editableModules: ['PROFILE', 'PACKAGE'] }
  assert.equal(nextTechnicalModule(data, workflow), 'PROFILE')
  assert.equal(nextTechnicalModule(data, workflow, 'PROFILE'), 'PACKAGE')
  assert.deepEqual(modulePresentation(data, 'PROFILE'), { label: '已退回', type: 'danger' })
  assert.deepEqual(modulePresentation(data, 'SALARY'), { label: '已提交', type: 'success' })
})

test('resolved, frozen and unavailable modules never become the next editable task', () => {
  const data = product({ PROFILE: 'FROZEN', SALARY: 'SUBMITTED', PACKAGE: 'PENDING' })
  data.modules[2].required = false
  assert.equal(nextTechnicalModule(data, { editableModules: ['PROFILE', 'SALARY', 'PACKAGE'] }), null)
  assert.equal(nextTechnicalModule({ modules: [] }, { editableModules: ['PROFILE'] }), null)
  assert.equal(nextTechnicalModule(data, null), null)
})

test('source uncertainty remains visible and an incomplete draft is never shown complete', () => {
  for (const [availability, label] of [['UNCONFIRMED', '待检查'], ['ERROR', '检查失败']]) {
    assert.equal(modulePresentation({ modules: [{ moduleType: 'PACKAGE', sourceAvailability: availability, moduleStatus: 'NOT_REQUIRED' }] }, 'PACKAGE').label, label)
  }
  assert.equal(modulePresentation(product({ PROFILE: 'EDITING' }), 'PROFILE').label, '草稿')
  assert.equal(modulePresentation(product({ PROFILE: 'READY' }), 'PROFILE').label, '已填完整')
})

test('profile requires property but fees and the legacy switch are optional', () => {
  const input = { productProperty: '非标品', hasAdditionalFees: false, expectedVersion: 0 }
  assert.equal(validateTechnicalDataProfile(input), '')
  assert.notEqual(validateTechnicalDataProfile({ ...input, productProperty: '自制件' }), '')
  assert.equal(validateTechnicalDataProfile({ ...input, hasAdditionalFees: null }), '')
})

test('each optional fee accepts empty, nonnegative amount or explicit no-fee slash', () => {
  const input = { productProperty: '非标品', hasAdditionalFees: true, unitMouldFee: '0.30', unitToolingFee: '/', unitCertificationFee: '/', expectedVersion: 0 }
  assert.equal(validateTechnicalDataProfile(input), '')
  for (const value of ['-1', 'NaN', '1e4', '0.0000001', '1000000000000']) {
    assert.notEqual(validateTechnicalDataProfile({ ...input, unitMouldFee: value }), '', value)
  }
  assert.equal(validateTechnicalDataProfile({ ...input, hasAdditionalFees: false, unitCertificationFee: '' }), '')
})

// Presentation must not turn an inapplicable module or a failed lookup into found data.
test('module presentation distinguishes available sources from unneeded and failed sources', () => {
  const row = { moduleType: 'SALARY', required: false, moduleStatus: 'NOT_REQUIRED', sourceAvailability: 'NOT_APPLICABLE' }
  assert.equal(modulePresentation({ modules: [row] }, 'SALARY').label, '无需补录')
  assert.equal(modulePresentation({ modules: [{ ...row, sourceAvailability: 'AVAILABLE' }] }, 'SALARY').label, '已有资料')
  assert.equal(modulePresentation({ modules: [{ ...row, sourceAvailability: 'ERROR' }] }, 'SALARY').label, '检查失败')
})
test('entry progress counts only required modules belonging to this participant', () => {
  const data = product({ PROFILE: 'READY', PACKAGE: 'EDITING', SALARY: 'APPROVED', PRICE: 'PENDING' })
  assert.deepEqual(technicalEntryProgress(data, ['PROFILE', 'PACKAGE']), { total: 2, complete: 1, remaining: 1 })
  data.modules[1].required = false
  assert.deepEqual(technicalEntryProgress(data, ['PROFILE', 'PACKAGE']), { total: 1, complete: 1, remaining: 0 })
  assert.deepEqual(technicalEntryProgress(null, []), { total: 0, complete: 0, remaining: 0 })
})
test('module summary uses actual item counts and preserves source uncertainty', () => {
  const row = { moduleType: 'MANUFACTURING', required: true, itemCount: 3, sourceAvailability: 'MISSING' }
  assert.match(technicalModuleSummary({ modules: [row] }, 'MANUFACTURING'), /3 项/)
  assert.equal(technicalModuleSummary({ modules: [{ ...row, sourceAvailability: 'UNCONFIRMED', requirementReason: '待财务确认物料' }] }, 'MANUFACTURING'), '待财务确认物料')
})


test('unassigned public modules distinguish available, unchecked and genuinely missing data', () => {
  const row = module => ({ modules: [module] })
  assert.equal(unassignedModulePresentation(row({ moduleType: 'NET_LOSS', required: false, moduleStatus: 'NOT_REQUIRED', sourceAvailability: 'AVAILABLE' }), 'NET_LOSS').label, '已有资料')
  assert.equal(unassignedModulePresentation(row({ moduleType: 'PRICE', required: false, moduleStatus: 'PENDING', sourceAvailability: 'UNCONFIRMED', requirementReasonCode: 'PRICE_BOM_NOT_READY' }), 'PRICE').label, '待检查')
  assert.equal(unassignedModulePresentation(row({ moduleType: 'PRICE', required: true, moduleStatus: 'PENDING', sourceAvailability: 'MISSING' }), 'PRICE').label, '待分派补录')
  assert.equal(unassignedModulePresentation(row({ moduleType: 'PRICE', required: true, moduleStatus: 'PENDING', sourceAvailability: 'MISSING', assigneeUserId: 123 }), 'PRICE').label, '其他人员负责')
  assert.equal(unassignedModulePresentation(row({ moduleType: 'PRICE', required: false, sourceAvailability: 'ERROR' }), 'PRICE').label, '检查失败')
})

test('completed manufacturing checks legacy price scope once and preserves submitted scope', () => {
  const product = { modules: [{ moduleType: 'MANUFACTURING', moduleStatus: 'READY' },
    { moduleType: 'PRICE', moduleStatus: 'PENDING', requirementReasonCode: 'PRICE_BOM_NOT_READY' }] }
  assert.equal(needsBomPriceCheck(product, ['MANUFACTURING']), true)
  assert.equal(needsBomPriceCheck(product, []), false)
  product.modules[1].requirementReasonCode = 'TECHNICAL_BOM_PRICE_FAILED'
  assert.equal(needsBomPriceCheck(product, ['MANUFACTURING']), true)
  product.modules[1].moduleStatus = 'SUBMITTED'
  assert.equal(needsBomPriceCheck(product, ['MANUFACTURING']), false)
  product.modules[1].moduleStatus = 'READY'
  product.modules[1].requirementReasonCode = 'TECHNICAL_BOM_PRICE_SHARED'
  assert.equal(needsBomPriceCheck(product, ['MANUFACTURING']), false)
  assert.equal(modulePresentation(product, 'PRICE').label, '已有资料')
})

test('a single technician keeps their submitted product when packaging was previously hidden', () => {
  const row = { taskId: 42, taskStatus: 'PENDING', product: { modules: [
    { moduleType: 'PROFILE', required: true, moduleStatus: 'SUBMITTED', currentVersionId: 12, assigneeUserId: 101 },
    { moduleType: 'PACKAGE', required: true, moduleStatus: 'PENDING', sourceAvailability: 'MISSING' },
  ] } }
  assert.equal(canDispatchWorkbenchRow(row), false)
  assert.equal(canDispatchWorkbenchRow({ ...row, taskStatus: 'SUBMITTED' }), false)
})

test('原待办已保存包装时重新检查失败的子件取价，已提交或无权限时不检查', () => {
  const product = { modules: [{ moduleType: 'PACKAGE', moduleStatus: 'READY' },
    { moduleType: 'PRICE', moduleStatus: 'PENDING', requirementReasonCode: 'TECHNICAL_BOM_PRICE_FAILED' }] }
  assert.equal(needsBomPriceCheck(product, ['PACKAGE']), true)
  assert.equal(needsBomPriceCheck(product, []), false)
  product.modules[1].moduleStatus = 'SUBMITTED'
  assert.equal(needsBomPriceCheck(product, ['PACKAGE']), false)
})

test('填写包装费总额后，已保存或已提交的摘要不再提示子件用量', () => {
  const packaging = { entryMode: 'DIRECT_AMOUNT', directAmount: 0 }
  const product = { modules: [{ moduleType: 'PACKAGE', moduleStatus: 'READY', required: true }], supplementContent: { packaging } }
  assert.equal(technicalModuleSummary(product, 'PACKAGE'), '包装费 · 直接填写单件总额')
  product.modules[0].moduleStatus = 'SUBMITTED'
  packaging.directAmount = 2.4
  assert.equal(technicalModuleSummary(product, 'PACKAGE'), '包装费 · 直接填写单件总额')
  product.supplementContent.packaging = { entryMode: 'MANUAL' }
  product.modules[0].itemCount = 2
  assert.equal(technicalModuleSummary(product, 'PACKAGE'), '包装子件 2 项 · 按用量和单价汇总')
})

test('继续补录优先纠正可编辑的旧图号，不向价格页发送无效用料，改正后恢复正常检查', () => {
  const row = { parentMaterialNo: '203860045', rawMaterialNo: 'PEVS-1101',
    evidence: { parentDrawingNo: 'PEVS-1101', materialBasis: 'SPEC' } }
  const part = { moduleType: 'MANUFACTURING', required: true, moduleStatus: 'READY', currentVersionId: 13, requirementReasonCode: 'DRAWING_SUPPLY_NEEDED' }
  const product = { modules: [part,
    { moduleType: 'PRICE', required: true, moduleStatus: 'PENDING', requirementReasonCode: 'TECHNICAL_BOM_PRICE_FAILED' }],
    supplementContent: { manufacturing: { items: [row] } } }
  const workflow = { editableModules: ['MANUFACTURING', 'PRICE'] }
  for (const [code, basis] of [['PEVS-1101', 'SPEC'], [' pevs-1101 ', 'CODE'], ['203860045', 'CODE'], ['00Cr13Si2S', 'SPEC']]) {
    row.rawMaterialNo = code
    row.evidence.materialBasis = basis
    assert.equal(nextTechnicalModule(product, workflow), 'MANUFACTURING')
    assert.equal(needsBomPriceCheck(product, workflow.editableModules), false)
    assert.equal(nextTechnicalModule(product, { editableModules: ['PRICE'] }), 'PRICE')
    assert.equal(nextTechnicalModule(product, workflow, null, ['PRICE']), 'PRICE')
  }
  part.moduleStatus = 'SUBMITTED'
  assert.equal(nextTechnicalModule(product, workflow), 'PRICE')
  part.moduleStatus = 'READY'
  product.supplementContent.technicalBom = { mode: 'REFERENCE' }
  assert.equal(nextTechnicalModule(product, workflow), 'PRICE')
  assert.equal(needsBomPriceCheck(product, workflow.editableModules), true)
  delete product.supplementContent.technicalBom
  part.requirementReasonCode = 'TECH_BOM_COVERED'
  assert.equal(nextTechnicalModule(product, workflow), 'PRICE')
  part.requirementReasonCode = 'DRAWING_SUPPLY_NEEDED'
  row.rawMaterialNo = '301220161'
  row.evidence.materialBasis = 'CODE'
  assert.equal(nextTechnicalModule(product, workflow), 'PRICE')
  assert.equal(needsBomPriceCheck(product, workflow.editableModules), true)
})

test('本人退回价依赖焊料等已改资料时，恢复检查且不代查他人、已送审或未齐的资料', () => {
  const price = { moduleType: 'PRICE', moduleStatus: 'RETURNED', required: true, currentVersionId: 13,
    requirementReasonCode: 'TECHNICAL_BOM_PRICE_CHECKED' }
  const solder = { moduleType: 'SOLDER', moduleStatus: 'READY', required: true, currentVersionId: 13 }
  const raw = { moduleType: 'MANUFACTURING', moduleStatus: 'RETURNED', required: true, currentVersionId: 13 }
  const product = { modules: [price, solder, raw] }
  const owned = ['PRICE', 'MANUFACTURING', 'SOLDER']
  assert.equal(needsBomPriceCheck(product, owned), true)
  assert.equal(needsBomPriceCheck(product, ['SOLDER']), false)
  assert.equal(needsBomPriceCheck(product, []), false)
  raw.moduleStatus = 'EDITING'
  assert.equal(needsBomPriceCheck(product, owned), false)
  raw.moduleStatus = 'RETURNED'
  solder.moduleStatus = 'RETURNED'
  assert.equal(needsBomPriceCheck(product, owned), false)
  raw.moduleStatus = 'READY'
  assert.equal(needsBomPriceCheck(product, owned), true)
  price.moduleStatus = 'SUBMITTED'
  assert.equal(needsBomPriceCheck(product, owned), false)
  price.moduleStatus = 'READY'
  assert.equal(needsBomPriceCheck(product, owned), false)
})

test('024 的价格未分派且上次检查失败，只改其他资料也会用原先保存的用料重新检查', () => {
  const raw = { moduleType: 'MANUFACTURING', moduleStatus: 'RETURNED', required: true, currentVersionId: 235 }
  const price = { moduleType: 'PRICE', moduleStatus: 'PENDING', required: false, requirementReasonCode: 'TECHNICAL_BOM_PRICE_FAILED' }
  const product = { modules: [raw, price, { ...raw, moduleType: 'PACKAGE' }, { ...raw, moduleType: 'SOLDER' }] }
  const scope = ['PROFILE', 'MANUFACTURING', 'PACKAGE', 'SOLDER']
  assert.equal(needsBomPriceCheck(product, scope), true)
  assert.equal(needsBomPriceCheck(product, ['PROFILE']), false)
  raw.moduleStatus = 'EDITING'
  assert.equal(needsBomPriceCheck(product, scope), false)
  raw.moduleStatus = 'RETURNED'
  raw.currentVersionId = null
  assert.equal(needsBomPriceCheck(product, scope), false)
  raw.currentVersionId = 235
  price.moduleStatus = 'NOT_REQUIRED'
  price.requirementReasonCode = 'TECHNICAL_BOM_PRICE_CHECKED'
  assert.equal(needsBomPriceCheck(product, scope), false)
  price.moduleStatus = 'PENDING'
  price.requirementReasonCode = 'TECHNICAL_BOM_PRICE_WAITING'
  product.supplementContent = { technicalBom: { mode: 'UPLOAD' } }
  product.modules.push({ ...raw, moduleType: 'DRAWING_BOM' }, { ...raw, moduleType: 'AUXILIARY' })
  assert.equal(needsBomPriceCheck(product, ['AUXILIARY']), true)
  product.modules.at(-1).moduleStatus = 'EDITING'
  assert.equal(needsBomPriceCheck(product, ['AUXILIARY']), false)
})

test('旧价格只读快照不妨碍本轮已保存的辅料重查，本轮送审中仍然只读', () => {
  const aux = { moduleType: 'AUXILIARY', required: true, moduleStatus: 'READY', currentVersionId: 399 }
  const price = { moduleType: 'PRICE', required: false, moduleStatus: 'SUBMITTED', currentVersionId: 416,
    requirementReasonCode: 'TECHNICAL_BOM_PRICE_FAILED' }
  const product = { modules: [aux, price], supplementContent: { technicalBom: { mode: 'REFERENCE' } } }
  assert.equal(needsBomPriceCheck(product, ['AUXILIARY']), true)
  assert.equal(needsBomPriceCheck(product, ['PROFILE']), false)
  price.moduleStatus = 'RETURNED'
  assert.equal(needsBomPriceCheck(product, ['AUXILIARY']), true)
  aux.moduleStatus = 'EDITING'
  assert.equal(needsBomPriceCheck(product, ['AUXILIARY']), false)
  aux.moduleStatus = 'READY'
  price.moduleStatus = 'SUBMITTED'
  price.required = true
  assert.equal(needsBomPriceCheck(product, ['AUXILIARY']), false)
})
