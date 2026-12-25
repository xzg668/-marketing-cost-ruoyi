import { createUuid } from '../utils/uuid.js'
import { computed, onScopeDispose, ref, watch } from 'vue'

export const COST_SUBMISSION_REMINDER = '请核对勾选范围和成本。OA 将按当前办理权限接收本次提交。'
export const REVIEW_REMARK_LIMIT = 200

export function validateReviewRemark(value) {
  const remark = typeof value === 'string' ? value.trim() : ''
  if (!remark) return '请填写评审意见'
  if ([...remark].length > REVIEW_REMARK_LIMIT) return `评审意见最多填写 ${REVIEW_REMARK_LIMIT} 字`
  return true
}

export function canResubmit(state) {
  return !!state?.resubmittableItemIds?.length && ['PARTIAL', 'SUBMITTED'].includes(state.status)
}

export function requiresProductSelection(state) {
  return state?.multiDivision || state?.personalSelection || canResubmit(state)
}

export function awaitingNewCosts(state) {
  return !!state?.repricing && state.readyProducts === 0
}

export function canPickCost(state, itemId) {
  if (canResubmit(state) && state.resubmittableItemIds.includes(itemId)) return true
  if (state?.repricing?.previousItemIds.includes(itemId)) return false
  return state?.canHandle || canResubmit(state)
}

export function repricingReminder(state) {
  if (!state?.repricing) return ''
  const { closedMonth, closedProducts, previousItemIds } = state.repricing
  const { periodMonth, totalProducts, readyProducts } = state
  if (readyProducts < totalProducts) {
    const progress = readyProducts > 0 ? `本月已核算 ${readyProducts}/${totalProducts} 款。` : ''
    const repeat = previousItemIds.length && !readyProducts ? '上期已交的产品也要重新核算并提交 OA。' : ''
    return `${closedMonth} 结账时仅 ${closedProducts}/${totalProducts} 款有成本。${periodMonth} 调价已生效。${progress}请点「整单核算」，确保全部 ${totalProducts} 款都按新价核算。${repeat}`
  }
  const pending = state.costs.filter(row => row.submittedDivisions == null).length
  return `${totalProducts} 款均已按 ${periodMonth} 核算，还有 ${pending} 款新成本待提交 OA。请各报价员核对并提交本人负责的产品。`
}

export function submissionCounts(state, products) {
  const selected = new Set(products.map(product => product.itemId))
  const remaining = state.costs.filter(row => row.submittedDivisions == null && !selected.has(row.itemId)).length
  const repeated = products.filter(row => state.resubmittableItemIds?.includes(row.itemId)).length
  return { remaining, repeated, added: products.length - repeated }
}

/** 从整张明细取选择，搜索或排序不会改变本次范围。金额、原行号及接收人由服务端确定。 */
export function submissionProducts(state, selected, months) {
  const open = state.costs.filter(row => row.submittedDivisions == null)
  const own = canResubmit(state) ? new Set(state.resubmittableItemIds) : new Set()
  const rows = requiresProductSelection(state)
    ? state.costs.filter(row => selected.has(String(row.itemId)) && (row.submittedDivisions == null || own.has(row.itemId)))
    : open
  if (!rows.length) throw new Error('请勾选本次负责的产品')
  if (state.repricing && rows.some(row => !canPickCost(state, row.itemId))) {
    throw new Error('上期已交的产品只能由原报价员按本月成本再次提交')
  }
  if (state.multiDivision) {
    const next = state.nextQuoters.length
    const remaining = open.length - rows.filter(row => row.submittedDivisions == null).length
    if (!next && remaining) throw new Error('您是最后一位报价员，请勾选所有剩余产品')
    if (remaining < next) throw new Error('剩余产品不足以分给其他报价员，请核对本次勾选范围')
  }
  return rows.map(row => {
    const name = '第 ' + row.sourceRowIndex + ' 行' + (row.productCode ? '（' + row.productCode + '）' : '')
    if (row.status !== 'READY') throw new Error(name + '尚未完成核算，请先核算')
    if (!state.validityMonths?.length) return { itemId: row.itemId }
    const validMonth = months[row.itemId]
    if (!state.validityMonths.includes(validMonth)) throw new Error(name + '请选择成本有效期')
    return { itemId: row.itemId, validMonth }
  })
}

