import { technicalBomQuantity } from './technicalBomQuantity.js'

function recoveryFor(scraps = []) {
  if (scraps.length !== 1) return null
  const [scrap] = scraps
  return scrap.entryMode === 'MANUAL'
    ? { scrapText: scrap.materialNo }
    : { scrapMaterialNo: scrap.materialNo }
}

export function needsInput(row) {
  return !row.rawMaterialNo || !(row.grossWeightKg > 0) || !(row.netWeightG > 0)
    || (!row.noScrap && row.scraps.length !== 1)
}

export function editUsage(row) {
  return {
    rawMaterialNo: row.rawMaterialNo,
    rawName: row.rawName,
    rawMaterialModel: row.rawModel || '',
    rawSpec: row.rawSpec,
    unit: row.unit,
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
  if (!(Number(form.grossWeightKg) > 0) || !Number.isFinite(Number(form.grossWeightKg))) return '请填写大于 0 的毛重'
  if (!(Number(form.netWeightG) > 0) || !Number.isFinite(Number(form.netWeightG))) return '请填写大于 0 的净重'
  if (Number(form.grossWeightKg) * 1000 + 1e-10 < Number(form.netWeightG)) return '毛重不能小于净重，请核对单位'
  if (!form.noScrap && !form.recovery) return '请选择或填写回收废料，不回收时请选择“不需要”'
  return ''
}

export function usageChange(sheet, row, form) {
  const { expectedVersion, sourceVersionId, sourceFingerprint, sourceRevision } = sheet
  const { rawMaterialNo, rawMaterialModel, grossWeightKg, netWeightG, noScrap } = form
  return {
    expectedVersion, sourceVersionId, sourceFingerprint, sourceRevision,
    parentPath: row.parentPath, originalMaterialNo: row.originalMaterialNo,
    explicitScrap: !noScrap && form.explicitScrap,
    material: { rawMaterialNo, rawMaterialModel: rawMaterialModel.trim(),
      grossWeightKg, netWeightG, noScrap, ...(!noScrap && form.recovery) },
  }
}
