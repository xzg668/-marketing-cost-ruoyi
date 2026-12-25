/** OA仍在报价员节点时，已保存的核算结果决定显示“待提交”。 */
export function quoteOaWorkflowLabel(workflow, submission, calculationStatus) {
  if (!workflow) return ''
  if (submission?.status === 'PENDING') return '成本提交中'
  if (submission?.status === 'UNKNOWN') return 'OA 提交结果待确认'
  if (submission?.repricing && !workflow.syncError && workflow.canCost !== false) {
    if (submission.readyProducts < submission.totalProducts) return '调价后待整单核算'
    return submission.costs.some(row => row.submittedDivisions != null) ? '本月部分已提交' : '本月成本待提交'
  }
  if (submission?.status === 'PARTIAL') {
    if (submission.resubmittableItemIds?.length) return '部分已提交，可补交或再次提交'
    return submission.personalSelection || submission.canHandle ? '部分已提交' : '部分已提交，等待其他事业部'
  }
  if (submission?.status === 'SUBMITTED') return '成本审批中'
  if (submission?.status === 'COMPLETED') return '已完成'
  if (['COSTING', 'RECOSTING'].includes(workflow.state)
      && (calculationStatus === '待核算' || submission?.status === 'RETURNED')) return '待核算'
  if (!workflow.syncError && ['COSTING', 'RECOSTING', 'TECHNICAL'].includes(workflow.state)
      && submission?.totalProducts > 0 && submission.readyProducts === submission.totalProducts) {
    return '已核算，待提交 OA'
  }
  return workflow.label
}
