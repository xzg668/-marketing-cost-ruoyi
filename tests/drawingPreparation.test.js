import assert from 'node:assert/strict'
import { test } from 'node:test'
import { computed, effectScope, ref } from 'vue'
import { drawingReceipt, resolvedDrawingMismatch, hasCurrentDrawingSource, drawingPreparationView, drawingPreparationIssues, drawingMaterialsConfirmed } from '../src/utils/drawingPreparation.js'
import { useDrawingReceipt } from '../src/composables/useDrawingReceipt.js'
import { effectiveBomCanPrepare } from '../src/utils/quoteEffectiveBom.js'

const sourceError = '已接收明细中没有本产品图号的有效行：PRODUCT-MX'
const scope = { oaNo: 'OA', itemId: 7, month: '2026-11' }
const stored = () => ({ oaNo: 'OA', itemId: 7, accountingMonth: '2026-11', current: {
  localTaskId: 11, currentResultId: 31, drawingNo: 'PRODUCT-MX', taskState: 'RECEIVED',
  consumptionState: 'FAILED', errorMessage: sourceError,
} })
const detail = () => ({ localTaskId: 11, resultId: 31, productDrawingNo: 'PRODUCT-MX', productGroupKey: '_unknown_1',
  adoption: 'DIRECT_ACCEPTED', receivedAt: '2026-11-16T11:01:30', data: {
    _unknown_1: { params: { items: [{ no: '001', code: 'PART', qty: '2.5000', weight: null }] } },
  } })
const verified = () => ({ ...stored(), current: { ...stored().current, receivedDetailCount: 1, productGroupResolved: true } })
const blocked = () => ({ state: 'BLOCKED', nodes: [], blockIssues: [{ issueCode: 'SOURCE_INVALID', message: sourceError }] })

test('旧草稿的料号提示只采用同产品、同月、同一份已消费图库的完整匹配结果', () => {
  const drawing = { ...stored(), workflowStage: 'MAPPING_PENDING', sourceVersionId: 146,
    current: { ...stored().current, consumedResultId: 31, consumptionState: 'COMPLETE' } }
  const resolution = { sourceVersionId: '146', productTaskId: '7', accountingMonth: '2026-11', complete: true }
  assert.equal(drawingMaterialsConfirmed(drawing, resolution), true)
  for (const change of [{ complete: false }, { sourceVersionId: 147 }, { productTaskId: 8 }, { accountingMonth: '2026-12' }]) {
    assert.equal(drawingMaterialsConfirmed(drawing, { ...resolution, ...change }), false)
  }
  assert.equal(drawingMaterialsConfirmed(drawing, null), false)
  drawing.current.currentResultId++
  assert.equal(drawingMaterialsConfirmed(drawing, resolution), false)
})

test('当前图号和结果核实后保留原文数量，旧失败转入待继续准备，核算门禁仍阻断', () => {
  const data = detail(), before = JSON.stringify(data)
  const receipt = drawingReceipt(stored(), data)
  assert.equal(receipt.receivedDetailCount, 1)
  assert.equal(receipt.rows[0].qty, '2.5000')
  assert.equal(JSON.stringify(data), before)
  const bom = blocked(), snapshot = JSON.stringify(bom)
  const view = drawingPreparationView({ drawing: verified(), effectiveBom: bom })
  assert.equal(view.pendingImport, true)
  assert.equal(view.issues.length, 0)
  assert.match(view.title, /待继续准备BOM/)
  assert.equal(JSON.stringify(bom), snapshot)
  assert.equal(effectiveBomCanPrepare(bom), false)
})

test('空结果、其他结果、其他任务、其他图号、未确认以及未匹配分组都不能证明当前明细', () => {
  for (const change of [{ resultId: 32 }, { localTaskId: 12 }, { productDrawingNo: 'OTHER' },
    { adoption: 'WAIT_REVIEW' }, { productGroupKey: null }, { data: {} }]) {
    assert.equal(drawingReceipt(stored(), { ...detail(), ...change }), null)
  }
  assert.equal(drawingReceipt({ ...stored(), current: { ...stored().current, taskState: 'WAIT_REVIEW' } }, detail()), null)
})

