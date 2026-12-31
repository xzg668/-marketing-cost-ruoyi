import test from 'node:test'
import assert from 'node:assert/strict'
import { startTechnicalSourceRefresh, currentTechnicalModule, currentTechnicalPresentation } from '../src/utils/technicalDataCurrentSources.js'
import { modulePresentation, unassignedModulePresentation, technicalModuleSummary } from '../src/utils/technicalDataWorkbench.js'
function fixture() {
  const product = { oaFormItemId: 19, accountingMonth: '2026-11', modules: [{ moduleType: 'SALARY', required: true, moduleStatus: 'EDITING', currentVersionId: 8, sourceAvailability: 'MISSING' }] }
  const currentCheck = { identity: { quoteItemId: 19, month: '2026-11' }, modules: [{ type: 'SALARY', state: 'AVAILABLE', message: '沿用当前有效工资' }] }
  return { product, currentCheck }
}
test('finance fills the source: current display changes without changing draft or assignment', () => {
  const { product, currentCheck } = fixture(), saved = structuredClone(product.modules)
  assert.equal(modulePresentation(product, 'SALARY').label, '草稿')
  product.currentCheck = currentCheck
  assert.equal(modulePresentation(product, 'SALARY').label, '已有资料')
  assert.equal(unassignedModulePresentation(product, 'SALARY').label, '已有资料')
  assert.equal(technicalModuleSummary(product, 'SALARY'), '沿用当前有效工资')
  assert.deepEqual(product.modules, saved)
  currentCheck.modules[0] = { type: 'SALARY', state: 'MISSING', message: '当前工资已失效' }
  assert.equal(modulePresentation(product, 'SALARY').label, '待填写')
  assert.equal(product.modules[0].currentVersionId, 8)
})
test('another item/month and frozen history never acquire a live status', () => {
  const { product, currentCheck } = fixture(); product.currentCheck = currentCheck
  currentCheck.identity.month = '2026-12'; assert.equal(currentTechnicalModule(product, 'SALARY'), null)
  currentCheck.identity.month = '2026-11'; currentCheck.identity.quoteItemId = 20
  assert.equal(currentTechnicalModule(product, 'SALARY'), null)
  currentCheck.identity.quoteItemId = 19; product.modules[0].moduleStatus = 'SUBMITTED'
  assert.equal(modulePresentation(product, 'SALARY').label, '已提交')
})
test('unknown/error source never displays as complete', () => {
  for (const state of ['ERROR', 'WAITING', 'NOT_CHECKED', 'MISSING']) assert.notEqual(currentTechnicalPresentation({ state }).type, 'success')
})
test('foreground source checks use 30 seconds, stop in background and never overlap', async () => {
  let callback, listener, resolve, count = 0, stopped = false
  const page = { hidden: false, addEventListener: (_, fn) => { listener = fn }, removeEventListener: (_, fn) => { assert.equal(listener, fn); listener = null } }
  const poll = startTechnicalSourceRefresh(() => { count++; return new Promise(r => { resolve = r }) }, () => true,
    { document: page, setInterval: (fn, ms) => { assert.equal(ms, 30000); callback = fn; return 7 }, clearInterval: id => { assert.equal(id, 7); stopped = true } })
  const first = poll.check(); callback(); listener(); assert.equal(count, 1)
  resolve(); await Promise.resolve(); assert.equal(count, 2)
  resolve(); await first
  page.hidden = true; await poll.check(); callback(); assert.equal(count, 2)
  page.hidden = false; listener(); assert.equal(count, 3)
  resolve(); await Promise.resolve(); poll.stop(); await poll.check(); assert.equal(count, 3); assert(stopped); assert.equal(listener, null)
})

