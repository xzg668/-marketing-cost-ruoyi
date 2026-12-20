import { drawingNotFound } from './drawingVerification.js'

const STATE_META = Object.freeze({
  DRAFT: { label: '已就绪', type: 'success' },
  NOT_PREPARED: { label: '待发起核算', type: 'info' },
  BLOCKED: { label: '需处理', type: 'danger' },
  ERROR: { label: '加载失败', type: 'danger' },
})

const SHAPE_META = Object.freeze({
  MANUFACTURE: { label: '制造件', type: 'primary' },
  PURCHASE: { label: '采购件', type: 'success' },
  OUTSOURCE: { label: '委外加工件', type: 'warning' },
  VIRTUAL: { label: '虚拟件', type: 'info' },
})

const SHAPE_SOURCE_LABELS = Object.freeze({
  U9: 'U9 料品档案',
  STRUCTURE_ROOT: '产品结构根',
  FIXED_POLICY: '固定形态规则',
  SUPPLIER_RATIO: '供货比例规则',
  QUOTATION_SELECTION: '本次报价形态选择',
})

const ALTERNATIVE_META = Object.freeze({
  STANDARD: { label: '标准料', type: 'primary' },
  ALTERNATIVE: { label: '替代料', type: 'warning' },
})

const EXCLUSION_REASON_LABELS = Object.freeze({
  PURCHASE_DESCENDANT_CUT: '采购件截断子树',
  POLICY_DIRECT_CHILD_EXCLUSION: '形态规则排除直接子件',
  ALTERNATIVE_UNSELECTED: '未选中的标准/替代分支',
  PURCHASE_SUBTREE_CUT: '采购件截断子树',
  OUTSOURCE_CHILD_EXCLUDED: '形态规则排除直接子件',
  ALTERNATIVE_BRANCH_NOT_SELECTED: '未选中的标准/替代分支',
  VIRTUAL_NODE_PASSTHROUGH: '虚拟节点透传',
})

export function emptyQuoteEffectiveBom(state = '') {
  return {
    state,
    nodes: [],
    alternativeSelections: [],
    exclusionSummary: { available: true, excludedNodeCount: 0, reasonCounts: {} },
    blockIssues: [],
    warnings: [],
  }
}

export function normalizeQuoteEffectiveBom(value) {
  const source = value && typeof value === 'object' ? value : {}
  const exclusionSummary = source.exclusionSummary && typeof source.exclusionSummary === 'object'
    ? source.exclusionSummary
    : {}
  return {
    ...emptyQuoteEffectiveBom(),
    ...source,
    state: normalizeCode(source.state),
    nodes: Array.isArray(source.nodes) ? source.nodes : [],
    alternativeSelections: Array.isArray(source.alternativeSelections) ? source.alternativeSelections : [],
    exclusionSummary: {
      available: exclusionSummary.available !== false,
      excludedNodeCount: exclusionSummary.excludedNodeCount ?? 0,
      reasonCounts: exclusionSummary.reasonCounts && typeof exclusionSummary.reasonCounts === 'object'
        ? exclusionSummary.reasonCounts
        : {},
    },
    blockIssues: Array.isArray(source.blockIssues) ? source.blockIssues : [],
    warnings: [...new Set([...(Array.isArray(source.warnings) ? source.warnings : []),
      ...(Array.isArray(source.netWeightNotes) ? source.netWeightNotes : [])])],
  }
}

export function buildQuoteEffectiveBomTree(nodes) {
  const rows = (Array.isArray(nodes) ? nodes : [])
    .filter((node) => node && node.nodeKey)
    .map((node) => ({ ...node, children: [] }))
  const byKey = new Map(rows.map((node) => [String(node.nodeKey), node]))
  const roots = []

  rows.forEach((node) => {
    const parentKey = String(node.parentNodeKey || '')
    const parent = parentKey ? byKey.get(parentKey) : null
    if (parent) parent.children.push(node)
    else roots.push(node)
  })

  const compare = (left, right) => {
    const bySort = Number(left.sortSeq ?? 0) - Number(right.sortSeq ?? 0)
    return bySort || String(left.nodePath || left.nodeKey).localeCompare(String(right.nodePath || right.nodeKey))
  }
  const sortChildren = (list) => {
    list.sort(compare)
    list.forEach((node) => sortChildren(node.children))
  }
  sortChildren(roots)
  return roots
}

