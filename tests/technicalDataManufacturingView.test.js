import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { parse, babelParse } from '@vue/compiler-sfc'
import { computed, reactive, ref as vueRef } from 'vue'
import { isDrawingRawAlert } from '../src/utils/technicalDataWorkbench.js'
import { drawingRawIssue, pendingDrawingNodes, manufacturingNodeRows, singlePartScrapWeight } from '../src/utils/technicalBomWorkbench.js'
import { findModule, isTechnicalModuleStatusOnly } from '../src/utils/technicalDataWorkbench.js'

const source = parse(readFileSync(new URL('../src/views/technical-data/tasks/index.vue', import.meta.url), 'utf8')).descriptor.scriptSetup.content
const declarations = babelParse(source, { sourceType: 'module' }).program.body
const functions = ['isUnassigned', 'moduleAction', 'open'].map(name => {
  const node = declarations.find(node => node.type === 'FunctionDeclaration' && node.id.name === name)
  return source.slice(node.start, node.end)
}).join('\n')
const ref = value => ({ value })
function harness(overview = true) {
  const calls = [], entryPreview = ref(null), inspectRow = ref(null)
  const deps = { canViewSupplementOverview: ref(overview), canManage: ref(overview), submissionBusy: ref(false),
    findModule, isTechnicalModuleStatusOnly, entryPreview, inspectRow, inspectModule: ref(''),
    router: { push: route => calls.push(route) }, persistState: () => {},
    openPanel: (taskId, module) => calls.push({ taskId, module }) }
  const actions = new Function(...Object.keys(deps), `${functions}; return { moduleAction, open }`)(...Object.values(deps))
  return { ...actions, entryPreview, inspectRow, calls }
}
const row = () => ({ taskId: null, taskStatus: 'UNASSIGNED', oaNo: 'OA-1', accountingMonth: '2026-10',
  assignedModules: [], editableModules: [], product: { id: null, oaFormItemId: 991397, modules: [
    { moduleType: 'MANUFACTURING', required: true, moduleStatus: 'PENDING', sourceAvailability: 'MISSING' },
  ] } })

test('unassigned manufacturing opens the read-only detail form instead of a gap explanation', async () => {
  const h = harness(), product = row()
  assert.equal(h.moduleAction(product, 'MANUFACTURING'), '查看明细')
  await h.open(product, 'MANUFACTURING')
  assert.deepEqual(h.entryPreview.value, { row: product, module: 'MANUFACTURING' })
  assert.equal(h.inspectRow.value, null)
  assert.deepEqual(h.calls, [])
})

test('submitted manufacturing opens its existing task and version view', async () => {
  const h = harness(), product = row()
  Object.assign(product, { taskId: 123, taskStatus: 'SUBMITTED' })
  Object.assign(product.product.modules[0], { moduleStatus: 'SUBMITTED', currentVersionId: 456 })
  await h.open(product, 'MANUFACTURING')
  assert.deepEqual(h.calls, [{ taskId: 123, module: 'MANUFACTURING' }])
  assert.equal(h.entryPreview.value, null)
})

test('assigned technician retains editing access and unassigned modules remain hidden', async () => {
  const h = harness(false), product = row()
  assert.equal(h.moduleAction(product, 'MANUFACTURING'), '')
  Object.assign(product, { taskId: 123, taskStatus: 'PENDING', assignedModules: ['MANUFACTURING'], editableModules: ['MANUFACTURING'] })
  assert.equal(h.moduleAction(product, 'MANUFACTURING'), '填写原材料')
  await h.open(product, 'MANUFACTURING')
  assert.deepEqual(h.calls, [{ taskId: 123, module: 'MANUFACTURING' }])
})

