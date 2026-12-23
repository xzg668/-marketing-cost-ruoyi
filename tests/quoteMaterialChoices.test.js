import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effectScope, nextTick, ref } from 'vue'
import { useQuoteMaterialChoices, materialChoiceLabels } from '../src/composables/useQuoteMaterialChoices.js'
import { quoteCurrentCostSummary, quoteItemWorkflow } from '../src/utils/quoteItemWorkflow.js'

const pending = { shapeCount: 1, alternativeCount: 1, products: [
  { itemId: 5, shapes: ['ABC'], alternatives: ['XYZ'] },
] }
const empty = { shapeCount: 0, alternativeCount: 0, products: [] }

test('five products, one with both choices still open, never counts a previous cost as current', () => {
  const items = [1, 2, 3, 4, 5].map(id => ({ id, calcStatus: '已核算',
    costingWorkspace: { workspaceStatus: 'SUCCESS', currentCostVersionId: id } }))
  items[4].materialChoice = pending.products[0]
  const summary = quoteCurrentCostSummary(items)
  assert.equal(summary.success, 4)
  assert.equal(summary.choosing, 1)
  assert.equal(summary.waiting, 0)
  assert.deepEqual(materialChoiceLabels(items[4].materialChoice), ['多源物料形态', '标准／替代料'])
  assert.deepEqual(materialChoiceLabels({ shapes: [], alternatives: ['XYZ'] }), ['标准／替代料'])
})

test('saved choices can be costed even when the last run was waiting and a historical result exists', () => {
  const next = quoteItemWorkflow({ calcStatus: '已核算', costingWorkspace: { workspaceStatus: 'WAIT_MATERIAL_CHOICE' } })
  assert.equal(next.nextAction, 'RESTART_COSTING')
  assert.equal(next.priceStatusLabel, '待核算')
})

test('only the latest visible quote can show a reminder and save plus refresh clears it', async () => {
  const detail = ref({ oaNo: 'A', items: [{}] }), actor = ref('user')
  const jobs = [], scope = effectScope()
  const { choiceSummary, choicesByItem, choiceReadError } = scope.run(() =>
    useQuoteMaterialChoices(detail, actor, number => new Promise((resolve, reject) => jobs.push({ number, resolve, reject }))))
  detail.value = { ...detail.value, oaNo: 'B' }
  await nextTick()
  jobs[1].resolve(pending)
  await nextTick()
  assert.equal(choicesByItem.value.get('5').shapes[0], 'ABC')
  detail.value = { ...detail.value }
  await nextTick()
  jobs[2].resolve(empty)
  await nextTick()
  jobs[0].resolve(pending)
  await nextTick()
  assert.equal(choicesByItem.value.size, 0)
  assert.equal(choiceSummary.value.shapeCount, 0)
  detail.value = { ...detail.value }
  await nextTick()
  jobs[3].reject(new Error('no data'))
  await nextTick()
  assert.ok(choiceReadError.value)
  actor.value = 'other'
  await nextTick()
  assert.equal(choiceReadError.value, false)
  assert.equal(choicesByItem.value.size, 0)
  scope.stop()
})

test('do not check materials when OA has closed the quote or all products are locked', async () => {
  const detail = ref({ oaNo: 'A', items: [{ id: 5 }], oaWorkflow: { canCost: false } })
  const scope = effectScope()
  let calls = 0
  scope.run(() => useQuoteMaterialChoices(detail, ref('actor'), () => { calls++; return empty }))
  detail.value = { ...detail.value, oaWorkflow: { canCost: true }, monthClose: { lockedVersions: { 5: 100 } } }
  await nextTick()
  assert.equal(calls, 0)
  scope.stop()
})

test('保存首个选择后显示待核算，不误报为待补资料，已有历史成本保留重算入口', () => {
  for (const staleReasonCode of ['MATERIAL_SHAPE_CHANGED', 'BOM_ALTERNATIVE_CHANGED']) {
    const item = { calcStatus: '未核算', costingWorkspace: { workspaceStatus: 'STALE', staleReasonCode, gapCount: 0 } }
    assert.equal(quoteItemWorkflow(item).nextAction, 'START_COSTING')
    assert.equal(quoteCurrentCostSummary([item]).pending, 1)
    item.costingWorkspace.currentCostVersionId = 100
    assert.equal(quoteItemWorkflow(item).nextAction, 'RESTART_COSTING')
    assert.equal(quoteCurrentCostSummary([item]).stale, 1)
  }
})
