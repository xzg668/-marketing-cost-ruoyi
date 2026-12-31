import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'
import { TECHNICAL_DATA_MODULES, canDispatchCheckedRow, dispatchPreviewModules, dispatchFailureMessage } from '../src/utils/technicalDataWorkbench.js'
import { technicalDataPersonLabel, technicalPersonKey } from '../src/utils/technicalDataPeople.js'

const source = fs.readFileSync(new URL('../src/components/technical-data/TechnicalDataDispatchDialog.vue', import.meta.url), 'utf8')
const { descriptor } = parse(source)
const script = compileScript(descriptor, { id: 'dispatch-test' }).content
  .replace(/^import .+ from .+$/gm, '').replace('export default', 'return')
const renderer = Vue.createRenderer({
  createComment: () => ({}), insert: () => {}, remove: () => {},
  parentNode: () => null, nextSibling: () => null,
})

const a = { userId: 888, name: '甲', employeeNo: 'A' }, b = { userId: 777, name: '乙', employeeNo: 'B' }
async function mount(publish, defaultPeople = [a], count = 1, defaultOwners = [], businessUnitType = 'HOUSEHOLD', products = {}, lookup = () => null) {
  const events = [], sent = [], storage = new Map()
  const row = { id: 6, oaNo: 'FI-SC-006-20261029-002', materialNo: '1145100050625', costingWorkspace: { periodMonth: '2026-10' } }
  const dependencies = {
    computed: Vue.computed, ref: Vue.ref, watch: Vue.watch,
    TECHNICAL_DATA_MODULES, canDispatchCheckedRow, dispatchPreviewModules, dispatchFailureMessage, technicalDataPersonLabel, technicalPersonKey, TechnicalDataPersonSelect: {},
    createUuid: () => 'dispatch-test-request', useUserStore: () => ({ userId: 1, businessUnitType }),
    sessionStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    ElMessage: { success: message => events.push(['message', message]) },
    checkTechnicalDataSources: async (id, month) => ({ accountingMonth: products[id]?.checkedMonth ?? month, fingerprint: 'checked', modules: [
      { moduleType: 'PRICE', required: true, availability: 'MISSING' },
    ] }),
    queryDispatchReceipt: lookup,
    publishTechnicalDataTasks: async command => { sent.push(command); return publish() },
  }
  const component = new Function(...Object.keys(dependencies), script)(...Object.values(dependencies))
  component.render = () => null
  const rows = Array.from({ length: count }, (_, index) => ({ ...row, id: row.id + index, defaultOwner: defaultOwners[index], ...products[row.id + index] }))
  const app = renderer.createApp(component, { modelValue: false, rows, defaultPeople,
    'onUpdate:modelValue': value => events.push(['open', value]), onDispatched: () => events.push(['refresh']) })
  const instance = app.mount({}).$
  instance.props.modelValue = true
  await Vue.nextTick(); await Promise.resolve(); await Vue.nextTick()
  return { app, state: instance.setupState, events, sent, storage }
}

const sharedLoss = { moduleType: 'NET_LOSS', status: 'SUBMITTED', sourceTaskId: 61, sourceVersionId: 66 }
const profileGap = { moduleType: 'PROFILE', required: true, availability: 'MISSING', reasonCode: 'PRODUCT_PROPERTY_MISSING' }
const coveredLoss = { moduleType: 'NET_LOSS', required: false, availability: 'AVAILABLE', reasonCode: 'SHARED_MODULE_SUBMITTED' }

test('同单全选后排除已交行，四款沿用原人和一款上月待分派一起确认，月份逐款传递', async () => {
  const products = Object.fromEntries([6, 7, 8, 9].map(id => [id, {
    redispatchRecipientId: 100 + id, assigneeUserId: a.userId, assigneeName: a.name, dispatchModuleTypes: ['SOLDER'],
  }]))
  products[10] = { costingWorkspace: { periodMonth: '2026-09' } }
  const { app, state, sent } = await mount(async () => ({ oaResult: { status: 'SUCCESS' } }),
    [a], 5, Array(5).fill(a.userId), 'COMMERCIAL', products)
  try {
    assert.equal(state.canPublish, true, state.error)
    await state.publish()
    assert.equal(sent.length, 1)
    assert.equal(sent[0].accountingMonth, undefined)
    assert.deepEqual(sent[0].oaFormItemIds, [6, 7, 8, 9, 10])
    assert.deepEqual(sent[0].productAccountingMonths, {
      6: '2026-10', 7: '2026-10', 8: '2026-10', 9: '2026-10', 10: '2026-09',
    })
    assert.deepEqual(sent[0].redispatchRecipients, { 6: 106, 7: 107, 8: 108, 9: 109 })
    assert.equal(sent[0].assigneeUserId, a.userId)
  } finally { app.unmount() }
})

