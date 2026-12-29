import { isSupplierRatioGap } from './priceSourceGaps.js'

export function drawingPriceLabel(code, specification, model) {
  if (/^DRAW-[PF][:#]/.test(code || '')) return specification || model || (/^DRAW-[PF]:/.test(code) ? code.slice(7) : '图库补录物料')
  return code || specification || model
}

export function materialIdentityLabel(node) {
  const code = String(node?.materialCode || '')
  if (code.startsWith('DRAWING:RECIPE:')) return '配方（按组分计价）'
  if (code.startsWith('DRAWING:') || code.startsWith('DRAWING#')) {
    return `图号：${node.drawingNo || node.drawingCode || code.replace(/^DRAWING[:#]/, '')}`
  }
  return drawingPriceLabel(code, node?.materialSpec || node?.specification, node?.drawingNo || node?.model) || '-'
}

export const PRICE_MODES = { REFERENCE: '参考已有公式', MANUAL: '自行填写公式', FIXED: '固定不含税价' }

// 只读查看使用本次真实缺口和 BOM 元数据，不创建任务，也不读取技术员未提交的草稿。
export function priceEntryPreview(check, workbench) {
  const materials = new Map(), issues = []
  const bom = (workbench?.bomRows || []).flatMap(row => [row, ...(row.rollupComponents || [])])
  const compressor = workbench?.item?.oemCompressor
  for (const gap of check?.gaps?.records || []) {
    if (gap.gapType !== 'MISSING_PRICE' || isSupplierRatioGap(gap, check.supplierPriceReviews || [])) continue
    const code = gap.gapMaterialCode || gap.materialCode
    if (compressor) {
      const model = workbench.item.sunlModel || workbench.item.spec
      const unit = bom[0]?.unit || '件'
      materials.set(code || model, { itemKey: 'preview:compressor', materialNo: code || '', model,
        specification: code ? null : model, name: workbench.item.productName || '压缩机', unit,
        organizationCode: bom[0]?.priceOrgCode, roles: ['OEM_COMPRESSOR'], status: 'MISSING',
        unitPrice: null, message: '请补录整机固定不含税单价' })
      continue
    }
    if (!code || materials.has(code)) continue
    const matches = bom.filter(row => (row.childCode || row.materialCode) === code)
    const units = new Set(matches.map(row => row.unit).filter(Boolean))
    const organizations = new Set(matches.map(row => row.priceOrgCode).filter(Boolean))
    const unit = units.size === 1 ? [...units][0] : ''
    const organizationCode = organizations.size === 1 ? [...organizations][0] : ''
    if (!unit || !organizationCode) issues.push(`${code} 的单位或取价组织尚未明确，请在产品取价检查中核对。`)
    materials.set(code, { itemKey: `preview:${code}`, materialNo: code, name: gap.materialName || '',
      unit: unit || '待核实单位', organizationCode: organizationCode || '待核实组织',
      status: 'MISSING', unitPrice: null, message: gap.message })
  }
  return { editable: false, historical: false, requirements: { items: [...materials.values()], issues },
    content: null, owners: [], issues: [], publications: [] }
}

export const fixedPriceOnly = row => row?.roles?.includes('OEM_COMPRESSOR') === true

export function priceDraft(item = {}, row) {
  if (fixedPriceOnly(row) && item.entryMode !== 'FIXED') item = { entryMode: 'FIXED' }
  const initial = row?.roles?.includes('SCRAP') || /^DRAW-P[:#]/.test(row?.materialNo || '') ? 'FIXED' : 'REFERENCE'
  return { entryMode: item.entryMode || initial, unitPrice: item.unitPrice ?? '', formula: item.formula || '',
    parameters: { blankWeight: '', netWeight: '', weightUnit: '', processFee: '', agentFee: '', feeUnit: '', ...item.parameters },
    reference: item.reference || null, notes: item.notes || '' }
}

// Switching entry methods must not discard the user's other unfinished method.
export function switchPriceDraft(current, mode, buffers) {
  buffers[current.entryMode] = current
  return buffers[mode] ||= priceDraft({ entryMode: mode })
}

const decimal = value => {
  if (value === '' || value == null) return null
  const text = String(value).trim()
  if (!/^-?\d+(\.\d+)?$/.test(text)) throw new Error('金额和参数请填写普通十进制数字')
  return text
}

export function pricePayload(drafts, requirements, expectedVersion, requirementsFingerprint) {
  const items = requirements.filter(row => ['MISSING', 'REVISION'].includes(row.status)).map(row => {
    const value = drafts[row.itemKey] || priceDraft({}, row)
    if (fixedPriceOnly(row) && value.entryMode !== 'FIXED') throw new Error('OEM 压缩机只能补录固定不含税单价')
    const item = { itemKey: row.itemKey, entryMode: value.entryMode, notes: value.notes.trim() || null }
    if (value.entryMode === 'FIXED') return { ...item, unitPrice: decimal(value.unitPrice) }
    const p = value.parameters
    item.parameters = { blankWeight: decimal(p.blankWeight), netWeight: decimal(p.netWeight),
      weightUnit: p.weightUnit || null, processFee: decimal(p.processFee), agentFee: decimal(p.agentFee), feeUnit: p.feeUnit || null }
    if (value.entryMode === 'REFERENCE') {
      item.referenceId = value.reference?.id ?? null
      item.referenceFingerprint = value.reference?.fingerprint ?? null
    } else if (value.entryMode === 'MANUAL') item.formula = value.formula.trim() || null
    else throw new Error('请选择一种补价方式')
    return item
  })
  return { expectedVersion, requirementsFingerprint, items }
}

// Server validation uses the price entry key, including for equal codes in different units.
export function incompletePriceRows(rows, savedIssues, inspection) {
  const problems = new Map(Object.entries(savedIssues || {}))
  if (inspection && !inspection.pending && !inspection.error) {
    // Several price uses can share one editable entry. Keep every failing use.
    const inspected = new Map()
    for (const demand of inspection.demands || []) {
      const issues = inspected.get(demand.entryKey) || new Set()
      for (const issue of demand.inputIssues || []) issues.add(issue)
      if (demand.requiresEntry && !issues.size) issues.add('尚未填写完整的价格资料')
      inspected.set(demand.entryKey, issues)
    }
    for (const [key, issues] of inspected) problems.set(key, [...issues])
  }
  return rows.filter(row => problems.get(row.itemKey)?.length)
    .map(row => ({ row, problems: problems.get(row.itemKey) }))
}

// 明细已提示的缺项、来源检查的报错各显示一次。其他任务办理中的阻断仍需保留。
export function otherPriceIssues(workspace, editableRows) {
  const shown = new Set(workspace.requirements?.issues)
  for (const row of editableRows) {
    const label = drawingPriceLabel(row.materialNo, row.specification, row.model)
    for (const problem of workspace.issuesByItemKey?.[row.itemKey] || []) shown.add(label + '：' + problem)
  }
  return [...new Set(workspace.issues)].filter(issue => !shown.has(issue))
}

// 仅回显技术刚确认、且本次实际取到价格的回收料，普通 U9 副产品不展开。
export function pricedRecoveries(rows, confirmed = [], resolved = []) {
  const chosen = new Map()
  for (const node of confirmed || []) {
    const scrap = node.scrapChoice?.scrap
    if (scrap) chosen.set(scrap.materialNo, scrap.name)
  }
  const displayed = new Set(resolved.map(row => row.itemKey))
  return rows.filter(row => row.status === 'AVAILABLE' && row.roles?.includes('SCRAP')
    && chosen.has(row.materialNo) && !displayed.has(row.itemKey))
    .map(row => ({ ...row, label: [...new Set([row.materialNo, chosen.get(row.materialNo)].filter(Boolean))].join(' · ') }))
}