test('读取失败不能把旧错误视为解决；另一条真实错误原文保留', () => {
  const bom = blocked()
  const result = drawingPreparationIssues({ drawing: verified(), effectiveBom: bom, readError: '资料读取超时' })
  assert.equal(result.length, 2)
  assert.equal(result[0].type, 'error')
  const other = { ...bom, blockIssues: [{ issueCode: 'CHILD_RELATION_MISSING', materialCode: 'A', message: 'A缺少子件关系' }] }
  const view = drawingPreparationView({ drawing: verified(), effectiveBom: other })
  assert.equal(view.issues[0].message, 'A缺少子件关系')
  assert.equal(view.issues[0].title, '待补子件关系')
  assert.equal(view.type, 'warning')
})

test('真实工作台的旧未生成兜底只在本次未消费且明细已核实的已知分组失败下显示待准备', () => {
  const bom = { state: 'BLOCKED', nodes: [], blockIssues: [{ issueCode: 'MONTHLY_BOM_NOT_READY',
    message: '系统未能从已有原始BOM生成本次计价BOM，请联系管理员检查数据' }] }
  assert.equal(drawingPreparationView({ drawing: verified(), effectiveBom: bom }).issues.length, 0)
  assert.equal(drawingPreparationIssues({ drawing: stored(), effectiveBom: bom }).length, 1)
  assert.equal(drawingPreparationIssues({ drawing: verified(), effectiveBom: bom, readError: '读取失败' }).length, 2)
  const consumed = { ...verified(), sourceVersionId: 100, current: { ...verified().current, consumedResultId: 31 } }
  assert.equal(drawingPreparationView({ drawing: consumed, effectiveBom: bom }).type, 'error')
  assert.equal(drawingPreparationIssues({ drawing: verified(), effectiveBom: { ...bom, state: 'ERROR' } }).length, 1)
})

test('旧版因缺图号中断的已接收图纸可继续处理，读取失败、历史和未核实的明细保持原状态', () => {
  const errorMessage = '图号 CDF3T01-MX 第 25 行图号未填写'
  const rows = Array.from({ length: 28 }, (_, i) => i === 24
    ? { name: '横接管焊料', code: '' } : { name: '示例物料', code: 'PART' })
  const drawing = { ...verified(), current: { ...verified().current, errorMessage,
    drawingNo: 'CDF3T01-MX', receivedDetailCount: rows.length }, sourceReceipt: { drawingNo: 'CDF3T01-MX', rows } }
  const monthlyIssue = { issueCode: 'MONTHLY_BOM_NOT_READY',
    message: '系统未能从已有原始BOM生成本次计价BOM，请联系管理员检查数据' }
  const bom = { state: 'BLOCKED', nodes: [], blockIssues: [monthlyIssue, { issueCode: 'SOURCE_INVALID', message: errorMessage }] }
  const view = drawingPreparationView({ drawing, effectiveBom: bom })
  assert.equal(view.type, 'warning')
  assert.equal(view.title, '图库明细待继续处理')
  assert.deepEqual(view.issues.map(issue => issue.message), ['第 25 行「横接管焊料」缺少图号。'])
  assert.match(view.message, /继续处理.*跳过无图号行/)
  assert.doesNotMatch(view.message, /更新后再核算/)
  assert.equal(rows.length, 28)
  assert.equal(view.pendingImport, true)
  assert.equal(effectiveBomCanPrepare(bom), false)
  assert.equal(drawingPreparationView({ drawing, effectiveBom: bom, readError: '资料读取超时' }).type, 'error')
  assert.equal(drawingPreparationView({ drawing: { ...drawing, sourceReceipt: null }, effectiveBom: bom }).type, 'error')
  assert.equal(drawingPreparationView({ drawing, effectiveBom: { ...bom, state: 'ERROR' } }).type, 'error')
  assert.equal(drawingPreparationView({ drawing, effectiveBom: bom, historyView: true }).dataIssue, undefined)
})