test('重查返回的月份与所选任务不符时，不能把上月产品改派到本月', async () => {
  const { app, state, sent } = await mount(async () => ({}), [a], 2, [a.userId, a.userId], 'COMMERCIAL', {
    6: { costingWorkspace: { periodMonth: '2026-09' }, checkedMonth: '2026-10' },
  })
  try {
    assert.equal(state.canPublish, false)
    await state.publish()
    assert.equal(sent.length, 0)
    assert.match(state.error, /月份/)
  } finally { app.unmount() }
})

test('原人再次发起、改派草稿和新产品可一次确认，只向在办行传原接收记录', async () => {
  const open = { assigneeUserId: a.userId, assigneeName: a.name, dispatchModuleTypes: ['PROFILE', 'PACKAGE'] }
  const { app, state, sent } = await mount(async () => ({ oaResult: { status: 'SUCCESS' } }),
    [a, b], 3, [a.userId, b.userId, b.userId], 'COMMERCIAL', {
      6: { ...open, redispatchRecipientId: 202 }, 7: { ...open, redispatchRecipientId: 203 },
    })
  try {
    assert.equal(state.canPublish, true, state.splitIssue)
    await state.refresh()
    await state.publish()
    assert.equal(sent.length, 1)
    assert.deepEqual(sent[0].redispatchRecipients, { 6: 202, 7: 203 })
    assert.deepEqual(sent[0].productAssignees, { 6: 888, 7: 777, 8: 777 })
    assert.deepEqual(sent[0].oaFormItemIds, [6, 7, 8])
  } finally { app.unmount() }
})

test('再次分派被 OA 拒绝或未收到回执时说明原待办状态，不引导去追加已分派产品', async () => {
  for (const status of ['REJECTED', 'UNKNOWN']) {
    const { app, state, sent } = await mount(async () => ({
      oaResult: { status, errorCode: '1200504', message: '节点未确认' },
    }), [b], 1, [b.userId], 'COMMERCIAL', {
      6: { redispatchRecipientId: 202, assigneeUserId: a.userId, assigneeName: a.name, dispatchModuleTypes: ['PACKAGE'] },
    })
    try {
      await state.publish()
      assert.equal(sent.length, 1)
      assert.match(state.error, /节点未确认/)
      assert.doesNotMatch(state.error, /只追加产品/)
      if (status === 'REJECTED') assert.match(state.error, /1200504.*原负责人.*草稿/)
      else assert.match(state.error, /等待.*不要重复/)
    } finally { app.unmount() }
  }
})

test('商用产品资料待补且净损失率已提交，核对后仍分派这一款并带上检查指纹', async () => {
  const { app, state, sent } = await mount(async () => ({ oaResult: { status: 'SUCCESS' } }), [a], 1, [a.userId], 'COMMERCIAL')
  try {
    const row = state.previews[0]
    row.check.modules = [profileGap, coveredLoss]
    row.check.sharedModules = [sharedLoss]
    assert.deepEqual(state.missingModules(row).map(module => module.moduleType), ['PROFILE'])
    assert.equal(state.dispatchRows.length, 1)
    assert.equal(state.splitIssue, '')
    assert.equal(state.canPublish, true)
    await state.publish()
    assert.equal(sent.length, 1)
    assert.deepEqual(sent[0].oaFormItemIds, [6])
    assert.deepEqual(sent[0].checkFingerprints, { 6: 'checked' })
    assert.equal(sent[0].assigneeUserId, a.userId)
    assert.deepEqual(sent[0].moduleAssignees, {})
  } finally { app.unmount() }
})