export function useQuoteFinalSubmission(oaNo, api) {
  const state = ref(null)
  const loading = ref(false)
  const confirming = ref(false)
  const sending = ref(false)
  const error = ref('')
  const selected = ref(new Set())
  const months = ref({})
  let generation = 0
  let readId = 0
  let pendingRequest = null
  let reviewDraft = ''
  const canSubmit = computed(() => (canResubmit(state.value) || state.value?.canHandle === true && state.value.canConfirm) &&
    !awaitingNewCosts(state.value) &&
    !confirming.value && !loading.value && !sending.value && !error.value)
  const costsByItem = computed(() => new Map((state.value?.costs || []).map(row => [String(row.itemId), row])))

  function resetChoices(next) {
    pendingRequest = null
    reviewDraft = ''
    selected.value.clear()
    months.value = canResubmit(next)
      ? Object.fromEntries(next.costs.filter(row => next.resubmittableItemIds.includes(row.itemId) && row.validMonth != null)
        .map(row => [row.itemId, row.validMonth]))
      : {}
  }

  function select(id, checked) {
    if (checked) selected.value.add(String(id))
    else selected.value.delete(String(id))
  }

  async function refresh() {
    const scope = generation, id = ++readId, number = oaNo.value
    if (!number) return
    loading.value = true
    try {
      const next = await api.fetch(number)
      if (scope !== generation || id !== readId) return
      if (next.periodMonth !== state.value?.periodMonth || next.submissionId !== state.value?.submissionId
          || canResubmit(next) !== canResubmit(state.value)
          || next.status === 'RETURNED' && state.value?.status !== 'RETURNED') resetChoices(next)
      state.value = next
      error.value = ''
    } catch (failure) {
      if (scope === generation && id === readId) {
        state.value = null
        error.value = failure?.message || '成本提交状态读取失败，请刷新重试'
      }
    } finally { if (scope === generation && id === readId) loading.value = false }
  }

  async function submit(confirmSelection) {
    if (!canSubmit.value) return null
    const scope = generation, number = oaNo.value, current = state.value
    const products = submissionProducts(current, selected.value, months.value)
    confirming.value = true
    let remark
    try {
      const input = await confirmSelection(current, products, reviewDraft)
      if (input == null) return null
      const result = validateReviewRemark(input)
      if (result !== true) throw new Error(result)
      remark = input.trim()
    } finally { if (scope === generation) confirming.value = false }
    if (scope !== generation || !canSubmit.value || current.fingerprint !== state.value.fingerprint
        || current.submissionId !== state.value.submissionId || canResubmit(current) !== canResubmit(state.value)) {
      throw new Error('本次成本或办理人已变化，请重新核对')
    }
    reviewDraft = remark
    sending.value = true
    readId++
    try {
      if (!pendingRequest || pendingRequest.fingerprint !== current.fingerprint
          || pendingRequest.remark !== remark
          || JSON.stringify(pendingRequest.products) !== JSON.stringify(products)) {
        pendingRequest = { fingerprint: current.fingerprint, periodMonth: current.periodMonth, requestKey: createUuid(), products, remark }
        if (canResubmit(current)) pendingRequest.resubmitOf = current.submissionId
      }
      const next = await api.submit(number, pendingRequest)
      if (scope !== generation) return null
      readId++
      loading.value = false
      state.value = next
      pendingRequest = null
      if (!['REJECTED', 'NOT_SENT'].includes(next.status) && !(canResubmit(next) && next.error)) resetChoices(next)
      error.value = ''
      return next
    } catch (failure) {
      if (scope !== generation) return null
      await refresh()
      throw failure
    } finally { if (scope === generation) sending.value = false }
  }

  watch(oaNo, () => {
    generation++; readId++; resetChoices()
    state.value = null; error.value = ''; loading.value = false; confirming.value = false; sending.value = false
    refresh()
  }, { immediate: true, flush: 'sync' })
  onScopeDispose(() => { generation++; readId++ })
  return { state, loading, sending, error, canSubmit, costsByItem, selected, months, select, refresh, submit }
}
