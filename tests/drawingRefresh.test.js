import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canRestartDrawing, drawingInputChanged, drawingTaskLabel } from '../src/utils/drawingVerification.js'

const current = { localTaskId: 18, currentResultId: 24, taskState: 'RECEIVED', consumptionState: 'COMPLETE', differenceCount: 0 }
const workspace = { oaNo: 'Q-1', itemId: 3, accountingMonth: '2026-12', sourceVersionId: 41, current }

test('单层制造件显示层级错误，允许报价员重取，不标为已接收', () => {
  const task = { ...current, taskState: 'FAILED', consumptionState: 'NOT_READY', errorCode: 'DRAWING_HIERARCHY_INVALID' }
  assert.equal(drawingTaskLabel(task), '层级错误')
  assert.equal(canRestartDrawing(task), true)
})

test('同月新报价显示明细来源，主动重取后恢复本次接收数量', () => {
  const local = { ...current, monthlyReuse: true }
  assert.equal(drawingTaskLabel(local), '沿用本月明细')
  assert.equal(drawingTaskLabel({ ...local, receivedDetailCount: 31 }), '沿用本月31条')
  assert.equal(drawingTaskLabel({ ...current, receivedDetailCount: 31 }), '已接收31条')
  assert.equal(canRestartDrawing(local), true)
})

test('零差异、人工确认已接收和处理失败均可重新获取，处理中不重复发起', () => {
  assert.equal(canRestartDrawing(current), true)
  assert.equal(canRestartDrawing({ ...current, differenceCount: 3 }), true)
  assert.equal(canRestartDrawing({ ...current, consumptionState: 'FAILED' }), true)
  assert.equal(canRestartDrawing({ taskState: 'FAILED' }), true)
  assert.equal(canRestartDrawing({ ...current, consumptionState: 'PENDING' }), false)
  assert.equal(canRestartDrawing({ ...current, consumptionState: 'NOT_READY' }), false)
  for (const taskState of ['REQUESTING', 'WAIT_REVIEW', 'SUPERSEDED']) {
    assert.equal(canRestartDrawing({ ...current, taskState }), false)
  }
})

test('002、022 已发布同图后遗留待核对任务，允许技术换图后主动取新图，首次核对仍走原入口', () => {
  const task = { localTaskId: 376, drawingNo: 'LTF12H03-MX', taskState: 'WAIT_REVIEW', consumptionState: 'NOT_READY' }
  const prior = { ...current, drawingNo: task.drawingNo, taskState: 'SUPERSEDED' }
  const published = { ...workspace, current: task, workflowStage: 'PUBLISHED', history: [task, prior] }
  assert.equal(canRestartDrawing(task, published), true)
  assert.equal(canRestartDrawing(task, { ...published, workflowStage: 'E_DRAWING_PUBLISHED' }), true)
  for (const change of [
    { sourceVersionId: null }, { workflowStage: 'E_DRAWING_COMPOSED' }, { history: [task] },
    { history: [{ ...prior, drawingNo: 'OTHER' }] }, { history: [{ ...prior, consumptionState: 'FAILED' }] },
  ]) assert.equal(canRestartDrawing(task, { ...published, ...change }), false)
  assert.equal(canRestartDrawing({ ...task, taskState: 'REQUESTING' }, published), false)
})

test('同一产品接收新任务、确认结果或新树时重读，普通刷新与切换范围不触发', () => {
  for (const change of [{ localTaskId: 19 }, { currentResultId: 25 }, { taskState: 'FAILED' },
    { taskState: 'WAIT_REVIEW' }, { consumptionState: 'PENDING' }]) {
    assert.equal(drawingInputChanged(workspace, { ...workspace, current: { ...current, ...change } }), true)
  }
  const next = { ...workspace, sourceVersionId: 42 }
  assert.equal(drawingInputChanged(workspace, next), true)
  assert.equal(drawingInputChanged(workspace, { ...workspace, sourceReceipt: { rows: [] } }), false)
  assert.equal(drawingInputChanged(null, next), false)
  for (const change of [{ itemId: 4 }, { oaNo: 'Q-2' }, { accountingMonth: '2027-01' }]) {
    assert.equal(drawingInputChanged(workspace, { ...next, ...change }), false)
  }
})
