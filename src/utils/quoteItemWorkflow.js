import { carriedForwardPriceCount, priceReadyLabel } from './pricePrepareDisplay.js'
import { currentSupplementWorkspace, productSupplement } from './technicalDataGaps.js'
import { resolvedDrawingMismatch } from './drawingPreparation.js'
import { oemRateGapMessage } from './quoteRequestWorkbench.js'

const READY_BOM_STATUSES = new Set([
  'SYNCED',
  'REUSED_CURRENT_MONTH',
  'CURRENT_MONTH_QUOTED',
  'U9_BOM_EXISTS',
  'MANUAL_ENTERED',
])

const BOM_STATUS_LABELS = {
  SYNCED: 'BOM已同步',
  REUSED_CURRENT_MONTH: '复用本月BOM',
  CURRENT_MONTH_QUOTED: '本月已报价',
  U9_BOM_EXISTS: 'U9有此BOM',
  MANUAL_ENTERED: 'BOM已补录',
  NO_BOM: '无BOM',
  ENTRY_PENDING: '待补BOM',
  ENTRY_IN_PROGRESS: 'BOM补录中',
  SYNCING: 'BOM同步中',
  EXPIRED: 'BOM已过期',
  CHECK_FAILED: 'BOM检查失败',
  NOT_CHECKED: 'BOM待检查',
}

export function withQuoteItemWorkflow(detail, drawingStates = {}, materialState = null) {
  return {
    ...(detail || {}),
    items: (detail?.items || []).map((item) => {
      const current = { ...item, costingWorkspace: currentSupplementWorkspace(item.costingWorkspace,
        productSupplement(materialState, item.id, item.costingWorkspace?.periodMonth)) }
      return { ...current, workflow: quoteItemWorkflow(current, drawingStates[item.id]) }
    }),
  }
}

// 历史成本待重算只影响核算动作；当前工作区的缺口仍应能独立查看。
export function hasQuoteItemCostingGap(item) {
  const workspace = item?.costingWorkspace
  return ['WAIT_BOM', 'WAIT_TECH_DATA', 'WAIT_PRICE_TYPE', 'WAIT_PRICE', 'SYSTEM_FAILED']
    .includes(String(workspace?.workspaceStatus || '').toUpperCase())
    || (workspace?.workspaceStatus === 'STALE' && (workspace.gapCount > 0 || Boolean(workspace.lastErrorMessage)))
    || item?.workflow?.nextAction === 'VIEW_COSTING_GAP'
}

/** The result column owns amounts; the status column owns the current business state. */
export function quoteItemCostStatus(item, cost) {
  const workspace = item?.costingWorkspace
  if (item?.workflow?.bomStatus === 'DRAWING_HIERARCHY_INVALID') {
    return { code: item.workflow.currentStatus, label: item.workflow.currentStatusLabel }
  }
  const hasCurrentBlock = ['WAIT_BOM', 'WAIT_TECH_DATA', 'WAIT_PRICE_TYPE', 'WAIT_PRICE', 'SYSTEM_FAILED', 'QUEUED', 'RUNNING']
    .includes(String(workspace?.workspaceStatus || '').toUpperCase())
  const workflow = hasCurrentBlock
    ? quoteItemWorkflow({ ...item, costingWorkspace: { ...workspace, inputChanged: false } })
    : item?.workflow || quoteItemWorkflow(item)
  if (cost?.status === 'READY' && workspace?.workspaceStatus === 'SUCCESS') return { code: 'COMPLETED', label: '核算完成' }
  if (cost?.status === 'STALE' && !hasCurrentBlock) return { code: 'STALE', label: '待重新核算' }
  return { code: workflow.currentStatus, label: workflow.currentStatusLabel || '待检查' }
}

export function awaitingTechnicalReview(item) {
  return ['RETURNED', 'WAIT_APPROVAL'].includes(item?.costingWorkspace?.supplement?.status)
}