const formSource = parse(readFileSync(new URL('../src/components/technical-data/TechnicalDataManufacturingForm.vue', import.meta.url), 'utf8')).descriptor.scriptSetup.content
const formDeclarations = babelParse(formSource, { sourceType: 'module' }).program.body
function formHarness(props, response, overrides = {}) {
  const calls = [], state = vueRef(null), draft = reactive({})
  const deps = { props, state, draft, computed, singlePartScrapWeight, loading: vueRef(false), saving: vueRef(false), error: vueRef(''),
    isDrawingRawAlert, drawingRawIssue, manufacturingNodeRows, rawResults: reactive({}), rawFieldKeys: reactive({}), rawFields: new Map(), candidates: reactive({}), reported: reactive({}), pendingReports: new Map(), codeChecks: new Map(), noticeErrors: reactive({}), supplyFields: new Map(),
    rawDirty: vueRef(false), supplyDirty: vueRef(false), pendingMode: vueRef(null), visibleSupplies: vueRef([]), editKnown: vueRef(false), options: reactive({}), rawMaterialCodes: reactive({}), emit: () => {}, ElMessage: { success: () => {} },
    fetchQuoteTechnicalDataManufacturing: async (...args) => { calls.push(['quote', ...args]); return response },
    fetchTechnicalDataManufacturing: async (...args) => { calls.push(['product', ...args]); return response },
    fetchManufacturingMaterialOptions: async (...args) => { calls.push(['options', ...args]); return [] },
    fetchTechnicalBomScrapOptions: async (...args) => { calls.push(['candidates', ...args]); return [] },
    recordTechnicalScrapGap: async (...args) => { calls.push(['gap', ...args]); return { missing: args[1].action === 'NOTIFY', noticeId: args[1].action === 'NOTIFY' ? 91 : null } },
    saveTechnicalDataManufacturing: async (...args) => { calls.push(['save', ...args]); return { ...response, issues: [] } }, ...overrides }
  const body = formDeclarations.filter(node =>
    node.type === 'FunctionDeclaration' && ['install', 'load', 'currentInput', 'save', 'displayValue', 'appliedWeightGrams', 'netWeightGrams', 'changed', 'rawMaterialChanged', 'clear', 'clearScrap','setScrapMode','chooseScrap','canDecideScrap','canPickScrap','scrapMode','scrapKeyword','rawInput','readSupplyRaw','setRaw', 'rawResult', 'autoScrap','matchesNotice','canNotify','reflectCodeMapping','syncGap','reportMissing','confirmRaw','findScrapForSpec','switchBasis','withdrawGap','recheckScrap','lookupRaw','lookupEnteredMaterial','onlyScrap'].includes(node.id.name)
    || node.type === 'VariableDeclaration' && ['canEdit', 'canFill', 'editableRows', 'visibleRows', 'visibleSaved', 'visibleIssues', 'routineIssues', 'scrapWeights'].includes(node.declarations[0].id.name)
  ).map(node => formSource.slice(node.start, node.end)).join('\n')
  const methods = new Function(...Object.keys(deps), `${body}; return { load, save, setScrapMode, chooseScrap, canPickScrap, scrapMode, scrapKeyword, canEdit, canFill, editableRows, displayValue, netWeightGrams, rawMaterialChanged, clear, setRaw, rawResult, autoScrap, currentInput, visibleRows, readSupplyRaw, confirmRaw, switchBasis, recheckScrap, reportMissing, withdrawGap, canNotify, onlyScrap, lookupEnteredMaterial, visibleSaved, visibleIssues, scrapWeights }`)(...Object.values(deps))
  return { ...methods, calls, state, draft, options: deps.options, candidates: deps.candidates, reported: deps.reported, error: deps.error, pendingMode: deps.pendingMode, visibleSupplies: deps.visibleSupplies }
}

test('changing one raw material clears its previous weights and length without touching sibling inputs', async () => {
  const h = formHarness({ productId: 1, editable: true }, { editable: true, source: { nodes: [
    { sourceNodeId: 10, state: 'MISSING_RAW' }, { sourceNodeId: 11, state: 'MISSING_RAW' },
  ] }, saved: { items: [
    { parentSourceNodeId: 10, rawMaterialNo: 'A', netLengthMm: 20, grossWeightKg: 0.1 },
    { parentSourceNodeId: 11, rawMaterialNo: 'A', netLengthMm: 30, grossWeightKg: 0.2 },
  ] } })
  await h.load();const sibling = structuredClone({ ...h.draft[11] })
  h.draft[10].rawMaterialNo = 'B';h.rawMaterialChanged({ sourceNodeId: 10 })
  assert.deepEqual({ ...h.draft[10] }, { rawMaterialNo: 'B', netLengthMm: '', grossWeightKg: '' })
  assert.deepEqual({ ...h.draft[11] }, sibling)
})
test('normalizing the same material and entering the first code retain deliberate input; clear still resets the whole row', async () => {
  const h = formHarness({ productId: 1, editable: true }, { editable: true, source: { nodes: [
    { sourceNodeId: 10, state: 'MISSING_RAW' }, { sourceNodeId: 11, state: 'MISSING_RAW' },
  ] }, saved: { items: [{ parentSourceNodeId: 10, rawMaterialNo: 'A', netLengthMm: 20, grossWeightKg: 0.1 }] } })
  await h.load();h.draft[10].rawMaterialNo = ' a ';h.rawMaterialChanged({ sourceNodeId: 10 })
  assert.equal(h.draft[10].grossWeightKg, 0.1);assert.equal(h.draft[10].netLengthMm, 20)
  Object.assign(h.draft[11], { rawMaterialNo: 'B', netLengthMm: 30, grossWeightKg: 0.2 });h.rawMaterialChanged({ sourceNodeId: 11 })
  assert.equal(h.draft[11].grossWeightKg, 0.2);h.clear({ sourceNodeId: 11 })
  assert.deepEqual({ ...h.draft[11] }, { rawMaterialNo: '', netLengthMm: '', grossWeightKg: '' })
})