test('两人分派时已覆盖一项保留原分工，整款补齐后不能只发另一款', async () => {
  const { app, state, sent } = await mount(async () => ({ oaResult: { status: 'SUCCESS' } }), [a, b], 2, [a.userId, b.userId], 'COMMERCIAL')
  try {
    const check = state.previews[1].check
    check.modules = [profileGap, coveredLoss]
    check.sharedModules = [sharedLoss]
    assert.equal(state.canPublish, true)
    assert.deepEqual(state.counts.map(p => p.count), [1, 1])
    check.modules = [coveredLoss]
    await state.publish()
    assert.equal(state.canPublish, false)
    assert.deepEqual(sent, [])
    check.modules = [profileGap, coveredLoss]
    await state.publish()
    assert.deepEqual(sent[0].productAssignees, { 6: a.userId, 7: b.userId })
  } finally { app.unmount() }
})

test('已有来源不能重复指定负责人，来源核验失败或已变化时不发起分派', async () => {
  const { app, state, sent } = await mount(async () => ({ oaResult: { status: 'SUCCESS' } }))
  try {
    const check = state.previews[0].check
    check.modules = [profileGap, { ...coveredLoss, required: true }]
    check.sharedModules = [sharedLoss]
    assert.deepEqual(state.assignableModules.map(m => m.code), ['PROFILE'])
    check.modules = [profileGap, coveredLoss]
    for (const status of ['ERROR', 'SOURCE_CHANGED']) {
      check.sharedModules = [{ ...sharedLoss, status }]
      await state.publish()
      assert.equal(state.canPublish, false)
    }
    assert.deepEqual(sent, [])
  } finally { app.unmount() }
})

test('列表已分好的两款和一款直接确认，重查资料保留分工，有失效行不能少发', async () => {
  const { app, state, sent } = await mount(async () => ({ oaResult: { status: 'SUCCESS' } }),
    [a, b], 3, [a.userId, a.userId, b.userId])
  try {
    assert.equal(state.reviewing, true)
    assert.equal(state.canPublish, true)
    assert.equal(sent.length, 0)
    state.previews[0].check.sharedModules = [{ moduleType: 'PRICE' }]
    await state.publish()
    assert.equal(sent.length, 0)
    await state.refresh()
    assert.equal(state.canPublish, true)
    await state.publish()
    assert.equal(sent.length, 1)
    assert.deepEqual(sent[0].productAssignees, { 6: 888, 7: 888, 8: 777 })
    assert.deepEqual(sent[0].assigneeUserIds, [777, 888])
    assert.equal('redispatchRecipients' in sent[0], false)
  } finally { app.unmount() }
})

test('商用单人只按产品分派，重查后也不会发送残留的模块分工', async () => {
  const { app, state, sent } = await mount(async () => ({ oaResult: { status: 'SUCCESS' } }),
    [a], 2, [a.userId, a.userId], 'COMMERCIAL')
  try {
    assert.deepEqual(state.assignableModules, [])
    state.overrides.PRICE = b.userId
    await state.refresh()
    assert.deepEqual(state.assignableModules, [])
    assert.equal(state.canPublish, true)
    await state.publish()
    assert.deepEqual(sent[0].oaFormItemIds, [6, 7])
    assert.equal(sent[0].assigneeUserId, a.userId)
    assert.deepEqual(sent[0].moduleAssignees, {})
  } finally { app.unmount() }
})

test('商用仍能把不同产品分给不同技术员', async () => {
  const { app, state, sent } = await mount(async () => ({ oaResult: { status: 'SUCCESS' } }),
    [a, b], 3, [a.userId, a.userId, b.userId], 'COMMERCIAL')
  try {
    assert.deepEqual(state.assignableModules, [])
    await state.publish()
    assert.deepEqual(sent[0].productAssignees, { 6: 888, 7: 888, 8: 777 })
    assert.equal(sent[0].moduleAssignees, undefined)
  } finally { app.unmount() }
})

test('家用列表只有一人时保留单人请求及按模块指定人员的能力', async () => {
  const { app, state, sent } = await mount(async () => ({ oaResult: { status: 'SUCCESS' } }),
    [a], 2, [a.userId, a.userId])
  try {
    assert.equal(state.reviewing, true)
    state.overrides.PRICE = b.userId
    await state.publish()
    assert.equal(sent[0].assigneeUserId, a.userId)
    assert.deepEqual(sent[0].moduleAssignees, { PRICE: b.userId })
    assert.equal(sent[0].productAssignees, undefined)
  } finally { app.unmount() }
})

