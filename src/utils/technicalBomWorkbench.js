import { drawingRawIssue, isTechnicalModuleStatusOnly, TECHNICAL_DATA_MODULES, canEditTechnicalModule, findModule, modulePresentation, unassignedModulePresentation, isCompleteBomCovered } from './technicalDataWorkbench.js'

// BOM is a presentation group. Assignment, ownership and submitted version IDs remain per module.
export const BOM_MODULE_CODES = Object.freeze(['DRAWING_BOM', 'MANUFACTURING'])
export const TECHNICAL_WORKBENCH_COLUMNS = Object.freeze(TECHNICAL_DATA_MODULES
  .filter(module => module.code !== 'MANUFACTURING')
  .map(module => module.code === 'DRAWING_BOM' ? { code: 'BOM', label: 'BOM补录' } : module))
export const isBomModule = code => code === 'BOM' || BOM_MODULE_CODES.includes(code)
export const bomGroup = codes => [...new Set(codes.map(code => isBomModule(code) ? 'BOM' : code))]

export function hasEditableModuleDraft(row, column) {
  return row?.taskId != null && row.product.modules.some(module =>
    (module.moduleType === column || column === 'BOM' && isBomModule(module.moduleType))
    && module.required && module.currentVersionId != null && !isCompleteBomCovered(module)
    && !isTechnicalModuleStatusOnly(row.product, module.moduleType)
    && !module.sourceReference?.startsWith('TECH_SHARED:')
    && canEditTechnicalModule(row, module.moduleType, module.moduleStatus))
}

export function hasCompleteBom(product) {
  return Boolean(product?.supplementContent?.technicalBom || isCompleteBomCovered(findModule(product, 'MANUFACTURING')))
}

export function bomEntryModule(row, canViewAll = false) {
  const assigned = row.assignedModules || []
  const editable = row.editableModules || []
  return BOM_MODULE_CODES.find(code => editable.includes(code) && findModule(row.product, code)?.required)
    || BOM_MODULE_CODES.find(code => (canViewAll || assigned.includes(code)) && findModule(row.product, code)?.required)
    || BOM_MODULE_CODES.find(code => canViewAll || assigned.includes(code))
    || null
}

export function bomModuleStates(row, canViewAll = false) {
  return BOM_MODULE_CODES.filter(code => code !== 'MANUFACTURING' || !hasCompleteBom(row.product)).map(code => {
    const module = findModule(row.product, code)
    const state = !canViewAll && !(row.assignedModules || []).includes(code)
      ? unassignedModulePresentation(row.product, code)
      : modulePresentation(row.product, code, row.taskStatus)
    return { code, module, label: code === 'DRAWING_BOM' ? 'BOM明细' : '图库制造件',
      state: !module?.required && module?.sourceAvailability === 'AVAILABLE' && state.label === '无需补录'
        ? { ...state, label: '已有资料' } : state }
  })
}

// Compare node identities as strings; material codes can occur under different parents.
export function manufacturingNodeRows(rows, sourceNodeId) {
  return sourceNodeId == null ? rows : rows.filter(row => String(row.sourceNodeId) === String(sourceNodeId))
}

export const supplyLabels = { MANUFACTURE: '自制', OUTSOURCE: '委外加工', PURCHASE: '采购' }

export function allowsTechnicalBom(source) {
  return source?.state === 'MISSING' || source?.state === 'MANUAL_ENTRY'
}

export function drawingRecipePrice(prices, priceKey, unit) {
  if (!priceKey) return '价格待核实'
  const row = prices?.find(item => item.materialNo === priceKey && item.role === 'DRAWING_PURCHASE'
    && (!item.priceUnit || item.priceUnit === unit))
  if (!row) return '价格待核实'
  if (row.status === 'OK' && Number(row.unitPrice) > 0)
    return `有价 · ${row.unitPrice} 元${unit ? '/' + unit : ''}`
  if (row.status === 'MISSING_PRICE') return '缺价'
  return row.message ? `价格待核实 · ${row.message}` : '价格待核实'
}

// A resolved recipe is edited at its original drawing row; its purchase children feed costing.
export function drawingRecipeChildIds(nodes = []) {
  const parents = new Set(nodes.filter(node => node.recipeComponents?.length).map(node => node.sourceSequence))
  return new Set(nodes.filter(node => node.parentSourceSequence && parents.has(node.parentSourceSequence))
    .map(node => String(node.sourceNodeId)))
}

export function drawingSupplyRows(state) {
  const saved = state?.saved?.supplies || []
  if (state?.historical) return saved
  const byId = new Map(saved.map(row => [String(row.sourceNodeId), row]))
  const children = drawingRecipeChildIds(state?.source?.nodes)
  return (state?.source?.nodes || [])
    .filter(row => !children.has(String(row.sourceNodeId)) && (row.recipeComponents?.length || row.state === 'SUPPLY_NEEDED' || row.supplyMode))
    .map(row => ({ ...byId.get(String(row.sourceNodeId)), ...row, mode: row.supplyMode }))
}