test('全部明细缺图号时说明无法组树，保留原始明细', () => {
  const drawingNo = 'PRODUCT-MX'
  const rows = [{ code: null }, { code: '　\\n \r' }]
  for (const errorMessage of ['图号 PRODUCT-MX 的明细均无图号，无法生成计价树', '图号 PRODUCT-MX 第 1 行图号未填写']) {
    const drawing = { ...verified(), current: { ...verified().current, errorMessage, receivedDetailCount: 2 },
      sourceReceipt: { drawingNo, rows } }
    const view = drawingPreparationView({ drawing, effectiveBom: { state: 'BLOCKED', nodes: [] } })
    assert.equal(view.title, '图库明细均无图号')
    assert.match(view.issues[0].message, /无法生成计价树/)
    assert.match(view.message, /核对原图/)
    assert.equal(rows.length, 2)
  }
})

test('电子图库层级序号重复时指出图号、序号和原始行，不撤销其他读取异常', () => {
  const drawingNo = 'YCQB1L814-MX'
  const errorMessage = `图号 ${drawingNo} 的层级序号重复：5`
  const drawing = { ...verified(), current: { ...verified().current, drawingNo, errorMessage, receivedDetailCount: 4 },
    sourceReceipt: { drawingNo, rows: [{ no: '1.1', code: 'PART' }, { no: '5', name: '转接线', code: 'YCQB2-029001' },
      { no: '5', name: '不计价', code: ' \\n ' },
      { no: ' 5 ', name: '接插口组件', code: 'YCQB2-033004' }] } }
  const bom = { state: 'BLOCKED', nodes: [], blockIssues: [{ issueCode: 'MONTHLY_BOM_NOT_READY',
    message: '系统未能从已有原始BOM生成本次计价BOM，请联系管理员检查数据' }] }
  const view = drawingPreparationView({ drawing, effectiveBom: bom })
  assert.equal(view.title, '电子图库层级序号重复')
  assert.equal(view.type, 'warning')
  assert.equal(view.issues[0].message, '图号 YCQB1L814-MX 的层级序号 5 重复，涉及第 2 行（转接线 YCQB2-029001）、第 4 行（接插口组件 YCQB2-033004）。')
  assert.equal(drawingPreparationView({ drawing, effectiveBom: bom, readError: '图库明细读取失败' }).type, 'error')
  assert.equal(drawingPreparationView({ drawing: { ...drawing, sourceReceipt: { ...drawing.sourceReceipt, drawingNo: 'OTHER' } },
    effectiveBom: bom }).type, 'error')
})

test('电子图库返回不符合标准格式时还没有接收明细，标准格式核对提示仍可见', () => {
  const errorMessage = '电子图库协议错误：明细缺少字段 code'
  const drawing = { ...stored(), current: { ...stored().current, taskState: 'FAILED', consumptionState: 'NOT_READY',
    currentResultId: null, errorMessage } }
  const bom = { state: 'BLOCKED', nodes: [], blockIssues: [{ issueCode: 'MONTHLY_BOM_NOT_READY',
    message: '系统未能从已有原始BOM生成本次计价BOM，请联系管理员检查数据' }] }
  const view = drawingPreparationView({ drawing, effectiveBom: bom })
  assert.equal(view.applies, true)
  assert.equal(view.received, false)
  assert.equal(view.pendingImport, false)
  assert.equal(view.type, 'warning')
  assert.equal(view.title, '接入的图库格式与标准格式不一致')
  assert.equal(view.issues[0].message, '图号 PRODUCT-MX · 明细缺少「图号」字段')
  assert.match(view.message, /修正后重新获取/)
  for (const message of ['电子图库核验失败，HTTP 503', '电子图库连接超时', '电子图库接口未返回本产品明细数据']) {
    const other = { ...drawing, current: { ...drawing.current, errorMessage: message } }
    assert.equal(drawingPreparationView({ drawing: other, effectiveBom: bom }).dataIssue, undefined)
  }
})

