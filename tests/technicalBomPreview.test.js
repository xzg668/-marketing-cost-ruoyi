import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { parse, babelParse, compileScript } from '@vue/compiler-sfc'
import * as Vue from 'vue'
import { findModule, isTechnicalModuleStatusOnly } from '../src/utils/technicalDataWorkbench.js'
import { bomEntryModule } from '../src/utils/technicalBomWorkbench.js'
import { recoveryRows } from '../src/utils/technicalBomRecovery.js'
import * as tree from '../src/utils/technicalBomTree.js'
import { technicalBomQuantity } from '../src/utils/technicalBomQuantity.js'

const entry = parse(readFileSync(new URL('../src/views/technical-data/tasks/index.vue', import.meta.url), 'utf8')).descriptor.scriptSetup.content
const declarations = babelParse(entry, { sourceType: 'module' }).program.body
const actions = ['isUnassigned', 'moduleAction', 'open', 'openBom'].map(name => {
  const node = declarations.find(node => node.type === 'FunctionDeclaration' && node.id.name === name)
  return entry.slice(node.start, node.end)
}).join('\n')
function workbench(overview = true) {
  const calls = [], preview = Vue.ref(null), inspection = Vue.ref(null)
  const deps = { canViewSupplementOverview: Vue.ref(overview), canManage: Vue.ref(overview), submissionBusy: Vue.ref(false),
    findModule, isTechnicalModuleStatusOnly, bomEntryModule, entryPreview: preview, inspectRow: inspection,
    inspectModule: Vue.ref(''), router: { push: value => calls.push(value) }, persistState() {},
    openPanel: (taskId, module) => calls.push({ taskId, module }) }
  return { ...new Function(...Object.keys(deps), `${actions}; return { openBom }`)(...Object.values(deps)), calls, preview, inspection }
}
function row() {
  return { taskId: null, taskStatus: 'UNASSIGNED', oaNo: 'BOM-PREVIEW', accountingMonth: '2026-11',
    assignedModules: [], editableModules: [], product: { id: null, oaFormItemId: 12, modules: [
      { moduleType: 'DRAWING_BOM', required: true, moduleStatus: 'PENDING', requirementReasonCode: 'DRAWING_SOURCE_MISSING' },
    ] } }
}
test('unassigned BOM opens the same read-only entry preview as other missing modules without creating a task', async () => {
  const h = workbench(), value = row()
  await h.openBom(value)
  assert.deepEqual(h.preview.value, { row: value, module: 'DRAWING_BOM' })
  assert.equal(h.inspection.value, null)
  assert.deepEqual(h.calls, [])
})
test('existing BOM tasks and shared submitted sources retain their original task identity', async () => {
  const h = workbench(), value = row()
  value.taskId = 34; value.taskStatus = 'SUBMITTED'; value.product.modules[0].currentVersionId = 56
  await h.openBom(value)
  assert.deepEqual(h.calls, [{ taskId: 34, module: 'DRAWING_BOM' }])
  assert.equal(value.product.modules[0].currentVersionId, 56)
  assert.equal(h.preview.value, null)
  value.product.modules[0].sourceReference = 'TECH_SHARED:78::'
  await h.openBom(value)
  assert.deepEqual(h.calls[1], { taskId: '78', module: 'DRAWING_BOM' })
})
test('assigned product with a complete gallery BOM opens its own drawing and month instead of the first required form', async () => {
  const h = workbench(), value = row()
  Object.assign(value, { taskId: 34, taskStatus: 'IN_PROGRESS', assignedModules: ['PROFILE'], editableModules: ['PROFILE'] })
  Object.assign(value.product.modules[0], { required: false, moduleStatus: 'NOT_REQUIRED', requirementReasonCode: 'DRAWING_SOURCE_AVAILABLE' })
  value.product.modules.push({ moduleType: 'PROFILE', required: true, moduleStatus: 'READY' })
  await h.openBom(value)
  assert.deepEqual(h.calls, [{ path: '/ingest/quote-requests/BOM-PREVIEW/items/12/costing',
    query: { tab: 'PRODUCT_DETAIL', drawingBom: '1', periodMonth: '2026-11' } }])
  const other = workbench(false)
  await other.openBom(value)
  assert.deepEqual(other.calls, [])
})

