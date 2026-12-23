import { test } from 'node:test'
import assert from 'node:assert/strict'
import { furnaceKey, furnaceState, furnacePayload, blankFurnacePart } from '../src/utils/furnaceCosts.js'
import { visibleCompositionColumns } from '../src/utils/costAmountComposition.js'

const part = { name: '接管', specification: '001', process: '炉焊', seconds: '1' }
const sheet = { year: '2027', revision: 4, lines: [{ part, after: '0.0231' }], total: '0.0231' }
test('历史无炉焊保持原辅料，切换为否明确清空，未计算不保存', () => {
  const off = furnaceState()
  assert.deepEqual(furnacePayload(off), { parts: [] })
  assert.deepEqual(furnaceKey(off), furnaceKey({ ...furnaceState(sheet), enabled: false }))
  assert.throws(() => furnacePayload({ ...off, enabled: true }), /请上传/)
  assert.throws(() => furnacePayload({ enabled: true, parts: [blankFurnacePart()] }), /完成计算/)
})
test('只交四列和定额版本，输入修改可单独触发脏状态，不修改历史', () => {
  const saved = furnaceState(sheet), edited = furnaceState(sheet)
  edited.parts[0].seconds = '2'
  assert.equal(sheet.lines[0].part.seconds, '1')
  assert.notDeepEqual(furnaceKey(saved), furnaceKey(edited))
  assert.notDeepEqual(furnaceKey(saved), furnaceKey(furnaceState({ ...sheet, year: '2026' })))
  saved.parts[0].after = '123'
  assert.deepEqual(furnacePayload(saved), { parts: [part], year: '2027', revision: 4 })
})
test('见机表费用依据保留所有列和空白焊膏，不串入 CMS', () => {
  const cols = visibleCompositionColumns({ composition: { origin: 'TECH_FURNACE', rows: [] } })
  assert.equal(cols.length, 16)
  assert.equal(cols[12].label, '青铜焊膏')
  assert.equal(cols[15].key, 'after')
})