test('saving one expanded node preserves the saved quantities and materials of its siblings', async () => {
  const response = { editable: true, expectedVersion: 7, historical: false,
    source: { sourceVersionId: 15, fingerprint: 'unchanged-source', nodes: [
      { sourceNodeId: 10, state: 'MISSING_RAW' }, { sourceNodeId: 11, state: 'MISSING_RAW' },
    ] }, saved: { items: [
      { parentSourceNodeId: '10', rawMaterialNo: '001', netLengthMm: 20, grossWeightKg: 0.1 },
      { parentSourceNodeId: '11', rawMaterialNo: '002', netLengthMm: 30, grossWeightKg: 0.2 },
    ] } }
  const h = formHarness({ productId: 1, editable: true, sourceNodeId: '10' }, response)
  await h.load()
  h.draft[10].grossWeightKg = 0.15
  await h.save(false)
  const body = h.calls.find(call => call[0] === 'save')[2]
  assert.equal(body.expectedVersion, 7)
  assert.equal(body.editedSourceNodeId, 10)
  assert.equal(body.editedNoticeId, null)
  assert.equal(body.sourceFingerprint, 'unchanged-source')
  assert.equal(body.items[0].grossWeightKg, 0.15)
  assert.deepEqual(body.items[1], { parentSourceNodeId: 11, rawMaterialNo: '002', netLengthMm: 30, grossWeightKg: 0.2, reuseReference: undefined })
})

test('quote manufacturing details use the quote item and month, with no write even if edit is requested', async () => {
  const h = formHarness({ quoteItemId: 991397, accountingMonth: '2026-10', editable: true }, {
    editable: true, historical: false, source: { sourceVersionId: 911011, nodes: [
      { sourceNodeId: 12, state: 'MISSING_RAW', name: '接管', parentMaterialNo: '9990000051108' },
    ] }, saved: null,
  })
  await h.load()
  assert.equal(h.editableRows.value[0].name, '接管')
  assert.equal(h.displayValue(h.draft[12].netLengthMm), '尚未填写')
  assert.equal(h.displayValue(h.draft[12].grossWeightKg), '尚未填写')
  assert.equal(h.displayValue(0), 0)
  assert.equal(h.canEdit.value, false)
  await h.save(false)
  assert.deepEqual(h.calls, [['quote', 991397, '2026-10']])
})

test('submitted details render the saved material, length and weight from the selected version', async () => {
  const h = formHarness({ productId: 234, versionId: 456, editable: false }, {
    editable: false, historical: true, saved: { items: [{ parentSourceNodeId: '12', parentMaterialNo: '9990000051108',
      rawMaterialNo: '301050747', netLengthMm: 73, grossWeightKg: 0.0106172,
      evidence: { parentName: '接管', parentDrawingNo: 'T-JG-0478', parentQuantity: 1 } }] },
  })
  await h.load()
  assert.deepEqual(h.calls, [['product', 234, 456]])
  assert.equal(h.editableRows.value[0].drawingNo, 'T-JG-0478')
  assert.deepEqual(h.draft[12], { rawMaterialNo: '301050747', netLengthMm: 73, grossWeightKg: 0.0106172 })
  assert.equal(h.canEdit.value, false)
  await h.save(false)
  assert.equal(h.calls.length, 1)
})

test('assigned admin can try the live manufacturing fields without saving or reporting a scrap gap', async () => {
  const h = formHarness({ productId: 234, trial: true }, {
    editable: false, historical: false, source: { sourceVersionId: 456, nodes: [{ sourceNodeId: 12, state: 'MISSING_RAW' }] },
  })
  await h.load()
  assert.equal(h.canFill.value, true)
  assert.equal(h.canEdit.value, false)
  h.setRaw({ sourceNodeId: 12 }, '301050747')
  assert.equal(h.draft[12].rawMaterialNo, '301050747')
  await h.save(false)
  assert.equal(await h.reportMissing({ sourceNodeId: 12 }), false)
  assert.equal(await h.withdrawGap({ sourceNodeId: 12 }), false)
  assert.deepEqual(h.calls, [['product', 234, undefined]])
  h.state.value.historical = true
  assert.equal(h.canFill.value, false)
})

test('技术更正自动净重时按新值试算废料，保留原重，保存传克', async () => {
  const node = { sourceNodeId: 8, state: 'MISSING_RAW', sourceNetWeight: '0.064', sourceNetWeightUnit: 'kg' }
  const h = formHarness({ productId: 15, editable: true }, {
    editable: true, source: { sourceVersionId: 14, fingerprint: 'same', nodes: [node] },
  })
  await h.load()
  Object.assign(h.draft[8], { rawMaterialNo: 'RAW', grossWeightKg: '0.070', processType: '原材料加工' })
  assert.equal(h.scrapWeights.value[8].text, '单件废料重 6 g（毛重 − 净重）')
  h.draft[8].netWeightG = '62'
  assert.equal(h.scrapWeights.value[8].text, '单件废料重 8 g（毛重 − 净重）')
  assert.equal(h.currentInput().items[0].netWeightG, '62')
  assert.equal(h.netWeightGrams(node), '64')
  h.draft[8].netWeightG = '71'
  assert.equal(h.scrapWeights.value[8].invalid, true)
})

