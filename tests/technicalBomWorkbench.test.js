import assert from 'node:assert/strict'
import test from 'node:test'
import { modulePresentation, unassignedModulePresentation } from '../src/utils/technicalDataWorkbench.js'
import { TECHNICAL_WORKBENCH_COLUMNS, bomEntryModule, bomModuleStates, bomGroup, manufacturingNodeRows } from '../src/utils/technicalBomWorkbench.js'

test('each owned draft has a direct edit action, including complete BOM and price entries', async () => {
  const { hasEditableModuleDraft } = await import('../src/utils/technicalBomWorkbench.js')
  const types = ['PROFILE', 'DRAWING_BOM', 'MANUFACTURING', 'PACKAGE', 'AUXILIARY', 'SOLDER', 'SALARY', 'NET_LOSS', 'PRICE']
  for (const type of types) {
    const module = { moduleType: type, required: true, currentVersionId: 67, moduleStatus: 'READY' }
    const row = { taskId: 62, product: { modules: [module] }, editableModules: [type] }
    const column = ['DRAWING_BOM', 'MANUFACTURING'].includes(type) ? 'BOM' : type
    assert.equal(hasEditableModuleDraft(row, column), true)
    assert.equal(hasEditableModuleDraft({ ...row, editableModules: [] }, column), false)
    for (const patch of [{ currentVersionId: null }, { required: false }, { moduleStatus: 'FROZEN' }, { moduleStatus: 'SUBMITTED' },
      { moduleStatus: 'APPROVED' }, { sourceReference: 'TECH_SHARED:99' }, { requirementReasonCode: 'TECH_BOM_COVERED' }]) {
      assert.equal(hasEditableModuleDraft({ ...row, product: { modules: [{ ...module, ...patch }] } }, column), false)
    }
    module.moduleStatus = 'EDITING'
    assert.equal(hasEditableModuleDraft(row, column), true)
  }
})

const row = () => ({ assignedModules: ['MANUFACTURING'], editableModules: ['MANUFACTURING'], taskStatus: 'PENDING', product: { modules: [
  { moduleType: 'DRAWING_BOM', required: false, sourceAvailability: 'AVAILABLE', moduleStatus: 'NOT_REQUIRED', requirementReasonCode: 'DRAWING_SOURCE_AVAILABLE', assigneeName: '王工' },
  { moduleType: 'MANUFACTURING', required: true, sourceAvailability: 'MISSING', moduleStatus: 'PENDING', assigneeName: '李工' },
] } })
test('one BOM column preserves every unrelated module and original module scope', () => {
  assert.deepEqual(TECHNICAL_WORKBENCH_COLUMNS.map(x => x.code), ['PROFILE', 'BOM', 'PACKAGE', 'AUXILIARY', 'SOLDER', 'SALARY', 'NET_LOSS', 'PRICE'])
  assert.deepEqual(bomGroup(['DRAWING_BOM', 'MANUFACTURING', 'PRICE']), ['BOM', 'PRICE'])
})
test('a manufacturing-only assignee enters their module without gaining drawing permission', () => {
  const product = row()
  assert.equal(bomEntryModule(product), 'MANUFACTURING')
  const states = bomModuleStates(product)
  assert.equal(states[0].module.assigneeName, '王工')
  assert.equal(states[1].module.assigneeName, '李工')
  assert.deepEqual(product.editableModules, ['MANUFACTURING'])
  assert.equal(bomEntryModule({ ...product, assignedModules: [], editableModules: [] }), null)
  assert.equal(bomEntryModule({ ...product, assignedModules: [], editableModules: [] }, true), 'MANUFACTURING')
})
test('node filter separates identical materials under distinct source nodes and retains input collection', () => {
  const rows = [{ sourceNodeId: 10, parentMaterialNo: '001' }, { sourceNodeId: 11, parentMaterialNo: '001' }]
  assert.deepEqual(manufacturingNodeRows(rows, '11'), [rows[1]])
  assert.equal(manufacturingNodeRows(rows, null), rows)
  assert.equal(rows.length, 2)
})

