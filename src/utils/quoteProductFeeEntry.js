import { productFeeNames } from './jjbSheet.js'

function validId(value) {
  return typeof value === 'number' ? Number.isSafeInteger(value) && value > 0 : typeof value === 'string' && /^[1-9]\d*$/.test(value)
}

export function feeEntryScope(identity) {
  if (!identity || typeof identity.oaNo !== 'string' || !identity.oaNo.trim()
      || !validId(identity.oaFormItemId) || !validId(identity.versionId) || typeof identity.pricingMonth !== 'string'
      || !/^\d{4}-(0[1-9]|1[0-2])$/.test(identity.pricingMonth)) return null
  return { oaNo: identity.oaNo, itemId: String(identity.oaFormItemId), pricingMonth: identity.pricingMonth, versionId: String(identity.versionId) }
}

export function feeEntryRoute(identity, feeCode) {
  if (!feeEntryScope(identity) || !Object.hasOwn(productFeeNames, feeCode)) return null
  return { name: 'quote-product-fee',
    params: { oaNo: identity.oaNo, itemId: String(identity.oaFormItemId), feeCode },
    query: { pricingMonth: identity.pricingMonth, versionId: String(identity.versionId) } }
}

export function feeReturnRoute(identity) {
  const scope = feeEntryScope(identity)
  if (!scope) return null
  return { name: 'ingest-quote-product-costing', params: { oaNo: scope.oaNo, itemId: scope.itemId },
    query: { tab: 'COST_RUN', productFeeMonth: scope.pricingMonth } }
}

export function matchesFeeTask(scope, task) {
  const product = task?.products?.[0]
  return Boolean(product && validId(scope.taskId) && validId(scope.productId)
    && String(task.id) === String(scope.taskId) && String(product.id) === String(scope.productId)
    && task.oaNo === scope.oaNo && task.accountingMonth === scope.pricingMonth
    && String(product.oaFormItemId) === String(scope.oaFormItemId))
}

export function feeTechnicalLocation(scope, action) {
  return { path: '/collaboration/tasks', query: { oaNo: scope.oaNo, oaFormItemId: String(scope.oaFormItemId),
    accountingMonth: scope.pricingMonth, productFeeCode: scope.feeCode, productFeeVersionId: String(scope.versionId),
    ...(action === 'VIEW' && validId(scope.taskId) ? { supplement: String(scope.taskId), module: 'PROFILE' } : {}) } }
}

// Browser history only keeps the URL. The click belongs to this exact in-memory navigation.
const costingClicks = new WeakMap()
export function feeActorKey(user) {
  return user.userId && user.businessUnitType ? JSON.stringify([user.userId, user.businessUnitType]) : null
}
export async function returnForFeeCosting(router, identity, actor) {
  const target = feeReturnRoute(identity)
  if (!target || !actor) return
  const origin = router.currentRoute.value, fullPath = router.resolve(target).fullPath
  const remove = router.afterEach((to, from, failure) => {
    if (!failure && from === origin && to.fullPath === fullPath && !to.redirectedFrom) costingClicks.set(to, actor)
  })
  try { return await router.push(target) }
  finally { remove() }
}
export function takeFeeCostingClick(route, actor) {
  const owner = costingClicks.get(route)
  costingClicks.delete(route)
  return Boolean(owner && owner === actor)
}
