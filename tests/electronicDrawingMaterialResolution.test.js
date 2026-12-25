import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import {
  ELECTRONIC_DRAWING_SEARCH_TYPES,
  buildDrawingSourceTree,
  buildElectronicDrawingResolutionRequest,
  correctionLineQuantity,
  isElectronicDrawingVersionConflict,
  nextUnselectedElectronicDrawingItem,
  pendingElectronicDrawingItems,
  sourceSearchKeyword,
} from '../src/utils/electronicDrawingMaterialResolution.js'
import { workflowStatusTagType } from '../src/utils/workflowStatus.js'

test('修正原节点选为自制件时沿用该图库行数量，即使原图没有单位', () => {
  const source = { quantity: 2.5, quantityUnit: null }
  const line = { useDrawingQuantity: true, materialNature: '制造件' }
  assert.equal(correctionLineQuantity(line, source), 2.5)
  assert.equal(correctionLineQuantity({ ...line, materialNature: '自制件' }, source), 2.5)
  assert.equal(correctionLineQuantity({ ...line, materialNature: '采购件' }, source), null)
  assert.equal(correctionLineQuantity({ ...line, materialNature: '采购件' }, { ...source, quantityUnit: '只' }), 2.5)
  assert.equal(correctionLineQuantity(line, { quantity: null }), null)
  assert.equal(correctionLineQuantity({ quantity: 4, materialNature: '制造件' }, source), 4)
  assert.equal(correctionLineQuantity({ quantity: null, materialNature: '制造件' }, source), null)
})

const page = fs.readFileSync(
  new URL('../src/pages/ElectronicDrawingMaterialResolutionPage.vue', import.meta.url),
  'utf8',
)
const detailPage = fs.readFileSync(
  new URL('../src/pages/QuoteRequestDetailPage.vue', import.meta.url),
  'utf8',
)
const router = fs.readFileSync(new URL('../src/router/index.js', import.meta.url), 'utf8')
const api = fs.readFileSync(new URL('../src/api/quoteRequests.js', import.meta.url), 'utf8')

const state = {
  taskVersion: 7,
  sourceVersionId: 91,
  items: [
    { sourceNodeId: 1, requiresAction: false, matchStatus: 'AUTO_MATCHED' },
    { sourceNodeId: 2, requiresAction: true, drawingCode: 'S040', sourceName: '垫片' },
    { sourceNodeId: 3, requiresAction: true, drawingCode: 'M8', sourceName: '六角螺母' },
  ],
}

test('图库树把两种树脂拆成四种采购料，配方份数不代替用量，已存子件只出现一次', () => {
  const items = ['聚氨酯', '环氧'].map((sourceName, index) => ({
    sourceName, sourceNodeId: index + 29, sourceSequence: 'G1:R' + (29 + index), drawingCode: '/',
    quantity: 1, requiresAction: true, processingState: 'RECIPE_NEEDED', canModify: true,
    recipeComponents: (index ? [['301300031', 'EP119-B'], ['301300030', 'EP119-A']]
      : [['301300203', 'UF-110-1AC'], ['741300023', 'UF-110BC']])
      .map(([materialNo, model]) => ({ materialNo, model, unit: '千克', quantityPerParent: null })),
  }))
  const tree = buildDrawingSourceTree(items)
  const parts = tree[0].children.flatMap(group => group.children)
  assert.deepEqual(parts.map(part => part.resolvedMaterialCode), ['301300203', '741300023', '301300031', '301300030'])
  assert.ok(parts.every(part => part.quantity == null && !part.canModify && part.resolvedUnit === '千克'))
  assert.equal(new Set(parts.map(part => part.sourceSequence)).size, 4)
  assert.deepEqual(pendingElectronicDrawingItems({ items: [...items, state.items[1]] }), [state.items[1]])
  const saved = { ...items[0], requiresAction: false, processingState: 'DRAWING_READY' }
  const children = saved.recipeComponents.map((part, i) => ({
    sourceSequence: 'RECIPE:29:' + (i + 1), parentSourceSequence: saved.sourceSequence,
    resolvedMaterialCode: part.materialNo, quantity: [0.00191631, 0.00395369][i], quantityUnit: '千克',
  }))
  const savedTree = buildDrawingSourceTree([saved, ...children])
  assert.deepEqual(savedTree[0].children[0].children.map(child => child.quantity), [0.00191631, 0.00395369])
})