test('available drawing still opens its existing source and unrelated assignees gain no BOM entry', async () => {
  const h = workbench(), value = row()
  Object.assign(value.product.modules[0], { required: false, requirementReasonCode: 'DRAWING_SOURCE_AVAILABLE' })
  await h.openBom(value)
  assert.equal(h.calls[0].query.drawingBom, '1')
  assert.equal(h.preview.value, null)
  const other = workbench(false)
  await other.openBom(value)
  assert.deepEqual(other.calls, [])
  assert.equal(other.preview.value, null)
})

const { descriptor } = parse(readFileSync(new URL('../src/components/technical-data/TechnicalCompleteBomForm.vue', import.meta.url), 'utf8'))
test('BOM upload instructions list six required fields and allow blank remarks', () => {
  const instructions = descriptor.template.content.match(/<template #instructions>(.*?)<\/template>/s)[1]
  assert.match(instructions, /序号、图号、名称、数量、材料、单重必填/)
  assert.match(instructions, /备注可留空/)
})

const script = compileScript(descriptor, { id: 'complete-bom-preview' }).content
  .replace(/^import .+ from .+$/gm, '').replace('export default', 'return')
const renderer = Vue.createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null })
function mount(props, responses = {}) {
  const calls = []
  const deps = { ...Vue, ...tree, recoveryRows, TechnicalBomRecovery: {}, TechnicalBomPartDialog: {}, TechnicalBomDecisionDialog: {}, TechnicalBomTreeTable: {}, technicalBomQuantity, TechnicalWorkbookActions: {}, ElMessage: { success() {} }, ElMessageBox: { confirm: async () => {} } }
  for (const name of ['discardTemporaryTechnicalAttachment', 'searchTechnicalBomReferences', 'fetchTechnicalBomReference', 'checkTechnicalBomReference', 'searchTechnicalBomReplacements', 'searchQuoteBomPreviewReplacements', 'searchQuoteBomPreviewReferences', 'fetchQuoteBomPreviewReference', 'checkQuoteBomPreviewReference', 'uploadQuoteBomPreview', 'downloadQuoteBomPreviewTemplate', 'previewTechnicalBomUpload', 'saveTechnicalBom', 'saveTechnicalBomRecovery', 'downloadTechnicalBom']) {
    deps[name] = async (...args) => { calls.push({ name, args }); return typeof responses[name] === 'function' ? responses[name](...args) : responses[name] ?? { ...props.state, rowVersion: 2 } }
  }
  const component = new Function(...Object.keys(deps), script)(...Object.values(deps))
  component.render = () => null
  const app = renderer.createApp(component, props)
  return { app, state: app.mount({}).$.setupState, calls }
}
const target = { code: '001', name: '待补产品', model: 'MODEL-1', specification: 'SPEC-1' }
test('只保存本层技术选中的回收料，原料用量、父件及参考来源不随请求重传', async () => {
  const nodes = [
    { resolvedMaterialCode: 'P', input: { hierarchy: '1', name: '毛细管', quantity: 1 } },
    { resolvedMaterialCode: 'R', input: { hierarchy: '1.1', specification: 'SUS316L Φ1.4', quantity: 0.0078 } }
  ]
  const state = { editable: true, rowVersion: 7, bom: { entryMode: 'REFERENCE', reference: { productCode: 'A' }, nodes } }
  const choice = { hierarchy: '1', rawMaterialNo: 'R', scrapMaterialNo: 'S' }
  const h = mount({ state, allowed: true, productId: 28, scrapGaps: [{ hierarchy: '1', parentCode: 'P', materialCode: 'R' }] }, {
    saveTechnicalBomRecovery: { ...state, rowVersion: 8, bom: { ...state.bom, nodes: [
      { ...nodes[0], scrapChoice: { rawMaterialNo: 'R', scrap: { materialNo: 'S' } } }, nodes[1]
    ] } }
  })
  try {
    assert.equal(h.state.pendingRecoveries, 1)
    await h.state.chooseRecovery(choice)
    assert.deepEqual(h.calls, [{ name: 'saveTechnicalBomRecovery', args: [28, { expectedVersion: 7, ...choice }] }])
    assert.equal(h.state.pendingRecoveries, 0)
    assert.equal(h.state.recoveryItems[0].scrap.materialNo, 'S')
    assert.equal(h.state.rows[1].quantity, '0.0078')
  } finally { h.app.unmount() }
})

