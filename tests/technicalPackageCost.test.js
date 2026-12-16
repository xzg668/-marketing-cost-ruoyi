import assert from 'node:assert/strict'
import test from 'node:test'
import * as XLSX from 'xlsx'
import { packageRow, packagePayload, packageQuantityPerProduct } from '../src/utils/technicalDataPackage.js'
import { packageCostSummary } from '../src/utils/technicalPackageCost.js'
import { packageCostWorkbookBytes } from '../src/utils/technicalPackageCostWorkbook.js'

function example() {
  return { parentBaseQuantity: '100', items: ['纸箱', '隔板', '胶带'].map((name, i) => packageRow({
    componentName: name, quantity: ['10','20','1'][i], componentMaterialNo: '0000' + i,
    unit: '件', evidence: { kind: 'UPLOAD_CODE' },
  })) }
}
const lookup = row => ({ unitPrice: { 纸箱: 10, 隔板: 2, 胶带: 15 }[row.componentName] })

test('用量和手填价只改变当前试算，清空恢复系统价，提交仅带显式覆盖', () => {
  const form = example()
  const calc = () => packageCostSummary(form, lookup)
  assert.equal(calc().total, 1.55)
  form.items[0].confirmedUnitPrice = '12'
  assert.equal(calc().rows[0].amount, 1.2)
  assert.equal(calc().total, 1.75)
  const sent = packagePayload('UPLOAD', form, 9)
  assert.deepEqual(sent.items.map(row => row.confirmedUnitPrice), ['12', undefined, undefined])
  assert.equal(sent.items[0].amount, undefined)
  assert.equal(packagePayload('MANUAL', form, 9).items[0].confirmedUnitPrice, undefined)
  assert.equal(packageRow({ evidence: { confirmedUnitPrice: 12 } }).confirmedUnitPrice, '12')
  form.items[0].quantity = '20'
  assert.equal(calc().total, 2.95)
  form.parentBaseQuantity = '200'
  assert.equal(calc().total, 1.475)
  form.items[0].confirmedUnitPrice = ''
  assert.equal(calc().total, 1.275)
})

test('先四舍五入每产品用量，再计行金额。缺价、错误和零价分开', () => {
  const form = example()
  assert.equal(packageQuantityPerProduct({ parentBaseQuantity: 2 }, { quantity: '0.00000001' }), 1e-8)
  assert.equal(packageCostSummary(form, () => ({})).total, null)
  assert.equal(packageCostSummary(form, () => ({ unitPrice: 0 })).total, 0)
  for (const bad of ['0','-1','1e','0.000000001','9999999999999']) {
    form.items[0].confirmedUnitPrice = bad
    assert.equal(packageCostSummary(form, lookup).invalid, 1)
    assert.equal(packageCostSummary(form, lookup).total, null)
  }
  form.items[0].confirmedUnitPrice = '0.000005'
  assert.equal(packageCostSummary(form, lookup).rows[0].amount, 0.000001)
})

test('Excel 价格、子件原始用量与底数为数值，公式和页面试算一致，缺价不静默汇总', async () => {
  const form = example()
  form.items[0].confirmedUnitPrice = '12'
  for (const missing of [false, true]) {
    const summary = packageCostSummary(form, row => missing && row.componentName === '胶带' ? {} : lookup(row))
    const bytes = await packageCostWorkbookBytes({ base: form.parentBaseQuantity, summary, month: '2026-12', oaNo: 'TEST' })
    const sheet = XLSX.read(bytes, { type: 'array', cellStyles: true }).Sheets['包装费用明细']
    assert.equal(sheet.A5.v, '00000')
    assert.equal(sheet.B2.v, 100)
    assert.equal(sheet.H5.v, 12)
    assert.equal(sheet.E5.v, 10)
    assert.match(sheet.G5.f, /ROUND\(E5\/\$B\$2,8\)/)
    assert.match(sheet.I5.f, /ROUND\(G5\*H5,6\)/)
    assert.match(sheet.I8.f, /SUM\(I5:I7\)/)
    assert.equal(sheet.I5.v, 1.2)
    assert.equal(sheet.I8.v, missing ? '待补齐' : 1.75)
    assert.equal(sheet.I7.f.includes('H7'), true)
    assert.equal(sheet.H5.s.fgColor.rgb, 'E8F5FF')
    assert.equal(sheet.I8.s.fgColor.rgb, 'EAF1F5')
  }
})
