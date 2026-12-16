import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'
import { TECHNICAL_DATA_MODULES, dispatchPreviewModules, dispatchFailureMessage } from '../src/utils/technicalDataWorkbench.js'
import { technicalDataPersonLabel } from '../src/utils/technicalDataPeople.js'

const source = fs.readFileSync(new URL('../src/components/technical-data/TechnicalDataDispatchDialog.vue', import.meta.url), 'utf8')
const { descriptor } = parse(source)
const script = compileScript(descriptor, { id: 'dispatch-test' }).content
  .replace(/^import .+ from .+$/gm, '').replace('export default', 'return')
const renderer = Vue.createRenderer({
  createComment: () => ({}), insert: () => {}, remove: () => {},
  parentNode: () => null, nextSibling: () => null,
})

const a = { userId: 888, name: '甲', employeeNo: 'A' }, b = { userId: 777, name: '乙', employeeNo: 'B' }
async function mount(publish, defaultPeople = [a], count = 1) {
  const events = [], sent = [], storage = new Map()
  const row = { id: 6, oaNo: 'FI-SC-006-20261029-002', materialNo: '1145100050625', costingWorkspace: { periodMonth: '2026-10' } }
  const dependencies = {
    ...Vue, TECHNICAL_DATA_MODULES, dispatchPreviewModules, dispatchFailureMessage, technicalDataPersonLabel, TechnicalDataPersonSelect: {},
    createUuid: () => 'dispatch-test-request', useUserStore: () => ({ userId: 1 }),
    sessionStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    ElMessage: { success: message => events.push(['message', message]) },
    checkTechnicalDataSources: async () => ({ accountingMonth: '2026-10', fingerprint: 'checked', modules: [
      { moduleType: 'PRICE', required: true, availability: 'MISSING' },
    ] }),
    publishTechnicalDataTasks: async command => { sent.push(command); return publish() },
  }
  const component = new Function(...Object.keys(dependencies), script)(...Object.values(dependencies))
  component.render = () => null
  const rows = Array.from({ length: count }, (_, index) => ({ ...row, id: row.id + index }))
  const app = renderer.createApp(component, { modelValue: false, rows, defaultPeople,
    'onUpdate:modelValue': value => events.push(['open', value]), onDispatched: () => events.push(['refresh']) })
  const instance = app.mount({}).$
  instance.props.modelValue = true
  await Vue.nextTick(); await Promise.resolve(); await Vue.nextTick()
  return { app, state: instance.setupState, events, sent, storage }
}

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
