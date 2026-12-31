import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { parse, babelParse } from '@vue/compiler-sfc'
import { computed, ref } from 'vue'
import { currentCostingBlockLabel, oemRateGapMessage } from '../src/utils/quoteRequestWorkbench.js'
import { effectiveBomCanPrepare, technicalBomWait } from '../src/utils/quoteEffectiveBom.js'
import * as drawingRules from '../src/utils/drawingPreparation.js'

const page = parse(readFileSync(new URL('../src/pages/QuoteProductCostingWorkbenchPage.vue', import.meta.url), 'utf8')).descriptor
const source = page.scriptSetup.content
const declarations = babelParse(source, { sourceType: 'module' }).program.body
const initializers = declarations.flatMap(node => node.declarations || [])
function pageComputed(name, deps, fallback) {
  const node = initializers.find(node => node.id.name === name)?.init
  return node ? new Function('computed', ...Object.keys(deps), `return ${source.slice(node.start, node.end)}`)(computed, ...Object.values(deps)) : ref(fallback)
}
function harness() {
  const deps = {
    pendingMaterialChoice: ref(null), item: ref({}), pricePrepareGaps: ref([]), technicalBomWait, presentedEffectiveBom: ref({ nodes: [], blockIssues: [] }),
    drawingWorkspace: ref(null), drawingLoading: ref(false), oaNo: ref('TEST-006'), itemId: ref('12'),
    effectiveBom: ref({ nodes: [] }), effectiveBomCanPrepare, effectiveBomPreviewActive: ref(false), bomRows: ref([]),
    drawingCodeIssueResolved: drawingRules.drawingCodeIssueResolved,
    supplement: ref(null), technicalPricePreview: ref(false), costRunRepriceLocked: ref(false),
    acceptedDrawingReady: ref(false), acceptedDrawing: ref(false),
    historyViewMode: ref(false), priceSourceReady: ref(true), pricingBomReadyForNextStep: ref(true),
    autoPriceSourceCheckedKey: ref('OA|12|2026-11'), priceSourceAutoCheckKey: () => 'OA|12|2026-11',
    priceSourceCheckError: ref(''), pricePrepareLoading: ref(false), autoPriceSourceChecking: ref(false),
    pricePrepareActionLoading: ref(false), inputTabsNeedRefresh: ref(false), refreshingTabs: ref(false), loading: ref(false),
    workbenchLoadError: ref(''), materialError: ref(''), materialState: ref({ canCost: true }), costRunError: ref(''),
    costingWorkspace: ref({ workspaceStatus: 'WAIT_PRICE', lastErrorMessage: '原料价格待核对：301110039' }),
    workbench: ref({ workflowStatus: { overallStatus: 'BLOCKED' } }), submittedGapResolved: ref(false),
    currentCostingBlockLabel, costRunActionLoading: ref(false), hasRunningCostVersion: ref(false),
    currentSuccessVersion: ref({ id: 44, displayVersionNo: 'V1' }), displayedCostVersion: ref({ id: 44 }),
    displayedPeriodMonth: ref('2026-11'), hasStaleCostVersion: ref(false), header: ref({}),
    showDrawingBomPreview: ref(false), hasPriceGaps: ref(false), currentPriceSourceGapCount: () => 0,
    historyResultLabel: ref('原报价结果'), localWorkflowGuideText: ref(''),
    materialChecks: ref([]), workflowGuideText: ref('发起核算未完成'),
    hierarchyRejected: ref(false), drawingPreparation: ref({ applies: false, pendingImport: false, issues: [] }),
  }
  deps.oemRateGap = pageComputed('oemRateGap', { ...deps, oemRateGapMessage }, '')
  deps.currentDrawingWorkspace = pageComputed('currentDrawingWorkspace', deps)
  deps.composedDrawingAwaitingRows = pageComputed('composedDrawingAwaitingRows', deps)
  deps.previousDrawingIssueResolved = pageComputed('previousDrawingIssueResolved', deps, false)
  deps.pendingTechnicalBom = pageComputed('pendingTechnicalBom', deps)
  deps.checkingBomSources = pageComputed('checkingBomSources', deps, false)
  deps.checkedCurrentPrices = pageComputed('checkedCurrentPrices', deps, false)
  deps.approvedBomReady = pageComputed('approvedBomReady', deps, false)
  deps.previousPriceIssueResolved = pageComputed('previousPriceIssueResolved', deps, false)
  deps.previousIssueResolved = pageComputed('previousIssueResolved', deps, false)
  deps.compressorPending = pageComputed('compressorPending', deps)
  deps.compressorGap = pageComputed('compressorGap', deps)
  deps.classificationPanel = ref(null)
  deps.auxiliaryClassificationNotice = pageComputed('auxiliaryClassificationNotice', deps, null)
  deps.currentCostingBlockText = pageComputed('currentCostingBlockText', deps)
  deps.costRunWorkbenchStatusText = pageComputed('costRunWorkbenchStatusText', deps)
  deps.costingPreviousIssueDetail = pageComputed('costingPreviousIssueDetail', deps, '')
  deps.costingIssueDetail = pageComputed('costingIssueDetail', deps)
  deps.costingStatusSummary = pageComputed('costingStatusSummary', deps)
  deps.costingNextAction = pageComputed('costingNextAction', deps, '')
  return deps
}

