import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { parse, babelParse } from '@vue/compiler-sfc'
import { isBomModule } from '../src/utils/technicalBomWorkbench.js'
import { hasConfirmedTechnicalInput, isCompleteBomCovered, isTechnicalDataAdmin, canDispatchWorkbenchRow, canReturnRow } from '../src/utils/technicalDataWorkbench.js'
const ref = value => ({ value })
function functions(path, names) {
  const source = parse(readFileSync(new URL(path, import.meta.url), 'utf8')).descriptor.scriptSetup.content
  const body = babelParse(source, { sourceType: 'module' }).program.body
  return names.map(name => { const node = body.find(node => node.type === 'FunctionDeclaration' && node.id.name === name); return source.slice(node.start, node.end) }).join('\n')
}
const entry = functions('../src/views/technical-data/tasks/index.vue', ['isUnassigned', 'adminEntryAvailable', 'adminEntryKey', 'startAdmin'])
function startHarness(allowed = true, overrides = {}) {
  const calls = []
  const deps = { canAdminDirect: ref(allowed), adminStarting: ref(false), submissionBusy: ref(false), isBomModule,
    startAdminTechnicalDataEntry: async (...args) => { calls.push(['start', ...args]); return { id: 25 } },
    load: async () => calls.push(['load']), openPanel: async (id, module) => calls.push(module ? ['open', id, module] : ['open', id]),
    showErrorOnce: error => calls.push(['error', error.message]), ...overrides }
  return { calls, deps, ...new Function(...Object.keys(deps), `${entry}; return { start: startAdmin, available: adminEntryAvailable }`)(...Object.values(deps)) }
}
const product = { taskId: null, taskStatus: 'UNASSIGNED', product: { oaFormItemId: 10,
  modules: [{ moduleType: 'PROFILE', required: true }] }, accountingMonth: '2026-10' }
test('direct admin can open only new gaps without sending or returning an OA task', () => {
  const funcs = functions('../src/views/technical-data/tasks/index.vue', ['productAction'])
  const productAction = new Function(funcs + ';return productAction')()
  const row = { taskId: 99, taskStatus: 'PENDING', sourceSystem: 'QUOTE_ADMIN_DIRECT', editableModules: ['SOLDER'],
    product: { modules: [{ moduleType: 'PROFILE', required: true, moduleStatus: 'SUBMITTED' },
      { moduleType: 'SOLDER', required: true, moduleStatus: 'PENDING' }] } }
  assert.equal(canDispatchWorkbenchRow(row), false)
  assert.equal(canReturnRow(row), false)
  assert.equal(productAction(row), '补录新增项')
  assert.equal(productAction({ ...row, editableModules: [] }), '查看资料')
  assert.equal(canReturnRow({ ...row, sourceSystem: 'QUOTE' }), true)
})