test('重新打开沿用更正值，新单采用生效值，不能把自动带出值作为技术员的新输入', async () => {
  const source = { nodes: [{ sourceNodeId: 8, parentMaterialNo: 'A', state: 'MISSING_RAW', sourceNetWeight: '63', sourceNetWeightUnit: 'g' }] }
  const active = formHarness({ productId: 16, editable: true }, { editable: true, source, adoptedNetWeightsG: { A: '62' } })
  await active.load()
  assert.deepEqual(active.currentInput().items, [])
  Object.assign(active.draft[8], { rawMaterialNo: 'RAW', grossWeightKg: '0.070', processType: '原材料加工' })
  assert.equal(active.scrapWeights.value[8].text, '单件废料重 8 g（毛重 − 净重）')
  assert.equal(active.currentInput().items[0].netWeightG, undefined)
  active.draft[8].netWeightG = '0'
  await assert.rejects(() => active.readSupplyRaw(8), /单件净重/)
  const saved = { items: [{ parentSourceNodeId: '8', parentMaterialNo: 'A', rawMaterialNo: 'RAW', grossWeightKg: '0.070',
    evidence: { sourceNetWeight: '64', sourceNetWeightUnit: 'g', netWeightChange: { beforeG: '64', afterG: '61' } } }] }
  const old = formHarness({ productId: 16, editable: true, trial: false }, { editable: false, historical: true, saved })
  await old.load()
  assert.equal(old.canFill.value, false)
  assert.equal(old.draft[8].netWeightG, '61')
  assert.equal(old.scrapWeights.value[8].text, '单件废料重 9 g（毛重 − 净重）')
})

test('single part net weight displays in grams for live and saved kilogram values', () => {
  const h = formHarness({}, {})
  assert.equal(h.netWeightGrams({ sourceNetWeight: 10.5, sourceNetWeightUnit: 'g' }), '10.5')
  assert.equal(h.netWeightGrams({ sourceNetWeight: '0.0105', sourceNetWeightUnit: 'kg' }), '10.5')
  assert.equal(h.netWeightGrams({ sourceNetWeight: '0.0093', sourceNetWeightUnit: '千克' }), '9.3')
  assert.equal(h.netWeightGrams({ sourceNetWeight: null }), '未提供')
  assert.equal(h.netWeightGrams({ sourceNetWeight: 10.5, sourceNetWeightUnit: null }), '单位未明确')
})


test('a matching manufactured component is filled from its saved sibling and saved with provenance', async () => {
  const h = formHarness({ productId: 15, editable: true }, {
    expectedVersion: 3, editable: true, historical: false, source: { sourceVersionId: 14, fingerprint: 'source-hash', nodes: [
      { sourceNodeId: 366, state: 'MISSING_RAW', name: '接管', parentMaterialNo: '9990000051108' },
      { sourceNodeId: 367, state: 'MISSING_RAW', name: '膜片', parentMaterialNo: '1064000300093' },
    ] }, saved: null, reusedItems: [{ parentSourceNodeId: 366, sourceProductId: 14, sourceProductCode: '1064100050088',
      rawMaterialNo: '301050747', netLengthMm: 1, grossWeightKg: 0.01067, sourceReference: 'TECH_MANUFACTURING:0088:7:348:hash' }],
  })
  await h.load()
  assert.equal(h.draft[366].rawMaterialNo, '301050747')
  assert.equal(h.draft[366].grossWeightKg, 0.01067)
  assert.equal(h.draft[367].rawMaterialNo, '')
  assert.deepEqual(h.calls, [['product', 15, undefined]]) // Opening is read-only.
  await h.save(false)
  const body = h.calls.find(call => call[0] === 'save')[2]
  assert.equal(body.expectedVersion, 3)
  assert.equal(body.sourceVersionId, 14)
  assert.deepEqual(body.items, [{ parentSourceNodeId: 366, rawMaterialNo: '301050747', netLengthMm: 1,
    grossWeightKg: 0.01067, reuseReference: 'TECH_MANUFACTURING:0088:7:348:hash' }])
})