test('旧版缺图号失败后仅在本单本月当前图库已组树时把上次提示移入核算记录', () => {
  const h = harness()
  const message = '图号 PRODUCT-MX 第 17 行图号未填写'
  h.costingWorkspace.value = { workspaceStatus: 'WAIT_BOM', lastErrorCode: 'BOM_MISSING', lastErrorMessage: message }
  h.drawingWorkspace.value = { oaNo: 'TEST-006', itemId: 12, accountingMonth: '2026-11', sourceVersionId: 9,
    current: { drawingNo: 'PRODUCT-MX', taskState: 'RECEIVED', currentResultId: 8, consumedResultId: 8, consumptionState: 'COMPLETE' } }
  h.effectiveBom.value = { state: 'DRAFT', nodes: [{ sourceBomType: 'E_DRAWING', sourceBomBatchId: 'ED_DRAFT:9:abc' }], blockIssues: [] }
  assert.equal(h.costingStatusSummary.value, '图库 BOM 已组好，待重新核算')
  assert.doesNotMatch(h.costingIssueDetail.value, /图号未填写/)
  assert.equal(h.costingPreviousIssueDetail.value, message)
  assert.equal(h.costingWorkspace.value.lastErrorMessage, message)
  for (const [ref, field, value] of [
    [h.drawingWorkspace.value, 'itemId', 11], [h.drawingWorkspace.value, 'accountingMonth', '2026-10'],
    [h.drawingWorkspace.value, 'sourceVersionId', 10], [h.drawingWorkspace.value.current, 'drawingNo', 'OTHER'],
    [h.drawingWorkspace.value.current, 'consumedResultId', 7], [h.drawingWorkspace.value.current, 'consumptionState', 'FAILED'],
    [h.effectiveBom.value, 'blockIssues', [{ message: '缺少父项' }]], [h.effectiveBomPreviewActive, 'value', true],
    [h.costingWorkspace.value, 'lastErrorMessage', '图号 PRODUCT-MX 的层级序号重复：5'], [h.historyViewMode, 'value', true],
  ]) {
    const original = ref[field]
    ref[field] = value
    assert.doesNotMatch(h.costingStatusSummary.value, /图库 BOM 已组好/, field)
    assert.equal(h.costingPreviousIssueDetail.value, '', field)
    ref[field] = original
  }
})