// 只解释明确的办理状态。已有树、混合错误和历史结果保留原展示。
export function technicalBomWait(tree, { workspace, bomStatus, drawing, deferred = false } = {}) {
  if (!tree || tree.nodes?.length || tree.blockIssues?.length > 1) return null
  // 直接进入成本结果时尚未请求计价树，只使用本次工作区已保存的缺口。
  const resultOnly = deferred && !tree.state && !tree.blockIssues?.length
  const issue = resultOnly ? workspace?.lastErrorCode : tree.blockIssues?.[0]?.issueCode
  switch (issue) {
    case 'BOM_MISSING':
      // 未分派时还没有技术草稿。只有当前产品两处来源都明确缺失，才引导补整份 BOM。
      if ((!resultOnly && tree.state !== 'BLOCKED') || workspace?.workspaceStatus !== 'WAIT_BOM'
          || workspace.lastErrorCode !== 'BOM_MISSING' || bomStatus?.bomStatus !== 'NO_BOM'
          || drawing?.sourceVersionId || !drawingNotFound(drawing?.current)) return null
      return {
        summary: '缺少 BOM，待技术补录', label: '待技术补录', type: 'warning',
        message: 'U9 未查到可用 BOM，电子图库未找到对应图纸。请在技术补录中上传 BOM 或参考成品 BOM。',
      }
    case 'TECHNICAL_BOM_WAIT_APPROVAL':
      return { label: '待领导审批', type: 'info', message: '技术已提交 BOM。审批通过后，刷新即可查看计价明细。' }
    case 'TECHNICAL_BOM_NOT_SUBMITTED':
      return { label: '待技术补录', type: 'info', message: '技术正在补录 BOM，提交并审批通过后可查看计价明细。' }
    default:
      return null
  }
}

export function effectiveBomStateMeta(state) {
  return STATE_META[normalizeCode(state)] || { label: '待加载', type: 'info' }
}

export function effectiveBomCanPrepare(response) {
  const value = normalizeQuoteEffectiveBom(response)
  return value.state === 'DRAFT' && value.nodes.length > 0 && value.blockIssues.length === 0
}

/** 已审批的技术树由后端提供，草稿和待审批版本没有可用于核算的节点。 */
export function usesTechnicalBom(tree, page) {
  return !!tree?.oaFormItemId && String(tree.oaFormItemId) === String(page?.item?.id)
    && !!tree.costPeriodMonth && tree.costPeriodMonth === page.periodMonth
    && ['TECH_UPLOAD', 'TECH_REFERENCE'].includes(tree.nodes?.[0]?.sourceBomType)
    && effectiveBomCanPrepare(tree)
}

export function canPrepareTechnicalBom(tree, page) {
  const workspace = page?.costingWorkspace
  return usesTechnicalBom(tree, page) && !page.quotationBlockedByReprice
    && !page.buildBatchId && !workspace?.currentBomBuildBatchId
    && !workspace?.currentCostVersionId && !page.latestCostRun?.id
}

/** 后端当前工作区指针与本次返回的 BOM 明细构建一致，才可直接进入第 2 步。 */
export function workbenchHasCurrentCostingBom(workbench) {
  const workspaceBuildBatchId = String(
    workbench?.costingWorkspace?.currentBomBuildBatchId || '',
  ).trim()
  const loadedBuildBatchId = String(workbench?.buildBatchId || '').trim()
  const rows = Array.isArray(workbench?.bomRows) ? workbench.bomRows : []
  return Boolean(
    workspaceBuildBatchId
    && loadedBuildBatchId === workspaceBuildBatchId
    && rows.length > 0
  )
}

/**
 * 第三步是当前 BOM 的只读价格类型投影，不依赖已删除的报价级确认表。
 *
 * 正常情况下以工作区 BOM 指针为准；旧 worker 已生成当前 BOM 行但没有回填指针时，
 * 允许以后端本次实时识别返回的 BOM 构建编号作为同批次证据，避免标签显示“已识别”而明细为空。
 */
