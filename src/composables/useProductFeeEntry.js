import { onScopeDispose, ref, watch } from 'vue'

export function useProductFeeEntry(target, read, request) {
  const access = ref(null), loading = ref(false), error = ref('')
  let generation = 0
  async function run(operation) {
    const ticket = ++generation, current = target.value
    error.value = ''
    if (!current) {
      access.value = null; loading.value = false; error.value = '补录链接缺少有效的产品、核算月份、版本或费用项'
      return
    }
    loading.value = true
    try {
      const result = await operation(current.params.oaNo, current.params.itemId, current.query)
      if (ticket !== generation) return
      access.value = result
      if (!result?.available) error.value = result?.reason || '此成本版本当前不能办理费用补录'
    } catch (failure) {
      if (ticket === generation) error.value = failure.message || '费用资料读取失败，请刷新办理状态'
    } finally { if (ticket === generation) loading.value = false }
  }
  function reload() {
    access.value = null
    return run(read)
  }
  function start() {
    if (!loading.value && access.value?.available && access.value.action === 'REQUEST') return run(request)
  }
  watch(target, reload, { immediate: true, flush: 'sync' })
  onScopeDispose(() => { generation++ })
  return { access, loading, error, start, reload }
}