test('新单分派成功后关闭窗口并刷新工作台', async () => {
  const screen = await mount(async () => ({ oaResult: { status: 'SUCCESS' } }))
  try {
    await screen.state.publish()
    assert.deepEqual(screen.sent[0].oaFormItemIds, [6])
    assert.equal(screen.sent[0].assigneeUserId, 888)
    assert.deepEqual(screen.events.slice(-2), [['open', false], ['refresh']])
    assert.equal(screen.storage.size, 0)
    assert.equal(screen.state.busy, false)
  } finally { screen.app.unmount() }
})

test('同单五款先选两人，三款给甲，剩余给乙，一次发送名单及对应的产品行', async () => {
  const { app, state, sent } = await mount(async () => ({ oaResult: { status: 'SUCCESS' } }), [a, b], 5)
  try {
    await state.publish()
    assert.equal(sent.length, 0)
    state.checked = state.previews.slice(0, 3)
    state.assign(state.checked, a.userId)
    assert.equal(state.unassigned.length, 2)
    assert.equal(state.remainingOwner.userId, b.userId)
    await state.publish()
    assert.equal(sent.length, 0)
    state.assign(state.unassigned, b.userId)
    assert.deepEqual(state.counts.map(person => person.count), [3, 2])
    await state.refresh()
    assert.equal(state.canPublish, true)
    await state.publish()
    assert.equal(sent.length, 1)
    assert.deepEqual(sent[0].oaFormItemIds, [6, 7, 8, 9, 10])
    assert.deepEqual(sent[0].assigneeUserIds, [777, 888])
    assert.deepEqual(sent[0].productAssignees, { 6: 888, 7: 888, 8: 888, 9: 777, 10: 777 })
    assert.equal(sent[0].assigneeUserId, undefined)
    assert.equal(sent[0].moduleAssignees, undefined)
  } finally { app.unmount() }
})

test('移除负责人时清除对应产品分工，单款多人、空挂技术员和已失效的产品不可分派', async () => {
  const c = { ...b, userId: 555, employeeNo: 'C' }
  const { app, state, sent } = await mount(async () => ({}), [a, b, c], 3)
  try {
    state.previews.forEach((row, i) => state.assign([row], [888, 777, 555][i]))
    assert.equal(state.canPublish, true)
    state.people = [a, b]
    await Vue.nextTick()
    assert.equal(state.unassigned.length, 1)
    assert.equal(state.owners[8], undefined)
    state.assign(state.previews, a.userId)
    assert.equal(state.canPublish, false)
    state.assign([state.previews[1]], b.userId)
    assert.equal(state.canPublish, true)
    state.previews[0].check.sharedModules = [{ moduleType: 'PRICE' }]
    await state.publish()
    assert.equal(sent.length, 0)
    assert.match(state.splitIssue, /重新核对/)
    // 改回单人也不能把失效行悄悄漏掉，必须让财务重新核对。
    state.people = [a]
    await Vue.nextTick()
    await state.publish()
    assert.equal(sent.length, 0)
    assert.match(state.splitIssue, /重新核对/)
    await state.refresh()
    assert.equal(state.canPublish, true)
    await state.publish()
    assert.deepEqual(sent[0].oaFormItemIds, [6, 7, 8])
    assert.equal(sent[0].assigneeUserId, a.userId)
  } finally { app.unmount() }
})

test('单人仍支持按模块分工，切到按产品后不发送旧模块覆盖', async () => {
  const { app, state, sent } = await mount(async () => ({ oaResult: { status: 'SUCCESS' } }), [a], 2)
  try {
    state.overrides.PRICE = b.userId
    await state.publish()
    assert.deepEqual(sent[0].moduleAssignees, { PRICE: 777 })
    assert.equal(sent[0].productAssignees, undefined)
    state.people = [a, b]
    await Vue.nextTick()
    assert.deepEqual(state.overrides, {})
    assert.equal(state.canPublish, false)
  } finally { app.unmount() }
})