test('admin directly starts an unassigned product, with no switch or OA dispatch', async () => {
  const h = startHarness(); await h.start(product)
  assert.deepEqual(h.calls, [['start', 10, '2026-10'], ['open', 25]])
})
test('finance and assigned products cannot enter the admin path', async () => {
  const finance = startHarness(false); await finance.start(product); assert.deepEqual(finance.calls, [])
  const admin = startHarness(); await admin.start({ ...product, taskId: 11, taskStatus: 'PENDING' }); assert.deepEqual(admin.calls, [])
})
test('each missing module opens the technician form at the selected module for an unassigned admin product', async () => {
  for (const module of ['PROFILE', 'DRAWING_BOM', 'MANUFACTURING', 'PACKAGE', 'AUXILIARY', 'SOLDER', 'SALARY', 'NET_LOSS', 'PRICE']) {
    const h = startHarness(), row = { ...product, product: { ...product.product, modules: [{ moduleType: module, required: true }] } }
    const entryModule = isBomModule(module) ? 'BOM' : module
    assert.equal(h.available(row, entryModule), true)
    await h.start(row, entryModule)
    assert.deepEqual(h.calls, [['start', 10, '2026-10'], ['open', 25, entryModule]])
  }
})
test('opening the form does not wait for the list refresh', async () => {
  let release
  const pendingList = new Promise(resolve => { release = resolve })
  const h = startHarness(true, { load: () => pendingList })
  const opening = h.start(product, 'PROFILE')
  await new Promise(resolve => setImmediate(resolve))
  try { assert.ok(h.calls.some(call => call[0] === 'open'), 'form must open while the list request is pending') }
  finally { release(); await opening }
})
test('loading belongs to the clicked product and module, and prevents duplicate starts', async () => {
  let release
  const response = new Promise(resolve => { release = resolve })
  const h = startHarness(true, { startAdminTechnicalDataEntry: () => response })
  const opening = h.start(product, 'PROFILE')
  try {
    assert.equal(h.deps.adminStarting.value, '10:2026-10:PROFILE')
    await h.start(product, 'PROFILE')
    assert.equal(h.calls.length, 0)
  } finally { release({ id: 25 }); await opening }
  assert.equal(h.deps.adminStarting.value, '')
  assert.equal(h.calls.filter(call => call[0] === 'open').length, 1)
})
test('failed entry clears loading and keeps the list without opening a form', async () => {
  const h = startHarness(true, { startAdminTechnicalDataEntry: async () => { throw new Error('已有其他人分派') } })
  await h.start(product, 'PROFILE')
  assert.equal(h.deps.adminStarting.value, '')
  assert.deepEqual(h.calls, [['error', '已有其他人分派']])
})
test('available and shared modules retain their view path without creating a direct-entry task', async () => {
  for (const module of [{ moduleType: 'PROFILE', required: false },
    { moduleType: 'PROFILE', required: true, sourceReference: 'TECH_SHARED:42::' }]) {
    const h = startHarness(), row = { ...product, product: { ...product.product, modules: [module] } }
    assert.equal(h.available(row), false)
    assert.equal(h.available(row, 'PROFILE'), false)
    await h.start(row, 'PROFILE')
    assert.deepEqual(h.calls, [])
  }
})
test('direct entry is currently granted to admin, not the business director or ordinary technician', () => {
  const source = parse(readFileSync(new URL('../src/views/technical-data/tasks/index.vue', import.meta.url), 'utf8')).descriptor.scriptSetup.content
  const node = babelParse(source, { sourceType: 'module' }).program.body
    .flatMap(statement => statement.declarations || []).find(declaration => declaration.id.name === 'canAdminDirect').init
  const allowed = (roles, permissions, canManage = true, username = 'admin') => new Function('user', 'canManage', 'computed', 'isTechnicalDataAdmin', `return ${source.slice(node.start, node.end)}`)(
    { roles, permissions, username }, ref(canManage), fn => fn(), isTechnicalDataAdmin)
  assert.equal(allowed(['admin'], ['*:*:*']), true)
  assert.equal(allowed(['admin'], ['*:*:*'], false), false)
  assert.equal(allowed(['bu_director'], ['ingest:quote:cost-run:execute']), false)
  assert.equal(allowed(['technician'], ['technical:data:task:edit']), false)
  for (const role of ['bu_staff', 'bu_director']) {
    assert.equal(allowed([role], ['*:*:*', 'technical:data:admin:operate'], true, 'quote-user'), false)
  }
  assert.equal(allowed(['admin'], ['*:*:*'], true, 'quote-user'), false)
})
const after = functions('../src/components/technical-data/TechnicalDataProductEditor.vue', ['afterSave'])
const saveAction = functions('../src/components/technical-data/TechnicalDataProductEditor.vue', ['save'])
test('继续办理已保存的板块时复用草稿检查，只有新输入才再次保存', async () => {
  const calls = [], needsSave = ref(false), canSave = ref(true)
  const deps = { editable: ref(true), loading: ref(false), busy: ref(false), needsSave,
    sourceGeneration: 0, checkingSources: ref(false),
    formRef: ref({ get canSave() { return canSave.value }, save: async next => calls.push(['save', next]) }),
    afterSave: async ({ next }) => calls.push(['check', next]) }
  const save = new Function(...Object.keys(deps), `${saveAction}; return save`)(...Object.values(deps))
  await save(false)
  await save(true)
  needsSave.value = true
  await save(false)
  await save(true)
  canSave.value = false
  await save(true)
  assert.deepEqual(calls, [['check', true], ['save', false], ['save', true]])
})
function saveHarness(direct, result, overrides = {}) {
  const calls = [], validation = ref(null)
  const deps = { isBomModule, hasConfirmedTechnicalInput, isCompleteBomCovered, currentCheck: ref(null), readOnly: ref(false), editableScope: ref([]), needsBomPriceCheck: () => false, findModule: () => null, generation: 1, lastInputKey: '', sourceRefresh: { check: async () => {} }, dirty: ref(true), load: async () => {}, emit: (...args) => calls.push(args),
    task: ref({ id: 25 }), product: ref({ rowVersion: 3 }), nextModule: ref(null), activeModule: ref('MANUFACTURING'),
    props: { adminDirect: direct }, directEntry: ref(direct), adminDraftEntry: ref(false), validation, confirmationReady: ref(false),
    saveAdminTechnicalDataForQuote: async (...args) => { calls.push(['direct', ...args]); return result },
    validateTechnicalDataTask: async () => { calls.push(['validate-normal']); return result?.validation || { valid: true } },
    ElMessage: { success: text => calls.push(['success', text]) }, showErrorOnce: error => calls.push(['error', error.message]), ...overrides }
  return { calls, validation, save: new Function(...Object.keys(deps), `${after}; return afterSave`)(...Object.values(deps)) }
}
test('saving the last admin module validates the draft without confirming or publishing it', async () => {
  const missing = { valid: false, issues: [{ moduleType: 'MANUFACTURING', message: '原材料未填完整' }] }
  const h = saveHarness(true, { effectiveVersionId: null, validation: missing }); await h.save({ next: true })
  assert.deepEqual(h.validation.value, missing)
  assert.ok(h.calls.some(call => call[0] === 'validate-normal'))
  assert.ok(!h.calls.some(call => ['direct', 'close'].includes(call[0])))
})

