import { technicalBomQuantity } from './technicalBomQuantity.js'

function recoveryFor(scraps = []) {
  if (scraps.length !== 1) return null
  const [scrap] = scraps
  return scrap.entryMode === 'MANUAL'
    ? { scrapText: scrap.materialNo }
    : { scrapMaterialNo: scrap.materialNo }
}

// 已有下级只列未确定的用料和回收关系，重量可按需更正。
export function usageGap(row) {
  if (!row.rawMaterialNo) return '缺原材料'
  if (row.noScrap || row.scraps.length === 1) return ''
  return row.scraps.length ? '请选择回收废料' : '缺回收废料'
}

export function needsInput(row) {
  return Boolean(usageGap(row))
}

export function editUsage(row) {
  return {
    rawMaterialNo: row.rawMaterialNo,
    rawName: row.rawName,
    rawMaterialModel: row.rawModel || '',
    rawSpec: row.rawSpec,
    unit: row.unit,
    netLengthMm: technicalBomQuantity(row.netLengthMm),
    grossWeightKg: technicalBomQuantity(row.grossWeightKg),
    netWeightG: technicalBomQuantity(row.netWeightG),
    noScrap: row.noScrap,
    choices: row.scraps,
    explicitScrap: ['SELECTED', 'MANUAL'].includes(row.scraps[0]?.entryMode),
    recovery: recoveryFor(row.scraps),
    recoveryName: row.scraps[0]?.name || '',
  }
}

export function replaceRaw(form, option) {
  const scraps = option.scrapMappings || []
  Object.assign(form, {
    rawMaterialNo: option.materialNo,
    rawName: option.name,
    rawMaterialModel: option.model || '',
    rawSpec: option.specification,
    unit: option.unit,
    noScrap: option.scrapStatus === 'NO_SCRAP_CONFIRMED',
    choices: scraps,
    explicitScrap: false,
    recovery: recoveryFor(scraps),
    recoveryName: scraps[0]?.name || '',
  })
}

export function usageProblem(form) {
  if (!form.rawMaterialNo) return '请先选择原材料'
  if (form.netLengthMm && (!(Number(form.netLengthMm) > 0) || !Number.isFinite(Number(form.netLengthMm))))
    return '单件净长须大于 0 mm，未知时可留空'
  if (!(Number(form.grossWeightKg) > 0) || !Number.isFinite(Number(form.grossWeightKg))) return '请填写大于 0 的毛重'
  if (!(Number(form.netWeightG) > 0) || !Number.isFinite(Number(form.netWeightG))) return '请填写大于 0 的净重'
  if (Number(form.grossWeightKg) * 1000 + 1e-10 < Number(form.netWeightG)) return '毛重不能小于净重，请核对单位'
  if (!form.noScrap && !form.recovery) return '请选择或填写回收废料，不回收时请选择“不需要”'
  return ''
}

export function usageChange(sheet, row, form) {
  const { expectedVersion, sourceVersionId, sourceFingerprint, sourceRevision } = sheet
  const { rawMaterialNo, rawMaterialModel, netLengthMm, grossWeightKg, netWeightG, noScrap } = form
  return {
    expectedVersion, sourceVersionId, sourceFingerprint, sourceRevision,
    parentPath: row.parentPath, originalMaterialNo: row.originalMaterialNo,
    explicitScrap: !noScrap && form.explicitScrap,
    clearNetLength: row.netLengthMm != null && netLengthMm === '',
    material: { rawMaterialNo, rawMaterialModel: rawMaterialModel.trim(),
      netLengthMm: netLengthMm || null, grossWeightKg, netWeightG, noScrap, ...(!noScrap && form.recovery) },
  }
}