test('已续接当前结果后的真实缺项替代未生成兜底，其他版本和真实读取错误仍保留', () => {
  const drawing = { ...verified(), sourceVersionId: 100, current: { ...verified().current,
    consumptionState: 'COMPLETE', consumedResultId: 31, errorMessage: null } }
  const bom = { state: 'BLOCKED', nodes: [], blockIssues: [{ issueCode: 'MONTHLY_BOM_NOT_READY',
    message: '系统未能从已有原始BOM生成本次计价BOM，请联系管理员检查数据' }] }
  const resolution = { productTaskId: 7, sourceVersionId: 100, accountingMonth: '2026-11', items: [
    { sourceSequence: '1', requiresAction: true, processingState: 'WAIT_FINANCE', processingMessage: '待财务确认 U9 料号，确认后检查实际下级' },
    { sourceSequence: '2', resolvedMaterialCode: '202052345', processingState: 'MISSING_RAW', processingMessage: '实际保留的制造件缺原材料关系，请补录' },
  ] }
  const view = drawingPreparationView({ drawing, effectiveBom: bom, resolution })
  assert.equal(view.issues.length, 2)
  assert.equal(view.type, 'warning')
  assert.equal(view.issues[1].materialCode, '202052345')
  assert.equal(drawingPreparationView({ drawing, effectiveBom: bom, resolution: { ...resolution, sourceVersionId: 99 } }).type, 'error')
  assert.equal(drawingPreparationView({ drawing, effectiveBom: bom, resolution, readError: '读取失败' }).type, 'error')
  assert.equal(drawingPreparationView({ drawing, effectiveBom: { ...bom, state: 'ERROR' }, resolution }).type, 'error')
})

test('子件关系、图库制造件明细、物料匹配同时列出，重复料号保留各自分支', () => {
  const issues = drawingPreparationIssues({ resolution: { items: [
    { sourceSequence: 'P1', drawingCode: 'PARENT-1', processingState: 'DRAWING_READY' },
    { sourceSequence: 'P2', drawingCode: 'PARENT-2', processingState: 'DRAWING_READY' },
    { sourceSequence: 'A', parentSourceSequence: 'P1', resolvedMaterialCode: 'MAKE', sourceName: '制造件', processingState: 'MISSING_RAW', processingMessage: '实际保留的制造件缺原材料关系，请补录' },
    { sourceSequence: 'B', parentSourceSequence: 'P2', resolvedMaterialCode: 'MAKE', sourceName: '制造件', processingState: 'MISSING_RAW', processingMessage: '实际保留的制造件缺原材料关系，请补录' },
    { sourceSequence: 'C', resolvedMaterialCode: 'OUT', processingState: 'ERROR', processingMessage: '委外或虚拟件缺少可用下级' },
    { sourceSequence: 'D', drawingCode: 'PART-DRAW', requiresAction: true },
    { sourceSequence: 'E', processingState: 'EXCLUDED', requiresAction: true },
  ] } })
  assert.equal(issues.length, 4)
  assert.equal(issues.filter(x => x.kind === 'MANUFACTURING').length, 2)
  assert.notEqual(issues[0].sourcePath, issues[1].sourcePath)
  assert.equal(issues[2].kind, 'CHILD_RELATION')
  assert.equal(issues[3].kind, 'MATERIAL_MATCH')
  assert.equal(issues[3].action, 'RESOLVE')
})

test('真实查询异常用红色，业务待补用橙色，保留已有树节点', () => {
  const bom = { state: 'BLOCKED', nodes: [{ nodeKey: 'P', materialCode: 'P' }], blockIssues: [] }
  const original = JSON.stringify(bom)
  const resolution = { items: [{ sourceSequence: 'A', processingState: 'ERROR', processingMessage: 'U9 下级查询未取得明确结论' }] }
  const view = drawingPreparationView({ drawing: verified(), effectiveBom: bom, resolution })
  assert.equal(view.type, 'error')
  assert.equal(view.title, '资料读取或处理异常')
  assert.equal(view.pendingImport, false)
  assert.equal(JSON.stringify(bom), original)
})