test('物料价格已齐全仍须补齐 OEM 费用率，保留具体原因和历史结果', () => {
  const h = harness()
  const message = '产品 Y08A 缺少OEM费率，三项费用率表未匹配到本单'
  h.costingWorkspace.value = { workspaceStatus: 'WAIT_PRICE', lastErrorCode: 'OEM_RATE_MISSING', lastErrorMessage: message }
  assert.equal(h.previousPriceIssueResolved.value, false)
  assert.equal(h.costingStatusSummary.value, '缺少 OEM 费率，待重新核算')
  assert.equal(h.costingIssueDetail.value, message)
  h.costingWorkspace.value.lastErrorMessage = '请在OEM产品配置表或三项费用率表补齐'
  assert.equal(h.costingIssueDetail.value, '请在三项费用率表补齐本单对应的 OEM 费用率后重新核算')
  h.historyViewMode.value = true
  assert.equal(h.currentCostingBlockText.value, '')
})

test('the workbench header shows one action for a drawing with both material and technical gaps', () => {
  const h = harness()
  h.costingWorkspace.value.workspaceStatus = 'WAIT_BOM'
  h.localWorkflowGuideText.value = '图纸明细已接收，仍有 1 个物料需要选择 U9 料号\n请补录本次包装\n请补录辅助人员工资'
  h.drawingPreparation.value = {
    applies: true, type: 'warning', title: 'BOM资料待处理（2项）',
    message: '请按下列具体缺项处理',
    issues: [{ kind: 'DRAWING_SUPPLY', message: '请确认末级图号的供货方式' },
      { kind: 'MATERIAL_MATCH', message: '仍有 1 个物料需要选择 U9 料号' }],
  }
  assert.equal(h.costingStatusSummary.value, 'BOM待处理')
  assert.equal(h.costingNextAction.value, '先确认下方 BOM 中的待选料号。')
  assert.match(h.costingIssueDetail.value, /请确认末级图号的供货方式/)
  h.drawingPreparation.value = { ...h.drawingPreparation.value, type: 'error', title: '资料读取或处理异常' }
  assert.equal(h.costingStatusSummary.value, '资料读取或处理异常')
  assert.equal(h.costingNextAction.value, '')

  const template = page.template.content
  const header = template.slice(0, template.indexOf('    <el-dialog'))
  assert.match(header, /\{\{ costingNextAction \}\}/)
  assert.doesNotMatch(header, /\{\{ (?:localWorkflowGuideText|costingIssueDetail|openingGapMessage) \}\}/)
  assert.match(template.slice(header.length), /<summary>本次核算缺项<\/summary>[\s\S]*?\{\{ localWorkflowGuideText \}\}/)
})

test('the actual page distinguishes current zero-gap prices from its saved WAIT_PRICE error and historical successful cost', () => {
  const h = harness()
  assert.equal(h.costingStatusSummary.value, '当前价格源已齐全，可重新核算')
  assert.match(h.costingIssueDetail.value, /当前价格源已齐全/)
  assert.match(h.costingIssueDetail.value, /历史成功结果/)
  assert.doesNotMatch(h.costingIssueDetail.value, /301110039/)
  assert.equal(h.costingPreviousIssueDetail.value, '原料价格待核对：301110039')
  assert.equal(h.costingWorkspace.value.workspaceStatus, 'WAIT_PRICE', 'display never rewrites the saved outcome')
  assert.equal(h.currentSuccessVersion.value.id, 44)
})

test('no previous successful cost is described as ready to calculate, not already calculated', () => {
  const h = harness()
  h.currentSuccessVersion.value = null
  assert.equal(h.costingStatusSummary.value, '当前价格源已齐全，可继续核算')
  assert.doesNotMatch(h.costingIssueDetail.value, /已有历史成功结果/)
})