for (const result of [new Error('分派失败'), { oaResult: { status: 'REJECTED', message: 'OA 拒绝' } }, { oaResult: { status: 'UNKNOWN', message: '结果待确认' } }]) {
  test(`分派未成功时保留窗口及技术员：${result.message || result.oaResult.status}`, async () => {
    const screen = await mount(async () => { if (result instanceof Error) throw result; return result })
    try {
      await screen.state.publish()
      assert.equal(screen.events.some(event => event[0] === 'open'), false)
      assert.equal(screen.state.assignee, 888)
      assert.ok(screen.state.error)
      assert.equal(screen.state.busy, false)
    } finally { screen.app.unmount() }
  })
}

test('同一工号跨部门可独立选中、分产品和统计，派到 OA 按同一账号办理', async () => {
  const one = { ...a, selectionId: 'A-market', departmentLabel: '市场部' }
  const two = { ...a, selectionId: 'A-rd', departmentLabel: '研发部' }
  const { app, state, sent } = await mount(async () => ({ oaResult: { status: 'SUCCESS' } }), [one, two, b], 4)
  try {
    state.assign(state.previews.slice(0, 2), one.selectionId)
    state.assign([state.previews[2]], two.selectionId)
    assert.deepEqual(state.counts.map(person => person.count), [2, 1, 0])
    state.assign(state.unassigned, b.userId)
    await state.publish()
    assert.deepEqual(sent[0].assigneeUserIds, [777, 888])
    assert.deepEqual(sent[0].productAssignees, { 6: 888, 7: 888, 8: 888, 9: 777 })
  } finally { app.unmount() }
})

test('列表勾选的同工号两个部门进入核对，五款合并发给一个工号', async () => {
  const one = { ...a, selectionId: 'market', departmentLabel: '市场部' }
  const two = { ...a, selectionId: 'motor', departmentLabel: '动力装备部' }
  const { app, state, sent } = await mount(async () => ({ oaResult: { status: 'SUCCESS' } }),
    [one, two], 5, ['market', 'market', 'market', 'motor', 'motor'])
  try {
    assert.equal(state.reviewing, true)
    assert.equal(state.sharedEmployee, true)
    assert.deepEqual(state.counts.map(person => person.count), [3, 2])
    await state.publish()
    assert.deepEqual(sent[0].assigneeUserIds, [888])
    assert.deepEqual(sent[0].productAssignees, { 6: 888, 7: 888, 8: 888, 9: 888, 10: 888 })
  } finally { app.unmount() }
})


test('五行跨月分派断线后只查原请求，展示 OA 拒绝并保留人员', async () => {
  const lookups = []
  const screen = await mount(async () => { throw Object.assign(new Error('502'), { httpStatus: 502 }) },
    [a], 5, Array(5).fill(a.userId), 'COMMERCIAL', {
      6: { redispatchRecipientId: 101, dispatchModuleTypes: ['SOLDER'] },
      10: { costingWorkspace: { periodMonth: '2026-09' } },
    }, async key => {
      lookups.push(key)
      return { status: 'REJECTED', errorCode: '1200504', message: '核算员无流程提交权限' }
    })
  try {
    await screen.state.publish()
    assert.equal(screen.sent.length, 1)
    assert.deepEqual(lookups, [screen.sent[0].requestId])
    assert.match(screen.state.error, /核算员无流程提交权限.*1200504.*原负责人.*草稿/)
    assert.equal(screen.storage.size, 0)
    assert.equal(screen.state.assignee, a.userId)
    assert.equal(screen.state.canPublish, false)
  } finally { screen.app.unmount() }
})

test('连接未恢复时保留原编号，手动查询只读回执，成功后只刷新一次', async () => {
  const ids = []
  const screen = await mount(async () => { throw Object.assign(new Error('无法连接'), { httpStatus: 504 }) },
    [a], 1, [], 'HOUSEHOLD', {}, async id => {
      ids.push(id)
      return ids.length < 2 ? { status: 'PENDING' } : { status: 'SUCCESS' }
    })
  try {
    await screen.state.publish()
    assert.match(screen.state.error, /不要重复/)
    assert.equal(screen.storage.size, 1)
    assert.equal(screen.state.canPublish, false)
    await screen.state.publish()
    await screen.state.lookup()
    assert.equal(screen.sent.length, 1)
    assert.deepEqual(ids, Array(2).fill(screen.sent[0].requestId))
    assert.equal(screen.storage.size, 0)
    assert.deepEqual(screen.events.slice(-2), [['open', false], ['refresh']])
  } finally { screen.app.unmount() }
})

