import { quantityPerProduct, validPackageNumber } from './technicalPackageCost.js'

// 各填写方式分别保留页面输入，只提交当前方式。
export const emptyPackage = () => ({ parentBaseQuantity: '', source: null, items: [] })

export function packageQuantityPerProduct(form, row) {
  return quantityPerProduct(row.quantity, form.parentBaseQuantity)
}

// 仅独立的斜杠表示未填料号。真实型号和料号中间的斜杠保留。
export const packageCodePlaceholder = value => /^[／/]$/.test(String(value ?? '').trim())

export function packageRow(source = {}) {
  const evidence = source.evidence
  return {
    lineNo: source.lineNo,
    uploadedUnitPrice: source.uploadedUnitPrice == null ? '' : String(source.uploadedUnitPrice),
    confirmedUnitPrice: evidence?.confirmedUnitPrice == null ? '' : String(evidence.confirmedUnitPrice),
    componentMaterialNo: evidence?.kind === 'UPLOAD_CODE' && packageCodePlaceholder(source.componentMaterialNo)
      ? source.componentModel || '' : source.componentMaterialNo || '',
    componentName: source.componentName || '',
    componentModel: source.componentModel || '',
    componentSpec: source.componentSpec || '',
    quantity: source.quantity == null ? '' : String(source.quantity),
    unit: source.unit || '', remark: source.remark || '',
    fromMaterialMaster: evidence?.kind === 'MATERIAL_MASTER',
    uploadedCode: evidence?.kind === 'UPLOAD_CODE',
    sourceParentNodeId: evidence?.parentNodeId ?? null,
    sourceNodeId: evidence?.sourceNodeId ?? null,
    sourceFingerprint: evidence?.sourceFingerprint ?? null,
  }
}

export function packageSourceRow(source, child) {
  return packageRow({ componentMaterialNo: child.materialNo, componentName: child.name,
    componentModel: child.model, componentSpec: child.specification, quantity: child.quantity, unit: child.unit,
    evidence: { parentNodeId: source.parentNodeId, sourceNodeId: child.sourceNodeId, sourceFingerprint: source.fingerprint } })
}

export function packagePayload(mode, form, expectedVersion, priceRows) {
  if (mode === 'DIRECT_AMOUNT') {
    return { expectedVersion, entryMode: mode, directAmount: form.directAmount === '' ? null : form.directAmount, items: [] }
  }
  return {
    expectedVersion, entryMode: mode,
    parentBaseQuantity: form.parentBaseQuantity === '' ? null : form.parentBaseQuantity,
    referenceParentNodeId: mode === 'REFERENCE' ? form.source?.parentNodeId ?? null : null,
    referenceFingerprint: mode === 'REFERENCE' ? form.source?.fingerprint ?? null : null,
    items: form.items.map((row, index) => ({
      // 输入 0. 等未完成单价时仍需查询该行缺价状态，保存前由表单校验。
      ...(mode === 'UPLOAD' && row.confirmedUnitPrice && !priceRows?.[index].systemPrice && !priceRows?.[index].badInput
        ? { confirmedUnitPrice: row.confirmedUnitPrice } : {}),
      ...(mode === 'UPLOAD' && row.uploadedUnitPrice && priceRows?.[index].systemPrice
        ? { uploadedUnitPrice: row.uploadedUnitPrice } : {}),
      ...(row.fromMaterialMaster || row.uploadedCode ? { componentMaterialNo: row.componentMaterialNo } : {}),
      sourceParentNodeId: row.sourceParentNodeId, sourceNodeId: row.sourceNodeId, sourceFingerprint: row.sourceFingerprint,
      componentModel: row.componentModel, componentName: row.componentName, componentSpec: row.componentSpec,
      quantity: row.quantity === '' ? null : row.quantity, unit: row.unit, remark: row.remark,
    })),
  }
}


// 与后端的包装子件唯一键一致。无料号子件保存后，料号字段可能回显型号。
export function packageItemKey(row) {
  return JSON.stringify([row.componentMaterialNo || row.componentModel, row.componentSpec, row.unit])
}

export function restorePackageItems(imported, current, financeAdjustment) {
  const byKey = new Map(current.map((row, index) => [packageItemKey(row), { row, index }]))
  if (financeAdjustment && current.length !== imported.items.length) throw new Error('财务只能调整已上传的包装，不能增删子件')
  const lines = imported.items.map((row, i) => {
    const match = byKey.get(packageItemKey(row))
    const old = match?.row
    const same = old && old.componentName === row.componentName && old.componentModel === row.componentModel
      && (old.uploadedCode || old.fromMaterialMaster ? old.componentMaterialNo === row.componentMaterialNo
        : !row.componentMaterialNo || row.componentMaterialNo === old.componentModel)
    if (!same && financeAdjustment) throw new Error(`第 ${imported.reportLines[i].line} 行与原包装子件不一致，请保留料号、名称、型号、规格和单位`)
    // 只取可以编辑的值，保留原子件来源与备注，兼容旧下载中以型号回显料号的行。
    const item = same ? { ...old, quantity: row.quantity, confirmedUnitPrice: row.confirmedUnitPrice,
      uploadedUnitPrice: row.uploadedUnitPrice } : row
    return { item, index: match?.index, report: imported.reportLines[i] }
  })
  if (financeAdjustment) lines.sort((a, b) => a.index - b.index)
  return lines
}

export function packagePriceForDemand(item) {
  if (item?.status === 'AVAILABLE' && item.unitPrice != null) return {
    unitPrice: item.unitPrice, revisedUnitPrice: item.revisedUnitPrice, monthlyPriceId: item.monthlyPriceId, message: '系统价',
  }
  if (item?.status === 'MISSING' || item?.reason === 'PACKAGE_PRICE_ENTERED') {
    return { canEnter: true, message: '请补单价' }
  }
  if (item?.unitPrice != null && ['INPUT_COMPLETE', 'WAIT_APPROVAL'].includes(item.status)) {
    return { draftPrice: item.unitPrice, canEnter: item.status === 'INPUT_COMPLETE', message: '价格模块已填' }
  }
  return { message: item?.message || '待核实' }
}

// 旧版费用明细将上传价标为「上传试算价」。系统价消失时不能把旧表的值当成缺价补录。
export const systemPackageOrigin = origin => ['系统价', '上传试算价', '上传价', '补录价'].includes(origin)

export function packageImportedPrice(value, report, automatic) {
  if (!value) return ''
  const hasSystem = automatic.unitPrice != null
  // 财务可见的退回稿可能早于上一次回传，改回退回稿上的数字也必须随本次文件保存。
  if (hasSystem && automatic.revisedUnitPrice == null && Number(value) === Number(automatic.unitPrice)) return ''
  if (!hasSystem && systemPackageOrigin(report.origin)) return ''
  if (automatic.draftPrice != null && report.origin !== '包装补价' && Number(automatic.draftPrice) === Number(value)) return ''
  const label = `第 ${report.line} 行「本月单价」`
  if (!hasSystem && !automatic.canEnter) throw new Error(label + '暂不能补填，' + automatic.message)
  if (!validPackageNumber(value)) throw new Error(label + '须大于 0，最多 12 位整数、8 位小数')
  return value
}