test('manual raw, net grams and explicit scrap on two technical nodes survive saving one expanded node', async () => {
  const response = {
    expectedVersion: 7, editable: true,
    source: { sourceVersionId: 4, fingerprint: 'same', nodes: [
      { sourceNodeId: 8, state: 'MISSING_RAW', supplyMode: 'MANUFACTURE' },
      { sourceNodeId: 9, state: 'MISSING_RAW', supplyMode: 'OUTSOURCE' },
    ] },
    saved: { items: [
      { parentSourceNodeId: '8', rawMaterialNo: 'RAW-A', unit: 'g', netWeightKg: '0.0031', grossWeightKg: '0.005', netLengthMm: 2,
        evidence: { manualRaw: true, manualNetWeight: true, manualScrap: true, scrapStatus: 'MATCHED', scrapMappings: [{ materialNo: 'SCRAP-A' }] } },
      { parentSourceNodeId: '9', rawMaterialNo: 'RAW-B', unit: 'kg', grossWeightKg: '0.008', netLengthMm: 3,
        evidence: { manualRaw: true, manualScrap: true, scrapStatus: 'NO_SCRAP_CONFIRMED' } },
    ] },
  }
  const h = formHarness({ productId: 3, editable: true, sourceNodeId: '8' }, response)
  await h.load()
  h.draft[8].netWeightG = '3.2'
  await h.save(false)
  const body = h.calls.at(-1)[2]
  assert.equal(body.items[0].netWeightG, '3.2')
  assert.equal(body.items[0].rawUnit, 'g')
  assert.equal(body.items[0].scrapMaterialNo, 'SCRAP-A')
  assert.equal(body.items[1].noScrap, true)
  assert.equal(body.items[1].rawUnit, 'kg')
  assert.equal(body.items[1].netWeightG, undefined)
})

test('switching an unclassified drawing displays raw inputs immediately and preserves them until the combined save', async () => {
  const row = { sourceNodeId: 81, drawingNo: 'PST2A-07001', state: 'SUPPLY_NEEDED' }
  const h = formHarness({ productId: 9, editable: true, sourceNodeId: 81 }, { editable: true, source: { nodes: [row] } })
  await h.load()
  h.visibleSupplies.value = [row]
  assert.equal(h.visibleRows.value.length, 0)
  h.pendingMode.value = 'MANUFACTURE'
  assert.equal(h.visibleRows.value[0].supplyMode, 'MANUFACTURE')
  Object.assign(h.draft[81], { rawMaterialNo: 'PLATE', grossWeightKg: '0.04', netWeightG: '12', netLengthMm: '2', rawUnit: 'kg', noScrap: true })
  h.pendingMode.value = 'PURCHASE'
  assert.equal(h.visibleRows.value.length, 0)
  h.pendingMode.value = 'OUTSOURCE'
  assert.equal(h.visibleRows.value[0].supplyMode, 'OUTSOURCE')
  assert.equal((await h.readSupplyRaw(81)).netWeightG, '12')
  assert.equal((await h.readSupplyRaw(81)).rawMaterialNo, 'PLATE')
  assert.deepEqual(h.calls, [['product', 9, undefined]])
})