test('read-only BOM preview switches both modes, shows the actual target and cannot save', async () => {
  const h = mount({ state: { editable: true, target }, allowed: true, preview: true })
  try {
    assert.deepEqual(h.state.product, target)
    assert.equal(h.state.mode, 'REFERENCE')
    assert.equal(h.state.editable, false)
    await h.state.choose('UPLOAD')
    assert.equal(h.state.mode, 'UPLOAD')
    await h.state.choose('REFERENCE')
    assert.equal(h.state.mode, 'REFERENCE')
    assert.deepEqual(h.state.rows, [])
    assert.equal(h.state.canFillInputs, false)
    assert.equal(await h.state.save(), false)
    assert.deepEqual(h.calls, [])
  } finally { h.app.unmount() }
})
test('submitted BOM keeps the saved input quantities, target and selected source without preview mode', async () => {
  const saved = { editable: false, historical: true, target, versionId: 56, bom: {
    entryMode: 'UPLOAD', product: target, upload: { fileName: '原BOM.xlsx', sha256: 'saved-file' },
    nodes: [{ input: { hierarchy: '1', materialCode: '0000123', quantity: '0.000000010000', unit: 'kg' } }],
  } }
  const original = JSON.stringify(saved), h = mount({ productId: 34, state: saved, allowed: false })
  try {
    assert.equal(h.state.mode, 'UPLOAD')
    assert.equal(h.state.file.fileName, '原BOM.xlsx')
    assert.equal(h.state.rows[0].materialCode, '0000123')
    assert.equal(h.state.rows[0].quantity, '0.000000010000')
    assert.equal(h.state.saved, true)
    assert.equal(await h.state.save(), false)
    assert.deepEqual(h.calls, [])
    assert.equal(JSON.stringify(saved), original)
  } finally { h.app.unmount() }
})
test('admin preview queries the selected quote item and month with the same reference rows but cannot save', async () => {
  const candidate = { code: 'REF-001', name: '参考成品', model: 'REF-MODEL' }
  const response = { product: target, reference: { productCode: 'REF-001', fingerprint: 'source' },
    rows: [{ hierarchy: '1', materialCode: '000123', quantity: '0.000001' }], issues: [] }
  const h = mount({ state: { editable: false, target }, preview: true, previewContext: { itemId: 12, accountingMonth: '2026-10' } },
    { searchQuoteBomPreviewReferences: [candidate], fetchQuoteBomPreviewReference: response, checkQuoteBomPreviewReference: { ...response, issues: [] } })
  try {
    h.state.keyword = 'REF-001'
    await h.state.search()
    assert.deepEqual(h.state.matches, [candidate])
    await h.state.selectReference(candidate)
    assert.deepEqual(h.state.rows, response.rows)
    assert.equal(h.state.reference.productCode, 'REF-001')
    assert.equal(h.state.saved, false)
    h.state.rows[0].quantity = '6'; h.state.changed()
    await h.state.checkInputs()
    assert.equal(h.state.previewChecked, true)
    assert.equal(await h.state.save(), false)
    assert.deepEqual(h.calls, [
      { name: 'searchQuoteBomPreviewReferences', args: [12, '2026-10', 'REF-001'] },
      { name: 'fetchQuoteBomPreviewReference', args: [12, '2026-10', 'REF-001'] },
      { name: 'checkQuoteBomPreviewReference', args: [12, '2026-10', { entryMode: 'REFERENCE', referenceCode: 'REF-001',
        referenceFingerprint: 'source', quantities: { 1: '6' } }] },
    ])
    await h.state.choose('UPLOAD')
    assert.deepEqual(h.state.rows, [])
  } finally { h.app.unmount() }
})
test('ordinary read-only preview cannot call either reference API even through component methods', async () => {
  const h = mount({ state: { editable: false, target }, preview: true })
  try {
    await h.state.search()
    await h.state.selectReference({ code: 'REF-001' })
    await h.state.upload({ target: { files: ['file'], value: 'file.xlsx' } })
    await h.state.searchExamples()
    await h.state.downloadTemplate({ code: 'REF-001' })
    assert.deepEqual(h.calls, [])
  } finally { h.app.unmount() }
})
test('admin upload checks use the preview endpoint and never retain or save a technical draft', async () => {
  const response = { product: target, rows: [{ hierarchy: '1', quantity: '4' }], upload: { fileName: 'BOM.xlsx' }, issues: [] }
  const h = mount({ state: { editable: false, target }, preview: true, previewContext: { itemId: 12, accountingMonth: '2026-10' } },
    { uploadQuoteBomPreview: response, searchQuoteBomPreviewReferences: [{ code: 'REF' }] })
  try {
    await h.state.choose('UPLOAD')
    h.state.exampleKeyword = 'REF'
    await h.state.searchExamples(); await h.state.downloadTemplate({ code: 'REF' })
    await h.state.upload({ target: { files: ['test-file'], value: 'test-file.xlsx' } })
    assert.deepEqual(h.state.rows, response.rows)
    assert.equal(h.state.previewChecked, true)
    assert.equal(h.state.saved, false)
    assert.equal(await h.state.save(), false)
    assert.deepEqual(h.calls.map(call => call.name), ['searchQuoteBomPreviewReferences', 'downloadQuoteBomPreviewTemplate', 'uploadQuoteBomPreview'])
  } finally { h.app.unmount() }
})
test('invalid trial quantities fail visibly before a check and never show a successful check', async () => {
  const h = mount({ state: { editable: false, target }, preview: true, previewContext: { itemId: 12, accountingMonth: '2026-10' } })
  try {
    h.state.reference = { productCode: 'REF', fingerprint: 'f' }
    h.state.rows = [{ hierarchy: '1', quantity: '-1' }]
    await h.state.checkInputs()
    assert.match(h.state.error, /非负数字/)
    assert.equal(h.state.previewChecked, false)
    assert.deepEqual(h.calls, [])
  } finally { h.app.unmount() }
})
test('editable reference BOM still saves quantities with its original identity and optimistic version', async () => {
  const h = mount({ productId: 34, allowed: true, state: { editable: true, rowVersion: 1, target, bom: {
    entryMode: 'REFERENCE', product: target, reference: { productCode: 'REF-1', fingerprint: 'original-source' },
    nodes: [{ input: { hierarchy: '1', quantity: '2' } }],
  } } })
  try {
    h.state.rows[0].quantity = '3'; h.state.changed()
    assert.equal(await h.state.save(), true)
    assert.deepEqual(h.calls, [{ name: 'saveTechnicalBom', args: [34, { expectedVersion: 1, entryMode: 'REFERENCE',
      referenceCode: 'REF-1', referenceFingerprint: 'original-source', quantities: { 1: '3' } }] }])
  } finally { h.app.unmount() }
})