test('saving an intermediate draft opens the next module while the source preview is pending', async () => {
  const activeModule = ref('PROFILE'), nextModule = ref('PACKAGE')
  let reads = 0, release
  const preview = new Promise(resolve => { release = resolve })
  const h = saveHarness(false, null, { activeModule, nextModule,
    queueInputCheck: () => { reads++ }, sourceRefresh: { check: () => preview } })
  const done = h.save({ next: true })
  await Promise.resolve()
  assert.equal(activeModule.value, 'PACKAGE')
  assert.equal(reads, 1)
  assert.deepEqual(h.calls, [])
  release(); await done
})
test('editing or changing product while the last source check runs cannot validate or close the new draft', async () => {
  const dirty = ref(false)
  let release
  const pending = new Promise(resolve => { release = resolve })
  const h = saveHarness(false, null, { dirty, sourceRefresh: { check: () => pending } })
  const done = h.save({ next: true })
  await Promise.resolve()
  dirty.value = true
  release(); await done
  assert.deepEqual(h.calls, [])
})

const confirm = functions('../src/components/technical-data/TechnicalDataProductEditor.vue', ['confirmSave'])
function confirmHarness(overrides = {}) {
  const calls = []
  const deps = { props: { adminDirect: true }, directEntry: ref(true), assignedDirectEntry: ref(false),
    confirmationReady: ref(true), loading: ref(false), dirty: ref(false), busy: ref(false),
    confirming: ref(false), task: ref({ id: 25 }), product: ref({ rowVersion: 3 }), validation: ref(null),
    saveAdminTechnicalDataForQuote: async (...args) => { calls.push(['confirm', ...args]); return { effectiveVersionId: 99 } },
    ElMessage: { success: text => calls.push(['success', text]) }, emit: (...args) => calls.push(args),
    showErrorOnce: error => calls.push(['error', error.message]), ...overrides }
  return { calls, deps, confirm: new Function(...Object.keys(deps), `${confirm}; return confirmSave`)(...Object.values(deps)) }
}
test('only explicit admin confirmation publishes the current saved version', async () => {
  const h = confirmHarness(); await h.confirm()
  assert.deepEqual(h.calls[0], ['confirm', 25, 3])
  assert.ok(h.calls.some(call => call[0] === 'close'))
  assert.equal(h.deps.busy.value, false)
})
test('technicians and unsaved or incomplete admin drafts cannot confirm', async () => {
  for (const override of [{ props: { adminDirect: false }, directEntry: ref(false) }, { dirty: ref(true) },
    { confirmationReady: ref(false) }, { busy: ref(true) }, { confirming: ref(true) }]) {
    const h = confirmHarness(override); await h.confirm(); assert.deepEqual(h.calls, [])
  }
})
test('assigned local admin submits the loaded draft without a separate validation click', async () => {
  const h = confirmHarness({ assignedDirectEntry: ref(true), confirmationReady: ref(false) })
  await h.confirm()
  assert.deepEqual(h.calls[0], ['confirm', 25, 3])
})
test('failed confirmation keeps the editor and saved draft available', async () => {
  const h = confirmHarness({ saveAdminTechnicalDataForQuote: async () => { throw new Error('版本已变化') } })
  await h.confirm()
  assert.ok(h.calls.some(call => call[0] === 'error'))
  assert.ok(!h.calls.some(call => call[0] === 'close'))
  assert.equal(h.deps.busy.value, false)
})
test('admin waits for explicit confirmation while ordinary technician completion keeps its original path', async () => {
  const admin = saveHarness(true, { effectiveVersionId: 99, validation: { valid: true } }); await admin.save({ next: true })
  assert.ok(!admin.calls.some(call => ['direct', 'close'].includes(call[0])))
  const tech = saveHarness(false); await tech.save({ next: true })
  assert.ok(tech.calls.some(call => call[0] === 'validate-normal'))
  assert.ok(!tech.calls.some(call => call[0] === 'direct'))
})

