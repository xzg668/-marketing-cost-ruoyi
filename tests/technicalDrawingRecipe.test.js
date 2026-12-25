import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { babelParse, parse } from '@vue/compiler-sfc'
import { ref, watch } from 'vue'
import { technicalBomQuantity } from '../src/utils/technicalBomQuantity.js'
import { drawingRecipePrice, drawingSupplyRows, pendingDrawingNodes } from '../src/utils/technicalBomWorkbench.js'

const script = parse(readFileSync(new URL('../src/components/technical-data/TechnicalDrawingRecipeForm.vue', import.meta.url), 'utf8')).descriptor.scriptSetup.content
const body = babelParse(script, { sourceType: 'module' }).program.body
  .filter(node => node.type !== 'ImportDeclaration').map(node => script.slice(node.start, node.end)).join('\n')

const urethane = [
  { model: 'UF-110-1AC', materialNo: '301300203', unit: '千克' },
  { model: 'UF-110BC', materialNo: '741300023', unit: '千克' },
]
const epoxy = [
  { model: 'EP119-B', materialNo: '301300031', unit: '千克' },
  { model: 'EP119-A', materialNo: '301300030', unit: '千克' },
]
function editor(recipeComponents = urethane, { editable = true, fail = false, upload = false } = {}) {
  const events = [], requests = []
  const props = { editable, upload, productId: 83,
    row: { sourceNodeId: 1658, state: 'RECIPE_NEEDED', quantityPerParent: 1, specification: 'UF-110-1AC:UF-110BC=50%', recipeComponents },
    state: { expectedVersion: 5, source: { sourceVersionId: 66, fingerprint: 'drawing-66' } } }
  const dependencies = { ref, watch, technicalBomQuantity, defineProps: () => props, defineEmits: () => (...args) => events.push(args),
    defineExpose: () => {}, saveDrawingSupply: async (...args) => {
      requests.push(args)
      if (fail) throw Error('图库版本已变化')
      return { expectedVersion: 6 }
    } }
  const run = new Function(...Object.keys(dependencies), body + '\nreturn { parts, save, changed, applyHistory: c => applyHistory(c) }')
  return { ...run(...Object.values(dependencies)), requests, events }
}

test('both archived rows expose four components before saving, then hide only their generated child rows', () => {
  const parents = [urethane, epoxy].map((recipeComponents, index) => ({
    sourceNodeId: 1658 + index, sourceSequence: 'source-' + index, state: 'RECIPE_NEEDED', recipeComponents,
  }))
  const state = { source: { nodes: parents } }
  assert.deepEqual(pendingDrawingNodes(state).flatMap(row => row.recipeComponents.map(part => part.model)),
    ['UF-110-1AC', 'UF-110BC', 'EP119-B', 'EP119-A'])
  const children = parents.flatMap(row => row.recipeComponents.map(part => ({
    sourceNodeId: part.materialNo, parentSourceSequence: row.sourceSequence, state: 'PURCHASE', supplyMode: 'PURCHASE',
  })))
  state.source.nodes = [...parents.map(row => ({ ...row, state: 'DRAWING_READY' })), ...children,
    { sourceNodeId: 37, parentSourceSequence: 'other', state: 'PURCHASE', supplyMode: 'PURCHASE' }]
  assert.deepEqual(pendingDrawingNodes(state), [])
  assert.deepEqual(drawingSupplyRows(state).map(row => row.sourceNodeId), [1658, 1659, 37])
})

test('each component requires its own actual quantity and sends the version of the opened drawing', async () => {
  const h = editor()
  assert.deepEqual(h.parts.value.map(part => part.quantity), ['', ''])
  h.parts.value[0].quantity = '0.015'
  await h.save()
  assert.equal(h.requests.length, 0)
  assert.match(h.events.at(-1)[1], /UF-110BC/)
  h.parts.value[1].quantity = '0.003'
  await h.save(true)
  assert.deepEqual(h.requests, [[83, { expectedVersion: 5, sourceVersionId: 66, sourceFingerprint: 'drawing-66',
    sourceNodeId: 1658, mode: 'RECIPE', components: [
      { model: 'UF-110-1AC', materialNo: '301300203', quantityPerParent: '0.015' },
      { model: 'UF-110BC', materialNo: '741300023', quantityPerParent: '0.003' },
    ] }]])
  assert.ok(h.events.some(([name, , next]) => name === 'saved' && next === true))
})

test('上传引用只按料号带回两项用量，可直接保存或改一项再存', async () => {
  const choice = { productCode: 'FG-A', productModel: 'S-1', accountingMonth: '2026-11',
    quantities: { '741300023': '0.00395369', '301300203': '0.00191631' } }
  for (const edit of [false, true]) {
    const h = editor([...urethane].reverse(), { upload: true })
    h.applyHistory(choice)
    assert.deepEqual(h.parts.value.map(p => p.quantity), ['0.00395369', '0.00191631'])
    assert.ok(h.events.some(([name, value]) => name === 'dirty' && value))
    assert.ok(!h.events.some(([name]) => name === 'accept'))
    if (edit) h.parts.value[1].quantity = '0.00000001'
    await h.save()
    assert.deepEqual(h.events.at(-1), ['accept', [
      { model: 'UF-110BC', materialNo: '741300023', quantityPerParent: '0.00395369' },
      { model: 'UF-110-1AC', materialNo: '301300203', quantityPerParent: edit ? '0.00000001' : '0.00191631' },
    ]])
    assert.equal(choice.quantities['301300203'], '0.00191631')
    assert.deepEqual(h.requests, [])
  }
})