test('exact model replacement refreshes the affected branch and saves its edited child quantity', async () => {
  const reference = { productCode: 'REF', fingerprint: 'original-source' }
  const newRoot = { hierarchy: '1', materialCode: 'NEW', model: 'NEW-MODEL', quantity: '2' }
  const newChild = { hierarchy: '1.1', materialCode: 'NEW-CHILD', quantity: '3' }
  const h = mount({ productId: 34, state: { editable: true, rowVersion: 1, target, bom: {
    entryMode: 'REFERENCE', reference, product: target,
    nodes: [{ input: { hierarchy: '1', materialCode: 'OLD', quantity: '2' } },
      { input: { hierarchy: '1.1', materialCode: 'OLD-CHILD', quantity: '9' } }],
  } }, allowed: true }, {
    searchTechnicalBomReplacements: [{ code: 'NEW', model: 'NEW-MODEL' }],
    checkTechnicalBomReference: { product: target, reference, rows: [newRoot, newChild], issues: [] },
    saveTechnicalBom: (id, body) => ({ rowVersion: body.expectedVersion + 1, versionId: 2,
      bom: { entryMode: 'REFERENCE', reference, product: target, replacements: body.replacements,
        nodes: [newRoot, newChild].map(input => ({ input: { ...input, quantity: body.quantities[input.hierarchy] } })) } }),
  })
  try {
    h.state.openReplacement(h.state.rows[0])
    h.state.replacementKeyword = 'NEW-MODEL'
    await h.state.searchReplacement()
    assert.deepEqual(h.state.rows.map(row => row.materialCode), ['NEW', 'NEW-CHILD'])
    assert.deepEqual(h.calls[1].args[1].quantities, { 1: '2' })
    assert.equal(h.state.saved, true)
    assert.equal(h.calls[2].name, 'saveTechnicalBom')
    assert.deepEqual(h.calls[2].args[1].quantities, { 1: '2', '1.1': '3' })
    h.state.editQuantity(h.state.rows[1], '5')
    await h.state.saveQuantity()
    assert.deepEqual(h.calls[3].args[1].quantities, { 1: '2', '1.1': '5' })
    assert.deepEqual(h.calls[3].args[1].replacements, { 1: 'NEW' })
    assert.equal(h.calls[3].args[1].expectedVersion, 2)
  } finally { h.app.unmount() }
})