const film = { sourceNodeId: 1473, name: '膜片', specification: 'SUS301-CSP EH t0.15', state: 'MISSING_RAW' }
const filmScope = { productId: 62, sourceNodeId: 1473, editable: true }
const filmData = { editable: true, expectedVersion: 3, source: { sourceVersionId: 60, fingerprint: 'drawing', nodes: [film] } }
const steel = { materialNo: '337106621', name: '不锈钢带', unit: 'kg', scrapStatus: 'MISSING', scrapMappings: [] }
const chips = { materialNo: '301990444', name: '废不锈钢沫和丝网', unit: 'kg' }
test('试填、失焦、重新检查和尝试保存都不通知，技术明确通知一次；映射补齐后可直接复查', async () => {
  let available = false
  const h = formHarness(filmScope, filmData, {
    fetchManufacturingMaterialOptions: async () => available ? [{ ...steel, scrapStatus: 'MATCHED', scrapMappings: [chips] }] : [steel],
  })
  await h.load()
  h.setRaw(film, steel.materialNo)
  Object.assign(h.draft[1473], { processType:'原材料加工', grossWeightKg: '0.002' })
  const result = { status:'matched', keyword:steel.materialNo, option:steel }
  h.rawResult(film,result)
  assert.equal(h.reported[1473], undefined)
  await h.confirmRaw(film,result)
  assert.equal(h.canNotify(film), true)
  await h.recheckScrap(film)
  await h.save()
  assert.equal(h.calls.filter(call => call[0] === 'gap').length, 0)
  const reopened = formHarness(filmScope, filmData)
  await reopened.load()
  assert.equal(reopened.draft[1473].rawMaterialNo, '')
  assert.equal(reopened.reported[1473], undefined)
  await h.reportMissing(film)
  await h.reportMissing(film)
  const notifications = h.calls.filter(call => call[0] === 'gap')
  assert.equal(notifications.length, 1)
  assert.equal(notifications[0][2].action, 'NOTIFY')
  assert.equal(notifications[0][2].expectedNoticeId, null)
  assert.equal(h.reported[1473].missing,true)
  await h.save()
  assert.equal(h.calls.some(call => call[0] === 'save'),false)
  assert.match(h.error.value,/337106621/)
  available = true
  await h.recheckScrap(film)
  assert.equal(h.error.value,'')
  assert.equal(h.draft[1473].grossWeightKg,'0.002')
  assert.equal(h.reported[1473].missing,false)
  assert.match(h.autoScrap(film),/301990444/)
  assert.equal(h.calls.filter(call => call[0] === 'gap').length, 1)
})
test('独立上传和参考 BOM 保留完整材料规格及废料选择', async () => {
  const h = formHarness({ ...filmScope, bomPath: '1.1', initialState: filmData }, filmData, { fetchTechnicalBomScrapOptions: async () => [chips] })
  await h.load()
  h.draft[1473].processType='原材料加工'
  await h.switchBasis(film)
  assert.equal(h.draft[1473].rawMaterialNo, film.specification)
  await assert.rejects(h.readSupplyRaw(1473),/选择/)
  h.draft[1473].scrapMaterialNo=chips.materialNo
  await h.save()
  const item=h.calls.find(call => call[0] === 'save')[2].items[0]
  assert.equal(item.materialBasis,'SPEC')
  assert.equal(item.scrapMaterialNo,chips.materialNo)
})
test('已有料号通知后，试填其他料号或退出仍保留原通知，明确撤回使用原料号和通知版本', async () => {
  const gap = { sourceNodeId: 1473, materialBasis: 'CODE', materialNo: steel.materialNo, missing: true, noticeId: 19 }
  const data = { ...filmData, scrapMappingGaps: [gap] }
  const h = formHarness(filmScope, data, { fetchManufacturingMaterialOptions: async () => [steel] })
  await h.load()
  h.setRaw(film, 'RAW-B')
  const result = { status: 'manual', keyword: 'RAW-B', option: { ...steel, materialNo: 'RAW-B' } }
  h.rawResult(film, result)
  await h.confirmRaw(film, result)
  assert.equal(h.canNotify(film), true)
  await h.recheckScrap(film)
  await h.save()
  assert.equal(h.calls.filter(call => call[0] === 'gap').length, 0)
  assert.equal(h.reported[1473].materialNo, steel.materialNo)
  await h.load()
  assert.equal(h.draft[1473].rawMaterialNo, steel.materialNo)
  await h.withdrawGap(film)
  const request = h.calls.find(call => call[0] === 'gap')[2]
  assert.equal(request.action, 'WITHDRAW')
  assert.equal(request.rawMaterialNo, steel.materialNo)
  assert.equal(request.expectedNoticeId, 19)
  assert.equal(h.reported[1473], undefined)
})
test('芯铁图号、料号和材料均不能填成原料，旧草稿保留待核对重量，改正后只提交采购料号', async () => {
  const node = { ...film, name:'芯铁', parentMaterialNo:'203860045', drawingNo:'PEVS-1101', specification:'PEVS-1101' }
  const previous = { parentSourceNodeId: '1473', parentMaterialNo:node.parentMaterialNo, rawMaterialNo:node.drawingNo,
    grossWeightKg:0.03907862526, netWeightKg:0.00002739, unit:'kg', evidence:{ materialBasis:'SPEC', manualRaw:true,
      parentDrawingNo:node.drawingNo, manualNetWeight:true, processType:'原材料加工', manualScrap:true, scrapStatus:'MATCHED', scrapMappings:[chips] } }
  const data = { ...filmData, source:{...filmData.source,nodes:[node]}, saved:{items:[previous],
    evidence:{drawingSourceVersionId:60, sourceFingerprint:'drawing'}} }
  const h = formHarness(filmScope, data)
  await h.load()
  assert.deepEqual(pendingDrawingNodes(data), [node])
  assert.equal(h.visibleSaved.value.length, 0)
  const other = '阀盖（203860046） 尚未指定原材料，请填写实际原材料料号并确认回收废料'
  const duplicate = '芯铁（203860045） 的图号 PEVS-1101 不能作原料，请填写实际原材料料号并确认回收废料'
  assert.equal(isDrawingRawAlert(duplicate + '、' + other, previous), false)
  assert.equal(isDrawingRawAlert(duplicate, { ...previous, rawMaterialNo:'301220161', evidence:{} }), false)
  h.state.value.issues = [duplicate, other, '请核对采购单位']
  assert.deepEqual(h.visibleIssues.value, [other, '请核对采购单位'])
  assert.match(h.draft[1473].rawIssue, /图号/)
  assert.equal(h.draft[1473].rawMaterialNo, '')
  assert.equal(h.draft[1473].scrapMaterialNo, undefined)
  assert.equal(h.draft[1473].netWeightG, 0.02739)
  await h.switchBasis(node)
  assert.equal(h.draft[1473].rawMaterialNo, '')
  await assert.rejects(h.lookupEnteredMaterial(node, 'pevs-1101'), /图号.*原材料料号/)
  await assert.rejects(h.lookupEnteredMaterial(node, '203860045'), /原材料料号/)
  h.setRaw(node, node.drawingNo)
  await h.confirmRaw(node, {status:'manual',keyword:node.drawingNo})
  await assert.rejects(h.readSupplyRaw(1473), /图号.*原材料料号/)
  assert.equal(h.calls.some(([type]) => type === 'candidates'), false)
  h.setRaw(node, '3')
  h.setRaw(node, '301220161')
  await h.save()
  const item = h.calls.find(([type]) => type === 'save')[2].items[0]
  assert.equal(item.rawMaterialNo, '301220161')
  assert.equal(item.materialBasis, undefined)
  assert.equal(item.grossWeightKg, 0.03907862526)
  assert.equal(item.netWeightG, 0.02739)
  const history = formHarness(filmScope, { ...data, historical:true })
  await history.load()
  assert.equal(history.draft[1473].rawMaterialNo, node.drawingNo)
  assert.ok(!history.canFill.value)
})
test('旧材质通知可撤回，打开时不回填，不发起新通知', async () => {
  const gap = { sourceNodeId:1473, materialBasis:'SPEC', materialNo:film.specification, missing:true, noticeId:91 }
  const h = formHarness(filmScope, { ...filmData, scrapMappingGaps:[gap] })
  await h.load()
  await assert.rejects(h.lookupEnteredMaterial(film, film.specification), /原材料料号/)
  assert.equal(h.draft[1473].rawMaterialNo, '')
  assert.equal(h.canNotify(film), false)
  assert.equal(h.calls.some(([type]) => type === 'candidates'), false)
  await h.withdrawGap(film)
  const request = h.calls.find(call => call[0] === 'gap')[2]
  assert.equal(request.action, 'WITHDRAW')
  assert.equal(request.materialBasis, 'SPEC')
  assert.equal(request.expectedNoticeId, 91)
})
test('旧查询和迟到的主动通知都不覆盖用户新输入，已发通知保留原确认料号', async () => {
  let reply, found
  const sent = []
  const h = formHarness(filmScope, filmData, {
    fetchManufacturingMaterialOptions: () => new Promise(resolve => { found = resolve }),
    recordTechnicalScrapGap: (product, body) => { sent.push(body); return new Promise(resolve => { reply = resolve }) },
  })
  await h.load()
  h.setRaw(film, steel.materialNo)
  h.rawResult(film, { status: 'matched', keyword: steel.materialNo, option: steel })
  const checking = h.recheckScrap(film)
  const notifying = h.reportMissing(film)
  await h.reportMissing(film)
  h.setRaw(film, 'RAW-B')
  found([steel])
  reply({ missing: true, noticeId: 771 })
  await Promise.all([checking, notifying])
  assert.equal(h.draft[1473].rawMaterialNo, 'RAW-B')
  assert.equal(h.options[1473], undefined)
  assert.equal(h.reported[1473].materialNo, steel.materialNo)
  assert.equal(sent.length, 1)
  assert.equal(h.reported[1473].noticeId, 771)
})
test('该行清除时使用已确认通知版本，撤回冲突保留技术输入和先前通知', async () => {
  const gap = { sourceNodeId: 1473, materialBasis: 'CODE', materialNo: steel.materialNo, missing: true, noticeId: 91 }
  const requests = []
  const h = formHarness(filmScope, { ...filmData, scrapMappingGaps: [gap] }, {
    fetchManufacturingMaterialOptions: async () => [steel],
    recordTechnicalScrapGap: async (_, body) => { requests.push(body); throw Error('通知已变化，请刷新') },
  })
  await h.load()
  await h.clear(film)
  assert.equal(requests[0].action, 'WITHDRAW')
  assert.equal(requests[0].expectedNoticeId, gap.noticeId)
  assert.equal(h.draft[1473].rawMaterialNo, steel.materialNo)
  assert.equal(h.reported[1473].noticeId, 91)
})
test('实际保存已补映射行只处理当前节点及原通知，预览不携带撤回意图', async () => {
  const gap = { sourceNodeId: 1473, materialBasis: 'CODE', materialNo: steel.materialNo, missing: false, noticeId: 27 }
  const h = formHarness(filmScope, { ...filmData, scrapMappingGaps: [gap] }, {
    fetchManufacturingMaterialOptions: async () => [{ ...steel, scrapStatus: 'MATCHED', scrapMappings: [chips] }],
  })
  await h.load()
  Object.assign(h.draft[1473], { processType:'原材料加工', grossWeightKg: '0.002' })
  assert.equal(h.currentInput().editedNoticeId, undefined)
  await h.save()
  const input = h.calls.find(call => call[0] === 'save')[2]
  assert.equal(input.editedNoticeId, 27)
  assert.equal(input.editedSourceNodeId, 1473)
  assert.equal(h.calls.some(call => call[0] === 'gap'), false)
})
test('重新进入直接查询此前报告料号的当前映射，未保存内容不流入其他行', async () => {
  const second = { sourceNodeId:1474, state:'MISSING_RAW' }
  const data = { ...filmData, source:{ ...filmData.source, nodes:[film,second] },
    scrapMappingGaps:[{ sourceNodeId:1473, materialBasis:'CODE', materialNo:steel.materialNo, missing:false }] }
  const h=formHarness(filmScope,data,{ fetchManufacturingMaterialOptions: async () => [{ ...steel, scrapStatus:'MATCHED', scrapMappings:[chips] }] })
  await h.load()
  assert.equal(h.draft[1473].rawMaterialNo,steel.materialNo)
  assert.match(h.autoScrap(film),/301990444/)
  assert.equal(h.calls.filter(call => call[0] === 'gap').length,0)
  const sibling=formHarness({ ...filmScope,sourceNodeId:1474 },data)
  await sibling.load()
  assert.deepEqual(sibling.currentInput().items, [])
})