test('slow timer reads finish without queuing another 30-second poll', async () => {
  let tick, finish, reads = 0
  const poll = startTechnicalSourceRefresh(() => {
    reads++
    return new Promise(resolve => { finish = resolve })
  }, () => true, { document: { hidden: false, addEventListener() {}, removeEventListener() {} },
    setInterval: callback => { tick = callback }, clearInterval() {} })
  const first = poll.check()
  tick(); tick()
  finish()
  await Promise.resolve()
  assert.equal(reads, 1)
  await first
  tick()
  assert.equal(reads, 2)
  finish(); poll.stop()
})

import { readFileSync } from 'node:fs'
import { parse, babelParse } from '@vue/compiler-sfc'
function editorFunction(name) {
  const source = parse(readFileSync(new URL('../src/components/technical-data/TechnicalDataProductEditor.vue', import.meta.url), 'utf8')).descriptor.scriptSetup.content
  const node = babelParse(source, { sourceType: 'module' }).program.body.find(node => node.type === 'FunctionDeclaration' && node.id.name === name)
  return source.slice(node.start, node.end)
}
const ref = value => ({ value })
function editorHarness(read) {
  let loads = 0, timer
  const deps = { product: ref({ oaFormItemId: 19 }), props: { taskId: 5 }, busy: ref(false), task: ref({ accountingMonth: '2026-11' }),
    activeModule: ref('BOM'), financePackage: ref(false), formRef: ref(null), editable: ref(true), trialModule: ref(false), inputPending: ref(false), checkingSources: ref(false),
    activePreview: null, lastInputKey: '', inputCheckTimer: null, setTimeout: fn => { timer = fn; return 1 }, clearTimeout: () => { timer = null },
    sourceGeneration: 0, previewTechnicalData: read, currentCheck: ref({ sourceRevision: 'A' }), sourceError: ref(''),
    confirmationReady: ref(true), dirty: ref(true), readOnly: ref(false), revision: ref(0), load: async () => { loads++ } }
  deps.formPending = deps.busy
  const names = ['currentPreviewRequest', 'invalidateInputs', 'formDirty', 'formBusy', 'queueInputCheck', 'refreshSources']
  const actions = new Function(...Object.keys(deps), `${names.map(editorFunction).join('\n')}; return { refresh: refreshSources, invalidateInputs, formBusy, queueInputCheck }`)(...Object.values(deps))
  return { deps, ...actions, completeGroup: () => timer?.(), loads: () => loads }
}
test('real editor source refresh retains dirty input and never reloads its component', async () => {
  const h = editorHarness(async () => ({ sourceRevision: 'B', technicalReadiness: 'INCOMPLETE', modules: [{ type: 'SALARY', state: 'AVAILABLE' }] }))
  await h.refresh()
  assert.equal(h.deps.currentCheck.value.sourceRevision, 'B'); assert.equal(h.loads(), 0)
  assert.equal(h.deps.dirty.value, true); assert.equal(h.deps.revision.value, 0)
  assert.equal(h.deps.confirmationReady.value, false)
})
test('late source response for a product that was closed cannot enter another product', async () => {
  let release
  const h = editorHarness(() => new Promise(resolve => { release = resolve }))
  const pending = h.refresh(); h.deps.product.value = { oaFormItemId: 20 }; h.deps.props.taskId = 6
  release({ sourceRevision: 'late-A', technicalReadiness: 'READY' }); await pending
  assert.equal(h.deps.currentCheck.value.sourceRevision, 'A'); assert.equal(h.loads(), 0)
})
test('source failure keeps editable input and disables confirmation until a successful retry', async () => {
  const h = editorHarness(async () => { throw new Error('断网') }); await h.refresh()
  assert.equal(h.deps.dirty.value, true); assert.equal(h.loads(), 0)
  assert.equal(h.deps.currentCheck.value, null); assert.equal(h.deps.inputPending.value, false);
  assert.match(h.deps.sourceError.value, /检查失败.*已填资料保留/); assert.equal(h.deps.confirmationReady.value, false)
  const { product } = fixture(); product.currentCheckError = true
  assert.equal(modulePresentation(product, 'SALARY').label, '检查失败')
})