test('failed replacement upload preserves the current BOM and does not discard its file', async () => {
  const hash = 'a'.repeat(64)
  const h = mount({ productId: 34, allowed: true, state: { editable: true, rowVersion: 1, target } }, {
    previewTechnicalBomUpload: { rows: [], issues: [{ message: '第2行无效' }] },
  })
  try {
    h.state.mode = 'UPLOAD'; h.state.file = { sha256: hash }; h.state.rows = [{ hierarchy: '1', quantity: '3' }]
    await h.state.upload({ target: { files: ['invalid-file'], value: 'invalid-file.xlsx' } })
    assert.equal(h.state.file.sha256, hash)
    assert.equal(h.state.rows[0].quantity, '3')
    assert.equal(h.state.canSave, false)
    assert.equal(h.calls.some(call => call.name === 'discardTemporaryTechnicalAttachment'), false)
  } finally { h.app.unmount() }
})
test('successful replacement cleans only the old temporary file and explicit cancellation keeps saved attachments', async () => {
  const old = 'a'.repeat(64), next = 'b'.repeat(64)
  const h = mount({ productId: 34, allowed: true, state: { editable: true, rowVersion: 1, target } }, {
    previewTechnicalBomUpload: { product: target, rows: [{ hierarchy: '1', quantity: '4' }], upload: { sha256: next }, issues: [] },
    saveTechnicalBom: { rowVersion: 2, bom: { entryMode: 'UPLOAD', upload: { sha256: next },
      nodes: [{ input: { hierarchy: '1', quantity: '4' } }] } },
  })
  try {
    h.state.mode = 'UPLOAD'; h.state.file = { sha256: old }; h.state.rows = [{ hierarchy: '1', quantity: '3' }]
    await h.state.upload({ target: { files: ['valid-file'], value: 'valid-file.xlsx' } })
    assert.equal(h.state.file.sha256, next)
    assert.deepEqual(h.calls.filter(call => call.name === 'discardTemporaryTechnicalAttachment').map(call => call.args), [[34, old]])
    await h.state.choose('REFERENCE')
    assert.equal(h.calls.at(-1).name, 'saveTechnicalBom')
    await h.state.choose('UPLOAD')
    assert.equal(h.state.file.sha256, next)
    assert.equal(h.state.saved, true)
  } finally { h.app.unmount() }
  const saved = mount({ productId: 34, allowed: true, state: { editable: true, rowVersion: 1, target,
    bom: { entryMode: 'UPLOAD', upload: { sha256: old }, nodes: [{ input: { hierarchy: '1', quantity: '2' } }] } } })
  try { await saved.state.choose('REFERENCE'); assert.deepEqual(saved.calls, []) }
  finally { saved.app.unmount() }
})
test('save network failure retains the complete editable input for an explicit retry', async () => {
  let attempts = 0
  const h = mount({ productId: 34, allowed: true, state: { editable: true, rowVersion: 7, target } }, {
    saveTechnicalBom: () => { if (++attempts === 1) throw new Error('网络中断'); return { rowVersion: 8, bom: { entryMode: 'UPLOAD', upload: { sha256: 'c'.repeat(64) }, nodes: [{ input: { hierarchy: '1', quantity: '8' } }] } } },
  })
  try {
    h.state.mode = 'UPLOAD'; h.state.file = { sha256: 'c'.repeat(64) }; h.state.rows = [{ hierarchy: '1', quantity: '8' }]
    assert.equal(await h.state.save(), false)
    assert.equal(h.state.saved, false); assert.equal(h.state.rows[0].quantity, '8'); assert.equal(h.state.canSave, true)
    assert.match(h.state.error, /网络中断/)
    assert.equal(await h.state.save(), true)
    assert.deepEqual(h.calls[0].args, h.calls[1].args)
  } finally { h.app.unmount() }
})