export function quoteItemCostAmount(cost, item) {
  if (cost?.submittedDivisions == null && awaitingTechnicalReview(item)) return null
  return cost?.status === 'READY' ? cost.totalCost ?? null : null
}

// 保存选择也会使工作区变成 STALE，尚无成本的产品仍是首次核算。
function firstCostAfterChoice(item) {
  const workspace = item.costingWorkspace
  return workspace?.workspaceStatus === 'STALE' && !workspace.currentCostVersionId &&
    !item.confirmedCostVersionId && item.calcStatus !== '已核算' &&
    ['MATERIAL_SHAPE_CHANGED', 'BOM_ALTERNATIVE_CHANGED'].includes(workspace.staleReasonCode)
}

/** Current product results, independent of any earlier whole-order execution. */
export function quoteCurrentCostSummary(items = []) {
  const counts = { total: items.length, success: 0, running: 0, choosing: 0, waiting: 0, failed: 0, stale: 0, pending: 0 }
  for (const item of items) {
    const workspace = item.costingWorkspace || {}
    const state = item.workflow || quoteItemWorkflow(item)
    if (['QUEUED', 'RUNNING'].includes(workspace.workspaceStatus)) counts.running++
    else if (item.materialChoice) counts.choosing++
    else if (workspace.workspaceStatus === 'SYSTEM_FAILED') counts.failed++
    else if (hasQuoteItemCostingGap(item)) counts.waiting++
    else if (firstCostAfterChoice(item)) counts.pending++
    else if (workspace.inputChanged || workspace.workspaceStatus === 'STALE') counts.stale++
    else if (workspace.workspaceStatus === 'SUCCESS' && workspace.currentCostVersionId
        && !workspace.gapCount && state.currentStatus === 'COMPLETED') counts.success++
    else counts.pending++
  }
  const allSuccess = counts.total > 0 && counts.success === counts.total
  const allFailed = counts.total > 0 && counts.failed === counts.total
  const label = allSuccess ? '全部已核算' : counts.running ? '核算中' : counts.success ? '部分已核算'
    : allFailed ? '有产品核算失败' : counts.failed ? '有产品待处理'
    : counts.choosing ? '有产品待选择物料' : counts.waiting ? '有产品待补资料' : counts.stale ? '有产品待重新核算' : '待核算'
  const type = allSuccess ? 'success' : counts.running ? 'info' : allFailed ? 'error'
    : counts.success || counts.failed || counts.choosing || counts.waiting || counts.stale ? 'warning' : 'info'
  const metrics = [['success', '已核算'], ['running', '核算中'], ['choosing', '待选择物料'], ['waiting', '待补资料'],
    ['failed', '失败'], ['stale', '待重新核算'], ['pending', '待核算']]
    .filter(([key]) => counts[key] > 0).map(([key, label]) => ({ key, label, count: counts[key] }))
  const description = [`共 ${counts.total} 个产品`, ...metrics.map(metric => `${metric.label} ${metric.count}`)].join(' · ')
  return { ...counts, type, metrics,
    title: `当前核算结果：${label}`,
    description: description + (counts.waiting || (counts.failed && !allFailed)
      ? '。各产品独立处理，待补资料或失败不影响其他产品核算。' : '') }
}

