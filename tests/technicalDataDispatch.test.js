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
async function mount(publish, defaultPeople = [a], count = 1, defaultOwners = [], businessUnitType = 'HOUSEHOLD') {
  const events = [], sent = [], storage = new Map()
  const row = { id: 6, oaNo: 'FI-SC-006-20261029-002', materialNo: '1145100050625', costingWorkspace: { periodMonth: '2026-10' } }
  const dependencies = {
    computed: Vue.computed, ref: Vue.ref, watch: Vue.watch,
    TECHNICAL_DATA_MODULES, canDispatchCheckedRow, dispatchPreviewModules, dispatchFailureMessage, technicalDataPersonLabel, technicalPersonKey, TechnicalDataPersonSelect: {},
    createUuid: () => 'dispatch-test-request', useUserStore: () => ({ userId: 1, businessUnitType }),
    sessionStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    ElMessage: { success: message => events.push(['message', message]) },
    checkTechnicalDataSources: async () => ({ accountingMonth: '2026-10', fingerprint: 'checked', modules: [
      { moduleType: 'PRICE', required: true, availability: 'MISSING' },
    ] }),
    publishTechnicalDataTasks: async command => { sent.push(command); return publish() },
  }
  const component = new Function(...Object.keys(dependencies), script)(...Object.values(dependencies))
  component.render = () => null
  const rows = Array.from({ length: count }, (_, index) => ({ ...row, id: row.id + index, defaultOwner: defaultOwners[index] }))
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
