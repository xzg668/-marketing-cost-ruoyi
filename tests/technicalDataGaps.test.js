import test from 'node:test'
import assert from 'node:assert/strict'
import { withQuoteItemWorkflow, hasQuoteItemCostingGap } from '../src/utils/quoteItemWorkflow.js'
import { technicalFormulaReason, priceGapLabel, technicalPriceCorrectionHint, currentPriceGaps, currentPriceGapCount, currentSupplementWorkspace, productSupplement } from '../src/utils/technicalDataGaps.js'
import { modulePresentation } from '../src/utils/technicalDataWorkbench.js'

test('同一物料跨组件只提示一次补录联动价格表，其他缺口和分页不能被覆盖', () => {
  const gap = { gapType: 'MISSING_PRICE', reasonCode: 'MATERIAL_LINKED_REQUIRED', priceType: 'LINKED',
    gapMaterialCode: 'M1', materialName: '铜带', displayMessage: '铜带（M1）未采用联动价。请财务补录联动价格表后重新核算。' }
  const rows = [{ ...gap, materialCode: 'A' }, { ...gap, materialCode: 'B' }]
  assert.equal(priceGapLabel(2, rows, new Map()), gap.displayMessage)
  assert.equal(priceGapLabel(3, rows, new Map()), '价格缺口 3 项')
  assert.equal(priceGapLabel(2, [gap, { reasonCode: 'MISSING' }], new Map()), '价格缺口 2 项')
  assert.equal(priceGapLabel(2, [gap, { ...gap, gapMaterialCode: 'M2', materialName: '导线' }], new Map()),
    '铜带（M1）、导线（M2）未采用联动价。请财务补录联动价格表后重新核算。')
  assert.equal(technicalFormulaReason(gap, new Map([['M1', '检查技术公式']])), '')
})

test('original admin sees only the new module and can locate it from the reason', () => {
  const pendingAction = '焊料待确认，请原管理员进入“技术补录”，点击“补录新增项”'
  const view = currentSupplementWorkspace({}, { status: 'PENDING', pendingModules: ['SOLDER'], pendingAction })
  assert.equal(view.lastErrorMessage, pendingAction)
  assert.equal(view.gapCount, 1)
  assert.equal(view.workspaceStatus, 'WAIT_TECH_DATA')
})

const modules = ['PROFILE', 'PACKAGE', 'AUXILIARY', 'SOLDER', 'SALARY', 'NET_LOSS', 'PRICE']
const saved = { workspaceStatus: 'WAIT_TECH_DATA', periodMonth: '2026-10', gapCount: 7, lastErrorMessage: '旧补录缺口' }
const submitted = { oaFormItemId: 1, accountingMonth: '2026-10', status: 'SUBMITTED', requiredModules: modules,
  pendingModules: [], remainingPriceGapCount: 0, resolvedPriceGapKeys: ['A|MISSING_PRICE|MISSING'] }
const detail = { items: [{ id: 1, costingWorkspace: saved }, { id: 2, costingWorkspace: saved }] }

test('提交即消除七项补录缺口，整产品退回后恢复，再提交后消除；不影响其他产品或历史', () => {
  const original = structuredClone(detail)
  for (const status of [submitted, { ...submitted, status: 'RETURNED', pendingModules: modules, resolvedPriceGapKeys: [] }, submitted]) {
    const rows = withQuoteItemWorkflow(detail, {}, { supplements: [status] }).items
    const returned = status.status === 'RETURNED'
    assert.equal(hasQuoteItemCostingGap(rows[0]), returned)
    assert.equal(rows[0].costingWorkspace.gapCount, returned ? 7 : 0)
    assert.equal(rows[0].workflow.nextAction, returned ? 'VIEW_COSTING_GAP' : 'START_COSTING')
    assert.equal(hasQuoteItemCostingGap(rows[1]), true)
    assert.equal(rows[1].costingWorkspace.lastErrorMessage, '旧补录缺口')
  }
  assert.deepEqual(detail, original)
})

test('已提交只消除对应缺价，未解决的财务价格、冲突和供应商问题继续显示', () => {
  const gaps = [
    { gapMaterialCode: 'A', gapType: 'MISSING_PRICE', reasonCode: 'MISSING' },
    { gapMaterialCode: 'B', gapType: 'MISSING_PRICE', reasonCode: 'MISSING' },
    { gapMaterialCode: 'A', gapType: 'MISSING_PRICE', reasonCode: 'INVALID_INPUT' },
    { gapMaterialCode: 'A', gapType: 'SUPPLIER_RATIO', reasonCode: '' },
  ]
  assert.deepEqual(currentPriceGaps(gaps, submitted), gaps.slice(1))
  assert.equal(currentPriceGapCount(6, gaps, submitted), 5)
  assert.equal(currentPriceGapCount(6, [], submitted), 6)
  assert.equal(currentPriceGapCount(undefined, gaps, submitted), 3)
  assert.deepEqual(currentPriceGaps(gaps, { ...submitted, resolvedPriceGapKeys: [] }), gaps)
  const view = currentSupplementWorkspace({ ...saved, workspaceStatus: 'WAIT_PRICE' }, { ...submitted, remainingPriceGapCount: 3 })
  assert.equal(view.workspaceStatus, 'WAIT_PRICE')
  assert.equal(view.gapCount, 3)
  assert.match(view.lastErrorMessage, /仍有 3 项/)
})