test('uncertain, failed, stale or out-of-scope source checks never clear the displayed price blockage', () => {
  for (const [name, value] of [
    ['priceSourceReady', false], ['pricingBomReadyForNextStep', false], ['autoPriceSourceCheckedKey', ''], ['autoPriceSourceCheckedKey', 'OTHER|12|2026-11'],
    ['priceSourceCheckError', '检查失败'], ['pricePrepareLoading', true], ['autoPriceSourceChecking', true],
    ['pricePrepareActionLoading', true], ['inputTabsNeedRefresh', true], ['refreshingTabs', true], ['loading', true],
    ['materialError', '资料读取失败'], ['workbenchLoadError', '工作台读取失败'], ['costRunError', '核算失败'],
    ['costRunActionLoading', true], ['hasRunningCostVersion', true],
  ]) {
    const h = harness()
    h[name].value = value
    assert.equal(h.previousPriceIssueResolved.value, false, name)
    assert.doesNotMatch(h.costingStatusSummary.value, /价格源已齐全/, name)
  }
})

test('price readiness cannot conceal BOM, technical, system, running or read-only states', () => {
  for (const status of ['WAIT_BOM', 'WAIT_TECH_DATA', 'SYSTEM_FAILED', 'RUNNING', 'QUEUED', 'SUCCESS', 'STALE']) {
    const h = harness()
    h.costingWorkspace.value.workspaceStatus = status
    assert.equal(h.previousPriceIssueResolved.value, false, status)
  }
  const readonly = harness(); readonly.historyViewMode.value = true
  assert.equal(readonly.previousPriceIssueResolved.value, false)
  const blocked = harness(); blocked.materialState.value.canCost = false
  assert.equal(blocked.previousPriceIssueResolved.value, false)
})

test('a new real gap immediately restores the current blockage without changing the saved historical version', () => {
  const h = harness()
  assert.match(h.costingStatusSummary.value, /价格源已齐全/)
  h.priceSourceReady.value = false
  h.costingWorkspace.value.lastErrorMessage = '原料价格待核对：NEW-RAW'
  assert.equal(h.costingStatusSummary.value, '缺少价格，待重新核算')
  assert.equal(h.costingIssueDetail.value, '原料价格待核对：NEW-RAW')
  assert.equal(h.currentSuccessVersion.value.id, 44)
})

test('本轮已提交但没有审批通知时，旧成本不遮住待审批提示', () => {
  const h = harness()
  h.materialState.value = { canCost: false }
  h.supplement.value = { status: 'WAIT_APPROVAL' }
  assert.equal(h.costingStatusSummary.value, '待领导审批')
  h.supplement.value = { status: 'PENDING' }
  assert.equal(h.costingStatusSummary.value, '暂不能核算')
})

function missingBomWorkbench() {
  const h = harness()
  h.currentSuccessVersion.value = null
  h.costingWorkspace.value = { workspaceStatus: 'WAIT_BOM', lastErrorCode: 'BOM_MISSING' }
  h.workbench.value.bomStatus = { bomStatus: 'NO_BOM' }
  h.presentedEffectiveBom.value = { state: 'BLOCKED', nodes: [], blockIssues: [{ issueCode: 'BOM_MISSING' }] }
  h.drawingWorkspace.value = { oaNo: 'TEST-006', itemId: 12, accountingMonth: '2026-11',
    current: { taskState: 'FAILED', errorCode: 'PLM_NOT_FOUND', currentResultId: null } }
  return h
}

test('未分派时 U9 缺 BOM 且图库明确无图，页头、原因和步骤提示技术补录', () => {
  const h = missingBomWorkbench()
  const steps = pageComputed('technicalBomSteps', h)
  assert.equal(h.costingStatusSummary.value, '缺少 BOM，待技术补录')
  assert.equal(h.pendingTechnicalBom.value.type, 'warning')
  assert.equal(steps.value.COST_RUN.label, '待技术补录')
  assert.notEqual(steps.value.QUOTE_BOM.type, 'danger')
  assert.match(h.costingIssueDetail.value, /U9.*BOM.*电子图库.*上传 BOM.*参考成品 BOM/)
  assert.equal(h.costingWorkspace.value.workspaceStatus, 'WAIT_BOM')
  assert.deepEqual(h.presentedEffectiveBom.value.nodes, [])
  h.drawingWorkspace.value.current = { taskState: 'WAIT_REVIEW' }
  assert.equal(h.pendingTechnicalBom.value, null)
  assert.equal(steps.value.COST_RUN, undefined)
})

