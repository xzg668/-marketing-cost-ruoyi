import assert from 'node:assert/strict'
import { test } from 'node:test'
import { quoteOaWorkflowLabel } from '../src/utils/quoteOaWorkflowLabel.js'

const ready = { status: 'READY', totalProducts: 1, readyProducts: 1 }
test('报价员核算完成显示待提交，价格费率变化不改变保存结果状态', () => {
  for (const state of ['COSTING', 'RECOSTING', 'TECHNICAL']) {
    assert.equal(quoteOaWorkflowLabel({ state, label: '待核算' }, ready), '已核算，待提交 OA')
  }
})
test('未完成、部分完成、读取中仍保留原流程状态', () => {
  const workflow = { state: 'COSTING', label: '待核算' }
  for (const submission of [null, { totalProducts: 0, readyProducts: 0 }, { totalProducts: 2, readyProducts: 1 }]) {
    assert.equal(quoteOaWorkflowLabel(workflow, submission), '待核算')
  }
})
test('完成成本不能覆盖流程同步问题或其他办理节点', () => {
  assert.equal(quoteOaWorkflowLabel({ state: 'COSTING', label: '待核算', syncError: '未同步' }, ready), '待核算')
  assert.equal(quoteOaWorkflowLabel({ state: 'CANCELLED', label: '已取消' }, ready), '已取消')
})
test('已提交本人产品时显示可补交，其他个人办理人只显示当前进度', () => {
  const partial = { status: 'PARTIAL', personalSelection: true }
  assert.equal(quoteOaWorkflowLabel({}, partial), '部分已提交')
  assert.equal(quoteOaWorkflowLabel({}, { ...partial, resubmittableItemIds: [7, 9] }), '部分已提交，可补交或再次提交')
})

test('提交处理、未知、审批和完成显示真实提交状态', () => {
  for (const [status, label] of Object.entries({ PARTIAL: '部分已提交，等待其他事业部', PENDING: '成本提交中', UNKNOWN: 'OA 提交结果待确认', SUBMITTED: '成本审批中', COMPLETED: '已完成' })) {
    assert.equal(quoteOaWorkflowLabel({ state: 'COSTING', label: '待核算' }, { ...ready, status }), label)
  }
})

test('COSTING通知统一显示待核算，已有成本和退回原因不能覆盖节点状态', () => {
  for (const state of ['COSTING', 'RECOSTING']) {
    assert.equal(quoteOaWorkflowLabel({ state, label: '待核算' },
      { ...ready, status: 'RETURNED', canConfirm: true }), '待核算')
    assert.equal(quoteOaWorkflowLabel({ state, label: '待核算' }, ready, '待核算'), '待核算')
  }
})
