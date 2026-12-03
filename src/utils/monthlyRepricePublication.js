export function monthlyRepricePublication(view) {
  const batch = view?.batch
  const status = batch?.status
  const total = batch?.totalCount ?? 0
  const successful = batch?.successCount ?? 0
  const failed = batch?.failedCount ?? 0
  const processed = successful + failed
  const finished = total > 0 && processed === total
  const percentage = finished ? 100 : total ? Math.min(99, Math.round(processed / total * 100)) : 0
  const uncalculated = Math.max(0, total - successful)
  const unresolved = batch?.unresolvedSourceCount ?? 0

  const released = Boolean(batch?.confirmedAt)
  const currentPublication = released && status === 'CONFIRMED'
    && (batch.publishedRevision == null || batch.publishedRevision === batch.resultRevision)
  const publishedCount = currentPublication && batch.publishedRevision != null ? successful : null
  const allDone = currentPublication && successful > 0 && !uncalculated && !unresolved
  const releaseLabel = allDone ? '已调价' : '部分已调价'

  const currentCheck = batch?.checkedRevision != null && batch.checkedRevision === batch.resultRevision
  const passed = currentCheck && batch.checkStatus === 'PASSED'
  const checkFailed = currentCheck && batch.checkStatus === 'FAILED'
  const validRevision = Number.isSafeInteger(batch?.resultRevision) && batch.resultRevision >= 0
  const canConfirm = successful > 0 && validRevision && !(released && batch.publishedRevision === batch.resultRevision)
    && (status === 'FAILED' || status === 'RUNNING' || status === 'WAIT_CONFIRM' && passed)
  const checking = status === 'CHECKING'
  const confirmLabel = released ? '确认本次补算调价' : '确认调价'
  const running = view?.statistics?.running > 0
  const queued = view?.statistics?.pending > 0

  let statusLabel = '未开始'
  if (released) statusLabel = releaseLabel
  else if (checkFailed) statusLabel = '检查未通过'
  else if (checking) statusLabel = '正在检查成功结果'
  else if (status === 'WAIT_CONFIRM' && passed || finished && successful > 0) statusLabel = '待确认调价'
  else if (finished) statusLabel = '本轮核算失败'
  else if (status === 'FAILED' && (running || queued)) statusLabel = running ? '正在核算' : '等待核算'
  else if (status === 'FAILED') statusLabel = '待处理'
  else if (status === 'QUEUED') statusLabel = '已受理'
  else if (status === 'RUNNING') statusLabel = '正在核算'
  else if (status === 'WAIT_CONFIRM') statusLabel = '待检查成功结果'

  const pending = { state: 'pending', label: '待执行' }
  let preparation = pending
  let calculation = pending
  if (finished) {
    // Only a successful cost proves that its BOM and prices reached calculation.
    preparation = successful === total ? { state: 'done', label: '已完成' }
      : successful > 0 ? { state: 'done', label: '已执行' } : { state: 'failed', label: '见失败明细' }
    calculation = { state: failed ? 'attention' : 'done', label: failed ? `已完成 · ${failed} 项失败` : '已完成' }
  } else if (total && (running || status === 'RUNNING' && !queued)) {
    preparation = { state: 'active', label: '随产品处理' }
    calculation = { state: 'active', label: '处理中' }
  } else if (processed > 0 || queued) {
    preparation = successful > 0 ? { state: 'active', label: '部分已执行' } : pending
    calculation = { state: 'pending', label: queued ? '等待核算' : '部分已处理' }
  } else if (status === 'FAILED') {
    preparation = { state: 'failed', label: '待核对' }
    calculation = { state: 'pending', label: '尚未完成' }
  }

  let check = { state: 'pending', label: '待核算' }
  if (currentPublication) check = { state: 'done', label: '成功结果已确认' }
  else if (passed) check = { state: 'done', label: '成功结果已检查' }
  else if (checking) check = { state: 'active', label: '正在检查成功结果' }
  else if (checkFailed) check = { state: 'failed', label: '检查未通过' }
  else if (successful > 0) check = { state: 'pending', label: '待检查成功结果' }
  else if (finished) check = { state: 'pending', label: '无成功结果可检查' }
  const steps = [
    { title: '获取历史报价产品的BOM', description: '按产品获取本次核算使用的 BOM。', ...preparation },
    { title: '准备本次调价价格', description: '按产品取适用价格和供货比例。', ...preparation },
    { title: '重新核算历史报价', description: '计算已加入本轮的产品，保留原报价结果。', ...calculation },
    { title: '生成成本对比并校验', description: '检查成功产品的成本明细及差异。', ...check },
  ]
  return { total, successful, failed, processed, percentage, uncalculated, unresolved,
    released, publishedCount, allDone, canConfirm, checking, checkFailed, steps, statusLabel, releaseLabel, confirmLabel }
}