test('明确的权限错误不查回执，不能用网关提示覆盖业务拒绝', async () => {
  let lookups = 0
  const screen = await mount(async () => { throw Object.assign(new Error('当前账号不是有效办理人'), { resultCode: 400 }) },
    [a], 1, [], 'HOUSEHOLD', {}, async () => { lookups++ })
  try {
    await screen.state.publish()
    assert.equal(screen.state.error, '当前账号不是有效办理人')
    assert.equal(lookups, 0)
  } finally { screen.app.unmount() }
})


const queryScript = fs.readFileSync(new URL('../src/api/technicalDataDispatchReceipt.js', import.meta.url), 'utf8')
  .replace(/^import .+ from .+$/gm, '').replace('export async function', 'return async function')
function receiptApi(sequence, calls) {
  return new Function('request', 'setTimeout', queryScript)(async (path, options) => {
    calls.push({ path, ...options })
    const step = sequence.shift()
    if (step instanceof Error) throw step
    return step
  }, fn => fn())
}

test('网关切换期间只轮询本次请求的 GET，查不到和接收中都不能当成分派成功', async () => {
  const calls = []
  const endpoint = receiptApi([Object.assign(new Error('502'), { httpStatus: 502, resultCode: 502 }),
    { status: 'NOT_FOUND' }, { status: 'PENDING' }, { status: 'REJECTED', errorCode: '1200504' }], calls)
  assert.equal((await endpoint('key-1', true)).errorCode, '1200504')
  assert.equal(calls.length, 4)
  for (const call of calls) {
    assert.equal(call.path, '/api/v2/technical-data/tasks/publish-from-quote/result')
    assert.equal(call.method ?? 'GET', 'GET')
    assert.deepEqual(call.params, { requestId: 'key-1' })
    assert.equal(call.body, undefined)
  }
})

test('只查一次时不后台重试，登录过期或权限不足直接停止轮询', async () => {
  for (const status of [401, 403]) {
    const calls = []
    const endpoint = receiptApi([Object.assign(new Error('无权查看'), { httpStatus: status, resultCode: status })], calls)
    await assert.rejects(endpoint('key-2', true), /无权查看/)
    assert.equal(calls.length, 1)
  }
  const calls = []
  const endpoint = receiptApi([{ status: 'PENDING' }, { status: 'SUCCESS' }], calls)
  assert.equal((await endpoint('key-2')).status, 'PENDING')
  assert.equal(calls.length, 1)
})

for (const status of ['SUCCESS', 'REJECTED', 'PENDING']) {
  test(`上次分派未确认时换人要先查旧编号，${status} 不得把上次结果当成新分工`, async () => {
    const first = await mount(async () => ({ oaResult: { status: 'PENDING' } }), [a])
    const lookups = []
    const next = await mount(async () => ({ oaResult: { status: 'SUCCESS' } }), [b], 1, [], 'HOUSEHOLD', {}, async id => {
      lookups.push(id)
      return { status: lookups.length === 1 ? status : 'SUCCESS', message: '上次分派结果' }
    })
    try {
      await first.state.publish()
      const [[key, pending]] = first.storage
      next.storage.set(key, pending)
      await next.state.publish()
      assert.equal(next.sent.length, 0)
      assert.deepEqual(lookups, [first.sent[0].requestId])
      if (status !== 'SUCCESS') assert.match(next.state.error, /本次修改未发送/)
      if (status === 'PENDING') {
        assert.equal(next.storage.get(key), pending)
        await next.state.lookup()
        assert.deepEqual(lookups, Array(2).fill(first.sent[0].requestId))
      }
      if (status !== 'REJECTED') assert.match(next.events.find(event => event[0] === 'message')[1], /上次分派.*本次修改未发送/)
      assert.equal(next.storage.size, 0)
      assert.equal(next.sent.length, 0)
    } finally { first.app.unmount(); next.app.unmount() }
  })
}