test('旧用料草稿缺加工方式时保留技术选择入口，已确定方式且只缺废料时只补废料', async () => {
  const old = { parentSourceNodeId:'1473',rawMaterialNo:steel.materialNo,netWeightKg:.0004,grossWeightKg:.001,evidence:{scrapStatus:'MISSING'} }
  const data = { ...filmData,saved:{evidence:{sourceFingerprint:'drawing'},items:[old]} }
  const h = formHarness({ ...filmScope,compact:true },data)
  await h.load()
  assert.ok(!h.onlyScrap(film));assert.equal(h.draft[1473].processType,undefined)
  old.evidence.processType = '毛坯加工'
  await h.load();assert.ok(h.onlyScrap(film));assert.equal(h.draft[1473].processType,'毛坯加工')
})

test('原型的单件净长按 mm 原值保存及回显，留空可保存，有值须为正数', async () => {
  const h = formHarness(filmScope,filmData)
  await h.load()
  Object.assign(h.draft[1473],{rawMaterialNo:'301240123',processType:'原材料加工',grossWeightKg:'.001',netLengthMm:'120.5'})
  await h.save()
  const input=h.calls.find(call=>call[0]==='save')[2].items[0]
  assert.equal(input.netLengthMm,'120.5')
  const ownRow={parentSourceNodeId:'1473',rawMaterialNo:input.rawMaterialNo,netLengthMm:120.5,grossWeightKg:.001,evidence:{processType:input.processType}}
  const reopened=formHarness(filmScope,{ ...filmData,saved:{items:[ownRow]} })
  await reopened.load()
  assert.equal(reopened.draft[1473].netLengthMm,120.5)
  reopened.draft[1473].netLengthMm='-1'
  await assert.rejects(reopened.readSupplyRaw(1473),/单件净长/)
  reopened.draft[1473].netLengthMm=''
  assert.equal((await reopened.readSupplyRaw(1473)).netLengthMm,'')
})