test('图库树以报价成品为唯一根节点，保留原父子关系、重复图号的独立节点和用量', () => {
  const rows = [
    { sourceSequence: 'G1:R2', parentSourceSequence: 'G1:R1', drawingCode: 'PART', quantity: 3 },
    { sourceSequence: 'G1:R1', parentSourceSequence: null, drawingCode: 'ASSY', quantity: 2 },
    { sourceSequence: 'G1:R3', parentSourceSequence: null, drawingCode: 'PART', quantity: 4 },
  ]
  const original = structuredClone(rows)
  const product = { materialNo: '1145100050625', productName: '压力变送器', sunlModel: 'YCQC15H802' }
  const tree = buildDrawingSourceTree(rows, product)
  assert.equal(tree.length, 1)
  assert.equal(tree[0].isProductRoot, true)
  assert.equal(tree[0].materialNo, product.materialNo)
  assert.equal(tree[0].productName, product.productName)
  const children = tree[0].children
  assert.equal(children.length, 2)
  assert.equal(children[0].sourceSequence, 'G1:R1')
  assert.equal(children[0].quantity, 2)
  assert.equal(children[0].children[0].sourceSequence, 'G1:R2')
  assert.equal(children[0].children[0].quantity, 3)
  assert.equal(children[1].quantity, 4)
  assert.deepEqual(rows, original)
  assert.deepEqual(buildDrawingSourceTree(), [])
})

test('图库制造件展开 U9 下级，保留多层关系、重复出现和母件底数', () => {
  const u9Children = [
    { nodeKey: 'raw', parentNodeKey: 'part', materialCode: '301240123', materialName: '不锈钢带',
      materialSpec: 'SUS301,H,t0.15×21', shapeAttr: '采购件', quantity: 0.000701, parentBaseQty: 1, unit: '千克' },
    { nodeKey: 'part', parentNodeKey: null, materialCode: '1064000300093', materialName: '金属膜片',
      shapeAttr: '制造件', quantity: 2, parentBaseQty: 10, unit: '只' },
  ]
  const rows = ['G1:R1', 'G1:R2'].map(sourceSequence => ({ sourceSequence,
    resolvedMaterialCode: 'ASSY', processingState: 'U9_READY', u9Children }))
  rows.push({ sourceSequence: 'G1:R3', parentSourceSequence: null,
    resolvedMaterialCode: 'EXCLUDED-AUXILIARY', processingState: 'EXCLUDED' })
  const original = structuredClone(rows)
  const tree = buildDrawingSourceTree(rows)
  const [first, second] = tree[0].children
  assert.equal(first.children.length, 1)
  const part = first.children[0], raw = part.children[0]
  assert.equal(part.resolvedMaterialCode, '1064000300093')
  assert.equal(part.quantity, 2)
  assert.equal(part.parentBaseQty, 10)
  assert.equal(raw.resolvedMaterialCode, '301240123')
  assert.equal(raw.quantity, 0.000701)
  assert.equal(raw.resolvedUnit, '千克')
  assert.equal(raw.nodeOrigin, 'U9')
  assert.equal(raw.canModify, false)
  assert.notEqual(part.sourceSequence, second.children[0].sourceSequence)
  assert.notEqual(raw.sourceSequence, second.children[0].children[0].sourceSequence)
  assert.deepEqual(rows, original)
})

test('只有已采用 U9 下级的节点展开 U9，缺失和采购节点不伪造下级', () => {
  for (const processingState of ['PURCHASE', 'MISSING_RAW', 'ERROR', 'WAIT_FINANCE', 'DRAWING_READY']) {
    const tree = buildDrawingSourceTree([{ sourceSequence: 'G1:R1', processingState,
      u9Children: [{ nodeKey: 'raw', materialCode: 'STALE' }] }])
    assert.deepEqual(tree[0].children[0].children, [])
  }
})

test('只把未匹配和歧义物料放入财务选择清单，正常自动匹配项不出现', () => {
  assert.deepEqual(pendingElectronicDrawingItems(state).map((item) => item.sourceNodeId), [2, 3])
  assert.doesNotMatch(page, /系统推荐|推荐结果|确认正常物料/)
})

test('搜索类型只提供图号、U9料号和物料名称，并按当前源物料带出查询词', () => {
  assert.deepEqual(ELECTRONIC_DRAWING_SEARCH_TYPES.map((item) => item.value), [
    'DRAWING_NO', 'MATERIAL_CODE', 'MATERIAL_NAME',
  ])
  assert.equal(sourceSearchKeyword(state.items[1], 'DRAWING_NO'), 'S040')
  assert.equal(sourceSearchKeyword(state.items[1], 'MATERIAL_NAME'), '垫片')
  assert.equal(sourceSearchKeyword(state.items[1], 'MATERIAL_CODE'), '')
  assert.match(page, /尚未搜索/)
  assert.match(page, /searchPerformed/)
})

test('同一次可保存多个选择，也可只保存其中一项', () => {
  const partial = buildElectronicDrawingResolutionRequest(state, {
    2: { materialCode: ' 100200 ' },
  })
  assert.deepEqual(partial, {
    expectedTaskVersion: 7,
    expectedSourceVersionId: 91,
    selections: [{ sourceNodeId: 2, materialCode: '100200' }],
  })
  const multiple = buildElectronicDrawingResolutionRequest(state, {
    2: { materialCode: '100200' },
    3: { materialCode: '100300' },
  })
  assert.equal(multiple.selections.length, 2)
})

