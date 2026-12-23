import test from 'node:test'
import assert from 'node:assert/strict'
import { canImportVacuum, nextVacuumYear, vacuumColumns, vacuumRow } from '../src/utils/plateVacuum.js'

test('按 A、B、N、AG～AK 展示八列，最终金额直接采用服务端 AK，不根据显示的 5.117 重算', () => {
  const entry = {
    model: 'S11AH-62L-04', required: true, quantity: 240, kwh: '2232.7',
    unitKwh: '9.303', unitPrice: '0.55', cost: '5.117', amount: '5.3724',
  }
  const values = row => vacuumColumns.map(({ key }) => row[key])
  assert.deepEqual(values(vacuumRow(entry, 1)), [1, 'S11AH-62L-04', 240, '2232.7', '9.303', '0.55', '5.117', '5.3724'])
  const nextYear = { ...entry, unitPrice: '0.60', cost: '5.582', amount: '5.8608' }
  assert.deepEqual(values(vacuumRow(nextYear, 21)), [21, 'S11AH-62L-04', 240, '2232.7', '9.303', '0.60', '5.582', '5.8608'])
})

test('无需用电与待配置分开，缺年度价格时保留 N，不把缺价显示为 0', () => {
  const free = vacuumRow({ model: 'A', required: false }, 1)
  assert.equal(free.quantity, '无需用电')
  assert.equal(free.amount, '—')
  const missing = vacuumRow({ model: 'B', required: true, quantity: 35, amount: null }, 2)
  assert.equal(missing.quantity, 35)
  assert.equal(missing.amount, '待配置')
  assert.equal(vacuumRow({ model: 'B', required: true, quantity: 35, amount: '0.0000' }, 2).amount, '0.0000')
})

test('新增优先补当前年度，已配置则推荐下一未配置年份', () => {
  assert.equal(nextVacuumYear([], 2026), '2026')
  assert.equal(nextVacuumYear([{ year: 2025 }, { year: '2027' }], 2026), '2026')
  assert.equal(nextVacuumYear([{ year: '2027' }, { year: 2026 }], 2026), '2028')
})

test('确认导入仅对已通过预检且有实际变更的文件开放', () => {
  const plan = { fingerprint: 'xyz', errors: [], added: 1, updated: 0, unchanged: 12 }
  assert.equal(canImportVacuum(null), false)
  assert.equal(canImportVacuum({ ...plan, errors: [{ row: 4 }] }), false)
  assert.equal(canImportVacuum({ ...plan, fingerprint: '' }), false)
  assert.equal(canImportVacuum({ ...plan, added: 0 }), false)
  assert.equal(canImportVacuum({ ...plan, added: 0, updated: 1 }), true)
  assert.equal(canImportVacuum(plan), true)
})