test('刷新和等待读取图库期间不提示重算，直接打开第六步也采用已确认的无图结论', () => {
  const h = missingBomWorkbench()
  const steps = pageComputed('technicalBomSteps', h)
  const original = h.presentedEffectiveBom.value
  const drawing = h.drawingWorkspace.value
  h.loading.value = true
  h.presentedEffectiveBom.value = { state: '', nodes: [], blockIssues: [] }
  assert.match(h.costingStatusSummary.value, /读取/)
  assert.match(steps.value.COST_RUN.label, /读取/)
  h.loading.value = false
  h.inputTabsNeedRefresh.value = true
  assert.equal(h.costingStatusSummary.value, '缺少 BOM，待技术补录')
  assert.equal(steps.value.COST_RUN.label, '待技术补录')
  h.inputTabsNeedRefresh.value = false
  h.presentedEffectiveBom.value = original
  h.drawingWorkspace.value = null
  h.drawingLoading.value = true
  assert.match(h.costingStatusSummary.value, /读取/)
  h.drawingWorkspace.value = drawing
  h.drawingLoading.value = false
  assert.equal(h.costingStatusSummary.value, '缺少 BOM，待技术补录')
})

test('无图结论只适用于当前单、行、月份，不能覆盖其他问题或已有 BOM', () => {
  for (const change of [
    h => { h.drawingWorkspace.value = null },
    h => { h.drawingWorkspace.value.oaNo = 'OTHER' },
    h => { h.drawingWorkspace.value.itemId = 13 },
    h => { h.drawingWorkspace.value.accountingMonth = '2026-10' },
    h => { h.drawingWorkspace.value.current.errorCode = 'HTTP_ERROR' },
    h => { h.drawingWorkspace.value.current.errorCode = 'TIMEOUT' },
    h => { h.drawingWorkspace.value.current.currentResultId = 2 },
    h => { h.drawingWorkspace.value.sourceVersionId = 3 },
    h => { h.drawingWorkspace.value.current.taskState = 'REQUESTING' },
    h => { h.drawingWorkspace.value.current.taskState = 'RECEIVED' },
    h => { h.costingWorkspace.value.workspaceStatus = 'SYSTEM_FAILED' },
    h => { h.costingWorkspace.value.lastErrorCode = 'U9_BOM_CHECK_FAILED' },
    h => { h.workbench.value.bomStatus.bomStatus = 'SYNCED' },
    h => { h.presentedEffectiveBom.value.state = 'ERROR' },
    h => { h.presentedEffectiveBom.value.blockIssues.push({ issueCode: 'MALFORMED_BOM' }) },
    h => { h.presentedEffectiveBom.value.nodes.push({ nodeKey: 'root' }) },
    h => { h.historyViewMode.value = true },
  ]) {
    const h = missingBomWorkbench()
    change(h)
    assert.equal(h.pendingTechnicalBom.value, null, String(change))
    assert.doesNotMatch(h.costingStatusSummary.value, /待技术补录/, String(change))
  }
})