test('later current input B wins when request A completes after B', async () => {
  const releases = [], bodies = []
  const h = editorHarness((id, body) => { bodies.push(body); return new Promise(resolve => releases.push(resolve)) })
  let quantity = 2
  h.deps.product.value = { id: 8, oaFormItemId: 19, rowVersion: 3 }
  h.deps.formRef.value = { getPreviewInputs: () => ({ bom: [{ materialCode: 'A', quantity }] }) }
  const a = h.refresh(); quantity = 7; h.invalidateInputs(); const b = h.refresh()
  releases[1]({ sourceRevision: 'B', technicalReadiness: 'INCOMPLETE' }); await b
  releases[0]({ sourceRevision: 'A', technicalReadiness: 'READY' }); await a
  assert.deepEqual(bodies.map(body => body.inputs.bom[0].quantity), [2, 7])
  assert.equal(bodies[1].productId, 8); assert.equal(bodies[1].expectedProductVersion, 3)
  assert.equal(h.deps.currentCheck.value.sourceRevision, 'B'); assert.equal(h.loads(), 0)
})
test('typing invalidates a conclusion without querying; completing one input group coalesces checks', async () => {
  let requests = 0
  const h = editorHarness(async () => { requests++; return { sourceRevision: 'B', technicalReadiness: 'INCOMPLETE' } })
  h.invalidateInputs(); h.invalidateInputs(); h.invalidateInputs(); assert.equal(requests, 0)
  assert(h.deps.inputPending.value); assert.equal(h.deps.confirmationReady.value, false)
  h.queueInputCheck(); h.queueInputCheck(); h.completeGroup(); await Promise.resolve()
  assert.equal(requests, 1)
  await h.refresh(false); assert.equal(requests, 1)
})
test('save beginning invalidates an in-flight preview and cannot enable confirmation from its late result', async () => {
  let release
  const h = editorHarness(() => new Promise(resolve => { release = resolve }))
  const pending = h.refresh(); h.formBusy(true)
  release({ sourceRevision: 'late', technicalReadiness: 'READY' }); await pending
  assert.equal(h.deps.currentCheck.value.sourceRevision, 'A'); assert.equal(h.deps.confirmationReady.value, false)
})
test('read-only views never send another technician current form data', async () => {
  let captured
  const h = editorHarness(async (_, body) => { captured = body; return { sourceRevision: 'B', technicalReadiness: 'INCOMPLETE' } })
  h.deps.readOnly.value = true; h.deps.formRef.value = { getPreviewInputs: () => { throw Error('must not read') } }
  await h.refresh(); assert.deepEqual(captured, { accountingMonth: '2026-11' })
})

test('admin trial checks the current inputs without saving the technician draft', async () => {
  let captured
  const h = editorHarness(async (_, body) => { captured = body; return { technicalReadiness: 'INCOMPLETE' } })
  h.deps.readOnly.value = true; h.deps.editable.value = false; h.deps.trialModule.value = true
  h.deps.product.value = { id: 8, oaFormItemId: 19, rowVersion: 4 }
  h.deps.formRef.value = { getPreviewInputs: () => ({ profile: { productProperty: '非标品' } }) }
  await h.refresh()
  assert.equal(captured.expectedProductVersion, 4)
  assert.equal(captured.inputs.profile.productProperty, '非标品')
})

test('an untouched empty form never overrides applicable public sources or remounts on refresh', async () => {
  let captured
  const h = editorHarness(async (_, body) => { captured = body; return { sourceRevision: 'PUBLIC', technicalReadiness: 'READY' } })
  h.deps.dirty.value = false; h.deps.formRef.value = { getPreviewInputs: () => { throw Error('empty optional form is not current input') } }
  await h.refresh(); assert.deepEqual(captured, { accountingMonth: '2026-11' }); assert.equal(h.loads(), 0)
  assert.equal(h.deps.currentCheck.value.sourceRevision, 'PUBLIC')
})