export function workbenchCanLoadPriceType(workbench) {
  const workspaceStatus = normalizeCode(workbench?.costingWorkspace?.workspaceStatus)
  if (['STALE', 'WAIT_BOM'].includes(workspaceStatus)) return false
  if (workspaceStatus === 'SYSTEM_FAILED'
    && normalizeCode(workbench?.costingWorkspace?.currentStep) === 'QUOTE_BOM') return false
  if (workbenchHasCurrentCostingBom(workbench)) return true

  const quoteBomStatus = normalizeCode(workbench?.workflowStatus?.quoteBomStatus)
  const loadedBuildBatchId = String(workbench?.buildBatchId || '').trim()
  const recognizedBuildBatchId = String(
    workbench?.latestPriceTypeRecognition?.bomBuildBatchId || '',
  ).trim()
  const rows = Array.isArray(workbench?.bomRows) ? workbench.bomRows : []
  return Boolean(
    quoteBomStatus === 'DONE'
    && loadedBuildBatchId
    && recognizedBuildBatchId === loadedBuildBatchId
    && rows.length > 0
  )
}

/** 进入第2步后，以本次暂存接口返回的构建编号核对工作台，不能拿 DRAFT 预览的空编号误判。 */
export function costingBomMatchesPreparedBuild(prepared, workbench) {
  const preparedBuildBatchId = String(prepared?.buildBatchId || '').trim()
  const workbenchBuildBatchId = currentWorkspaceBuildBatchId(workbench)
  const rows = Array.isArray(workbench?.bomRows) ? workbench.bomRows : []
  return Boolean(
    preparedBuildBatchId
    && workbenchBuildBatchId === preparedBuildBatchId
    && rows.length > 0
  )
}

function currentWorkspaceBuildBatchId(workbench) {
  return String(
    workbench?.costingWorkspace?.currentBomBuildBatchId
      || workbench?.buildBatchId
      || '',
  ).trim()
}

export function effectiveShapeMeta(shape) {
  const code = normalizeCode(shape)
  return SHAPE_META[code] || { label: shape || '形态未知', type: 'info' }
}

export function effectiveShapeSourceLabel(source) {
  const code = normalizeCode(source)
  return SHAPE_SOURCE_LABELS[code] || source || '来源未知'
}

export function effectiveAlternativeMeta(childType) {
  return ALTERNATIVE_META[normalizeCode(childType)] || null
}

export function effectiveAlternativeNodeMeta(node, activeGroupKeys = []) {
  const childType = normalizeCode(node?.alternativeChildType)
  const groupKey = String(node?.alternativeGroupKey || '').trim()
  const activeKeys = activeGroupKeys instanceof Set ? activeGroupKeys : new Set(activeGroupKeys)
  if (childType === 'STANDARD' && (!groupKey || !activeKeys.has(groupKey))) return null
  return effectiveAlternativeMeta(childType)
}

export function effectiveNodeEvidenceVisible(node) {
  const source = normalizeCode(node?.shapeResolutionSource)
  if (source && !['U9', 'STRUCTURE_ROOT'].includes(source)) return true
  return Boolean(effectiveSupplierEvidence(node))
}

export function formatSupplyRatio(value) {
  if (value === null || value === undefined || value === '') return ''
  const number = Number(value)
  if (!Number.isFinite(number)) return String(value)
  const percent = Math.abs(number) <= 1 ? number * 100 : number
  return `${Number(percent.toFixed(4))}%`
}

export function effectiveSupplierEvidence(node) {
  const supplier = String(node?.selectedSupplierName || node?.selectedSupplierCode || '').trim()
  if (!supplier) return ''
  const ratio = formatSupplyRatio(node?.selectedSupplyRatio)
  return ratio ? `主供应商：${supplier}（${ratio}）` : `主供应商：${supplier}`
}

export function effectiveBomExclusionItems(summary) {
  const value = summary && typeof summary === 'object' ? summary : {}
  const counts = value.reasonCounts && typeof value.reasonCounts === 'object' ? value.reasonCounts : {}
  return Object.entries(counts)
    .filter(([, count]) => Number(count) > 0)
    .map(([reason, count]) => ({
      reason,
      label: EXCLUSION_REASON_LABELS[normalizeCode(reason)] || reason,
      count: Number(count),
    }))
}

function normalizeCode(value) {
  return String(value || '').trim().toUpperCase()
}

/** 尚未发起核算是正常入口状态；来源错误和查询失败仍须明确报错。 */
export function isEffectiveBomNotPreparedError(error) {
  return /^EFFECTIVE_BOM_NOT_FOUND:/.test(String(error?.message || ''))
}