test('技术上传成功即保存，重传只用当前版本，错误文件不覆盖，未提交不显示为审批通过', async () => {
  const draft = { editable: true, rowVersion: 1, target }
  let attempts = 0
  const h = mount({ productId: 34, allowed: true, state: draft }, {
    previewTechnicalBomUpload: (id, file) => file === 'bad' ? { issues: [{ message: '格式错误' }] }
      : { product: target, rows: [{ hierarchy: '1', quantity: '2' }], upload: { sha256: file }, issues: [] },
    saveTechnicalBom: (id, body) => ({
      ...draft, rowVersion: ++attempts + 1, versionId: 7,
      bom: { entryMode: 'UPLOAD', upload: { sha256: body.fileSha256 }, product: target,
        nodes: [{ input: { hierarchy: '1', name: '钢球', quantity: '2' }, pending: { kind: 'MATERIAL' } }] },
    }),
  })
  try {
    await h.state.choose('UPLOAD')
    for (const file of ['A','bad','B']) {
      await h.state.upload({ target: { files: [file] } })
      assert.equal(h.state.saved, true)
      assert.equal(h.state.file.sha256, file === 'bad' ? 'A' : file)
      assert.deepEqual(h.state.getPreviewInputs(), {})
    }
    await h.state.acceptDecision({ path: '1', selection: { materialCode: '100' } })
    assert.deepEqual(h.calls.filter(c => c.name === 'saveTechnicalBom').map(c => c.args[1]), [
      { expectedVersion: 1, entryMode: 'UPLOAD', fileSha256: 'A' },
      { expectedVersion: 2, entryMode: 'UPLOAD', fileSha256: 'B' },
      { expectedVersion: 3, entryMode: 'UPLOAD', fileSha256: 'B', selections: { 1: { materialCode: '100' } } },
    ])
  } finally { h.app.unmount() }
})