test('形态待确认指向本单形态，不把财务或报价确认任务引到技术补录', () => {
  const [issue] = drawingPreparationIssues({ resolution: { items: [
    { sourceSequence: 'A', resolvedMaterialCode: 'MAKE', processingState: 'ERROR', processingMessage: '物料形态未确定' },
  ] } })
  assert.equal(issue.kind, 'MATERIAL_SHAPE')
  assert.equal(issue.action, 'SHAPE')
  assert.equal(issue.type, 'warning')
  const [matching] = drawingPreparationIssues({ resolution: { items: [{ sourceSequence: 'B',
    processingState: 'WAIT_FINANCE', processingMessage: '待财务确认 U9 料号，确认后检查实际下级' }] } })
  assert.equal(matching.kind, 'MATERIAL_MATCH')
  assert.equal(matching.action, 'RESOLVE')
})

test('旧来源版本不能代表新任务已导入；当前结果指针一致才可读取匹配状态', () => {
  const state = { ...verified(), sourceVersionId: 100 }
  assert.equal(hasCurrentDrawingSource(state), false)
  state.current.consumedResultId = 30
  assert.equal(hasCurrentDrawingSource(state), false)
  state.current.consumedResultId = 31
  assert.equal(hasCurrentDrawingSource(state), true)
  state.current.taskState = 'WAIT_REVIEW'
  assert.equal(hasCurrentDrawingSource(state), false)
})

test('历史成本入口不读取或重写当前资料，未核实明细不能屏蔽旧错误', () => {
  assert.equal(resolvedDrawingMismatch(stored().current), false)
  assert.equal(drawingPreparationIssues({ drawing: verified(), effectiveBom: blocked(), historyView: true }).length, 0)
  assert.equal(drawingPreparationView({ drawing: verified(), historyView: true }).applies, false)
  assert.equal(drawingPreparationIssues({ drawing: stored(), effectiveBom: blocked() }).length, 1)
})

test('当前计价BOM已就绪时，原始来源预览的待办不能覆盖当前就绪结论', () => {
  const bom = { state: 'DRAFT', nodes: [{ nodeKey: 'P', materialCode: 'P' }], blockIssues: [] }
  const view = drawingPreparationView({ drawing: verified(), effectiveBom: bom,
    resolution: { items: [{ sourceSequence: 'P', processingState: 'MISSING_RAW', processingMessage: '原始来源待补' }] } })
  assert.equal(view.applies, false)
  assert.equal(effectiveBomCanPrepare(bom), true)
  assert.equal(bom.nodes[0].materialCode, 'P')
})

test('补录制造件明细未提交明确显示，不把已有图库接收当成技术资料已生效', () => {
  const view = drawingPreparationView({ drawing: verified(), supplement: { pendingModules: ['MANUFACTURING', 'DRAWING_BOM'] } })
  assert.equal(view.issues.length, 2)
  assert.match(view.issues[0].message, /尚未完成提交或生效/)
  assert.equal(view.issues[1].title, '图纸明细待修正')
})

const flush = () => new Promise(resolve => setImmediate(resolve))
const pending = () => { let resolve; return { promise: new Promise(r => { resolve = r }), resolve: value => resolve(value) } }
test('切产品或月份忽略迟到结果，已接收详情读取全程无业务写入', async () => {
  const effect = effectScope(), product = ref(7), month = ref('2026-11'), response = pending(), calls = []
  const selected = computed(() => ({ ...scope, itemId: product.value, month: month.value }))
  const state = ref(stored())
  const hook = effect.run(() => useDrawingReceipt(selected, state, (...args) => { calls.push(args); return response.promise }, ref(true)))
  assert.equal(calls.length, 1)
  product.value = 8; month.value = '2026-12'; await flush()
  response.resolve(detail()); await flush()
  assert.equal(hook.receipt.value, null)
  assert.equal(calls.length, 1)
  effect.stop()
})

test('当前详情读取失败可只读重试，关闭页面后不回填', async () => {
  const effect = effectScope(); let reads = 0
  const hook = effect.run(() => useDrawingReceipt(ref(scope), ref(stored()), async () => {
    if (++reads === 1) throw new Error('读取失败')
    return detail()
  }, ref(true)))
  await flush(); assert.equal(hook.receipt.value, null); assert.equal(hook.error.value, '读取失败')
  await hook.refresh(); assert.equal(hook.receipt.value.receivedDetailCount, 1)
  assert.equal(reads, 2)
  effect.stop()
})