test('viewing shared data stays in the current signed-in workbench', async () => {
  const body = functions('../src/views/technical-data/tasks/index.vue', ['open', 'openPanel'])
  const calls = []
  const deps = { submissionBusy: ref(false), moduleAction: () => '查看原资料',
    findModule: () => ({ sourceReference: 'TECH_SHARED:42::' }),
    route: { query: { oaNo: 'QUOTE-1' } }, router: { push: target => calls.push(target) } }
  const open = new Function(...Object.keys(deps), `${body}; return open`)(...Object.values(deps))
  await open({ product: {} }, 'PROFILE')
  assert.deepEqual(calls, [{ query: { oaNo: 'QUOTE-1', supplement: '42', module: 'PROFILE' } }])
})

test('跳到最后一项时定位本人尚未确认的草稿，不关闭窗口，也不要求重存已退回资料', async () => {
  for (const code of ['AUXILIARY', 'PACKAGE', 'SOLDER', 'MANUFACTURING', 'PROFILE', 'SALARY', 'PRICE']) {
    const activeModule = ref('NET_LOSS'), warnings = []
    const h = saveHarness(false, null, {
      activeModule, adminDraftEntry: ref(true), editableScope: ref(['DRAWING_BOM', code, 'NET_LOSS']),
      findModule: (_, type) => ({ required: true, moduleStatus: type === code ? 'EDITING' : 'RETURNED', currentVersionId: 399 }),
      moduleName: type => type, queueInputCheck() {},
      ElMessage: { warning: text => warnings.push(text), success: () => assert.fail('仍有必填项') }
    })
    await h.save({ next: true })
    assert.equal(activeModule.value, isBomModule(code) ? 'BOM' : code)
    assert.equal(warnings.length, 1)
    assert.deepEqual(h.calls, [])
  }
})

test('退回后检查资料先核对价格，缺价或失败不能提示补齐', async () => {
  for (const result of [{ checked: true, missing: 1 }, { checked: false, issues: ['来源需核实'] }, { checked: true, missing: 0 }]) {
    const calls = [], activeModule = ref('SOLDER')
    const h = saveHarness(false, {}, {
      product: ref({ id: 15, rowVersion: 3 }), activeModule, editableScope: ref(['SOLDER', 'PRICE']),
      loading: ref(false), revision: ref(1), findModule: () => ({ moduleStatus: 'RETURNED' }),
      needsBomPriceCheck: () => true, checkTechnicalDataBomPrices: async id => { calls.push(id); return result },
      ElMessage: { success: () => {}, warning: message => calls.push(message) }
    })
    await h.save({ next: true })
    assert.equal(calls[0], 15)
    assert.equal(h.calls.some(([type]) => type === 'validate-normal'), result.checked && !result.missing)
    assert.equal(h.calls.some(([type]) => type === 'close'), result.checked && !result.missing)
    if (result.missing) assert.equal(activeModule.value, 'PRICE')
  }
})

test('只改产品资料也能经过完整的退回 BOM，待补节点仍停在本页', async () => {
  for (const [moduleStatus, currentVersionId, next] of [
    ['RETURNED', 235, true], ['READY', 235, true], ['RETURNED', null, false], ['EDITING', 235, false]
  ]) {
    const activeModule = ref('BOM'), info = []
    const h = saveHarness(false, null, { activeModule, nextModule: ref('PACKAGE'),
      editableScope: ref(['PROFILE', 'MANUFACTURING', 'PACKAGE']), isBomModule: code => code === 'MANUFACTURING',
      findModule: () => ({ moduleStatus, currentVersionId }), queueInputCheck() {}, refreshSources() {},
      ElMessage: { info: msg => info.push(msg) } })
    await h.save({ next: true })
    assert.equal(activeModule.value, next ? 'PACKAGE' : 'BOM')
    assert.equal(info.length, next ? 0 : 1)
  }
})
