import { technicalBomQuantity } from './technicalBomQuantity.js'

// 原图行标识决定组分的位置，历史料号只用于取回每份用量。
export function editableRecipeGroups(state) {
  return (state?.items || []).filter(row => row.canModify && row.processingState !== 'EXCLUDED'
    && row.recipeComponents?.length === 2).map(row => ({
    sourceNodeId: row.sourceNodeId, rowNo: row.sourceRowNo, name: row.sourceName,
    portions: row.quantity, pending: row.processingState === 'RECIPE_NEEDED',
    components: row.recipeComponents.map(part => ({
      ...part, quantityPerParent: technicalBomQuantity(part.quantityPerParent),
    })),
  }))
}

function version(state) {
  return { expectedTaskVersion: state.taskVersion, expectedSourceVersionId: state.sourceVersionId }
}

export function referenceParams(state, groups) {
  const parts = groups.flatMap(group => group.components)
  const codes = parts.map(part => part.materialNo)
  if (![2, 4].includes(parts.length) || parts.some(part => !part.materialNo || !part.unit)
    || new Set(codes).size !== codes.length) return null
  return { ...version(state), accountingMonth: state.accountingMonth,
    sourceNodeIds: groups.map(group => group.sourceNodeId).join(','), materialNos: codes.join(',') }
}

export function referenceChoices(rows, model) {
  const series = model?.trim().toUpperCase().match(/^[A-Z]+/)?.[0]
  if (!series) return rows
  const sameSeries = row => row.productModel?.toUpperCase().startsWith(series) ? 1 : 0
  return [...rows].sort((a, b) => sameSeries(b) - sameSeries(a))
}

export function applyUsage(groups, choice) {
  const parts = groups.flatMap(group => group.components)
  if (parts.some(part => !choice.quantities[part.materialNo])) throw new Error('成品用量不完整，请重新选择')
  for (const part of parts) part.quantityPerParent = technicalBomQuantity(choice.quantities[part.materialNo])
}

export function usageRequest(state, groups) {
  return { ...version(state), groups: groups.map(group => ({
    sourceNodeId: group.sourceNodeId,
    components: group.components.map(({ model, materialNo, unit, quantityPerParent, candidates }) => {
      if (!materialNo && candidates.length) throw new Error('请选择 ' + model + ' 对应的采购料号')
      if (!unit?.trim()) throw new Error('请填写 ' + model + ' 的采购单位')
      const value = quantityPerParent.trim()
      if (!/^\d{1,12}(?:\.\d{1,8})?$/.test(value) || Number(value) <= 0)
        throw new Error('请填写 ' + model + ' 的每份用量，须大于零，最多 8 位小数')
      return { model, materialNo, unit: unit.trim(), quantityPerParent: value }
    }),
  })) }
}
