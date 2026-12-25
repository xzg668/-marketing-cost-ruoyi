import assert from 'node:assert/strict'
import test from 'node:test'
import { filterBomTree, changeReference, bomTree, uploadSelections, referenceQuantities, materialEditorState } from '../src/utils/technicalBomTree.js'

test('上传行只显示真实料号或已确认的描述，隐藏占位图号和内部长编号', () => {
  const rows = [{ hierarchy: '1', drawing: { code: '/' }, name: '金丝' },
    { hierarchy: '2', drawing: { code: '／' }, name: '硅油', materialCode: 'DRAW-P#ABCD' }]
  const tree = bomTree(rows, [{ input: rows[1], selection: { itemNo: '硅油 · 201-100' } }])
  assert.deepEqual(tree.map(row => row.displayCode), ['', '硅油 · 201-100'])
})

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

test('上传单耗去掉末尾的补零并保留小数有效位，原表数量不变', () => {
  const tree = bomTree([{ hierarchy: '1', drawing: { count: '2.00', unitUsage: '0.0000370000000000' } },
    { hierarchy: '2', drawing: { unitUsage: '1.0000000000000000' } },
    { hierarchy: '3', drawing: { unitUsage: '0.0000000123456789000' } }])
  assert.deepEqual(tree.map(n => n.usage), ['0.000037', '1', '0.0000000123456789'])
  assert.equal(tree[0].input.drawing.count, '2.00')
})

test('上传配方的两项只能随原组修改，换成配方后清除旧料号和单耗，保留其他零件', () => {
  const input = { hierarchy: '8', name: '聚氨酯', drawing: { code: '/' } }
  const components = [{ model: 'UF-110-1AC', quantityPerParent: '0.002' }, { model: 'UF-110BC', quantityPerParent: '0.003' }]
  const original = [{ input, selection: { materialCode: 'WRONG', unitUsage: '1' } },
    { input: { hierarchy: '9' }, selection: { materialCode: 'OTHER' } }]
  const selected = uploadSelections(original, '8', { components })
  assert.deepEqual(selected, { 8: { components }, 9: { materialCode: 'OTHER' } })
  const rows = [input, { hierarchy: '8.1', model: 'UF-110-1AC' }, { hierarchy: '8.2', model: 'UF-110BC' }]
  const tree = bomTree(rows, [{ input, selection: selected[8] }])
  assert.deepEqual(tree[0].children.map(row => row.generated), [true, true])
  assert.deepEqual(tree[0].children.map(row => row.component), [true, true])
})

test('手选后按规则排除的料号参与重验，换上级时清理已排除的旧下级，组分由配方保存', () => {
  const excluded = [
    { hierarchy: '9', name: '硅胶', materialCode: '9003' },
    { hierarchy: '8.1', name: 'A', materialCode: '1000', component: true },
    { hierarchy: '2.1', name: '油脂', materialCode: '2000' },
  ]
  const source = [{ input: { hierarchy: '2' }, selection: { materialCode: '1234' } }]
  assert.deepEqual(uploadSelections(source, null, null, excluded), {
    2: { materialCode: '1234' }, 9: { materialCode: '9003' }, '2.1': { materialCode: '2000' },
  })
  assert.deepEqual(uploadSelections(source, '2', { materialCode: 'new' }, excluded), {
    2: { materialCode: 'new' }, 9: { materialCode: '9003' },
  })
})

test('已经补过用料的母件新增下级时保留用料原位', () => {
  const next = changeReference({ quantities: { 1: '2' } }, { action: 'ADD', path: '1', materialCode: 'M2', quantity: '3' }, ['1', '1.1'])
  assert.deepEqual(next.quantities, { 1: '2', '1.2': '3' })
})

test('新增取直接下级的下一序号，不占用已删位置，手输件换成 U9 仍然是新增行', () => {
  const base = { quantities: { 1: '2', '1.1': '1', '1.1.99': '0', '1.10': '3', 10: '1' },
    edits: { '1.11': { action: 'REMOVE' } } }
  const manual = { name: '粉末', model: 'A-100', unit: '千克', attribute: '采购件' }
  const added = changeReference(base, { action: 'ADD', path: '1', manual, quantity: '0.003' })
  assert.deepEqual(added.edits['1.12'], { action: 'ADD', manual })
  assert.equal(added.quantities['1.12'], '0.003')
  const replaced = changeReference(added, { action: 'REPLACE', path: '1.12', materialCode: 'U0001', quantity: '4' })
  assert.deepEqual(replaced.edits['1.12'], { action: 'ADD', materialCode: 'U0001' })
  assert.deepEqual(changeReference(replaced, { action: 'REMOVE', path: '1.12' }), base)
  assert.equal(base.quantities['1.12'], undefined)
})

test('删除父件只清除该分支，保留同料不同位置、1.10、原草稿和既有换件', () => {
  const base = { quantities: { 1: '1', '1.1': '1', '1.1.1': '1', '1.1.2': '5', '1.10': '3', 10: '1' },
    edits: { '1.1.2': { action: 'ADD', materialCode: 'A' } }, replacements: { '1.1': 'M', '1.10': 'A' } }
  assert.deepEqual(changeReference(base, { action: 'REMOVE', path: '1.1' }),
    { quantities: { 1: '1', '1.10': '3', 10: '1' }, edits: { '1.1': { action: 'REMOVE' } }, replacements: { '1.10': 'A' } })
  assert.equal(base.edits['1.1.2'].materialCode, 'A')
})

test('明细按名称、型号或料号过滤并显示直接母件，清空后仍是完整树', () => {
  const all = bomTree([{ hierarchy: '1', name: '组件' }, { hierarchy: '1.1', model: 'RFG-H04', name: '气箱盖', materialCode: '202010087' },
    { hierarchy: '1.2', name: '吸附剂' }, { hierarchy: '2', name: '另一个总成' }])
  for (const query of ['箱盖', 'rfg-h', '1008']) {
    const matches = filterBomTree(all, query)
    assert.equal(matches.length, 1)
    assert.deepEqual(matches[0].children.map(row => row.hierarchy), ['1.1'])
  }
  assert.equal(filterBomTree(all, '').length, 2)
  assert.equal(all[0].children.length, 2)
})
