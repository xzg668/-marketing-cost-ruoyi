import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'
import * as returnUtils from '../src/utils/technicalDataReturn.js'
import { canDispatchCheckedRow, canDispatchWorkbenchRow } from '../src/utils/technicalDataWorkbench.js'

const { descriptor } = parse(readFileSync(new URL('../src/components/technical-data/TechnicalDataReturnDialog.vue', import.meta.url), 'utf8'))
const script = compileScript(descriptor, { id: 'return-restart-test' }).content
  .replace(/import\s*\{([^}]+)\}\s*from 'vue'/, 'const {$1} = Vue')
  .replace(/^import[\s\S]*?from ['"][^'"]+['"];?\r?\n/gm, '')
  .replace('export default', 'return')
const renderer = Vue.createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null })
const settle = async () => { await Vue.nextTick(); await Promise.resolve(); await Vue.nextTick() }
function fixture(status = 'RETURN_FAILED', actorId = 7, overrides = {}, props = {}) {
  const submitted = [], retries = [], errors = [], stored = new Map()
  const bindings = { Vue, ...returnUtils, canDispatchCheckedRow, canDispatchWorkbenchRow, createUuid: () => 'new-return-key',
    ElMessage: { success() {}, warning: message => errors.push(message) }, ElMessageBox: {},
    useUserStore: () => ({ userId: 7, businessUnitType: 'COMMERCIAL' }),
    sessionStorage: { getItem: key => stored.get(key), setItem: (key, value) => stored.set(key, value), removeItem: key => stored.delete(key) },
    previewTechnicalDataReturn: async () => [
      { formId: 1, taskId: 2, taskVersion: 3, productNo: 'OLD', returnReason: '原退回原因', modules: [{ moduleType: 'PROFILE' }],
        lastReturn: { batchId: 'original', status, canRetry: status === 'RETURN_FAILED', actorId, step: 'REJECT', attempt: 2,
          oaResult: { errorCode: '1200504', message: '成本核算员已经操作' } } },
      { formId: 1, taskId: 3, taskVersion: 4, productNo: 'NEXT', modules: [{ moduleType: 'PROFILE' }] },
    ],
    submitTechnicalDataReturn: async request => { submitted.push(request); return { status: 'SUCCESS', batchId: 'next' } },
    retryTechnicalDataReturn: async (...args) => retries.push(args),
    fetchTechnicalDataReturn() {}, confirmTechnicalDataReturnPeople() {}, showErrorOnce: error => errors.push(error.message),
    ...overrides,
  }
  const component = new Function(...Object.keys(bindings), script)(...Object.values(bindings)); component.render = () => null
  const app = renderer.createApp(component, { modelValue: true, taskIds: overrides.previewTechnicalDataReturn ? [2] : [2, 3], ...props })
  const state = app.mount({}).$.setupState
  return { app, state, ready: state.load(), submitted, retries, errors }
}

const original = { formId: 1, oaNo: 'OA-1', accountingMonth: '2026-12', taskId: 2, taskVersion: 3, productNo: 'A',
  modules: [{ moduleType: 'PROFILE', assigneeName: '小王', employeeNo: '001', recipientId: 12, submissionId: 42 }] }
