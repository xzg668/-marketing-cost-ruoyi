import { computed, ref, watch } from 'vue'
import { feeEntryScope } from '../utils/quoteProductFeeEntry.js'

// A saved sheet can be opened from current results, monthly pricing or quotation history.
export function useProductFeeAccess(enabled, identity, read) {
  const allowed = ref(false)
  const scope = computed(() => enabled() ? feeEntryScope(identity()) : null)
  watch(() => JSON.stringify(scope.value), async (_, previous, onCleanup) => {
    allowed.value = false
    if (!scope.value) return
    let current = true
    onCleanup(() => { current = false })
    const { oaNo, itemId, pricingMonth, versionId } = scope.value
    try {
      const result = await read(oaNo, itemId, { pricingMonth, versionId })
      if (current) allowed.value = result?.available === true
    } catch { /* A failed optional access check must leave the saved sheet readable. */ }
  }, { immediate: true, flush: 'sync' })
  return allowed
}