test('技术引用、改量、补料都即时更新同份草稿，换件后按预览给出的新下级保存', async () => {
  const reference = { productCode: 'REF', fingerprint: 'f' }
  const response = { reference, product: target, rows: [{ hierarchy: '1', quantity: '2', materialCode: 'M' }] }
  let version = 20
  const h = mount({ productId: 10, allowed: true, state: { editable: true, target, rowVersion: version } }, {
    fetchTechnicalBomReference: response,
    saveTechnicalBom: (id, body) => ({ editable: true, target, rowVersion: ++version, versionId: 7,
      bom: { reference, entryMode: 'REFERENCE', product: target, nodes: [
        { input: { ...response.rows[0], quantity: body.quantities[1] }, pending: { kind: 'RAW' } },
      ] } }),
  })
  try {
    await h.state.choose('REFERENCE')
    await h.state.selectReference({ code: 'REF' })
    assert.equal(h.state.saved, true)
    h.state.rows[0].quantity = '4'
    h.state.changed()
    await h.state.saveQuantity()
    const material = { processType: '原材料加工', grossWeightKg: '0.04' }
    await h.state.acceptDecision({ path: '1', material })
    const saves = h.calls.filter(c => c.name === 'saveTechnicalBom').map(c => c.args[1])
    assert.deepEqual(saves.map(s => [s.expectedVersion, s.quantities]), [[20, { 1: '2' }],[21, { 1: '4' }],[22, { 1: '4' }]])
    assert.deepEqual(saves[2].materials, { 1: material })
    await h.state.save(true)
    assert.equal(h.calls.filter(c => c.name === 'saveTechnicalBom').length, 3)
  } finally { h.app.unmount() }
})

test('手输无档型号直接保存，新增下级后数量独立，保存失败不丢原草稿', async () => {
  const reference = { productCode: 'REF', fingerprint: 'before' }
  const row = { hierarchy: '1', name: '总成', materialCode: 'A', attribute: '制造件', quantity: '2', unit: '只' }
  const manual = { name: '钢球', model: 'ABC-001', unit: '只', attribute: '采购件' }
  const child = { hierarchy: '1.1', ...manual, materialCode: manual.model, quantity: '5' }
  const state = { editable: true, rowVersion: 3, target, bom: { entryMode: 'REFERENCE', reference, product: target, nodes: [{ input: row }] } }
  let failed = true
  const h = mount({ productId: 34, state, allowed: true }, {
    searchTechnicalBomReplacements: [],
    checkTechnicalBomReference: { reference, product: target, rows: [row, child], issues: [] },
    saveTechnicalBom: (id, body) => {
      if (failed) throw Error('资料已变化')
      return { ...state, rowVersion: 4, bom: { ...state.bom, edits: body.edits,
        nodes: [row, child].map(input => ({ input: { ...input, quantity: body.quantities[input.hierarchy] } })) } }
    },
  })
  try {
    h.state.openReplacement(h.state.rows[0], 'ADD')
    h.state.replacementKeyword = 'ABC-001'
    await h.state.searchReplacement()
    assert.equal(h.state.replacementSearched, true)
    await h.state.acceptPart({ manual, quantity: '5' })
    assert.deepEqual(h.calls.map(call => call.name), ['searchTechnicalBomReplacements', 'saveTechnicalBom'])
    assert.equal(h.state.error, '资料已变化')
    assert.equal(h.state.rows.length, 1)
    assert.equal(h.state.saved, true)
    failed = false
    await h.state.acceptPart({ manual, quantity: '5' })
    assert.equal(h.state.rows.length, 2)
    assert.equal(h.state.saved, true)
    h.state.editQuantity(h.state.rows[1], '6')
    await h.state.saveQuantity()
    const body = h.calls.at(-1).args[1]
    assert.equal(body.expectedVersion, 4)
    assert.deepEqual(body.quantities, { 1: '2', '1.1': '6' })
    assert.deepEqual(body.edits, { '1.1': { action: 'ADD', manual } })
  } finally { h.app.unmount() }
})