const additions = {
  previewTechnicalDataReturn: async () => [original],
  fetchTechnicalDataProducts: async () => ({ total: 1, records: [{ oaNo: 'OA-1', accountingMonth: '2026-12',
    taskStatus: 'UNASSIGNED', product: { oaFormItemId: 7, materialNo: 'C', modules: [{ moduleType: 'PROFILE', required: true }] } }] }),
  checkTechnicalDataSources: async () => ({ fingerprint: 'e'.repeat(64), modules: [{ required: true }] }),
}
test('只追加时自动带原技术员，先查缺口，连续点确认只发一次', async () => {
  const f = fixture(null, 7, additions)
  try {
    await f.ready; await settle()
    f.state.clearOriginals()
    assert.equal(f.state.owner.employeeNo, '001')
    f.state.options[0].selected = true
    f.state.candidates[0].reason = '补上 C'
    await Promise.all([f.state.submit(), f.state.submit()])
    assert.deepEqual(f.submitted, [{ requestKey: 'new-return-key', targets: [], addition: {
      recipientId: 12, submissionId: 42, reason: '补上 C', checkFingerprints: { 7: 'e'.repeat(64) } } }])
    assert.deepEqual(f.errors, [])
  } finally { f.app.unmount() }
})
test('缺口已变化时原产品和追加产品都不发送', async () => {
  const f = fixture(null, 7, { ...additions, checkTechnicalDataSources: async () => ({ modules: [] }) })
  try {
    await f.ready; await settle()
    f.state.options[0].selected = true; f.state.candidates[0].reason = '调整 A 并补 C'
    await f.state.submit()
    assert.deepEqual(f.submitted, []); assert.match(f.errors[0], /缺口已变化/)
    assert.equal(f.state.locked, false)
  } finally { f.app.unmount() }
})
test('可追加清单慢或加载失败时，原退回仍能独立提交', async () => {
  let rejectLoad
  const f = fixture(null, 7, { ...additions, fetchTechnicalDataProducts: () => new Promise((_, reject) => { rejectLoad = reject }) })
  try {
    await f.ready
    assert.equal(f.state.optionsLoading, true); assert.equal(f.state.loading, false)
    rejectLoad(new Error('列表故障')); await settle()
    assert.equal(f.state.optionError, true)
    f.state.candidates[0].reason = '调整 A'
    await f.state.submit()
    assert.equal(f.submitted.length, 1); assert.equal(f.submitted[0].addition, undefined)
  } finally { f.app.unmount() }
})
for (const originalReason of [null, '核实 A']) {
  test(`重新进入失败批次时恢复${originalReason ? '两种原因' : '只追加'}，重试只用原任务编号`, async () => {
    const lastReturn = { status: 'RETURN_FAILED', actorId: 7, canRetry: true, batchId: 'retry', attempt: 2,
      added: [{ taskId: 22, itemId: 7, productNo: 'C', modules: ['PROFILE'], anchorRecipientId: 12, reason: '补录 C' }] }
    const f = fixture(null, 7, { ...additions,
      previewTechnicalDataReturn: async () => [{ ...original, returnReason: originalReason, lastReturn }] })
    try {
      await f.ready; await settle()
      assert.equal(f.state.locked, true)
      assert.equal(f.state.selectedRows.length, originalReason ? 1 : 0)
      assert.equal(f.state.selectedAdditions.length, 1)
      assert.equal(f.state.reason, '补录 C')
      await f.state.retry()
      const expected = originalReason ? [{ taskId: 2, reason: originalReason }] : []
      expected.push({ taskId: 22, reason: '补录 C' })
      assert.deepEqual(f.retries, [['retry', 2, expected]])
      assert.deepEqual(f.submitted, [])
    } finally { f.app.unmount() }
  })
}
test('明确失败后可以重新选择产品，创建新退回请求并保留原失败提示', async () => {
  const f = fixture()
  try {
    await f.ready; await settle(); assert.equal(f.state.locked, true); assert.equal(f.state.canRestart, true)
    assert.match(returnUtils.returnMessage(f.state.result), /1200504.*重新发起退回/)
    f.state.restart(); assert.equal(f.state.locked, false); assert.equal(f.state.result, null)
    assert.equal(f.submitted.length, 0)
    f.state.candidates[0].selected = false; f.state.candidates[1].reason = '核对第二个产品'
    await f.state.submit()
    assert.deepEqual(f.submitted, [{ requestKey: 'new-return-key', targets: [{ taskId: 3, expectedTaskVersion: 4, modules: ['PROFILE'], reason: '核对第二个产品' }] }])
    assert.deepEqual(f.retries, []); assert.deepEqual(f.errors, [])
  } finally { f.app.unmount() }
})
for (const status of ['UNKNOWN', 'SENDING', 'OA_ACCEPTED']) {
  test(`${status} 状态保持原请求，不能重新选择并发送`, async () => {
    const f = fixture(status)
    try {
      await f.ready; await settle(); assert.equal(f.state.canRestart, false); f.state.restart(); await f.state.submit()
      assert.equal(f.state.result.status, status); assert.deepEqual(f.submitted, [])
    } finally { f.app.unmount() }
  })
}
test('OA更换办理人后可重新选择产品，新请求由服务端核验当前办理身份', async () => {
  const f = fixture('RETURN_FAILED', 8)
  try {
    await f.ready; await settle(); assert.equal(f.state.canRestart, true)
    assert.equal(returnUtils.canReviseReturnReason(f.state.result, 7), false)
    f.state.restart(); assert.equal(f.state.result, null); assert.equal(f.state.locked, false)
  }
  finally { f.app.unmount() }
})