test('图库环氧沿用当前版本提交，引用不触发写入，错料号、只读均不改原值', async () => {
  const choice = { productCode: null, productModel: 'M', quantities: { '301300030': '0.000872', '301300031': '0.00022037' } }
  const h = editor(epoxy)
  h.applyHistory(choice)
  assert.equal(h.requests.length, 0)
  h.applyHistory({ ...choice, quantities: { '301300030': '9', OTHER: '3' } })
  await h.save()
  assert.deepEqual(h.requests[0][1].components, [
    { model: 'EP119-B', materialNo: '301300031', quantityPerParent: '0.00022037' },
    { model: 'EP119-A', materialNo: '301300030', quantityPerParent: '0.000872' },
  ])
  assert.equal(h.requests[0][1].sourceVersionId, 66)
  const readOnly = editor(epoxy, { editable: false })
  readOnly.applyHistory(choice)
  assert.deepEqual(readOnly.parts.value.map(part => part.quantity), ['', ''])
})

test('no unique catalog code keeps the model and requires either a choice or an actual purchase unit', async () => {
  const options = [{ materialNo: 'X' }, { materialNo: 'Y' }]
  const h = editor([{ model: 'A' }, { model: 'B', candidates: options }])
  for (const part of h.parts.value) part.quantity = '0.1'
  await h.save()
  assert.equal(h.requests.length, 0)
  h.parts.value[0].manualUnit = '克'
  await h.save()
  assert.equal(h.requests.length, 0)
  h.parts.value[1].materialNo = 'Y'
  await h.save()
  assert.deepEqual(h.requests[0][1].components, [
    { model: 'A', materialNo: null, unit: '克', quantityPerParent: '0.1' },
    { model: 'B', materialNo: 'Y', quantityPerParent: '0.1' },
  ])
})

test('read-only cannot write, while a failed save preserves the entered quantities for retry', async () => {
  const readOnly = editor(epoxy, { editable: false })
  await readOnly.save()
  assert.equal(readOnly.requests.length, 0)
  const failed = editor(epoxy, { fail: true })
  for (const part of failed.parts.value) part.quantity = '0.004'
  await failed.save()
  assert.deepEqual(failed.parts.value.map(part => part.quantity), ['0.004', '0.004'])
  assert.ok(failed.events.some(([name, message]) => name === 'error' && message === '图库版本已变化'))
  assert.ok(!failed.events.some(([name]) => name === 'saved'))
})

test('prices retain the purchase unit and distinguish missing prices from an unsuccessful lookup', () => {
  const rows = [
    { materialNo: 'A', role: 'RAW', status: 'OK', unitPrice: 400 },
    { materialNo: 'A', role: 'DRAWING_PURCHASE', status: 'OK', unitPrice: 62.9 },
    { materialNo: 'B', role: 'DRAWING_PURCHASE', status: 'MISSING_PRICE' },
    { materialNo: 'C', role: 'DRAWING_PURCHASE', status: 'ERROR', message: '供货比率待核对' },
    { materialNo: 'DRAW-P:A', role: 'DRAWING_PURCHASE', status: 'OK', unitPrice: 2, priceUnit: '克' },
  ]
  assert.equal(drawingRecipePrice(rows, 'A', '千克'), '有价 · 62.9 元/千克')
  assert.equal(drawingRecipePrice(rows, 'B', '千克'), '缺价')
  assert.equal(drawingRecipePrice(rows, 'C', '千克'), '价格待核实 · 供货比率待核对')
  assert.equal(drawingRecipePrice(rows, 'DRAW-P:A', '克'), '有价 · 2 元/克')
  assert.equal(drawingRecipePrice(rows, 'DRAW-P:A', '千克'), '价格待核实')
})

test('上传配方提交两项实际用量，保留小数，不写入图库接口', async () => {
  const { parts, save, events, requests } = editor(urethane.map(p => ({ ...p, quantityPerParent: 1e-8 })), { upload: true })
  assert.equal(parts.value[0].quantity, '0.00000001')
  parts.value[1].quantity = ''
  await save()
  assert.equal(events.at(-1)[0], 'error')
  assert(!events.some(([event]) => event === 'accept'))
  parts.value[1].quantity = '0.003'
  await save()
  assert.deepEqual(events.at(-1), ['accept', [
    { model: 'UF-110-1AC', materialNo: '301300203', quantityPerParent: '0.00000001' },
    { model: 'UF-110BC', materialNo: '741300023', quantityPerParent: '0.003' },
  ]])
  assert.deepEqual(requests, [])
})
