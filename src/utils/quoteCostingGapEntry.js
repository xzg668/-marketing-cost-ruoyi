// Only the navigation key goes into browser history. The row read on the detail page
// belongs to this signed-in session and may be used once, while the fresh read runs.
let pending
let sequence = 0

export function rememberQuoteGap(oaNo, row, user) {
  pending = null
  const message = row?.costingWorkspace?.lastErrorMessage || row?.workflow?.message
  if (!message || !user.userId || !oaNo || !row.id) return undefined
  const key = `${performance.timeOrigin}:${++sequence}`
  pending = {
    key, oaNo, itemId: String(row.id), userId: user.userId, unit: user.businessUnitType,
    token: user.token, product: row.materialNo || row.sunlModel || row.spec || row.productName,
    month: row.costingWorkspace?.periodMonth, message,
  }
  return { quoteGapEntry: key }
}

export function takeQuoteGap(key, oaNo, itemId, user) {
  const entry = pending
  if (!entry || !key || entry.key !== key) return null
  pending = null
  if (entry.oaNo !== oaNo || entry.itemId !== String(itemId) || entry.userId !== user.userId
    || entry.unit !== user.businessUnitType || entry.token !== user.token) return null
  return { product: entry.product, month: entry.month, message: entry.message }
}

export function costingGapMessage(result) {
  const details = (result?.priceGaps || []).map(row =>
    [row.gapMaterialCode || row.materialCode, row.materialName, row.displayMessage || row.message].filter(Boolean).join(' · '))
  for (const module of result?.technicalDataCheck?.modules || []) {
    if (module.required && ['MISSING', 'UNCONFIRMED', 'ERROR'].includes(module.availability)) details.push(module.reason)
  }
  return [...new Set([result?.message, ...details].filter(Boolean))].join('\n') || '核算资料存在缺口，请按当前步骤处理'
}