export function quoteItemWorkflow(item, drawingWorkspace) {
  const workspace = item?.costingWorkspace || null
  const workspaceStatus = String(workspace?.workspaceStatus || '').toUpperCase()
  const calculated = item?.calcStatus === '已核算' || Boolean(item?.confirmedCostVersionId)
  const bom = item?.bomStatus
  const storedBomStatus = item?.oemCompressor ? 'AVAILABLE' : String(bom?.bomStatus || 'NOT_CHECKED').toUpperCase()
  // 旧报价接收时会为无料号产品保存 NO_BOM，首次核算检查前没有实际缺口结论。
  const bomStatus = storedBomStatus === 'NO_BOM' && !bom.checkedAt && !bom.errorMessage
    && workspaceStatus !== 'WAIT_BOM' && !calculated ? 'NOT_CHECKED' : storedBomStatus
  const bomReady = READY_BOM_STATUSES.has(bomStatus)
  const historyPriceCount = carriedForwardPriceCount(workspace?.carriedForwardPriceCount)
  const drawing = item?.oemCompressor ? null : drawingBomProgress(item, drawingWorkspace)
  const base = {
    bomStatus: drawing?.bomStatus || (bomReady ? 'AVAILABLE' : bomStatus),
    bomStatusLabel: item?.oemCompressor ? '整机取价' : drawing?.bomStatusLabel || BOM_STATUS_LABELS[bomStatus] || 'BOM状态已保存',
    assigneeName: item?.technicianName || '',
  }

  if (firstCostAfterChoice(item) && !drawing?.pending) {
    return state(base, 'PENDING', '待核算', 'READY_FOR_COSTING', '待核算',
      'START_COSTING', '核算本产品', '物料选择已保存，可以核算本产品')
  }
  if (drawing?.bomStatus !== 'DRAWING_HIERARCHY_INVALID' && (workspace?.inputChanged || workspaceStatus === 'STALE')
      && !['QUEUED', 'RUNNING', 'WAIT_BOM', 'WAIT_TECH_DATA', 'WAIT_PRICE_TYPE', 'WAIT_PRICE', 'SYSTEM_FAILED'].includes(workspaceStatus)) {
    return state(base, 'STALE', '核算输入已变化', 'STALE', '待重新核算',
      'RESTART_COSTING', '重新核算',
      '规则、替代料、包装或价格来源已变化；重新核算后才会替换当前结果。')
  }
  if (['QUEUED', 'RUNNING'].includes(workspaceStatus)
      || (!workspaceStatus && item?.calcStatus === '试算中')) {
    return state(base, 'PENDING', '在核算工作台确认', 'COSTING', '核算中',
      'VIEW_COSTING_PROGRESS', '查看进度', '核算任务正在处理')
  }
  if (drawing?.pending) {
    return state(base, 'PENDING', '待检查', drawing.currentStatus, drawing.currentStatusLabel,
      drawing.nextAction, drawing.nextActionLabel, drawing.message)
  }
  // 上次核算等待选择。是否还有待选项由本单实时清单决定，保存后允许直接再算。
  if (workspaceStatus === 'WAIT_MATERIAL_CHOICE') {
    return state(base, 'PENDING', '待核算', 'READY_FOR_COSTING', '待核算',
      calculated ? 'RESTART_COSTING' : 'START_COSTING', calculated ? '重新核算本产品' : '核算本产品',
      '核算时将使用本单已保存的物料选择')
  }
  if (workspaceStatus === 'BOM_READY') {
    return state(base, 'PENDING', '在核算工作台处理', 'READY_FOR_COSTING', '可核算',
      'START_COSTING', '核算本产品', '当前月报价物料已生成，可继续价格检查与核算')
  }
  if (workspaceStatus === 'WAIT_BOM') {
    if (drawing) {
      const gapMessage = unresolvedBomGapMessage(workspace)
      if (drawing.ready && !gapMessage) return readyDrawingWorkflow(base)
      return state(base, 'PENDING', '待检查', 'BOM_IN_PROGRESS', '待完善BOM资料',
        'VIEW_COSTING_GAP', '查看缺口', gapMessage || drawing.message)
    }
    return state(
      base,
      'PENDING_BOM',
      '待BOM补齐后检查',
      'MISSING_BOM',
      '待补BOM',
      'VIEW_COSTING_GAP',
      '查看缺口',
      workspace?.lastErrorMessage || '当前产品缺少可用于核算的BOM',
    )
  }
  if (workspaceStatus === 'WAIT_TECH_DATA') {
    if (workspace?.supplement?.status === 'WAIT_APPROVAL') {
      return state(base, 'PENDING', '待领导审批', 'MISSING_TECH_DATA', '待领导审批',
        'VIEW_COSTING_GAP', '查看缺口', workspace.lastErrorMessage, '产品技术')
    }
    const returned = workspace?.supplement?.status === 'RETURNED'
    return state(base, 'PENDING', returned ? '补录已退回' : '待技术资料', 'MISSING_TECH_DATA', returned ? '已退回，待补录' : '待技术资料',
      'VIEW_COSTING_GAP', '查看缺口', workspace?.lastErrorMessage || '当前月份缺少已审核生效的技术资料', '产品技术')
  }
  if (workspaceStatus === 'WAIT_PRICE_TYPE') {
    // Existing workspaces retain this historical status until their next preparation.
    return state(base, 'PENDING', '待重新检查价格', 'MISSING_PRICE', '待重新检查价格',
      calculated ? 'RESTART_COSTING' : 'START_COSTING', calculated ? '重新核算本产品' : '核算本产品',
      '请重新发起核算，按当前取价顺序检查价格', '财务报价')
  }
  if (workspaceStatus === 'WAIT_PRICE') {
    const oemGap = oemRateGapMessage(workspace)
    if (oemGap) {
      return state(base, 'MISSING', '缺OEM费率', 'MISSING_PRICE', '缺OEM费率',
        calculated ? 'RESTART_COSTING' : 'START_COSTING', calculated ? '重新核算本产品' : '核算本产品',
        oemGap, '财务报价')
    }
    const code = String(workspace?.lastErrorCode || '').toUpperCase()
    const ratioOnly = code === 'SUPPLIER_RATIO_REVIEW_REQUIRED'
    const mixed = code === 'PRICE_AND_SUPPLIER_RATIO_MISSING'
    const label = ratioOnly ? '缺供货比率' : mixed ? '价格/供货比率待处理' : '价格待核对'
    const assignee = (code === 'FINANCE_BASE_PRICE_MISSING' || ratioOnly) ? '财务报价'
      : '财务报价/产品技术'
    // 补录或维护价格后，由核算入口重新检查；旧缺口仍单独展示，不能挡住本产品核算。
    return state(base, 'MISSING', label, ratioOnly ? 'MISSING_SUPPLIER_RATIO' : 'MISSING_PRICE', label,
      calculated ? 'RESTART_COSTING' : 'START_COSTING', calculated ? '重新核算本产品' : '核算本产品',
      workspace?.lastErrorMessage || '价格存在缺口', assignee)
  }
  if (workspaceStatus === 'SYSTEM_FAILED') {
    return state(base, 'ERROR', '系统处理失败', 'SYSTEM_FAILED', '系统处理失败',
      'RETRY_COSTING', '重试本产品', workspace?.lastErrorMessage || '系统处理失败，可重试')
  }
  if (workspaceStatus === 'READY') {
    if (workspace?.supplement?.status === 'SUBMITTED' && !calculated) {
      return state(base, 'PENDING', '待核算', 'READY_FOR_COSTING', '补录已提交',
        'START_COSTING', '核算本产品', '补录资料已提交，可核算本产品')
    }
    return state(base, 'READY', priceReadyLabel(historyPriceCount), 'READY_FOR_COSTING', '可核算',
      'START_COSTING', '核算本产品', '当前资料已准备，可核算本产品')
  }
  if (item?.calcStatus === '待核算') {
    return state(base, 'READY', priceReadyLabel(historyPriceCount), 'READY_FOR_COSTING', '待核算',
      'START_COSTING', '核算本产品', '流程已进入核算环节，已有保存结果仍可查看和核对')
  }
  if (calculated) {
    return state(base, 'READY', priceReadyLabel(historyPriceCount), 'COMPLETED', '核算完成',
      'VIEW_COSTING_RESULT', '查看结果', historyPriceCount > 0
        ? `${historyPriceCount}项沿用最近一次已审批价格`
        : '当前成功结果可直接查看')
  }
  if (drawing) {
    if (!drawing.ready) {
      return state(base, 'PENDING', '待检查', drawing.currentStatus, drawing.currentStatusLabel,
        drawing.nextAction, drawing.nextActionLabel, drawing.message)
    }
    return readyDrawingWorkflow(base)
  }

  const missingBom = ['NO_BOM', 'ENTRY_PENDING', 'EXPIRED'].includes(bomStatus)
  const bomInProgress = ['ENTRY_IN_PROGRESS', 'SYNCING'].includes(bomStatus)
  return state(
    base,
    missingBom ? 'PENDING_BOM' : 'PENDING',
    missingBom ? '待BOM补齐后检查' : '尚未核算',
    bomInProgress ? 'BOM_IN_PROGRESS' : missingBom ? 'MISSING_BOM' : 'NOT_STARTED',
    bomInProgress ? 'BOM处理中' : missingBom ? '待补BOM' : '未开始',
    missingBom || bomInProgress ? 'VIEW_COSTING_GAP' : 'START_COSTING',
    missingBom || bomInProgress ? '查看缺口' : '核算本产品',
    item?.oemCompressor ? '按料号或型号取整机价并计入 OEM 费用' : item?.bomStatus?.errorMessage || '显示报价与核算工作区已保存的状态',
  )
}

