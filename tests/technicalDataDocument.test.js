import test from 'node:test'
import assert from 'node:assert/strict'
import { personalInputGuide, personalPendingProductCount, submittedDocumentRows, technicalSubmissionMessage } from '../src/utils/technicalDataDocument.js'

const module = (assigneeUserId, moduleStatus, required = true) => ({ assigneeUserId, moduleStatus, required })
const task = (id, modules) => ({ id, assigneeUserId: 7, products: [{ modules }] })
test('一次分派后按本人本轮待办计数，退回一款只提交一款', () => {
  const document = { tasks: [1, 2, 3].map(id => task(id, [module(7, 'READY')])),
    progress: { totalProducts: 3, readyTaskIds: [1, 2, 3], issues: {} }, canSubmit: true }
  assert.equal(personalPendingProductCount(document, 7), 3)
  assert.match(technicalSubmissionMessage(document, 7), /本人资料已补齐/)
  document.lastSubmission = { status: 'RETURNED' }
  document.progress = { totalProducts: 1, readyTaskIds: [2], issues: {} }
  assert.equal(personalPendingProductCount(document, 7), 1)
  assert.match(technicalSubmissionMessage(document, 7), /重新提交/)
  document.progress = { totalProducts: 1, readyTaskIds: [], issues: { 2: '来源已变化' } }
  document.canSubmit = false
  assert.match(technicalSubmissionMessage(document, 7), /校验/)
  document.lastSubmission = { status: 'SENDING' }
  assert.match(technicalSubmissionMessage(document, 7), /等待 OA/)
})
test('原表单提示填新增产品，已填内容可原样沿用，发送结果未知仍需核实', () => {
  const document = { lastSubmission: { status: 'SUCCESS' }, tasks: [], hasAdditions: true, canSubmit: false }
  assert.match(technicalSubmissionMessage(document, 7), /补齐新增产品.*沿用/)
  document.lastSubmission.status = 'RETURNED'
  document.canSubmit = true
  assert.match(technicalSubmissionMessage(document, 7), /确认提交.*沿用/)
  document.lastSubmission.status = 'UNKNOWN'
  assert.match(technicalSubmissionMessage(document, 7), /暂为只读/)
})
test('本单待提交数量只统计自己的产品，不等待另一个技术员', () => {
  const document = { tasks: [task(1, [module(7, 'READY'), module(8, 'PENDING')]), task(2, [module(7, 'SUBMITTED')]), task(3, [module(8, 'PENDING')])] }
  assert.equal(personalPendingProductCount(document, 7), 1)
  assert.equal(personalPendingProductCount(document, '7'), 1)
  assert.equal(personalPendingProductCount(document, 8), 2)
})
test('退回后只提示自己待重新提交的产品，保留他人审批状态', () => {
  const document = { lastSubmission: { status: 'SUCCESS' }, tasks: [task(1, [module(7, 'APPROVED'), module(8, 'RETURNED')])] }
  assert.equal(personalPendingProductCount(document, 7), 0)
  assert.equal(technicalSubmissionMessage(document, 7), '本人资料已提交，等待 OA 审批。')
  assert.match(technicalSubmissionMessage(document, 8), /待处理/)
})
test('上一批已提交、本轮只退一款，保存并校验通过后不能仍提示待修改', () => {
  const document = { lastSubmission: { status: 'SUCCESS' }, canSubmit: true,
    progress: { totalProducts: 1, readyTaskIds: [2], issues: {} },
    tasks: [task(1, [module(7, 'SUBMITTED')]), task(2, [module(7, 'READY'), module(7, 'RETURNED')])] }
  assert.match(technicalSubmissionMessage(document, 7), /可以重新提交/)
})
test('无独立模块负责人时使用任务负责人，非补录板块不计入提交', () => {
  const document = { tasks: [task(1, [module(null, 'READY'), module(7, 'PENDING', false)]), task(2, [module(7, 'APPROVED')])] }
  assert.equal(personalPendingProductCount(document, 7), 1)
})
test('追加补录不能显示成退回修改，待填写和已补齐分别提示', () => {
  const document = { lastSubmission: { status: 'SUCCESS' }, canSubmit: false,
    tasks: [task(1, [module(7, 'SUBMITTED'), module(7, 'PENDING')])] }
  assert.equal(technicalSubmissionMessage(document, 7), '请补齐本轮新增资料后确认提交。')
  document.tasks[0].products[0].modules[1].moduleStatus = 'READY'
  document.canSubmit = true
  assert.equal(technicalSubmissionMessage(document, 7), '本人本轮资料已补齐，可以确认提交审批。')
})
test('固定提交版本只能生成只读列表，不改变原始提交数据', () => {
  const document = { tasks: [task(1, [module(7, 'SUBMITTED')])] }
  const rows = submittedDocumentRows(document)
  assert.equal(rows[0].taskId, 1)
  assert.equal(rows[0].product, document.tasks[0].products[0])
  assert.deepEqual(rows[0].editableModules, [])
  assert.equal(document.tasks[0].taskId, undefined)
})
test('失败和结果不明不能显示为已提交', () => {
  for (const status of ['REJECTED', 'NOT_SENT', 'UNKNOWN', 'SENDING', 'OA_ACCEPTED']) {
    assert.doesNotMatch(technicalSubmissionMessage({ tasks: [], lastSubmission: { status } }, 7), /本人资料已提交/)
  }
})
test('OA 退回待确认时优先提示核算员处理，不再把上一次提交显示为当前审批', () => {
  const document = { tasks: [{ taskStatus: 'RETURN_PENDING' }, { taskStatus: 'SUBMITTED' }],
    progress: { totalProducts: 0, readyTaskIds: [], issues: {} }, canSubmit: false, lastSubmission: { status: 'SUCCESS' } }
  const message = technicalSubmissionMessage(document, 7)
  assert.match(message, /退回待确认.*原资料.*核算员/)
  assert.doesNotMatch(message, /等待 OA 审批/)
})
test('退回后是否能交以当前校验为准，允许不做修改', () => {
  const document = { lastSubmission: { status: 'RETURNED' }, tasks: [task(1, [module(7, 'RETURNED')])] }
  assert.match(technicalSubmissionMessage(document, 7), /已退回.*待处理/)
  assert.doesNotMatch(technicalSubmissionMessage(document, 7), /待修改|修改保存后/)
  document.canSubmit = true
  assert.match(technicalSubmissionMessage(document, 7), /可以重新提交.*(无需修改|无需保存|未修改|原资料)/)
  assert.doesNotMatch(technicalSubmissionMessage(document, 7), /已提交|等待 OA 审批/)
})

