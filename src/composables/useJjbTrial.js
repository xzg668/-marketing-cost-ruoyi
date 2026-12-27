import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { ratePercent } from '../utils/jjbSheet.js'

const expenses = new Map([
  ['MGMT_EXP', 'managementPercent'], ['SALES_EXP', 'salesPercent'], ['FIN_EXP', 'financePercent'],
])

export function trialRateField(row) {
  if (row.kind !== 'COST') return
  if (row.section === 'ORDINARY' && row.code === 'LOSS') return 'lossPercent'
  if (row.section === 'THREE_EXPENSES') return expenses.get(row.code)
}

function initialValues(sheet) {
  const values = { productProperty: sheet.header.productProperty ?? '' }
  for (const row of sheet.rows) {
    const field = trialRateField(row)
    if (field) values[field] = ratePercent(row.rate).replace(/%$/, '')
  }
  return values
}

// 临时参数完全独立于正式表。金额、增减和 Excel 都使用同一份后端试算结果。
export function useJjbTrial(source, api) {
  const active = ref(false), draft = ref({}), result = shallowRef(null)
  const loading = ref(false), exporting = ref(false), error = ref('')
  const previewFailed = ref(false)
  const available = computed(() => {
    const id = source()?.identity
    return id?.monthly && !!id.versionId && ['SUCCESS', 'CONFIRMED', 'HISTORY', 'STALE', 'VOIDED'].includes(id.status)
  })
  const display = computed(() => active.value && result.value ? result.value.sheet : source())
  const canExport = computed(() => active.value && !!result.value && !loading.value && !error.value && !exporting.value)
  // 下载失败不影响已成功的试算，打印只判断当前试算请求。
  const printNotice = computed(() => {
    if (!active.value) return ''
    if (loading.value) return '正在试算，请等待试算完成后再打印。'
    return previewFailed.value ? '财务试算失败，请重新试算成功后再打印。' : ''
  })
  let original, account, timer, generation = 0
  let submitted = {}

  function cancel() {
    clearTimeout(timer)
    generation++
    loading.value = false
    exporting.value = false
  }

  function close() {
    const interrupted = loading.value
    cancel()
    active.value = false
    if (interrupted) result.value = null
  }

  function clear() {
    close()
    original = null
    draft.value = {}
    result.value = null
    error.value = ''
  }

  watch(source, clear, { flush: 'sync' })
  onScopeDispose(clear)

  function open() {
    if (!available.value || active.value) return
    active.value = true
    if (!original || account !== api.account()) return reset()
    if (!result.value || error.value) return calculate()
  }

  function reset() {
    cancel()
    original = initialValues(source())
    account = api.account()
    draft.value = { ...original }
    result.value = null
    return calculate()
  }

  function edit(field, value) {
    cancel()
    draft.value[field] = value
    error.value = ''
    loading.value = true
    timer = setTimeout(calculate, 350)
  }

  function current(request) {
    return request === generation && active.value && account === api.account()
  }

  async function calculate() {
    if (!active.value) return
    cancel()
    const request = generation
    const identity = source().identity
    const changes = Object.fromEntries(Object.entries(draft.value)
      .filter(([field, value]) => value !== original[field]))
    error.value = ''
    loading.value = true
    try {
      if (account !== api.account()) throw Error('当前账号已变化，请刷新后试算')
      const response = await api.preview(identity, changes)
      if (!current(request)) return
      const target = response.sheet?.identity
      if (!response.previewKey || target?.versionId !== identity.versionId ||
          target.oaNo !== identity.oaNo || target.oaFormItemId !== identity.oaFormItemId) {
        throw Error('试算结果与所选成本版本不一致，请重新试算')
      }
      result.value = response
      submitted = changes
      previewFailed.value = false
    } catch (e) {
      if (request === generation) {
        previewFailed.value = true
        error.value = e.message || '财务试算失败，请重新试算'
      }
    } finally {
      if (request === generation) {
        loading.value = false
        if (account !== api.account()) clear()
      }
    }
  }

  async function exportTrial() {
    if (!canExport.value || !current(generation)) return
    const request = generation
    exporting.value = true
    try {
      await api.download(source().identity, { changes: submitted, previewKey: result.value.previewKey },
        () => current(request))
    } catch (e) {
      if (current(request)) error.value = e.message || '导出失败，请重新试算'
    } finally {
      if (request === generation) exporting.value = false
    }
  }

  return { available, active, display, draft, result, loading, exporting, error, canExport, printNotice,
    open, close, edit, reset, calculate, exportTrial }
}