test('complete BOM has one detail status and no gallery manufacturing label', () => {
  const value = row()
  value.product.modules[1] = { ...value.product.modules[1], required: false, moduleStatus: 'NOT_REQUIRED', sourceAvailability: 'AVAILABLE', requirementReasonCode: 'TECH_BOM_MATERIALS_AVAILABLE' }
  assert.deepEqual(bomModuleStates(value).map(state => state.code), ['DRAWING_BOM'])
  for (const moduleType of ['AUXILIARY', 'SOLDER']) {
    value.product.modules.push({ moduleType, required: true, moduleStatus: 'READY', currentVersionId: 67, sourceAvailability: 'MISSING', requirementReasonCode: 'TECH_BOM_COVERED', assigneeUserId: 12 })
    assert.equal(modulePresentation(value.product, moduleType).label, '已有（来自BOM）')
    assert.equal(unassignedModulePresentation(value.product, moduleType).label, '已有（来自BOM）')
  }
})

test('supply selection follows the source occurrence and uses the stored snapshot for history', async () => {
  const { drawingSupplyRows } = await import('../src/utils/technicalBomWorkbench.js')
  const saved = { supplies: [{ sourceNodeId: '9', drawingNo: 'PST2A-07001', itemNo: 'A', mode: 'PURCHASE' }] }
  const source = { nodes: [
    { sourceNodeId: 8, drawingNo: 'PST2A-07001', state: 'SUPPLY_NEEDED' },
    { sourceNodeId: 9, drawingNo: 'PST2A-07001', state: 'MISSING_RAW', supplyMode: 'OUTSOURCE', itemNo: 'B' },
    { sourceNodeId: 10, state: 'WAIT_FINANCE' }, { sourceNodeId: 11, state: 'DRAWING_READY' },
  ] }
  assert.deepEqual(drawingSupplyRows({ source, saved }).map(r => [r.sourceNodeId, r.mode, r.itemNo]), [
    [8, undefined, undefined], [9, 'OUTSOURCE', 'B'],
  ])
  assert.deepEqual(drawingSupplyRows({ historical: true, source, saved }), saved.supplies)
})

test('single-part scrap uses grams, respects no recovery, and replaces negative quantities with a correction hint', async () => {
  const { singlePartScrapWeight } = await import('../src/utils/technicalBomWorkbench.js')
  assert.equal(singlePartScrapWeight('.04', 12).text, '单件废料重 28 g（毛重 − 净重）')
  assert.equal(singlePartScrapWeight('.0003', '0.3').text, '单件废料重 0 g（毛重 − 净重）')
  assert.equal(singlePartScrapWeight('.04', 12, true).text, '无废料回收')
  assert.equal(singlePartScrapWeight('.04', 41, true).invalid, true)
  assert.match(singlePartScrapWeight('.04', 41).text, /单件毛重小于净重/)
  assert.equal(singlePartScrapWeight('.04', ''), null)
  assert.equal(singlePartScrapWeight('.04', '单位未明确'), null)
})

test('technician queue only contains missing decisions and incomplete costing inputs for this drawing version', async () => {
  const { pendingDrawingNodes } = await import('../src/utils/technicalBomWorkbench.js')
  const nodes = ['DRAWING_READY','MISSING_RAW','PURCHASE','SUPPLY_NEEDED','WAIT_FINANCE','MISSING_RAW'].map((state, id) => ({state, sourceNodeId:id}))
  const state = {source:{sourceVersionId:17, nodes}, saved:{evidence:{drawingSourceVersionId:17}, items:[
    {parentSourceNodeId:'1', rawMaterialNo:'A', grossWeightKg:0.01, netWeightKg:0.008, evidence:{scrapStatus:'MATCHED'}},
    {parentSourceNodeId:'5', rawMaterialNo:'B', evidence:{scrapStatus:'MISSING'}}
  ]}}
  assert.deepEqual(pendingDrawingNodes(state).map(n=>n.sourceNodeId), [3,5])
  state.saved.evidence.drawingSourceVersionId = 16
  assert.deepEqual(pendingDrawingNodes(state).map(n=>n.sourceNodeId), [1,3,5])
})

