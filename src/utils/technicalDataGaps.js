import { isSupplierRatioGap, priceSourceGapKind } from './priceSourceGaps.js'

// 当前提交/退回结论来自资料接口；仅投影展示，不改写历史核算结果。
export function productSupplement(state, itemId, month) {
  return state?.supplements?.find(row => String(row.oaFormItemId) === String(itemId)
    && (!month || row.accountingMonth === month)) || null
}

export function currentSupplementWorkspace(workspace, supplement, canRecheck = false) {
  if (!supplement) return workspace
  const view = { ...(workspace || {}), supplement }
  if (['QUEUED', 'RUNNING'].includes(view.workspaceStatus)) return view
  if (supplement.status === 'WAIT_APPROVAL') {
    return { ...view, workspaceStatus: 'WAIT_TECH_DATA', currentStep: 'PRODUCT_DETAIL',
      inputChanged: false, gapCount: supplement.pendingModules.length, lastErrorCode: 'TECHNICAL_APPROVAL_PENDING',
      lastErrorMessage: '技术补录已提交，待领导审批' }
  }
  if (canRecheck && supplement.status === 'PENDING') {
    // 只撤下本轮旧的补录提示。价格问题和历史核算结果仍按原状态显示。
    if (view.workspaceStatus !== 'WAIT_TECH_DATA') return view
    return { ...view, workspaceStatus: 'READY', canRecheckSupplement: true, gapCount: 0,
      lastErrorCode: null, lastErrorMessage: '新增缺项已有资料，点击核算时复查' }
  }
  if (supplement.pendingModules.length) {
    view.workspaceStatus = 'WAIT_TECH_DATA'
    view.currentStep = 'PRODUCT_DETAIL'
    view.inputChanged = false
    view.gapCount = supplement.pendingModules.length
    view.lastErrorCode = supplement.status === 'RETURNED' ? 'TECHNICAL_PRODUCT_RETURNED' : 'TECHNICAL_SUBMISSION_PENDING'
    view.lastErrorMessage = supplement.pendingAction || (supplement.status === 'RETURNED'
      ? `本产品已退回，${view.gapCount} 项补录资料待重新提交`
      : `本产品还有 ${view.gapCount} 项补录资料未成功提交`)
    return view
  }
  if (view.workspaceStatus === 'WAIT_PRICE' && supplement.remainingPriceGapCount != null) {
    view.gapCount = supplement.remainingPriceGapCount
    view.lastErrorMessage = view.gapCount
      ? `补录资料已提交，仍有 ${view.gapCount} 项价格缺口待处理`
      : '补录资料已提交，可核算本产品'
  }
  if (view.workspaceStatus === 'WAIT_TECH_DATA'
      || view.workspaceStatus === 'WAIT_PRICE' && view.gapCount === 0) {
    view.workspaceStatus = 'READY'
    view.currentStep = 'PRODUCT_DETAIL'
    view.lastErrorCode = null
    view.lastErrorMessage = '补录资料已提交，可核算本产品'
    view.gapCount = 0
  }
  return view
}

// 只补充未能定位价格来源的普通缺价行。供货比率、废料、已识别的价格来源各有处理入口。
export function technicalFormulaReason(row, reasons) {
  if (row?.isGapContext || row?.gapType !== 'MISSING_PRICE' || row.reasonCode !== 'MISSING'
      || isSupplierRatioGap(row) || priceSourceGapKind(row) !== 'UNRESOLVED') return ''
  return reasons.get(row.gapMaterialCode) || ''
}

export function priceGapLabel(count, rows, reasons) {
  // 同一原料可能用于多个组件。只合并完整的联动缺口，保留每个组件的明细。
  if (count && rows.length === count && rows.every(isMaterialLinkageGap)) {
    const names = new Map(rows.map(row => [row.gapMaterialCode,
      row.materialName ? `${row.materialName}（${row.gapMaterialCode}）` : row.gapMaterialCode]))
    if (names.size === 1 && rows[0].displayMessage) return rows[0].displayMessage
    const materials = [...names.values()].slice(0, 3).join('、') + (names.size > 3 ? `等${names.size}种物料` : '')
    return `${materials}未采用联动价。请财务补录联动价格表后重新核算。`
  }
  if (count && rows.length === count && rows.every(row => technicalFormulaReason(row, reasons))) {
    return `价格缺口 · ${new Set(rows.map(row => row.gapMaterialCode)).size} 种物料，${count} 条明细`
  }
  if (!rows.length && count === reasons.size && count) return `价格缺口 · ${count} 种物料的补录公式待核对`
  return `价格缺口 ${count} 项`
}

export function isMaterialLinkageGap(row) {
  return row?.reasonCode === 'MATERIAL_LINKED_REQUIRED' && Boolean(row.gapMaterialCode)
}

// 一个物料可能用于多处。按实际原因合并提示，明细和计价仍逐项处理。
export function technicalPriceCorrectionHint(items) {
  if (!items?.length) return ''
  const groups = new Map()
  for (const item of items) {
    const reason = item.message?.trim() || '补录公式未形成可用价格'
    if (!groups.has(reason)) groups.set(reason, new Set())
    if (item.materialNo) groups.get(reason).add(item.materialNo.replace(/^DRAW-P:/, ''))
  }
  const details = [...groups].slice(0, 2).map(([reason, materials]) => {
    const names = [...materials].slice(0, 3).join('、') + (materials.size > 3 ? '等' : '')
    return [names, reason.replace(/。$/, '')].filter(Boolean).join(' · ')
  })
  return details.join('。') + '。请财务在「价格源维护」核对并修正公式，确认取价后再核算。'
}

export function currentPriceGaps(rows, supplement) {
  const resolved = new Set(supplement?.resolvedPriceGapKeys || [])
  return (rows || []).filter(row => !resolved.has(
    `${row.gapMaterialCode || ''}|${row.gapType || ''}|${row.reasonCode || ''}`))
}

export function currentPriceGapCount(total, rows, supplement) {
  const original = rows || []
  const remaining = currentPriceGaps(original, supplement)
  // 总数可能包含未加载的财务缺口，只扣除本次确实已解决的记录。
  return Math.max(Number(total) || 0, original.length) - (original.length - remaining.length)
}
