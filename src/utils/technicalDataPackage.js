import { quantityPerProduct } from './technicalPackageCost.js'

// 各填写方式分别保留页面输入，只提交当前方式。
export const emptyPackage = () => ({ parentBaseQuantity: '', source: null, items: [] })

export function packageQuantityPerProduct(form, row) {
  return quantityPerProduct(row.quantity, form.parentBaseQuantity)
}

export function packageRow(source = {}) {
  const evidence = source.evidence
  return {
    lineNo: source.lineNo,
    confirmedUnitPrice: evidence?.confirmedUnitPrice == null ? '' : String(evidence.confirmedUnitPrice),
    componentMaterialNo: source.componentMaterialNo || '',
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
      ...(row.fromMaterialMaster || row.uploadedCode ? { componentMaterialNo: row.componentMaterialNo } : {}),
      sourceParentNodeId: row.sourceParentNodeId, sourceNodeId: row.sourceNodeId, sourceFingerprint: row.sourceFingerprint,
      componentModel: row.componentModel, componentName: row.componentName, componentSpec: row.componentSpec,
      quantity: row.quantity === '' ? null : row.quantity, unit: row.unit, remark: row.remark,
    })),
  }
}
