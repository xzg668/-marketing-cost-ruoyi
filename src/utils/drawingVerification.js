export const drawingColumns = [
  ['no', '序号'], ['code', '图号'], ['name', '名称'], ['qty', '数量'], ['mat', '材料'],
  ['grade', '重要性'], ['hsf', '风险'], ['weight', '单重（g）'], ['note', '备注'],
]

export function safeDrawingUrl(value) {
  if (typeof value !== 'string') return ''
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) ? url.href : ''
  } catch { return '' }
}

export function drawingText(value) {
  if (value == null) return '未提供'
  if (value === '') return '（空）'
  return typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value)
}

export function drawingNotFound(task) {
  return task?.taskState === 'FAILED' && task.errorCode === 'PLM_NOT_FOUND' && task.currentResultId == null
}

export function drawingTaskLabel(task) {
  if (!task) return '尚未获取图库'
  if (task.errorCode === 'DRAWING_HIERARCHY_INVALID') return '层级错误'
  if (drawingNotFound(task)) return '未找到图纸'
  if (task.taskState === 'RECEIVED') {
    if (task.monthlyReuse) return task.receivedDetailCount > 0 ? `沿用本月${task.receivedDetailCount}条` : '沿用本月明细'
    return task.receivedDetailCount > 0 ? `已接收${task.receivedDetailCount}条` : '明细已接收'
  }
  return { REQUESTING: '核验中', WAIT_REVIEW: '待人工确认', RECEIVED: '明细已接收',
    FAILED: '核验失败', SUPERSEDED: '历史任务' }[task.taskState] || task.taskState
}

// 跳转只在当前任务等待确认时开放；原始差异数不会因人工确认而清零。
export function drawingEditUrl(task) {
  return task?.taskState === 'WAIT_REVIEW' ? safeDrawingUrl(task.editUrl) : ''
}

export function drawingNeedsRefresh(task) {
  return ['REQUESTING', 'WAIT_REVIEW'].includes(task?.taskState)
    || (task?.taskState === 'RECEIVED' && task.consumptionState === 'PENDING')
}

export function isPublishedDrawingStage(stage) {
  return ['PUBLISHED', 'E_DRAWING_PUBLISHED'].includes(stage)
}

export function canRestartDrawing(task, workspace) {
  // 首次核对继续原任务。已发布同图被旧版再次送核对时，技术换图后可主动重取。
  if (task?.taskState === 'WAIT_REVIEW') {
    return Boolean(workspace?.sourceVersionId && isPublishedDrawingStage(workspace.workflowStage)
      && workspace.history?.some(previous => previous.drawingNo === task.drawingNo
        && previous.taskState === 'SUPERSEDED' && previous.consumptionState === 'COMPLETE'))
  }
  return task?.taskState === 'FAILED'
    || (task?.taskState === 'RECEIVED' && ['COMPLETE', 'FAILED'].includes(task.consumptionState))
}

// 新旧任务都可能是“已接收”。同一报价行、月份下按结果与来源版本判断是否需要重读。
export function drawingInputChanged(previous, next) {
  if (!previous?.current || !next?.current || previous.oaNo !== next.oaNo
      || String(previous.itemId) !== String(next.itemId) || previous.accountingMonth !== next.accountingMonth) return false
  return previous.sourceVersionId !== next.sourceVersionId || previous.workflowStage !== next.workflowStage
    || ['localTaskId', 'currentResultId', 'taskState', 'consumptionState'].some(key => previous.current[key] !== next.current[key])
}

export function drawingDetailGroups(data, drawingNo, productGroupKey) {
  const key = drawingNo ? productGroupKey || drawingNo : ''
  return {
    current: key && data ? data[key] || null : null,
    additional: Object.entries(data || {}).filter(([group]) => group !== key),
  }
}

export function hasDrawingCode(code) {
  return Boolean(code?.replace(/\\[rn]|\s/g, ''))
}

export function drawingRowsForDisplay(rows) {
  const original = rows.map((row, index) => ({ row, sourceRowNo: index + 1 }))
  return { original, coded: original.filter(({ row }) => hasDrawingCode(row.code)) }
}

export function drawingDateTime(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).format(new Date(value))
  }
  // 后端 LocalDateTime 已按业务时区保存，不能再按浏览器所在时区偏移。
  return typeof value === 'string' ? value.replace('T', ' ').slice(0, 19) : '未提供'
}

export function drawingConsumptionLabel(task, stage) {
  if (task?.taskState !== 'RECEIVED') return ''
  if (task.consumptionState === 'FAILED') return '后续处理失败，可从已存结果继续'
  if (task.consumptionState === 'NOT_READY') return task.errorMessage || '保留历史结果'
  return { E_DRAWING_COMPOSED: 'BOM 已组好', MAPPING_PENDING: '待确认 U9 料号',
    E_DRAWING_PUBLISHED: 'BOM 已就绪' }[stage] || (task.consumptionState === 'COMPLETE' ? '来源已导入，继续检查报价资料' : '等待导入和物料匹配')
}

export function drawingResultLabel(result) {
  return result?.eventType === 'MANUAL_CONFIRMATION' ? '人工已确认' : '首次核验'
}
