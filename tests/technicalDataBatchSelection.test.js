import assert from 'node:assert/strict'
import test from 'node:test'
import * as workbench from '../src/utils/technicalDataWorkbench.js'

const unassigned = {
  oaNo: 'OA-1', accountingMonth: '2026-12', taskId: 179, taskStatus: 'UNASSIGNED',
  product: { oaFormItemId: 1093, sourceModel: '型号甲', modules: [{ moduleType: 'SALARY', required: true }] },
}
const submitted = {
  oaNo: 'OA-1', accountingMonth: '2026-12', taskId: 137, taskStatus: 'SUBMITTED', assigneeName: '原技术员',
  product: { oaFormItemId: 1091, materialNo: 'P1', sourceModel: '型号乙', modules: [
    { moduleType: 'SALARY', required: true, moduleStatus: 'SUBMITTED', currentVersionId: 181, assigneeUserId: 20, assigneeName: '原技术员' },
  ] },
}
const next = { ...unassigned, taskId: null, product: { ...unassigned.product, oaFormItemId: 1094 } }
const plan = rows => workbench.workbenchBatch(rows)

test('同单待处理和已保存草稿可与新产品分组分派，确认时仍绑定原待办', () => {
  const assigned = { ...unassigned, taskStatus: 'PENDING', assigneeUserId: 20, assigneeName: '原技术员',
    redispatchRecipientId: 761, product: { ...unassigned.product, modules: [
      { moduleType: 'SALARY', required: true, moduleStatus: 'PENDING', assigneeUserId: 20 },
      { moduleType: 'PACKAGE', required: true, moduleStatus: 'READY', assigneeUserId: 20, currentVersionId: 52 },
    ] } }
  assert.equal(workbench.canDispatchWorkbenchRow(assigned), true)
  assert.equal(workbench.canReturnRow(assigned), false)
  assert.deepEqual(plan([assigned, next]).dispatch, [assigned, next])
  const preview = workbench.workbenchDispatchRow(assigned)
  assert.equal(preview.redispatchRecipientId, 761)
  assert.equal(preview.assigneeName, '原技术员')
  assert.deepEqual(preview.dispatchModuleTypes, ['SALARY', 'PACKAGE'])
  assert.equal(workbench.canDispatchCheckedRow({ ...preview, check: { modules: [], fingerprint: 'current' } }), true)
  assert.equal(workbench.canDispatchCheckedRow({ ...preview, error: '核对失败' }), false)
  assert.equal(workbench.canDispatchWorkbenchRow({ ...assigned, redispatchRecipientId: null }), false)
  assert.equal(workbench.canDispatchWorkbenchRow({ ...assigned, sourceSystem: 'QUOTE_ADMIN_DIRECT' }), false)
  assert.match(plan([assigned, submitted]).issue, /分开/)
})

test('同单多位技术员的已提交产品可一次退回，保持勾选顺序和任务编号', () => {
  const a = { ...submitted, taskId: 7 }
  const b = { ...submitted, taskId: 11, assigneeName: '另一位技术员' }
  const batch = plan([b, submitted, a])
  assert.equal(batch.mode, 'return')
  assert.deepEqual(batch.returns.map(row => row.taskId), [11, 137, 7])
  assert.deepEqual(batch.additions, [])
})

test('勾选首尾两行只走同单退回与追加，未分派行已有拒收任务也按产品行带入', () => {
  for (const rows of [[unassigned, submitted], [submitted, unassigned]]) {
    const batch = plan(rows)
    assert.equal(batch.mode, 'mixed')
    assert.equal(batch.issue, '')
    assert.deepEqual(batch.returns.map(row => row.taskId), [137])
    assert.deepEqual(batch.additions.map(row => row.product.oaFormItemId), [1093])
    assert.deepEqual(batch.dispatch, [])
    assert.equal(batch.returns.length + batch.additions.length, rows.length)
  }
})

test('普通分派和普通退回都不丢行，既可补派又可退回的行保留两个完整入口', () => {
  assert.equal(plan([]).mode, 'dispatch')
  assert.deepEqual(plan([unassigned, next]).dispatch, [unassigned, next])
  assert.equal(plan([submitted]).mode, 'return')
  assert.deepEqual(plan([submitted]).returns, [submitted])
  const both = { ...submitted, product: { ...submitted.product, modules: [
    ...submitted.product.modules,
    { ...submitted.product.modules[0], moduleType: 'SOLDER', assigneeUserId: 21 },
    { moduleType: 'PRICE', moduleStatus: 'PENDING', required: true, sourceAvailability: 'MISSING' },
  ] } }
  assert.deepEqual(plan([both]).dispatch, [both])
  assert.deepEqual(plan([both]).returns, [both])
  assert.deepEqual(plan([unassigned, both]).returns, [])
  assert.deepEqual(plan([unassigned, both]).dispatch, [unassigned, both])
  assert.deepEqual(plan([submitted, both]).returns, [submitted, both])
})

test('跨单跨月、状态变化和仍有办理人的产品不能静默退回一部分', () => {
  for (const [patch, pattern] of [
    [{ oaNo: 'OA-2' }, /同一张/], [{ accountingMonth: '2026-11' }, /月份/],
    [{ assigneeUserId: 80 }, /未分派/], [{ taskStatus: 'IN_PROGRESS' }, /未分派/],
    [{ sourceSystem: 'QUOTE_ADMIN_DIRECT' }, /未分派/],
  ]) {
    const batch = plan([submitted, { ...unassigned, ...patch }])
    assert.match(batch.issue, pattern)
    assert.deepEqual(batch.dispatch, [])
  }
})

test('仅 OA 明确拒绝且返回 1200504 时给出节点核对建议，保留原始原因', () => {
  const result = { status: 'REJECTED', message: '节点已办理', errorCode: '1200504' }
  assert.match(workbench.dispatchFailureMessage(result), /节点已办理.*1200504.*核对.*OA.*原技术员/)
  assert.doesNotMatch(workbench.dispatchFailureMessage({ ...result, status: 'UNKNOWN' }), /追加/)
  assert.equal(workbench.dispatchFailureMessage({ ...result, errorCode: 'OTHER' }), '节点已办理')
})
