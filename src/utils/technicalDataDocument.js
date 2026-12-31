import { isBomModule } from './technicalBomWorkbench.js'
import { moduleName } from './technicalDataWorkbench.js'

// 待处理项与提交使用同一次检查。分派范围只决定能否点击，退回意见不展开成九个缺项。
export function personalInputGuide(row, inputs = [], issue) {
  const links = new Map()
  const messages = new Set()
  for (const { moduleType, message } of inputs) {
    if (message) messages.add(message)
    if (!moduleType || !row.assignedModules.includes(moduleType) || !row.editableModules.includes(moduleType)) continue
    const label = isBomModule(moduleType) ? 'BOM补录' : moduleName(moduleType)
    if (!links.has(label)) links.set(label, { code: moduleType, label })
  }
  if (!messages.size && issue) messages.add(issue)
  return { links: [...links.values()], messages: [...messages] }
}

// 统计本人在这张 OA 单的本轮待办，翻页、筛选和其他人的进度都不影响提交。
export function personalPendingProductCount(document, userId) {
  if (document.progress) return document.progress.totalProducts
  return document.tasks.filter(task => {
    const modules = task.products[0].modules.filter(module => module.required
      && String(module.assigneeUserId ?? task.assigneeUserId) === String(userId))
    return modules.some(module => !['SUBMITTED', 'APPROVED'].includes(module.moduleStatus))
  }).length
}

export function technicalSubmissionMessage(document, userId) {
  const result = document.lastSubmission
  if (document.tasks.some(task => task.taskStatus === 'RETURN_PENDING')) {
    return '退回待确认，原资料已保留。请等核算员核实 OA 结果后再修改。'
  }
  if (result?.status === 'RETURNED' && !document.canSubmit) {
    const pending = document.tasks.find(task => {
      const modules = task.products[0].modules
      return modules.some(row => row.moduleType === 'PRICE' && row.requirementReasonCode === 'TECHNICAL_BOM_PRICE_FAILED')
        && modules.some(row => row.required && String(row.assigneeUserId ?? task.assigneeUserId) === String(userId)
          && ['DRAWING_BOM', 'MANUFACTURING', 'PACKAGE', 'SOLDER'].includes(row.moduleType)
          && ['RETURNED', 'READY', 'EDITING', 'PENDING'].includes(row.moduleStatus))
    })
    if (pending) return (pending.products[0].materialNo || '本产品') + ' 查价未完成。可继续修改，保存后点“检查价格”。'
  }
  if (!['PREPARED', 'SENDING', 'UNKNOWN', 'OA_ACCEPTED'].includes(result?.status)) {
    // 分派等整款办理提示没有可填写的模块，直接呈现服务端给出的后续操作。
    const notice = Object.values(document.progress?.pendingInputs || {}).flat().find(input => !input.moduleType && input.message)
    if (notice) return notice.message
    if (Object.keys(document.progress?.issues || {}).length) return '有产品未通过校验，请按对应产品的提示修改并保存。'
  }
  if (document.hasAdditions && ['SUCCESS', 'RETURNED'].includes(result?.status)) {
    return document.canSubmit ? '本轮资料已补齐，可以确认提交。未修改的资料沿用原内容。'
      : '请补齐新增产品的资料。原产品无需修改时，可直接沿用。'
  }
  const returnedMessage = document.canSubmit
    ? '本轮资料已补齐，可以重新提交。未修改的资料沿用原内容。'
    : '已退回，请核对产品下方的待处理项。'
  if (result?.status === 'RETURNED') return returnedMessage
  if (!result) return document.canSubmit ? '本人资料已补齐，可以确认提交审批。' : '请先补齐本单中本人负责的全部资料。'
  if (result.status === 'SUCCESS' && personalPendingProductCount(document, userId) > 0) {
    const returned = document.tasks.some(task => task.products[0].modules.some(module => module.required
      && String(module.assigneeUserId ?? task.assigneeUserId) === String(userId)
      && module.moduleStatus === 'RETURNED'))
    if (returned) return returnedMessage
    return document.canSubmit ? '本人本轮资料已补齐，可以确认提交审批。' : '请补齐本轮新增资料后确认提交。'
  }
  return ({ SUCCESS: '本人资料已提交，等待 OA 审批。', OA_ACCEPTED: 'OA 已受理，正在确认本地提交状态。',
    PREPARED: '本人资料正在提交，请勿重复发起。', SENDING: '本次提交正在等待 OA 结果，请勿重复发起。', UNKNOWN: 'OA 结果尚未确认，请核实原流程；资料暂为只读。',
    REJECTED: 'OA 未受理：' + (result.oaResult?.message || '请核实流程状态'),
    NOT_SENT: '本次未发送：' + (result.oaResult?.message || '请检查接口配置') })[result.status] || ''
}

export function submittedDocumentRows(document) {
  return document.tasks.map(task => ({ ...task, taskId: task.id, product: task.products[0],
    assignedModules: [], editableModules: [] }))
}