const picked = { taskIds: [2], initialAdditions: [{ itemId: 7, productNo: 'C', oaNo: 'OA-1', accountingMonth: '2026-12' }] }
for (const onlyAdd of [true, false]) {
  test((onlyAdd ? '只追加' : '退回并追加') + '产品资料仍缺且净损失率已提交的产品，沿用原技术员', async () => {
    const check = { fingerprint: 'a'.repeat(64), modules: [
      { moduleType: 'PROFILE', required: true, availability: 'MISSING' },
      { moduleType: 'NET_LOSS', required: false, availability: 'AVAILABLE' },
    ], sharedModules: [{ moduleType: 'NET_LOSS', status: 'SUBMITTED', sourceTaskId: 61, sourceVersionId: 66 }] }
    const f = fixture(null, 7, { ...additions, checkTechnicalDataSources: async () => check }, picked)
    try {
      await f.ready; await settle()
      if (onlyAdd) f.state.clearOriginals()
      f.state.candidates[0].reason = '补产品属性'
      await f.state.submit()
      assert.deepEqual(f.errors, [])
      assert.equal(f.submitted.length, 1)
      assert.deepEqual(f.submitted[0].targets.map(row => row.taskId), onlyAdd ? [] : [2])
      assert.deepEqual(f.submitted[0].addition, {
        recipientId: 12, submissionId: 42, reason: '补产品属性', checkFingerprints: { 7: 'a'.repeat(64) },
      })
    } finally { f.app.unmount() }
  })
}

test('追加产品只剩已共享的模块时不发送原产品退回', async () => {
  const f = fixture(null, 7, { ...additions, checkTechnicalDataSources: async () => ({
    fingerprint: 'e'.repeat(64), modules: [{ moduleType: 'PROFILE', required: false }],
    sharedModules: [{ moduleType: 'PROFILE', status: 'SUBMITTED' }],
  }) }, picked)
  try {
    await f.ready; await settle()
    f.state.candidates[0].reason = '核实产品资料'
    await f.state.submit()
    assert.deepEqual(f.submitted, [])
    assert.match(f.errors[0], /缺口已变化/)
  } finally { f.app.unmount() }
})