test('a complete accepted gallery reports pending pricing BOM and retains real errors and scope guards', () => {
  const drawing = { ...verified(), sourceVersionId: 60, current: { ...verified().current, consumedResultId: 31 } }
  const resolution = { productTaskId: 7, sourceVersionId: 60, accountingMonth: '2026-11', complete: true,
    supplyStatus: 'ACCEPTED', bomComposed: true, bomPublished: false,
    items: [{ matchStatus: 'TECH_MANUFACTURE', processingState: 'TECH_READY' }, { matchStatus: 'TECH_PURCHASE', processingState: 'PURCHASE' }] }
  const effectiveBom = { state: 'BLOCKED', nodes: [], blockIssues: [{ issueCode: 'MONTHLY_BOM_NOT_READY',
    message: '系统未能从已有原始BOM生成本次计价BOM，请联系管理员检查数据' }] }
  const input = { drawing, resolution, effectiveBom }
  assert.equal(drawingPreparationView(input).phaseLabel, '已确认，待生成计价 BOM')
  assert.deepEqual(drawingPreparationView(input).issues, [])
  for (const stage of ['PUBLISHED', 'E_DRAWING_PUBLISHED']) {
    const published = { ...drawing, workflowStage: stage, current: { ...drawing.current, consumptionState: 'COMPLETE' } }
    const status = drawingPreparationView({ ...input, drawing: published })
    assert.equal(status.published, true)
    assert.equal(status.phase, null)
    assert.equal(status.applies, false)
    const revised = { ...published, current: { ...published.current, currentResultId: 32 } }
    assert.equal(drawingPreparationView({ ...input, drawing: revised }).published, false)
    assert.equal(drawingPreparationView({ ...input, drawing: published, readError: '读取失败' }).applies, true)
    assert.equal(drawingPreparationView({ ...input, drawing: published, resolution: {
      ...resolution, supplyStatus: 'WAIT_APPROVAL',
    } }).phase, 'WAIT_APPROVAL')
  }
  assert.equal(drawingPreparationView({ ...input, readError: '读取失败' }).type, 'error')
  assert.equal(drawingPreparationView({ ...input, resolution: { ...resolution, productTaskId: 17 } }).phase, null)
  assert.equal(drawingPreparationView({ ...input, resolution: { ...resolution, bomComposed: false } }).phase, null)
  assert.equal(drawingPreparationView({ ...input, effectiveBom: { ...effectiveBom, state: 'ERROR' } }).type, 'error')
  assert.equal(drawingPreparationView({ ...input, effectiveBom: { state: 'DRAFT', nodes: [{ nodeKey: 'READY' }] } }).phase, null)
  const pending = { ...resolution, supplyStatus: 'WAIT_APPROVAL', bomComposed: false,
    items: [{ matchStatus: 'TECH_MANUFACTURE', processingState: 'MISSING_RAW' }, { matchStatus: 'AUTO_MATCHED', processingState: 'MISSING_RAW' }] }
  assert.equal(drawingPreparationView({ ...input, resolution: pending }).phaseLabel, '待领导审批')
  assert.equal(drawingPreparationView({ ...input, resolution: { ...pending, items: [...pending.items, { processingState: 'ERROR', processingMessage: '查询失败' }] } }).type, 'error')
})

test('admin 直提或本轮回到核算节点后才使用实际物料和取价结果', async () => {
  const { acceptedDrawingInputs, checkedDrawingSteps } = await import('../src/utils/drawingPreparation.js')
  const resolution = { complete: true, bomComposed: true, supplyStatus: 'ACCEPTED' }
  const submitted = { status: 'SUBMITTED', pendingModules: [] }
  assert.equal(acceptedDrawingInputs(resolution, submitted, true), true)
  assert.equal(acceptedDrawingInputs({ ...resolution, supplyStatus: 'WAIT_APPROVAL' }, submitted, true), false)
  assert.equal(acceptedDrawingInputs(resolution, { status: 'RETURNED', pendingModules: ['PRICE'] }, true), false)
  assert.equal(acceptedDrawingInputs(resolution, submitted, false), false)
  const data = { materials: [{}], pricesChecked: true, issues: [], demands: [{ status: 'AVAILABLE', unitPrice: 0 }] }
  assert.equal(checkedDrawingSteps(data, true).COST_RUN.label, '可核算')
  for (const sample of [{ ...data, issues: ['缺资料'] }, { ...data, pricesChecked: false }, { ...data, demands: [] },
    { ...data, demands: [{ status: 'WAIT_FINANCE_RATIO' }] }, { ...data, demands: [{ status: 'INPUT_COMPLETE' }] }]) {
    assert.equal(checkedDrawingSteps(sample, true).COST_RUN, undefined)
  }
  assert.equal(checkedDrawingSteps(data, false).COST_RUN, undefined)
})