test('切换物料会保留已选结果并定位下一个尚未选择的物料', () => {
  assert.equal(nextUnselectedElectronicDrawingItem(
    pendingElectronicDrawingItems(state),
    { 2: { materialCode: '100200' } },
    2,
  ).sourceNodeId, 3)
})

test('版本冲突可识别并触发服务端状态恢复', () => {
  assert.equal(isElectronicDrawingVersionConflict({ resultCode: 409 }), true)
  assert.equal(isElectronicDrawingVersionConflict({ domainCode: 'TASK_VERSION_CONFLICT' }), true)
  assert.equal(isElectronicDrawingVersionConflict(new Error('network failed')), false)
  assert.match(page, /await loadState\(\)/)
})

test('页面只从报价单产品行进入，不新增菜单或上传入口', () => {
  assert.match(detailPage, /RESOLVE_ELECTRONIC_DRAWING_MATERIAL/)
  assert.match(router, /electronic-drawing\/:taskId\/material-resolution/)
  assert.match(api, /electronic-drawing\/tasks\/\$\{encodePath\(taskId\)\}\/material-options/)
  assert.doesNotMatch(page, /上传|Excel 文件|系统推荐|二次审核/)
  assert.match(detailPage, /查看最近一次整单执行记录（历史）/)
  assert.match(detailPage, /该次业务结果/)
})

test('产品行可区分处理中、后台重试、无数据、待选料、完成和缺价状态', () => {
  assert.equal(workflowStatusTagType('QUERYING_E_DRAWING'), 'info')
  assert.equal(workflowStatusTagType('E_DRAWING_RETRY'), 'warning')
  assert.equal(workflowStatusTagType('E_DRAWING_NOT_FOUND'), 'danger')
  assert.equal(workflowStatusTagType('MAPPING_PENDING'), 'warning')
  assert.equal(workflowStatusTagType('E_DRAWING_COMPOSED'), 'success')
  assert.equal(workflowStatusTagType('MISSING_PRICE'), 'danger')
})

test('最后一项保存后清理一次性返回标记并自动续跑当前产品核算', () => {
  assert.match(detailPage, /route\.query\.electronicDrawing !== 'resolved'/)
  assert.match(detailPage, /delete nextQuery\.electronicDrawing/)
  assert.match(detailPage, /fetchQuoteRequestDetail\(scope\.oaNo\)/)
  assert.match(detailPage, /row\?\.workflow\?\.nextAction === 'START_COSTING'/)
  assert.match(detailPage, /submitSingleProductCosting\(row, 'ELECTRONIC_DRAWING_RESOLVED'\)/)
})

test('only a published technical raw relationship expands below each specific drawing occurrence', () => {
  const technicalChildren = [{ nodeKey: 'r1', materialCode: 'RAW-A', materialName: '原材料 A', unit: 'kg', quantity: 0.072 }]
  const nodes = ['item:A', 'item:B'].map(sourceSequence => ({ sourceSequence, processingState: 'MISSING_RAW',
    matchStatus: 'TECH_OUTSOURCE', drawingCode: 'PST2A-07001', technicalChildren }))
  assert.equal(buildDrawingSourceTree(nodes, {}, false)[0].children[0].children.length, 0)
  const [a, b] = buildDrawingSourceTree(nodes, {}, true)[0].children.map(node => node.children[0])
  assert.notEqual(a.sourceSequence, b.sourceSequence)
  assert.equal(a.nodeOrigin, 'TECH_RAW')
  assert.equal(a.quantity, .072)
  assert.equal(a.resolvedUnit, 'kg')
  assert.equal(a.canModify, false)
})

test('approved supply data can expose its real children before monthly publication, while a draft stays hidden', async () => {
  const { drawingSupplyStatus } = await import('../src/utils/electronicDrawingMaterialResolution.js')
  const items = [{ sourceSequence: 'A', matchStatus: 'TECH_MANUFACTURE', technicalChildren: [{ nodeKey: 'R', materialCode: 'RAW' }] }]
  assert.equal(buildDrawingSourceTree(items, {}, false, 'ACCEPTED')[0].children[0].children.length, 1)
  assert.equal(buildDrawingSourceTree(items, {}, true, 'WAIT_APPROVAL')[0].children[0].children.length, 0)
  assert.equal(buildDrawingSourceTree(items, {}, true, 'EDITING')[0].children[0].children.length, 0)
  assert.equal(drawingSupplyStatus({ supplyStatus: 'WAIT_APPROVAL' }), '待领导审批')
  const existing = [{ ...items[0], matchStatus: 'AUTO_MATCHED', processingState: 'TECH_READY' }]
  assert.equal(buildDrawingSourceTree(existing, {}, false, 'ACCEPTED')[0].children[0].children[0].resolvedMaterialCode, 'RAW')
  assert.equal(buildDrawingSourceTree(existing, {}, false, 'WAIT_APPROVAL')[0].children[0].children.length, 0)
})