test('unchanged passive input event does not cancel a forced public-source refresh or leave it loading', async () => {
  let release, count = 0
  const h = editorHarness(() => ++count === 1 ? Promise.resolve({ sourceRevision: 'A', technicalReadiness: 'INCOMPLETE' }) : new Promise(resolve => { release = resolve }))
  await h.refresh(); const pending = h.refresh(); await h.refresh(false)
  release({ sourceRevision: 'NEW_SOURCE', technicalReadiness: 'INCOMPLETE' }); await pending
  assert.equal(count, 2); assert.equal(h.deps.currentCheck.value.sourceRevision, 'NEW_SOURCE'); assert.equal(h.deps.checkingSources.value, false)
})

test('a form focus event during the initial source read shares the in-flight preview', async () => {
  let release, count = 0
  const pending = new Promise(resolve => { release = resolve })
  const h = editorHarness(() => { count++; return pending })
  const opening = h.refresh()
  const focusing = h.refresh(false)
  release({ sourceRevision: 'OPEN', technicalReadiness: 'INCOMPLETE' })
  await Promise.all([opening, focusing])
  assert.equal(count, 1)
  assert.equal(h.deps.currentCheck.value.sourceRevision, 'OPEN')
})

test('switching a clean module shares the same full product check, but a new saved version reads again', async () => {
  let finish, count = 0
  const h = editorHarness(() => { count++; return new Promise(resolve => { finish = resolve }) })
  h.deps.dirty.value = false
  const opening = h.refresh()
  h.deps.activeModule.value = 'SALARY'
  await h.refresh(false)
  assert.equal(count, 1)
  finish({ sourceRevision: 'A', technicalReadiness: 'INCOMPLETE' })
  await opening
  await h.refresh(false)
  assert.equal(count, 1)
  h.deps.product.value.rowVersion = 4
  const updated = h.refresh(false)
  assert.equal(count, 2)
  finish({ sourceRevision: 'B', technicalReadiness: 'READY' })
  await updated
  assert.equal(h.deps.currentCheck.value.sourceRevision, 'B')
})

test('已就绪产品切回 BOM 时，首次加载表单不撤销提交资格', async () => {
  const h = editorHarness(async () => ({ sourceRevision: 'v2', technicalReadiness: 'READY', modules: [] }))
  h.deps.dirty.value = false
  h.deps.currentCheck.value = null
  h.formBusy(true)
  h.formBusy(false)
  await h.completeGroup()
  assert.equal(h.deps.confirmationReady.value, true)
  h.deps.activeModule.value = 'SOLDER'
  h.formBusy(true)
  h.formBusy(false)
  assert.equal(h.deps.confirmationReady.value, true)
})

test('已核对的 BOM 下载原表不会撤销提交资格，实际修改仍须再检查', async () => {
  const h = editorHarness(async () => ({ sourceRevision: 'v1', technicalReadiness: 'READY', modules: [] }))
  h.deps.dirty.value = false
  h.deps.formRef.value = { autoSaveBom: true }
  await h.refresh()
  h.formBusy(true)
  assert.equal(h.deps.busy.value, true)
  h.formBusy(false)
  await h.completeGroup()
  assert.equal(h.deps.confirmationReady.value, true)
  h.invalidateInputs()
  assert.equal(h.deps.confirmationReady.value, false)
})
test('本单财务只在获准核对包装时预览本次输入，退出包装后不携带草稿', async () => {
  const calls = []
  const h = editorHarness(async (_, input) => { calls.push(input); return { technicalReadiness: 'READY' } })
  h.deps.readOnly.value = true
  h.deps.activeModule.value = 'PACKAGE'
  h.deps.financePackage.value = true
  h.deps.formRef.value = { getPreviewInputs: () => ({ packaging: { items: [{ confirmedUnitPrice: '12' }] } }) }
  await h.refresh()
  assert.equal(calls[0].inputs.packaging.items[0].confirmedUnitPrice, '12')
  h.deps.financePackage.value = false
  h.deps.activeModule.value = 'SOLDER'
  await h.refresh()
  assert.equal(calls[1].inputs, undefined)
})