test('退回后查价失败显示产品与恢复入口，已能提交不再提示待修改', () => {
  const row = task(1, [{ ...module(7, 'RETURNED'), moduleType: 'PACKAGE' },
    { ...module(null, 'PENDING', false), moduleType: 'PRICE', requirementReasonCode: 'TECHNICAL_BOM_PRICE_FAILED' }])
  row.products[0].materialNo = 'A019'
  const doc = { lastSubmission: { status: 'RETURNED' }, tasks: [row], canSubmit: false }
  assert.match(technicalSubmissionMessage(doc, 7), /A019.*检查价格/)
  assert.doesNotMatch(technicalSubmissionMessage(doc, 8), /检查价格/)
  doc.canSubmit = true
  assert.match(technicalSubmissionMessage(doc, 7), /可以重新提交/)
})

test('只展示本人本轮未完成项，两个 BOM 模块共用一个入口，填完不再列为缺项', () => {
  const row = { assignedModules: ['DRAWING_BOM', 'MANUFACTURING', 'PACKAGE', 'AUXILIARY', 'SOLDER'],
    editableModules: ['DRAWING_BOM', 'MANUFACTURING', 'PACKAGE', 'SOLDER'] }
  const pending = ['DRAWING_BOM', 'MANUFACTURING', 'PACKAGE', 'SOLDER'].map(moduleType => ({ moduleType }))
  const guide = personalInputGuide(row, pending)
  assert.deepEqual(guide.links.map(link => link.label), ['BOM补录', '包装', '焊料'])
  assert.equal(guide.links[0].code, 'DRAWING_BOM')
  assert.deepEqual(personalInputGuide(row, pending.slice(2)).links.map(link => link.code), ['PACKAGE', 'SOLDER'])
  assert.deepEqual(personalInputGuide(row, []), { links: [], messages: [] })
})

test('九个模块分别可定位，退回意见和只读校验不产生额外的可编辑入口', () => {
  for (const moduleType of ['PROFILE', 'DRAWING_BOM', 'MANUFACTURING', 'PACKAGE', 'AUXILIARY', 'SOLDER', 'SALARY', 'NET_LOSS', 'PRICE']) {
    const row = { assignedModules: [moduleType], editableModules: [moduleType] }
    assert.equal(personalInputGuide(row, [{ moduleType }]).links[0].code, moduleType)
  }
  const row = { assignedModules: ['PROFILE', 'PACKAGE'], editableModules: ['PROFILE', 'SALARY'] }
  const guide = personalInputGuide(row, [{ moduleType: 'PACKAGE', message: '引用已变化' },
    { moduleType: 'SALARY' }, { message: '退回意见：核对接管重量' }, { moduleType: 'PROFILE', message: '请确认板片材质' }])
  assert.deepEqual(guide.links, [{ code: 'PROFILE', label: '产品资料' }])
  assert.deepEqual(guide.messages, ['引用已变化', '退回意见：核对接管重量', '请确认板片材质'])
  assert.deepEqual(personalInputGuide(row, undefined, '旧版校验提示').messages, ['旧版校验提示'])
})
test('改派待确认时原办理人看到后端整款提示，保留提交和退回回执的优先级', () => {
  const notice = '分派结果待确认，已保存的资料会保留。请核实 OA 结果后刷新。'
  const pending = [{ moduleType: null, message: notice }]
  const doc = { tasks: [task(1, [module(7, 'READY')])], canSubmit: false, progress: { pendingInputs: { 1: pending } } }
  assert.equal(technicalSubmissionMessage(doc, 7), notice)
  assert.deepEqual(personalInputGuide({ assignedModules: ['PROFILE'], editableModules: [] }, pending),
    { links: [], messages: [notice] })
  doc.lastSubmission = { status: 'UNKNOWN' }
  assert.match(technicalSubmissionMessage(doc, 7), /OA 结果尚未确认/)
  doc.tasks[0].taskStatus = 'RETURN_PENDING'
  assert.match(technicalSubmissionMessage(doc, 7), /退回待确认/)
  doc.tasks[0].taskStatus = 'IN_PROGRESS'
  doc.progress.pendingInputs = {}
  doc.lastSubmission = null
  doc.canSubmit = true
  assert.match(technicalSubmissionMessage(doc, 7), /可以确认提交/)
})