test('跨技术员一次退三款，按产品核对原负责人，统一原因可逐款覆盖，双击只发一次', async () => {
  const rows = [original,
    { ...original, taskId: 3, productNo: 'B', modules: [...original.modules, { ...original.modules[0], moduleType: 'PACKAGE' }] },
    { ...original, taskId: 5, productNo: 'C', modules: [{ ...original.modules[0], assigneeName: '小刘', employeeNo: '002', recipientId: 18 }] }]
  const f = fixture(null, 7, { ...additions, previewTechnicalDataReturn: async () => rows }, { taskIds: [5, 3, 2] })
  try {
    await f.ready; await settle()
    assert.deepEqual(f.state.selectedOwners.map(p => [p.employeeNo, p.count]), [['001', 2], ['002', 1]])
    f.state.commonReason = ' 统一核对 '
    f.state.candidates[2].reason = '核对图纸'
    await Promise.all([f.state.submit(), f.state.submit()])
    assert.deepEqual(f.submitted, [{ requestKey: 'new-return-key', targets: [
      { taskId: 2, expectedTaskVersion: 3, modules: ['PROFILE'], reason: '统一核对' },
      { taskId: 3, expectedTaskVersion: 3, modules: ['PROFILE', 'PACKAGE'], reason: '统一核对' },
      { taskId: 5, expectedTaskVersion: 3, modules: ['PROFILE'], reason: '核对图纸' },
    ] }])
  } finally { f.app.unmount() }
})
for (const rows of [[original], [original, { ...original, taskId: 3, modules: [] }]]) {
  test('多款预览缺行或已不可退时不自动少退一款 · ' + rows.length, async () => {
    const f = fixture(null, 7, { ...additions, previewTechnicalDataReturn: async () => rows }, { taskIds: [2, 3] })
    try {
      await f.ready; f.state.commonReason = '统一核对'
      await f.state.submit()
      assert.match(f.state.selectionIssue, /范围已变化/)
      assert.deepEqual(f.submitted, [])
    } finally { f.app.unmount() }
  })
}
test('混选进入确认框时按明细 ID 预选，保留原技术员和提交版本，不联动相同型号的其他行', async () => {
  const f = fixture(null, 7, { ...additions, fetchTechnicalDataProducts: async () => {
    const [row] = (await additions.fetchTechnicalDataProducts()).records
    return { total: 2, records: [{ ...row, product: { ...row.product, oaFormItemId: 9 } }, row] }
  } }, picked)
  try {
    await f.ready; await settle()
    assert.deepEqual(f.state.selectedAdditions.map(x => x.itemId), [7])
    assert.equal(f.state.selectedRows.length, 1)
    assert.equal(f.state.options[0].itemId, 7)
    f.state.candidates[0].reason = '核实 A 并补 C'
    await f.state.submit()
    assert.deepEqual(f.submitted, [{ requestKey: 'new-return-key',
      targets: [{ taskId: 2, expectedTaskVersion: 3, modules: ['PROFILE'], reason: '核实 A 并补 C' }],
      addition: { recipientId: 12, submissionId: 42, reason: '核实 A 并补 C', checkFingerprints: { 7: 'e'.repeat(64) } },
    }])
  } finally { f.app.unmount() }
})
test('混选时异步清单未完成或失败不能只退回原行，重新加载可恢复原选择', async () => {
  let rejectLoad, attempt = 0
  const f = fixture(null, 7, { ...additions, fetchTechnicalDataProducts: () =>
    ++attempt > 1 ? additions.fetchTechnicalDataProducts() : new Promise((_, reject) => { rejectLoad = reject }) }, picked)
  try {
    await f.ready
    f.state.candidates[0].reason = '补 C'
    await f.state.submit()
    assert.equal(f.submitted.length, 0)
    rejectLoad(new Error('断开')); await settle()
    await f.state.submit()
    assert.equal(f.submitted.length, 0)
    await f.state.loadOptions(f.state.generation)
    f.state.clearOriginals()
    await f.state.submit()
    assert.deepEqual(f.submitted[0].targets, [])
    assert.deepEqual(f.submitted[0].addition.checkFingerprints, { 7: 'e'.repeat(64) })
  } finally { f.app.unmount() }
})
for (const [title, change] of [
  ['缺口消失', { fetchTechnicalDataProducts: async () => ({ total: 0, records: [] }) }],
  ['原产品已变更', { previewTechnicalDataReturn: async () => [{ ...original, taskId: 4 }] }],
  ['跨单', { previewTechnicalDataReturn: async () => [{ ...original, oaNo: 'OA-2' }] }],
  ['跨月', { previewTechnicalDataReturn: async () => [{ ...original, accountingMonth: '2026-11' }] }],
  ['多个原技术员', { previewTechnicalDataReturn: async () => [{ ...original, modules: [...original.modules,
    { ...original.modules[0], employeeNo: '002', recipientId: 18 }] }] }],
  ['未完成批次', { previewTechnicalDataReturn: async () => [{ ...original, lastReturn: { batchId: 'busy', status: 'SENDING' } }] }],
]) {
  test('混选不缩小范围或覆盖历史批次 · ' + title, async () => {
    const f = fixture(null, 7, { ...additions, ...change }, picked)
    try {
      await f.ready; await settle()
      if (f.state.candidates[0]) f.state.candidates[0].reason = '验证'
      await f.state.submit()
      assert.ok(f.state.selectionIssue)
      assert.deepEqual(f.submitted, [])
    } finally { f.app.unmount() }
  })
}