test('a finance revision with resolved supply decisions allows the assignee to verify the new source without re-entering raw lines', async () => {
  const { canConfirmDrawingRelations } = await import('../src/utils/technicalBomWorkbench.js')
  const state = { editable: true, expectedVersion: 6, source: { sourceVersionId: 77, fingerprint: 'updated',
    nodes: [{ state: 'U9_READY' }, { state: 'PURCHASE' }] }, saved: { evidence: { drawingSourceVersionId: 66 }, items: [] },
    issues: ['图库料号或下级 BOM 已变化，请重新核实制造件资料'] }
  assert.equal(canConfirmDrawingRelations(state), true)
  for (const change of [{ editable: false }, { historical: true }, { issues: [], bomComposed: true },
    { source: { ...state.source, nodes: [{ state: 'WAIT_FINANCE' }] } },
    { source: { ...state.source, unavailableReason: '查询未完成' } },
    { saved: { ...state.saved, items: [{ parentSourceNodeId: '9' }] } }]) {
    assert.equal(canConfirmDrawingRelations({ ...state, ...change }), false)
  }
})

test('同料号两处接管按所属部件和原图行区分，保存其中一处仍保留另一处', async () => {
  const { drawingLocations, pendingDrawingNodes } = await import('../src/utils/technicalBomWorkbench.js')
  const nodes = ['阀体部件', '阀座部件'].flatMap((name, i) => {
    const line = i ? 12 : 5
    return [
      { sourceNodeId: line - 2, sourceSequence: 'G1:R' + (line - 2), name },
      { sourceNodeId: line - 1, sourceSequence: 'G1:R' + (line - 1), parentSourceSequence: 'G1:R' + (line - 2), name: '接管部件' },
      { sourceNodeId: line, sourceSequence: 'G1:R' + line, parentSourceSequence: 'G1:R' + (line - 1),
        name: '接管', drawingNo: 'PIPE', state: 'MISSING_RAW' },
    ]
  })
  const labels = drawingLocations(nodes)
  assert.deepEqual(labels.get('5'), { path: '阀体部件 / 接管部件', position: '原图第 5 行' })
  assert.deepEqual(labels.get('12'), { path: '阀座部件 / 接管部件', position: '原图第 12 行' })
  const state = { source: { nodes, sourceVersionId: 1 }, saved: { evidence: { drawingSourceVersionId: 1 },
    items: [{ parentSourceNodeId: '5', rawMaterialNo: 'RAW', grossWeightKg: 1, netWeightKg: 0.9, evidence: { scrapStatus: 'MATCHED' } }] } }
  assert.deepEqual(pendingDrawingNodes(state).map(node => node.sourceNodeId), [12])
  nodes[0].parentSourceSequence = 'G1:R4'
  assert.equal(drawingLocations(nodes).get('5').path, '阀体部件 / 接管部件')
})

test('valid current BOM solder retires only the open solder action and leaves its saved draft intact', async () => {
  const { hasEditableModuleDraft } = await import('../src/utils/technicalBomWorkbench.js')
  const { isTechnicalModuleStatusOnly } = await import('../src/utils/technicalDataWorkbench.js')
  const modules = ['PACKAGE', 'SOLDER'].map(moduleType => ({ moduleType, required: true, currentVersionId: 402,
    moduleStatus: 'READY', requirementReasonCode: 'BARE_GALLERY_MATERIAL_MISSING' }))
  const check = { type: 'SOLDER', state: 'AVAILABLE', reasonCode: 'BOM_SOLDER_AVAILABLE' }
  const product = { oaFormItemId: 1415, accountingMonth: '2026-12', modules,
    currentCheck: { identity: { quoteItemId: 1415, month: '2026-12' }, modules: [check] } }
  const row = { taskId: 310, product, editableModules: ['PACKAGE', 'SOLDER'] }
  assert.equal(isTechnicalModuleStatusOnly(product, 'SOLDER'), true)
  assert.equal(hasEditableModuleDraft(row, 'SOLDER'), false)
  assert.equal(hasEditableModuleDraft(row, 'PACKAGE'), true)
  assert.equal(modules[1].currentVersionId, 402)
  for (const state of ['MISSING', 'ERROR', 'WAITING']) {
    check.state = state
    assert.equal(hasEditableModuleDraft(row, 'SOLDER'), true)
  }
  check.state = 'AVAILABLE'
  product.currentCheck.identity.month = '2026-11'
  assert.equal(hasEditableModuleDraft(row, 'SOLDER'), true)
})

