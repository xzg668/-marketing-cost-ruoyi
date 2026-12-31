// Display current source conclusions without changing saved responsibility, draft or approval state.
export const technicalCurrentLabels = Object.freeze({
  NOT_APPLICABLE: '不适用', AVAILABLE: '已有资料', INPUT_COMPLETE: '已填写',
  MISSING: '待填写', WAITING: '等待前置资料', NOT_CHECKED: '待检查', ERROR: '检查失败',
})
export function currentTechnicalModule(product, type) {
  const saved = product?.modules?.find(module => module.moduleType === type)
  if (['FROZEN', 'SUBMITTED', 'APPROVED'].includes(saved?.moduleStatus)) return null
  if (product?.currentCheckError) return { type, state: 'ERROR', message: '当前来源检查失败，已填资料保留，请刷新重试' }
  const check = product?.currentCheck
  if (!check || String(check.identity?.quoteItemId) !== String(product.oaFormItemId)
    || check.identity?.month !== product.accountingMonth) return null
  return check.modules?.find(module => module.type === type) || null
}
export function currentTechnicalPresentation(module) {
  if (!module) return null
  if (module.reasonCode === 'SAVED_INPUT_NEEDS_SAVE') return { label: '待保存', type: 'warning' }
  return { label: technicalCurrentLabels[module.state] || '待检查',
    type: module.state === 'ERROR' ? 'danger' : ['AVAILABLE', 'INPUT_COMPLETE', 'NOT_APPLICABLE'].includes(module.state) ? 'success' : 'warning' }
}

// One active read; background tabs stop polling and foreground return checks immediately.
export function startTechnicalSourceRefresh(refresh, enabled, {
  document: page = globalThis.document, setInterval: every = globalThis.setInterval,
  clearInterval: stop = globalThis.clearInterval,
} = {}) {
  let stopped = false, running = null, pending = false
  function check() {
    if (stopped || page.hidden || !enabled()) return Promise.resolve()
    if (running) { pending = true; return running }
    running = (async () => {
      do {
        pending = false
        if (stopped || page.hidden || !enabled()) break
        await refresh()
      } while (pending)
    })().finally(() => { running = null })
    return running
  }
  const visible = () => { if (!page.hidden) void check() }
  const timer = every(() => { if (!running) void check() }, 30000)
  page.addEventListener('visibilitychange', visible)
  return { check, stop() { stopped = true; stop(timer); page.removeEventListener('visibilitychange', visible) } }
}
