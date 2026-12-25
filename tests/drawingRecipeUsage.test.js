import test from 'node:test'
import assert from 'node:assert/strict'
import { editableRecipeGroups, usageRequest, referenceParams, referenceChoices, applyUsage } from '../src/utils/drawingRecipeUsage.js'

const codes = ['301300203', '741300023', '301300031', '301300030']
const amounts = ['0.00191631', '0.00395369', '0.00022037', '0.000872']
const items = ['聚氨酯', '环氧'].map((sourceName, i) => ({
  sourceNodeId: 101 + i, sourceName, quantity: 3, canModify: true, processingState: 'RECIPE_NEEDED',
  recipeComponents: [0, 1].map(j => ({ model: 'M' + (i * 2 + j), materialNo: codes[i * 2 + j],
    unit: '千克', quantityPerParent: null, candidates: [] })),
}))
const state = { sourceVersionId: 307, taskVersion: 5, accountingMonth: '2026-12', items }
const choice = { productModel: 'YCQC06H802', quantities: Object.fromEntries(codes.map((c, i) => [c, amounts[i]]).reverse()) }
test('无默认用量，一款成品按料号带回四笔，手改只影响本单对应一笔，份数不进入保存量', () => {
  const groups = editableRecipeGroups(state)
  const parts = groups.flatMap(g => g.components)
  assert.deepEqual(parts.map(p => p.quantityPerParent), ['', '', '', ''])
  assert.throws(() => usageRequest(state, groups), /用量/)
  assert.deepEqual(referenceParams(state, groups), { accountingMonth: '2026-12', expectedTaskVersion: 5,
    expectedSourceVersionId: 307, sourceNodeIds: '101,102', materialNos: codes.join(',') })
  applyUsage(groups, choice)
  assert.deepEqual(parts.map(p => p.quantityPerParent), amounts)
  parts[1].quantityPerParent = '0.004'
  const result = usageRequest(state, groups)
  assert.deepEqual(result.groups.flatMap(g => g.components.map(p => p.quantityPerParent)),
    [amounts[0], '0.004', amounts[2], amounts[3]])
  assert.equal(state.items[0].recipeComponents[1].quantityPerParent, null)
  assert.equal(choice.quantities[codes[1]], amounts[1])
  assert.equal(result.expectedTaskVersion, 5)
  assert.equal(result.expectedSourceVersionId, 307)
})
test('只改一组、引用不完整、重复料号和不可编辑来源', () => {
  const groups = editableRecipeGroups(state)
  const first = groups[0].components[0]
  assert.throws(() => applyUsage(groups, { quantities: { [codes[0]]: '1' } }), /不完整/)
  assert.equal(first.quantityPerParent, '')
  applyUsage(groups.slice(0, 1), choice)
  assert.equal(groups[1].components[0].quantityPerParent, '')
  assert.equal(usageRequest(state, groups.slice(0, 1)).groups.length, 1)
  first.materialNo = codes[1]
  assert.equal(referenceParams(state, groups), null)
  assert.deepEqual(editableRecipeGroups({ items: [{ ...items[0], canModify: false }, { ...items[1], processingState: 'EXCLUDED' }] }), [])
})
test('优先展示同系列成品，但无同系列时仍能选择其他合格来源', () => {
  const other = { productModel: 'ABC' }
  assert.deepEqual(referenceChoices([other, choice], 'YCQC05L703'), [choice, other])
  assert.deepEqual(referenceChoices([other], 'YCQC05L703'), [other])
})