test('月份隔离，运行中任务不覆盖；补录已提交不等于已有成功成本', () => {
  assert.equal(productSupplement({ supplements: [submitted] }, 1, '2026-11'), null)
  assert.equal(currentSupplementWorkspace({ workspaceStatus: 'RUNNING' }, submitted).workspaceStatus, 'RUNNING')
  const row = withQuoteItemWorkflow({ items: [detail.items[0]] }, {}, { supplements: [submitted] }).items[0]
  assert.equal(row.workflow.currentStatusLabel, '补录已提交')
  assert.equal(row.workflow.priceStatusLabel, '待核算')
})

test('整产品退回时七个模块都待重新提交，保存草稿不清除退回缺口；无需补录项不受影响', () => {
  const product = { productStatus: 'EDITING', modules: [...modules.map(moduleType => ({ moduleType, required: true, moduleStatus: 'READY' })),
    { moduleType: 'DRAWING_BOM', required: false, moduleStatus: 'NOT_REQUIRED', sourceAvailability: 'AVAILABLE' }] }
  for (const type of modules) assert.match(modulePresentation(product, type, 'PARTIALLY_RETURNED').label, /已退回/)
  assert.equal(modulePresentation(product, 'DRAWING_BOM', 'PARTIALLY_RETURNED').label, '已有资料')
})

test('a complete submission awaiting leader approval stays blocked even when it has no empty modules', () => {
  const workspace = currentSupplementWorkspace({ workspaceStatus: 'WAIT_TECH_DATA' }, { status: 'WAIT_APPROVAL', pendingModules: [] })
  assert.equal(workspace.workspaceStatus, 'WAIT_TECH_DATA')
  assert.match(workspace.lastErrorMessage, /待领导审批/)
})

test('只有原任务新增的空模块经后端复查后才撤下过期提示，不改旧检查、退回或价格问题', () => {
  const pending = { status: 'PENDING', pendingModules: ['PROFILE'] }
  const view = currentSupplementWorkspace(saved, pending, true)
  assert.equal(view.canRecheckSupplement, true)
  assert.equal(view.gapCount, 0)
  assert.equal(view.lastErrorMessage, '新增缺项已有资料，点击核算时复查')
  assert.equal(saved.gapCount, 7)
  assert.equal(currentSupplementWorkspace(saved, pending).gapCount, 1)
  for (const status of ['WAIT_APPROVAL', 'RETURNED']) {
    assert.equal(currentSupplementWorkspace(saved, { ...pending, status }, true).gapCount, 1)
  }
  const blocked = currentSupplementWorkspace({ workspaceStatus: 'WAIT_PRICE', gapCount: 3 }, pending, true)
  assert.equal(blocked.workspaceStatus, 'WAIT_PRICE')
  assert.equal(blocked.gapCount, 3)
})

test('同一公式原因只说一次，列出要处理的物料，不把同料的多个 BOM 位置说成多种缺价', () => {
  const message = '参考公式计价单位与本次采购单位不一致，请核实换算依据'
  const items = ['FZ2', 'FZ1', 'FZ2'].map(code => ({ materialNo: 'DRAW-P:EBV05H-001-' + code, message }))
  const hint = technicalPriceCorrectionHint(items)
  assert.match(hint, /EBV05H-001-FZ2、EBV05H-001-FZ1/)
  assert.equal(hint.split('FZ2').length, 2)
  assert.match(hint, /采购单位不一致.*财务.*价格源维护/)
  assert.equal(technicalPriceCorrectionHint([]), '')
  assert.equal(technicalPriceCorrectionHint(undefined), '')
})

test('不同原因分别对应物料，未收到单位异常时不推断换算问题', () => {
  const hint = technicalPriceCorrectionHint([{ materialNo: 'A', message: '缺少影响因素' }, { materialNo: 'B', message: '公式无效' }])
  assert.match(hint, /A.*缺少影响因素.*B.*公式无效/)
  assert.doesNotMatch(hint, /单位|换算/)
})
test('两种物料三处缺价分开计数，只把普通缺价明细带到本单对应的公式', () => {
  const reasons = new Map([['FZ1', '单位不一致'], ['FZ2', '缺少影响因素']])
  const rows = ['FZ2', 'FZ1', 'FZ2'].map(gapMaterialCode => ({ gapType: 'MISSING_PRICE', reasonCode: 'MISSING', gapMaterialCode }))
  assert.match(priceGapLabel(2, [], reasons), /2 种物料/)
  assert.match(priceGapLabel(3, rows, reasons), /2 种物料，3 条明细/)
  assert.equal(technicalFormulaReason(rows[0], reasons), '缺少影响因素')
  assert.equal(priceGapLabel(4, rows, reasons), '价格缺口 4 项')
  for (const other of [{ isGapContext: true }, { gapType: 'MISSING_SCRAP_MAPPING' }, { priceType: 'FIXED' },
    { reasonCode: 'SUPPLIER_RATIO_REVIEW_REQUIRED' }, { displayReasonCode: 'SUPPLIER_RATIO_REVIEW_REQUIRED' },
    { gapMaterialCode: 'FZ3' }, { gapType: 'PRICE_SOURCE_ERROR' }]) {
    const row = { ...rows[0], ...other }
    assert.equal(technicalFormulaReason(row, reasons), '')
    assert.equal(priceGapLabel(1, [row], reasons), '价格缺口 1 项')
  }
})