function replacementForm({ preview = false, fail = false } = {}) {
  const reference = { productCode: 'REF', fingerprint: 'source' }
  const original = { hierarchy: '1', materialCode: 'A', model: 'S-6', quantity: '0.57', unit: '只' }
  const other = { hierarchy: '10', materialCode: 'B', quantity: '2', unit: '只' }
  const candidates = ['A', 'B'].map(code => ({ code, name: '套管', model: 'S-6', unit: '只', attribute: '制造件' }))
  const inputs = [original, { hierarchy: '1.1', materialCode: 'OLD', quantity: '99' }, other]
  const updated = [{ ...original, materialCode: 'B', name: '新套管' },
    { hierarchy: '1.1', materialCode: 'R', attribute: '采购件', quantity: '0.76', unit: '米' },
    { hierarchy: '1.2', materialCode: 'V', attribute: '虚拟件', quantity: '0.01' },
    { hierarchy: '1.2.1', materialCode: 'P', attribute: '采购件', quantity: '2' }, other]
  const bom = { entryMode: 'REFERENCE', reference, product: target, nodes: inputs.map(input => ({ input })) }
  const checked = { product: target, reference, rows: updated, issues: fail ? [{ message: '来源变化' }] : [] }
  const h = mount({ productId: 34, state: { editable: true, rowVersion: 9, target, bom }, allowed: true,
    preview, previewContext: preview ? { itemId: 45, accountingMonth: '2026-12' } : undefined }, {
    searchTechnicalBomReplacements: candidates, searchQuoteBomPreviewReplacements: candidates,
    checkTechnicalBomReference: checked, checkQuoteBomPreviewReference: checked,
    saveTechnicalBom: (id, body) => ({ rowVersion: body.expectedVersion + 1,
      bom: { ...bom, replacements: body.replacements, nodes: updated.map(input =>
        ({ input: { ...input, quantity: body.quantities[input.hierarchy] } })) } }),
  })
  h.state.openReplacement(h.state.rows[0])
  h.state.replacementKeyword = 'S-6'
  return { ...h, choice: candidates[1] }
}

test('同型号先看所选料号的直接下级，不保存，不混入同料另一处和孙件', async () => {
  const h = replacementForm()
  try {
    await h.state.searchReplacement()
    assert.deepEqual(h.state.replacementMatches.map(item => item.code), ['A', 'B'])
    assert.deepEqual(h.calls.map(x => x.name), ['searchTechnicalBomReplacements'])
    await h.state.inspectReplacement(h.choice)
    assert.equal(h.state.partPreview.code, 'B')
    assert.deepEqual(h.state.partPreview.children.map(row => [row.materialCode, row.quantity]), [['R', '0.76'], ['V', '0.01']])
    assert.deepEqual(h.calls[1].args[1].replacements, { 1: 'B' })
    assert.deepEqual(h.calls[1].args[1].quantities, { 1: '0.57', 10: '2' })
    assert.equal(h.calls.length, 2)
    assert.equal(h.state.rows[0].materialCode, 'A')
    h.state.resetSearch()
    assert.equal(h.state.partPreview, null)
  } finally { h.app.unmount() }
})

test('同型号换件后定位到新树，原有下级用量不得串入，改量再保存保留料号和其它位置', async () => {
  const h = replacementForm()
  try {
    await h.state.searchReplacement()
    await h.state.acceptPart({ materialCode: h.choice.code, attribute: h.choice.attribute, quantity: '0.57' })
    assert.equal(h.state.replacementPath, '1')
    assert.deepEqual(h.state.rows.map(r => r.materialCode), ['B', 'R', 'V', 'P', 'B'])
    assert.deepEqual(h.calls[2].args[1].quantities, { 1: '0.57', '1.1': '0.76', '1.2': '0.01', '1.2.1': '2', 10: '2' })
    h.state.editQuantity(h.state.rows[1], '0.80')
    await h.state.saveQuantity()
    assert.equal(h.state.rows[1].quantity, '0.80')
    assert.equal(h.state.rows[4].quantity, '2')
    assert.deepEqual(h.calls[3].args[1].replacements, { 1: 'B' })
  } finally { h.app.unmount() }
})

test('管理员看委外下级只走预览，校验失败保留原行和选料窗口', async () => {
  const h = replacementForm({ preview: true, fail: true })
  try {
    await h.state.inspectReplacement({ ...h.choice, attribute: '委外加工件' })
    assert.equal(h.state.error, '来源变化')
    assert.equal(h.state.partPreview, null)
    assert.equal(h.state.replacementVisible, true)
    assert.equal(h.state.rows[0].materialCode, 'A')
    assert.deepEqual(h.calls.map(x => x.name), ['checkQuoteBomPreviewReference'])
    assert.deepEqual(h.calls[0].args.slice(0, 2), [45, '2026-12'])
  } finally { h.app.unmount() }
})
