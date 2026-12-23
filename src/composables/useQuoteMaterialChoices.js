import { computed, ref, watch } from 'vue'

const empty = { shapeCount: 0, alternativeCount: 0, products: [] }

export function materialChoiceLabels(product) {
  const labels = []
  if (product.shapes.length) labels.push('多源物料形态')
  if (product.alternatives.length) labels.push('标准／替代料')
  return labels
}

// 只展示当前报价单最新读取的待选项，核算时由服务端按各产品的实际 BOM 再核对。
export function useQuoteMaterialChoices(detail, identity, fetchSummary, busy = () => false) {
  const choiceSummary = ref(empty)
  const choiceReadError = ref(false)
  const choicesByItem = computed(() => new Map(choiceSummary.value.products.map(item => [String(item.itemId), item])))

  watch([detail, identity], async ([quote, actor], [previous, previousActor], onCleanup) => {
    let obsolete = false
    onCleanup(() => { obsolete = true })
    const visible = quote.oaNo && quote.oaWorkflow?.canCost !== false &&
      quote.items?.some(item => !quote.monthClose?.lockedVersions?.[item.id])
    if (!visible || actor !== previousActor || quote.oaNo !== previous?.oaNo) {
      choiceSummary.value = empty
      choiceReadError.value = false
    }
    if (!visible || busy()) return
    try {
      const result = await fetchSummary(quote.oaNo)
      if (!obsolete) {
        choiceSummary.value = result
        choiceReadError.value = false
      }
    } catch {
      if (!obsolete) choiceReadError.value = true
    }
  }, { immediate: true })
  return { choiceSummary, choicesByItem, choiceReadError }
}