test('财务确认本版全部料号后，月度快照待生成提示重新核算，保留真实缺口', () => {
  const drawing = { ...verified(), sourceVersionId: 100, current: { ...verified().current, consumedResultId: 31 } }
  const effectiveBom = { state: 'BLOCKED', nodes: [], blockIssues: [{ issueCode: 'MONTHLY_BOM_NOT_READY',
    message: '系统未能从已有原始BOM生成本次计价BOM，请联系管理员检查数据' }] }
  const resolution = { productTaskId: 7, sourceVersionId: 100, accountingMonth: '2026-11', complete: true,
    items: [{ resolvedMaterialCode: '209982002', matchStatus: 'MANUAL_MATCHED', processingState: 'U9_READY' }] }
  const view = (changes = {}) => drawingPreparationView({ drawing, effectiveBom, resolution, ...changes })
  assert.equal(view().phase, 'RECALCULATE')
  assert.equal(view().issues.length, 0)
  const oldMapping = { issueCode: 'BOM_MISSING', message: '图纸明细已接收，仍有 2 个物料需要选择 U9 料号' }
  assert.equal(view({ effectiveBom: { ...effectiveBom, blockIssues: [oldMapping] } }).phase, 'RECALCULATE')
  for (const override of [{ items: [] }, { accountingMonth: '2026-12' }, { sourceVersionId: 99 },
    { productTaskId: 8 }, { complete: false }, { items: [{ processingState: 'UNKNOWN' }] }]) {
    assert.equal(view({ resolution: { ...resolution, ...override } }).type, 'error')
  }
  assert.equal(view({ readError: '读取图库超时' }).type, 'error')
  assert.equal(view({ historyView: true }).phase, null)
  assert.equal(view({ effectiveBom: { ...effectiveBom, state: 'ERROR' } }).type, 'error')
  const issues = view({ resolution: { ...resolution, items: [{ resolvedMaterialCode: 'M1',
    processingState: 'MISSING_RAW', processingMessage: '请补单件原材料和废料' }] } }).issues
  assert.deepEqual(issues.map(x => [x.materialCode, x.message]), [['M1', '请补单件原材料和废料']])
  const recipe = view({ resolution: { ...resolution, items: [{ drawingCode: 'R1',
    processingState: 'RECIPE_NEEDED', processingMessage: '请确认配方组分用量' }] } })
  assert.equal(recipe.phase, null)
  assert.equal(recipe.issues[0].message, '请确认配方组分用量')
  assert.equal(view({ supplement: { pendingModules: ['MANUFACTURING'] } }).phase, null)
  assert.equal(view({ effectiveBom: { ...effectiveBom, blockIssues: [{issueCode: 'QUERY_FAILED', message: 'U9 查询失败'}] } }).issues[0].message, 'U9 查询失败')
})

test('同一供货待处理状态下区分多个候选和无匹配料号', () => {
  const row = { drawingCode: 'RFG-B04', requiresAction: true, processingState: 'SUPPLY_NEEDED', processingMessage: '可确认料号，或由技术补录供货方式' }
  const issue = matchStatus => drawingPreparationIssues({ resolution: { items: [{ ...row, matchStatus }] } })[0]
  assert.match(issue('AMBIGUOUS').message, /存在多个料号/)
  assert.equal(issue('AMBIGUOUS').action, 'RESOLVE')
  assert.equal(issue('UNMATCHED').kind, 'DRAWING_SUPPLY')
})

