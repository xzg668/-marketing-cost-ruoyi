import { test } from 'node:test'
import assert from 'node:assert/strict'
import { furnaceTrial, furnaceKey, furnaceState, furnacePayload, blankFurnacePart } from '../src/utils/furnaceCosts.js'
import { visibleCompositionColumns } from '../src/utils/costAmountComposition.js'

const part = { name: '接管', specification: '001', process: '炉焊', seconds: '1', furnaceType: 'PART_BRASS' }
test('试算只需节拍和对应的炉型，缺资料的行不能提交也不能错位', () => {
  const partial = { ...blankFurnacePart(), seconds:'1' }
  assert.equal(furnaceTrial([partial], false).rows.length, 1)
  assert.equal(furnaceTrial([partial], false).complete, false)
  const preview = furnaceTrial([partial,part], true)
  assert.deepEqual(preview.rows, [part])
  assert.deepEqual(preview.indexes, [1])
  assert.equal(preview.complete, false)
  assert.equal(furnaceTrial([part], true).complete, true)
})
const sheet = { year: '2027', rates: { PART_BRASS: { period: '2027-01', revision: 4 } }, lines: [{ part, after: '0.0231' }], total: '0.0231' }
test('历史无炉焊保持原辅料，切换为否明确清空，未计算不保存', () => {
  const off = furnaceState()
  assert.equal(furnacePayload(off), undefined)
  assert.deepEqual(furnacePayload(furnaceState(null, true)), { parts: [] })
  assert.notDeepEqual(furnaceKey(off), furnaceKey({ ...furnaceState(sheet), enabled: false }))
  assert.throws(() => furnacePayload({ ...off, enabled: true }), /请上传/)
  assert.throws(() => furnacePayload({ enabled: true, parts: [blankFurnacePart()] }), /完成计算/)
})
test('只交工艺列和对应炉型的生效年月与版本，输入修改可单独触发脏状态，不修改历史', () => {
  const saved = furnaceState(sheet), edited = furnaceState(sheet)
  edited.parts[0].seconds = '2'
  assert.equal(sheet.lines[0].part.seconds, '1')
  assert.notDeepEqual(furnaceKey(saved), furnaceKey(edited))
  assert.notDeepEqual(furnaceKey(saved), furnaceKey(furnaceState({ ...sheet, year: '2026' })))
  saved.parts[0].after = '123'
  assert.deepEqual(furnacePayload(saved), { parts: [part], year: '2027', versions: { PART_BRASS: '2027-01/4' } })
})
test('见机表费用依据兼容历史列，按行展示新炉型', () => {
  const cols = visibleCompositionColumns({ composition: { origin: 'TECH_FURNACE', rows: [] } })
  assert.equal(cols.length, 16)
  assert.equal(cols[12].label, '青铜焊膏')
  assert.equal(cols[15].key, 'after')
  const mixed = visibleCompositionColumns({ composition: { origin: 'TECH_FURNACE', rows: [{ furnaceName: '部品黄铜炉' }] } })
  assert.equal(mixed[0].key, 'furnaceName')
  assert.equal(mixed.length, 17)
})