test('技术 BOM 的第六步与页头一致，审批、可核算、运行中及历史分别处理', () => {
  const h = harness()
  h.presentedEffectiveBom.value.blockIssues = [{ issueCode: 'TECHNICAL_BOM_WAIT_APPROVAL' }]
  const steps = pageComputed('technicalBomSteps', h, {})
  assert.equal(steps.value.COST_RUN?.label, '待领导审批')
  assert.equal(steps.value.PRICE_PREPARE?.label, '待 BOM 生效')
  h.presentedEffectiveBom.value.blockIssues = []
  h.costingWorkspace.value = { workspaceStatus: 'BOM_READY', gapCount: 0 }
  h.currentSuccessVersion.value = null
  h.technicalPricePreview.value = true
  assert.equal(steps.value.COST_RUN?.label, '可核算')
  assert.equal(steps.value.PRICE_PREPARE?.label, '已试算')
  assert.equal(steps.value.PRICE_SOURCE_SUPPLEMENT?.label, '已齐全')
  for (const flag of ['hasRunningCostVersion', 'historyViewMode', 'costRunRepriceLocked']) {
    h[flag].value = true
    assert.equal(steps.value.COST_RUN, undefined)
    h[flag].value = false
  }
})

test('补录 BOM 已生效且本产品试算无缺口时，页头提示可以核算，保留真实拦截', () => {
  const h = harness()
  h.costingWorkspace.value = { workspaceStatus: 'BOM_READY', gapCount: 0 }
  h.currentSuccessVersion.value = null
  h.technicalPricePreview.value = true
  assert.equal(h.costingStatusSummary.value, '补录资料已生效，可核算本产品')
  assert.equal(h.currentCostingBlockText.value, '')
  for (const [name, value] of Object.entries({
    priceSourceReady: false, priceSourceCheckError: '查询失败', costRunRepriceLocked: true,
    materialState: { canCost: false }, technicalPricePreview: false, autoPriceSourceCheckedKey: '过时',
    currentSuccessVersion: { id: 22 }, costingWorkspace: { workspaceStatus: 'WAIT_TECH_DATA' },
  })) {
    const previous = h[name].value
    h[name].value = value
    assert.equal(h.approvedBomReady.value, false, name)
    assert.doesNotMatch(h.costingStatusSummary.value, /补录资料已生效/, name)
    h[name].value = previous
  }
})

test('新增缺项已补齐时指引核算复查，保留原结果，禁用时仍按审批状态提示', () => {
  const h = harness()
  h.costingWorkspace.value = { workspaceStatus: 'READY', canRecheckSupplement: true,
    lastErrorMessage: '新增缺项已有资料，点击核算时复查' }
  assert.equal(h.costingStatusSummary.value, '新增缺项已有资料，点击核算时复查')
  assert.equal(h.currentCostingBlockText.value, '')
  h.materialState.value = { canCost: false }
  h.supplement.value = { status: 'WAIT_APPROVAL' }
  assert.equal(h.costingStatusSummary.value, '待领导审批')
})

test('OEM 压缩机不提示取图，实际缺价时提示补固定价', () => {
  const h = harness()
  h.item.value = { oemCompressor: true }
  h.costingWorkspace.value = { workspaceStatus: 'STALE' }
  assert.equal(h.costingStatusSummary.value, '按整机单价核算')
  h.costingWorkspace.value = { workspaceStatus: 'WAIT_PRICE', lastErrorCode: 'PRICE_MISSING' }
  h.priceSourceReady.value = false
  h.materialState.value.hasSupplement = true
  h.pricePrepareGaps.value = [{ gapType: 'MISSING_PRICE', reasonCode: 'MISSING' }]
  assert.equal(h.costingStatusSummary.value, '缺少整机固定价，待补录')
  h.pricePrepareGaps.value = [{ gapType: 'PRICE_SOURCE_ERROR', reasonCode: 'INVALID_INPUT' }]
  assert.equal(h.compressorGap.value, false)
})

test('待选择物料只覆盖当前工作台状态，历史成本仍保持只读', () => {
  const h = harness()
  h.pendingMaterialChoice.value = { itemId: 12, shapes: ['A'], alternatives: ['B'] }
  assert.equal(h.costingStatusSummary.value, '待选择物料')
  assert.equal(h.costingNextAction.value, '')
  h.historyViewMode.value = true
  assert.equal(h.costingStatusSummary.value, '原报价结果 · 只读')
})

