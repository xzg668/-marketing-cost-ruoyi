import test from 'node:test'
import assert from 'node:assert/strict'
import { buildReturnRequest, buildReturnReasons, canReviseReturnReason, pendingReturn, returnMessage, returnOwners, loadReturnProducts } from '../src/utils/technicalDataReturn.js'
const row = { formId: 1, taskId: 2, taskVersion: 3, productNo: 'P1', modules: [{ moduleType: 'SALARY', employeeNo: '00123' }, { moduleType: 'PACKAGE' }], selected: true, reason: ' 调整工资 ' }
const source = { ...row, oaNo: 'OA-1', accountingMonth: '2026-12', modules: [
  { moduleType: 'PACKAGE', employeeNo: '00123', recipientId: 43, submissionId: 111 },
] }
const addition = { owner: source.modules[0], products: [{ itemId: 15, fingerprint: 'a'.repeat(64) }], reason: ' 补充 C ' }

test('只追加 C 使用原技术员和提交身份，不需要退回 A 或 B', () => {
  const rows = [{ ...source, selected: false, reason: '' }]
  const cmd = buildReturnRequest(rows, 'add', addition)
  assert.deepEqual(cmd, { requestKey: 'add', targets: [], addition: {
    recipientId: 43, submissionId: 111, reason: '补充 C', checkFingerprints: { 15: 'a'.repeat(64) },
  } })
  assert.throws(() => buildReturnRequest(rows, 'empty'), /退回或追加/)
  assert.throws(() => buildReturnRequest(rows, 'old', { ...addition, owner: { ...addition.owner, submissionId: 110 } }), /原技术员/)
  assert.throws(() => buildReturnRequest(rows, 'twice', { ...addition, products: [...addition.products, ...addition.products] }), /重复/)
  assert.throws(() => buildReturnRequest(rows, 'no-reason', { ...addition, reason: ' ' }), /原因/)
  assert.throws(() => buildReturnRequest([source], 'too-many', { ...addition, products: Array(100).fill(addition.products[0]) }), /100/)
  assert.deepEqual(buildReturnReasons(rows, [{ taskId: 18, productNo: 'C' }], ' 更新原因 '), [{ taskId: 18, reason: '更新原因' }])
})
test('同一人可一起退回并追加，多人普通退回不受影响，追加须选择一人', () => {
  const second = { ...source, taskId: 3, modules: [{ ...addition.owner, recipientId: 44, submissionId: 112 }] }
  assert.equal(returnOwners([source, second]).length, 1)
  assert.equal(buildReturnRequest([source, second], 'mixed', addition).targets.length, 2)
  second.modules[0].employeeNo = '00234'
  assert.equal(returnOwners([source, second]).length, 2)
  assert.equal(buildReturnRequest([source, second], 'ordinary').targets.length, 2)
  assert.throws(() => buildReturnRequest([source, second], 'many', addition), /原技术员/)
  assert.equal(buildReturnRequest([{ ...source, selected: false }, { ...second, selected: false }],
    'choose', { ...addition, owner: second.modules[0] }).addition.recipientId, 44)
})
test('分页取同单同月待分派产品，排除其他单、月份、已分派、不可分派及重复项', async () => {
  const record = { ...source, taskStatus: 'UNASSIGNED', product: {
    oaFormItemId: 71, sourceModel: '未编码型号', modules: [{ moduleType: 'PROFILE', required: true }, { moduleType: 'PRICE' }],
  } }
  const items = [record, { ...record, oaNo: 'OA-2' }, { ...record, accountingMonth: '2025-12' },
    { ...record, taskStatus: 'SUBMITTED' }, { ...record, assigneeUserId: 16 }, { ...record, blocked: true }, record,
    { ...record, product: { ...record.product, oaFormItemId: 72, materialNo: 'C' } }]
  const pages = []
  const page = async query => {
    pages.push(query)
    return { records: items.slice(2 * (query.current - 1), 2 * query.current), size: 2, total: items.length }
  }
  const eligible = await loadReturnProducts([source], page, candidate => !candidate.blocked)
  assert.equal(pages.length, 4)
  assert.deepEqual(pages[0], { current: 1, size: 100, oaNo: 'OA-1', accountingMonth: '2026-12', taskStatus: 'UNASSIGNED' })
  assert.deepEqual(eligible.map(p => p.productNo), ['未编码型号', 'C'])
  assert.ok(eligible.every(p => !p.selected && p.modules.join() === 'PROFILE'))
  assert.deepEqual(await loadReturnProducts([source, { ...source, accountingMonth: '2026-11' }], page), [])
  assert.equal(pages.length, 4)
  assert.deepEqual(await loadReturnProducts([source], page, () => true, () => false), [])
  assert.equal(pages.length, 5)
})
test('原报价员可修正失败退回的原因，发送当前填写内容', () => {
  assert.equal(canReviseReturnReason({ status: 'RETURN_FAILED', canRetry: true, actorId: 7 }, 7), true)
  assert.deepEqual(buildReturnReasons([{ ...row, reason: ' 改为核对净损失率1% ' }]), [{ taskId: 2, reason: '改为核对净损失率1%' }])
  assert.deepEqual(buildReturnReasons([row]), [{ taskId: 2, reason: '调整工资' }])
  assert.equal(canReviseReturnReason({ status: 'RETURN_FAILED', canRetry: true, actorId: 7 }, 8), false)
  for (const status of ['SENDING', 'UNKNOWN', 'SUCCESS']) assert.equal(canReviseReturnReason({ status, canRetry: false, actorId: 7 }, 7), false)
  assert.throws(() => buildReturnReasons([{ ...row, reason: ' ' }]), /原因/)
  assert.throws(() => buildReturnReasons([{ ...row, reason: '字'.repeat(501) }]), /500/)
})
test('退回选中产品的全部补录模块，其他产品不受影响', () => {
  const value = buildReturnRequest([row, { ...row, taskId: 5, selected: false }], 'return-1')
  assert.deepEqual(value, { requestKey: 'return-1', targets: [{ taskId: 2, expectedTaskVersion: 3, modules: ['SALARY', 'PACKAGE'], reason: '调整工资' }] })
})
test('拒绝跨单、空原因和变化后的退回范围', () => {
  assert.throws(() => buildReturnRequest([row, { ...row, formId: 2 }], 'x'), /同一张/)
  assert.throws(() => buildReturnRequest([{ ...row, reason: ' ' }], 'x'), /原因/)
  assert.throws(() => buildReturnRequest([{ ...row, modules: [] }], 'x'), /范围已变化/)
})
test('处理中和未知结果禁止再次退回，明确失败可新建请求', () => {
  for (const status of ['PREPARED', 'SENDING', 'REJECT_READY', 'RETURN_FAILED', 'OA_ACCEPTED', 'UNKNOWN']) assert.equal(pendingReturn({ status }), true)
  for (const status of ['REJECTED', 'NOT_SENT', 'SUCCESS']) assert.equal(pendingReturn({ status }), false)
  assert.match(returnMessage({ status: 'REJECTED', oaResult: { errorCode: '200031', message: '查不到人员' } }), /200031/)
  assert.match(returnMessage({ status: 'UNKNOWN' }), /仍为只读/)
})
test('第一步成功第二步失败仍只读，提示具体失败步骤和OA错误', () => {
  assert.match(returnMessage({ status: 'REJECT_READY', step: 'REJECT' }), /技术员已回传.*尚未退回/)
  assert.match(returnMessage({ status: 'RETURN_FAILED', step: 'REJECT', oaResult: { errorCode: '1200308', message: '退回节点不在可选范围内' } }), /资料仍为只读.*1200308/)
  assert.match(returnMessage({ status: 'RETURN_FAILED', step: 'REJECT', oaResult: { errorCode: '1200504', message: '成本核算员已经操作' } }), /成本核算员已经操作.*1200504.*继续原退回.*重新发起退回/)
  assert.match(returnMessage({ status: 'UNKNOWN', step: 'REJECT' }), /流程退回结果尚未确认/)
})
test('人员更新未知必须由原报价员核实，节点退回未知不能提示继续发送', () => {
  assert.match(returnMessage({ status: 'UNKNOWN', step: 'PEOPLE' }), /原报价员核实OA更新成功/)
  assert.doesNotMatch(returnMessage({ status: 'UNKNOWN', step: 'REJECT' }), /可继续/)
})

test('退回成功后说明原资料可复用，不要求修改才允许提交', () => {
  const message = returnMessage({ status: 'SUCCESS' })
  assert.match(message, /退回成功.*重新提交/)
  assert.doesNotMatch(message, /待修改|修改后/)
})