test('图库换版后当前制造件均有下级时，可用新关系替换旧原料，缺项和仍在使用的原料不得清空', async () => {
  const { canConfirmDrawingRelations, pendingDrawingNodes } = await import('../src/utils/technicalBomWorkbench.js')
  const state = { editable: true, expectedVersion: 8, bomComposed: false,
    source: { sourceVersionId: 18, fingerprint: 'new', nodes: [
      { state: 'DRAWING_READY' }, { state: 'U9_READY', sourceNodeId: 4, existingChildren: [{ materialCode: 'A' }] }] },
    saved: { evidence: { drawingSourceVersionId: 17, sourceFingerprint: 'old' },
      items: [{ sourceVersionId: 17, parentSourceNodeId: '7' }, { sourceVersionId: 17, parentSourceNodeId: '8' }] },
    issues: ['图库料号或下级 BOM 已变化，请重新核实制造件资料'] }
  assert.deepEqual(pendingDrawingNodes(state), [])
  assert.equal(canConfirmDrawingRelations(state), true)
  for (const status of ['ERROR', 'WAIT_FINANCE', 'RECIPE_NEEDED', 'SUPPLY_NEEDED', 'MISSING_RAW']) {
    assert.equal(canConfirmDrawingRelations({ ...state, source: { ...state.source, nodes: [...state.source.nodes, { state: status }] } }), false)
  }
  for (const change of [{ editable: false }, { historical: true }, { issues: [], bomComposed: true },
    { source: { ...state.source, nodes: [] } }, { source: { ...state.source, unavailableReason: '未读取' } },
    { source: { ...state.source, sourceVersionId: 17, fingerprint: 'old' } },
    { saved: { ...state.saved, items: [{ sourceVersionId: 18, parentSourceNodeId: '4' }] } }]) {
    assert.equal(canConfirmDrawingRelations({ ...state, ...change }), false)
  }
})

test('展示已带出的下级时按当前图库位置区分同料，保留直接母件、用量与底数', async () => {
  const { drawingRelationRows } = await import('../src/utils/technicalBomWorkbench.js')
  const a = { nodeKey: 'A', materialName: '组件', materialCode: 'A1', qtyPerParent: 1, unit: '件' }
  const raw = { nodeKey: 'B', parentNodeKey: 'A', materialName: '铜带', materialCode: 'B1', qtyPerParent: '0.000015', parentBaseQty: 3, unit: '千克' }
  const nodes = [
    { sourceNodeId: 1, state: 'DRAWING_READY', name: '部件' },
    { sourceNodeId: 4, state: 'U9_READY', name: '甲', parentMaterialNo: 'T1', existingChildren: [a, raw] },
    { sourceNodeId: 7, state: 'U9_READY', name: '乙', parentMaterialNo: 'T2', existingChildren: [{ ...raw, parentNodeKey: null }] },
    { sourceNodeId: 8, state: 'ERROR', existingChildren: [a] },
  ]
  assert.deepEqual(drawingRelationRows(nodes).map(row =>
    [row.node.sourceNodeId, row.parentName, row.parentCode, row.child.materialCode, row.child.qtyPerParent, row.child.parentBaseQty]), [
    [4, '甲', 'T1', 'A1', 1, undefined], [4, '组件', 'A1', 'B1', '0.000015', 3], [7, '乙', 'T2', 'B1', '0.000015', 3],
  ])
})