/** 图库进度只修正展示，不把“已接收明细”等同于“BOM或价格已就绪”。 */
function drawingBomProgress(item, workspace) {
  const bom = item?.bomStatus
  const costing = item?.costingWorkspace
  // 已按同一成品的有效 U9 BOM 生成计价明细后，图库草稿仅供查看。
  const usesU9Bom = bom?.bomSource === 'U9' && READY_BOM_STATUSES.has(bom.bomStatus)
    && Boolean(bom.productCode) && bom.productCode === costing?.productCode
    && costing.currentBomBuildBatchId && costing.workspaceStatus !== 'WAIT_BOM'
  const sameItem = workspace && String(workspace.itemId) === String(item?.id)
    && (!item?.electronicDrawingAccountingMonth || workspace.accountingMonth === item.electronicDrawingAccountingMonth)
  const current = sameItem ? workspace.current : null
  if (usesU9Bom || bom?.bomStatus === 'U9_BOM_EXISTS'
      || (current?.taskState === 'RECEIVED' && current.consumptionState === 'NOT_READY')) return null
  const stage = String(sameItem ? workspace.workflowStage || '' : item?.electronicDrawingStage || '').toUpperCase()
  const progress = (bomStatus, bomStatusLabel, currentStatus, currentStatusLabel, message, nextAction = null, nextActionLabel = '') =>
    ({ bomStatus, bomStatusLabel, currentStatus, currentStatusLabel, message, nextAction, nextActionLabel, pending: true })
  if (current?.taskState === 'WAIT_REVIEW' || (!current && stage === 'E_DRAWING_WAIT_REVIEW')) {
    return progress('E_DRAWING_WAIT_REVIEW', '待图纸确认', 'E_DRAWING_WAIT_REVIEW', '待图纸确认',
      '电子图库明细有差异，请在电子图库栏点击“去修正”，确认结果接收后继续处理。')
  }
  if (current?.taskState === 'REQUESTING' || (!current && stage === 'QUERYING_E_DRAWING')) {
    return progress('BOM_IN_PROGRESS', '图库获取中', 'BOM_IN_PROGRESS', '图库获取中', '正在获取电子图库明细。')
  }
  if (current?.taskState === 'FAILED' && current.errorCode === 'PLM_NOT_FOUND') return null
  if (current?.errorCode === 'DRAWING_HIERARCHY_INVALID') {
    return progress(current.errorCode, '图库层级错误', 'E_DRAWING_FAILED', '待重传图库',
      current.errorMessage, 'VIEW_COSTING_GAP', '查看缺口')
  }
  if (current?.taskState === 'FAILED') {
    return progress('E_DRAWING_FAILED', '图库获取失败', 'E_DRAWING_FAILED', '图库获取失败',
      current.errorMessage || '电子图库获取失败，请在电子图库栏重新获取。')
  }
  if (current?.taskState === 'SUPERSEDED') return null
  if (current?.taskState === 'RECEIVED' && current.consumptionState === 'FAILED') {
    if (resolvedDrawingMismatch(current)) {
      return progress('E_DRAWING_RECEIVED', '已有图库明细', 'BOM_IN_PROGRESS', '待继续准备BOM',
        '已有图库明细已保留，请从已存结果继续检查料号、子件关系及制造件明细。', 'VIEW_COSTING_GAP', '查看待办')
    }
    return progress('E_DRAWING_RECEIVED', '已有图库明细', 'E_DRAWING_FAILED', '图库处理失败',
      current.errorMessage || '图库明细已保存，后续处理失败，请查看原因。', 'VIEW_COSTING_GAP', '查看原因')
  }
  if (current?.taskState === 'RECEIVED' && current.consumptionState === 'PENDING') {
    return progress('E_DRAWING_RECEIVED', '图库明细已接收', 'BOM_IN_PROGRESS', '图库处理中',
      '已接收电子图库明细，正在匹配料号和准备BOM。')
  }
  if (stage === 'MAPPING_PENDING') {
    const canResolve = Boolean(item?.electronicDrawingWorkflowId)
    return progress('E_DRAWING_RECEIVED', '已有图库明细', 'MAPPING_PENDING', '待匹配料号',
      '电子图库明细已取得，请确认对应的U9料号。',
      canResolve ? 'RESOLVE_ELECTRONIC_DRAWING_MATERIAL' : 'VIEW_COSTING_GAP', canResolve ? '选择U9料号' : '查看缺口')
  }
  if (['E_DRAWING_COMPOSED', 'E_DRAWING_PUBLISHED'].includes(stage)) {
    return { bomStatus: 'AVAILABLE', bomStatusLabel: '电子图库BOM已就绪', ready: true, pending: false }
  }
  if (current?.taskState === 'RECEIVED' || ['E_DRAWING_RECEIVED', 'PARSING', 'MATCHING', 'MATERIALS_MATCHED', 'COMPOSING', 'VALIDATION_FAILED'].includes(stage)) {
    return { ...progress('E_DRAWING_RECEIVED', '已有图库明细', 'BOM_IN_PROGRESS', '待完善图库资料',
      '电子图库明细已取得，请继续检查料号及BOM资料。', 'VIEW_COSTING_GAP', '查看缺口'), pending: false }
  }
  return null
}

function unresolvedBomGapMessage(workspace) {
  const message = workspace?.lastErrorMessage || ''
  // 仅替换已被图库接替的U9根BOM缺失提示；真实子BOM或其他缺口原样保留。
  if (message && !/^未在 lp_bom_raw_hierarchy 找到正式 BOM/.test(message)) return message
  return null
}

function readyDrawingWorkflow(base) {
  return state(base, 'PENDING', '待检查', 'READY_FOR_COSTING', '可继续核算',
    'START_COSTING', '核算本产品', '电子图库BOM已就绪，可继续后续资料检查与核算')
}

function state(
  base,
  priceStatus,
  priceStatusLabel,
  currentStatus,
  currentStatusLabel,
  nextAction,
  nextActionLabel,
  message,
  assigneeName,
) {
  return {
    ...base,
    ...(assigneeName ? { assigneeName } : {}),
    priceStatus,
    priceStatusLabel,
    currentStatus,
    currentStatusLabel,
    nextAction,
    nextActionLabel,
    actionEnabled: Boolean(nextAction),
    message,
  }
}