test('自制件缺回收关系，可有料手填、选用或者确认无废料，换原料不沿用', async () => {
  for (const processType of ['原材料加工', '毛坯加工']) {
    const h = formHarness(filmScope, filmData)
    await h.load()
    h.setRaw(film, steel.materialNo)
    Object.assign(h.draft[1473], { processType, grossWeightKg: '0.002' })
    h.rawResult(film, { status: 'matched', keyword: steel.materialNo, option: steel })
    assert.equal(h.scrapMode(film), '')
    assert.equal(h.canPickScrap(film), true)
    assert.equal(h.scrapKeyword(film), 'SUS301-CSP')
    h.setScrapMode(film, 'yes')
    h.chooseScrap(film, { scrapText: '废不锈钢316L' })
    assert.equal(h.canNotify(film), false)
    const typed = await h.readSupplyRaw(1473)
    assert.equal(typed.scrapText, '废不锈钢316L')
    assert.equal(typed.scrapMaterialNo, undefined)
    h.chooseScrap(film, { scrapMaterialNo: chips.materialNo }, chips.name)
    const selected = await h.readSupplyRaw(1473)
    assert.equal(selected.scrapText, undefined)
    assert.equal(selected.scrapMaterialNo, chips.materialNo)
    h.setScrapMode(film, 'no')
    const none = await h.readSupplyRaw(1473)
    assert.equal(none.noScrap, true)
    assert.equal(none.scrapText, undefined)
    assert.equal(none.scrapMaterialNo, undefined)
    assert.equal(h.canPickScrap(film), false)
    h.setRaw(film, 'NEW-RAW')
    assert.equal(h.draft[1473].noScrap, undefined)
    assert.equal(h.draft[1473].scrapLabel, undefined)
  }
})

test('手填废料重新打开后仍按原标识提交，不能变成档案料号', async () => {
  const previous = { parentSourceNodeId: '1473', rawMaterialNo: steel.materialNo, netWeightKg: 0.001, grossWeightKg: 0.002,
    evidence: { processType: '原材料加工', manualScrap: true, scrapStatus:'MATCHED',
      scrapMappings:[{materialNo:'废不锈钢316L',name:'废不锈钢316L',unit:'KG',entryMode:'MANUAL'}] } }
  const h = formHarness(filmScope, { ...filmData, saved: { items:[previous] } })
  await h.load()
  const input = await h.readSupplyRaw(1473)
  assert.equal(input.scrapText,'废不锈钢316L')
  assert.equal(input.scrapMaterialNo,undefined)
  assert.equal(h.canPickScrap(film),true)
})