test('003 同版来源已还原时，只提示实际数量缺项或原任务提交', () => {
  const drawing = { ...verified(), sourceVersionId: 74, current: { ...verified().current, consumedResultId: 31 } }
  const effectiveBom = { state: 'BLOCKED', nodes: [], blockIssues: [{ issueCode: 'MONTHLY_BOM_NOT_READY',
    message: '系统未能从已有原始BOM生成本次计价BOM，请联系管理员检查数据' }] }
  const ordinary = { resolvedMaterialCode: '209982002', processingState: 'U9_READY', matchStatus: 'MANUAL_MATCHED',
    pricingUsage: { quantity: 1, unit: '只' } }
  const purchase = { resolvedMaterialCode: '332010053', processingState: 'PURCHASE', matchStatus: 'TECH_PURCHASE',
    pricingUsage: { quantity: 0.000134, unit: '千克' } }
  const resolution = { productTaskId: 7, sourceVersionId: 74, accountingMonth: '2026-11', complete: true,
    supplyStatus: 'EDITING', items: [ordinary, purchase] }
  const view = changes => drawingPreparationView({ drawing, effectiveBom, resolution: { ...resolution, ...changes },
    supplement: { pendingModules: ['DRAWING_BOM', 'MANUFACTURING'] } })
  assert.equal(view({}).phase, 'WAIT_SUBMISSION')
  assert.deepEqual(view({}).issues, [])
  assert.equal(view({ supplyStatus: 'WAIT_APPROVAL' }).phase, 'WAIT_APPROVAL')
  assert.equal(view({ supplyStatus: null, items: [ordinary] }).phase, 'RECALCULATE')
  const missing = { ...purchase, pricingUsage: { unit: '千克', issue: '电子图库按重量计价的物料缺少有效单重：BALL' } }
  assert.deepEqual(view({ items: [ordinary, missing] }).issues.map(i => [i.materialCode, i.kind]), [['332010053', 'QUANTITY']])
  for (const override of [{ sourceVersionId: 73 }, { complete: false }, { items: [] },
    { items: [ordinary, { ...purchase, processingState: 'MISSING_RAW' }] }]) assert.equal(view(override).phase, null)
})

test('006 包装补价在待审批时不计缺价，独立供货比率和其他用途的缺价仍须处理', async () => {
  const { drawingPriceProgress, checkedDrawingSteps } = await import('../src/utils/drawingPreparation.js')
  const packaging = ['250160953', 'BZ-S040A-08-002', 'BZ-S040A-02-109'].map(entryKey =>
    ({ entryKey, status: 'WAIT_APPROVAL', requiresEntry: false, reason: 'PACKAGE_PRICE_ENTERED' }))
  const demands = [...packaging, { entryKey: '1053000300954', status: 'WAIT_FINANCE_RATIO' }]
  const progress = drawingPriceProgress(demands)
  assert.deepEqual(progress.packaging, packaging)
  assert.equal(progress.finance.length, 1)
  assert.equal(progress.missing.length, 0)
  const steps = checkedDrawingSteps({ materials: [{}], pricesChecked: true, demands }, true)
  assert.equal(steps.PRICE_SOURCE_SUPPLEMENT.label, '缺供货比率 1 项')
  assert.equal(steps.COST_RUN, undefined)
  const gap = { entryKey: '250160953', status: 'MISSING', requiresEntry: true }
  const mixed = drawingPriceProgress([...demands, gap, gap])
  assert.deepEqual(mixed.missing, [gap])
  assert.equal(mixed.label, '待补 1 项')
})

test('图库两种树脂在报价页处理，不能提示技术员选料或把两条斜线合并', () => {
  const resolution = { complete: false, items: ['聚氨酯', '环氧'].map((sourceName, i) => ({
    sourceName, sourceSequence: String(i + 29), drawingCode: '/', processingState: 'RECIPE_NEEDED',
    processingMessage: '请报价员选择参考成品带入用量', requiresAction: true,
  })) }
  const rows = drawingPreparationIssues({ resolution })
  assert.deepEqual(rows.map(row => [row.kind, row.action, row.sourcePath]),
    [['RECIPE', 'RESOLVE', '聚氨酯'], ['RECIPE', 'RESOLVE', '环氧']])
})