test('工作台区分自动带出的标准料、预览和已保存的标准料', () => {
  const h = harness()
  h.presentedEffectiveBom.value.alternativeSelections = [{ selectedChildType: 'STANDARD' }]
  h.pendingMaterialChoice.value = { alternatives: ['201850659'], shapes: [] }
  const summary = pageComputed('effectiveAlternativeSummaryText', h)
  assert.equal(summary.value, '1 组标准／替代料待选择')
  h.effectiveBomPreviewActive.value = true
  assert.equal(summary.value, '1 组，均使用标准料')
  h.effectiveBomPreviewActive.value = false
  h.pendingMaterialChoice.value = null
  assert.equal(summary.value, '1 组，均使用标准料')
})


test('已提交上传辅料仍待财务归类，刷新、核算页和步骤提示保持一致', () => {
  const h = harness()
  h.currentSuccessVersion.value = null
  h.supplement.value = { status: 'SUBMITTED' }
  h.workbench.value.costingWorkspace = { workspaceStatus: 'WAIT_TECH_DATA', lastErrorCode: 'TECH_DATA_AUXILIARY_CLASSIFICATION_MISSING' }
  h.costingWorkspace.value = { workspaceStatus: 'READY' }
  h.submittedGapResolved.value = true
  h.classificationPanel.value = { status: 'PENDING' }
  const steps = pageComputed('technicalBomSteps', h)
  const text = pageComputed('costRunBlockingText', { ...h, technicalBlockMessage: ref(''), costRun: ref({}) })
  assert.equal(h.costingStatusSummary.value, '辅料待财务归类')
  assert.equal(steps.value.COST_RUN.label, '待财务归类')
  assert.match(text.value, /财务.*辅料归类.*二级科目/)
  const tags = pageComputed('costRunConditionReasons', {
    ...h, costRun: ref({ blockingReasons: ['请先完成技术补录，再生成最终价格', '独立缺口'] }),
  })
  assert.deepEqual(tags.value, ['独立缺口'])
  h.classificationPanel.value = { status: 'CLASSIFIED' }
  assert.equal(h.costingStatusSummary.value, '辅料已归类，待核算')
  assert.equal(steps.value.COST_RUN.label, '待核算')
  assert.match(text.value, /点击.*核算本产品/)
  assert.deepEqual(tags.value, ['独立缺口'])
  h.classificationPanel.value = { status: 'NOT_REQUIRED' }
  assert.equal(tags.value.length, 2)
  assert.equal(h.costingStatusSummary.value, '补录已提交，待核算')
  assert.equal(steps.value.COST_RUN, undefined)
  assert.doesNotMatch(text.value, /归类/)
})

test('未核算前归类提示优先于已试算，保留待审批、其他缺口、已有成功和历史状态', () => {
  const h = harness()
  h.classificationPanel.value = { status: 'PENDING' }
  h.currentSuccessVersion.value = null
  h.supplement.value = { status: 'SUBMITTED' }
  h.costingWorkspace.value = { workspaceStatus: 'BOM_READY' }
  h.workbench.value.costingWorkspace = h.costingWorkspace.value
  h.technicalPricePreview.value = true
  assert.equal(h.costingStatusSummary.value, '辅料待财务归类')
  h.workbench.value.costingWorkspace.lastErrorCode = 'TECH_DATA_OTHER'
  assert.equal(h.auxiliaryClassificationNotice.value, null)
  delete h.workbench.value.costingWorkspace.lastErrorCode
  h.supplement.value.status = 'WAIT_APPROVAL'
  assert.equal(h.auxiliaryClassificationNotice.value, null)
  h.supplement.value.status = 'SUBMITTED'
  h.historyViewMode.value = true
  assert.equal(h.auxiliaryClassificationNotice.value, null)
  h.historyViewMode.value = false
  h.currentSuccessVersion.value = { id: 44 }
  assert.equal(h.auxiliaryClassificationNotice.value, null)
})