export function singlePartScrapWeight(grossKg, netG, noScrap) {
  const hasGross = grossKg != null && String(grossKg).trim() !== '' && Number.isFinite(Number(grossKg))
  const hasNet = netG != null && String(netG).trim() !== '' && Number.isFinite(Number(netG))
  if (hasGross && hasNet) {
    const grams = Number((Number(grossKg) * 1000).toPrecision(15))
    const net = Number(netG)
    if (grams < net) return { invalid: true, text: '单件毛重小于净重，请核对重量和单位。' }
    if (!noScrap) {
      const difference = (grams - net).toLocaleString('zh-CN', { useGrouping: false, maximumSignificantDigits: 12 })
      return { text: `单件废料重 ${difference} g（毛重 − 净重）` }
    }
  }
  return noScrap ? { text: '无废料回收' } : null
}

export { drawingRawIssue }

// 相同图号可能出现在多条装配路径，按图库节点标识各自的位置。
export function drawingLocations(nodes = []) {
  const bySequence = new Map(nodes.map(node => [node.sourceSequence, node]))
  const locations = new Map()
  for (const node of nodes) {
    const parts = []
    const visited = new Set([node.sourceSequence])
    let parent = node.parentSourceSequence
    while (parent && !visited.has(parent) && bySequence.has(parent)) {
      visited.add(parent)
      const ancestor = bySequence.get(parent)
      if (ancestor.name) parts.unshift(ancestor.name)
      parent = ancestor.parentSourceSequence
    }
    const line = /^G\d+:R(\d+)$/.exec(node.sourceSequence || '')?.[1]
    locations.set(String(node.sourceNodeId), {
      path: parts.join(' / '),
      position: line ? '原图第 ' + line + ' 行' : node.sourceSequence || '',
    })
  }
  return locations
}

export function pendingDrawingNodes(state) {
  const source = state?.source
  const saved = state?.saved
  const completed = new Set()
  if (source?.sourceVersionId != null && String(source.sourceVersionId) === String(saved?.evidence?.drawingSourceVersionId)
      && (!source.fingerprint || source.fingerprint === saved.evidence.sourceFingerprint)) {
    for (const item of saved.items || []) {
      if (!state.historical && drawingRawIssue(item, item.rawMaterialNo, item.evidence?.materialBasis)) continue
      if (item.rawMaterialNo && Number(item.grossWeightKg) > 0 && Number(item.netWeightKg) > 0
          && ['MATCHED','NO_SCRAP_CONFIRMED'].includes(item.evidence?.scrapStatus)) completed.add(String(item.parentSourceNodeId))
    }
  }
  return (source?.nodes || []).filter(node => node.state === 'RECIPE_NEEDED' || node.state === 'SUPPLY_NEEDED'
    || node.state === 'MISSING_RAW' && !completed.has(String(node.sourceNodeId)))
}

// 只展示当前制造件实际采用的下级。相同料号可能分属不同母件，不能按料号合并。
export function drawingRelationRows(nodes = []) {
  const rows = nodes.filter(node => node.state === 'U9_READY').flatMap(node => {
    const children = node.existingChildren || []
    const byKey = new Map(children.map(child => [child.nodeKey, child]))
    return children.map(child => {
      const parent = byKey.get(child.parentNodeKey)
      return { node, child, parentName: parent?.materialName || node.name, parentCode: parent?.materialCode || node.parentMaterialNo }
    })
  })
  // 已确认树的同一路径可能同时出现在多个祖先下。保留直接母件，不按料号去重。
  const unique = new Map()
  for (const row of rows) {
    const path = row.child.nodeKey
    const key = path?.startsWith('/') ? path : row.node.sourceNodeId + ':' + path
    if (!unique.has(key) || !row.child.parentNodeKey) unique.set(key, row)
  }
  return [...unique.values()]
}

export function previousDrawingInputs(state) {
  const saved = state?.saved
  const current = state?.source?.sourceVersionId
  const prior = saved?.evidence?.drawingSourceVersionId
  return current && prior && String(current) !== String(prior) && (saved.supplies?.length || saved.items?.length) ? saved : null
}

export function canConfirmDrawingRelations(state) {
  const source = state?.source
  // 空原料保存只能替换已换版的旧行，仍需人工用料的节点继续逐项办理。
  const previous = previousDrawingInputs(state)
  const oldRows = previous?.items?.every(item => String(item.sourceVersionId) === String(previous.evidence.drawingSourceVersionId))
  return Boolean(state?.editable && !state.historical && source?.sourceVersionId && source.fingerprint
    && !source.unavailableReason && source.nodes?.length && (!state.saved?.items?.length || oldRows)
    && (state.issues?.length || !state.bomComposed)
    && source.nodes.every(node => ['DRAWING_READY', 'U9_READY', 'PURCHASE'].includes(node.state)))
}
