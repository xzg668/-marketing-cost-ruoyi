import assert from 'node:assert/strict'
import test from 'node:test'
import { bomTree, uploadSelections, referenceQuantities, materialEditorState } from '../src/utils/technicalBomTree.js'

const raw = { parentSourceNodeId: '424', rawMaterialNo: 'RAW', evidence: { processType: '毛坯加工' } }
const nodes = [
  { input: { hierarchy: '1', materialCode: 'A', quantity: '2' }, resolvedMaterialCode: 'A', rawMaterial: raw },
  { input: { hierarchy: '1.1', materialCode: 'RAW', quantity: '0.004' } },
  { input: { hierarchy: '2', name: '钢球', materialCode: 'A', quantity: '2', drawing: { code: 'S', unitUsage: '5E-4' } },
    resolvedMaterialCode: 'A', quantityPerParent: '0.001', selection: { materialCode: 'A' } },
  { input: { hierarchy: '2.1', quantity: '3', material: '铜', name: '阀套', netWeight: '12', netWeightUnit: 'g' },
    pending: { kind: 'RAW' }, resolvedMaterialCode: 'M' },
  { input: { hierarchy: '10', quantity: '1' }, selection: { materialCode: 'B' } },
]
const rows = nodes.map(n => ({ ...n.input }))

test('同料多处按层级定位，数量保留十进制，补录用料随母件展现且不允许独立换件', () => {
  const original = JSON.stringify(nodes)
  const tree = bomTree(rows, nodes)
  assert.deepEqual(tree.map(row => row.hierarchy), ['1', '2', '10'])
  assert.equal(tree[0].children[0].generated, true)
  assert.equal(tree[1].children[0].pending.kind, 'RAW')
  assert.equal(tree[1].usage, '0.0005')
  assert.equal(tree[1].actual, '0.001')
  assert.equal(tree[1].input, rows[2])
  assert.equal(JSON.stringify(nodes), original)
  assert.deepEqual(referenceQuantities(rows, nodes), { 1: '2', 2: '2', '2.1': '3', 10: '1' })
})
test('换料只清理该支的旧决策，单件用量调整保留同支料号，其他层级不受影响', () => {
  const example = nodes.map(n => ({ ...n }))
  example[3].selection = { materialCode: 'CHILD' }
  assert.deepEqual(uploadSelections(example, '2', { materialCode: 'C' }), { 2: { materialCode: 'C' }, 10: { materialCode: 'B' } })
  assert.deepEqual(uploadSelections(example, '2', { unitUsage: '0.02' }), {
    2: { materialCode: 'A', unitUsage: '0.02' }, '2.1': { materialCode: 'CHILD' }, 10: { materialCode: 'B' },
  })
  assert.deepEqual(uploadSelections(example, '1', { supplyMode: 'MANUFACTURE', unit: '件', itemNo: 'R' })[10], { materialCode: 'B' })
})
test('只把所选自制件交给原用料表单，编辑时还原用料，不伪造图库来源', () => {
  const saved = { bom: { nodes }, versionId: 24, rowVersion: 7, adoptedNetWeightsG: { M: '11' } }
  const first = materialEditorState(saved, '1')
  assert.equal(first.source.nodes[0].sourceNodeId, '424')
  assert.deepEqual(first.saved.items, [raw])
  const second = materialEditorState(saved, '2.1')
  assert.equal(second.source.nodes.length, 1)
  assert.equal(second.source.nodes[0].sourceNetWeight, '12')
  assert.equal(second.adoptedNetWeightsG.M, '11')
  assert.equal(second.source.nodes[0].specification, '铜')
  assert.equal(second.source.nodes[0].sourceSequence, '2.1')
  assert.equal(second.source.nodes[0].parentMaterialNo, 'M')
  assert.deepEqual(second.saved.items, [])
  assert.throws(() => materialEditorState(saved, '10'), /自制件/)
})

test('未建档零件只展示图号或人工确认的型号，保留后台标识和真正料号', () => {
  const pending = { input: { hierarchy: '1', materialCode: 'DRAWING:1', drawing: { code: '纸箱-A' } },
    resolvedMaterialCode: 'DRAW-F:1', pending: { kind: 'RAW' } }
  const manual = { input: { ...pending.input, hierarchy: '2', materialCode: 'DRAW-P:A' }, selection: { itemNo: '新型号' } }
  const known = { input: { ...pending.input, hierarchy: '3', materialCode: '301234' } }
  const items = [pending, manual, known]
  const tree = bomTree(items.map(n => n.input), items)
  assert.deepEqual(tree.map(r => r.displayCode), ['纸箱-A', '新型号', '301234'])
  assert.equal(materialEditorState({ bom: { nodes: items } }, '1').source.nodes[0].parentMaterialNo, '纸箱-A')
  assert.equal(pending.input.materialCode, 'DRAWING:1')
})
