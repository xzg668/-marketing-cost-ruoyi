import assert from 'node:assert/strict'
import test from 'node:test'
import * as XLSX from 'xlsx'
import { materialWorkbook, materialWorkbookBytes, readMaterialWorkbook } from '../src/utils/technicalMaterialWorkbook.js'
import { packagePayload, packageQuantityPerProduct } from '../src/utils/technicalDataPackage.js'
import { solderPayload } from '../src/utils/technicalDataSolder.js'

async function filled(type, rows, edit = () => {}) {
  // 旧档固定使用发布时的七列表头，不能用更新后的空模板生成这组回归样本。
  const book = type === 'PACKAGE' ? XLSX.utils.book_new() : await materialWorkbook(type)
  if (type === 'PACKAGE') XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
    ['本次母件底数 *', '子件料号', '子件原始用量 *', '单位 †', '名称 †', '型号／图号 †', '规格'],
  ]), '包装明细')
  const sheet = book.Sheets[book.SheetNames[0]]
  XLSX.utils.sheet_add_aoa(sheet, rows, { origin: 'A2' })
  edit(sheet)
  const data = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' })
  return new File([data], '填写.xlsx')
}
const master = { materialNo: '00121', name: '垫板', model: 'BZ01', unit: '块' }
const find = async code => code === master.materialNo ? [master] : []

test('实际下载的包装和焊料工作簿给必填列标红，旧表头继续支持上传', async () => {
  for (const [type, cells] of [['PACKAGE', ['A2', 'E4']], ['SOLDER', ['A1', 'B1', 'C1']]]) {
    const bytes = await materialWorkbookBytes(type)
    const archive = XLSX.default.CFB.read(new Uint8Array(bytes), { type: 'array' })
    const xml = name => new TextDecoder().decode(XLSX.default.CFB.find(archive, name).content)
    assert.match(xml('/xl/styles.xml'), /color rgb="FFC62828"/)
    const sheet = xml('/xl/worksheets/sheet1.xml')
    assert.deepEqual([...sheet.matchAll(/<c r="([A-Z]+\d+)" s="1"/g)].map(match => match[1]), cells)
  }
  const legacy = await filled('PACKAGE', [[150, '00121', 3]], sheet => {
    for (const col of ['A', 'C', 'D', 'E', 'F']) sheet[col + '1'].v = sheet[col + '1'].v.slice(0, -2)
  })
  assert.equal((await readMaterialWorkbook('PACKAGE', legacy, find)).parentBaseQuantity, '150')
})

test('包装模板保留前导零并折算，手工无料号行与档案行可在同一上传中核算', async () => {
  const file = await filled('PACKAGE', [[150, '00121', 3], ['', '', 6, '只', '纸箱', 'BZ02']])
  const data = await readMaterialWorkbook('PACKAGE', file, find)
  const saved = packagePayload('UPLOAD', data, 7)
  assert.equal(saved.entryMode, 'UPLOAD')
  assert.equal(saved.items[0].componentMaterialNo, '00121')
  assert.equal(saved.items[1].componentModel, 'BZ02')
  assert.deepEqual(data.items.map(row => packageQuantityPerProduct(data, row)), [.02, .04])
})
test('包装上传拒绝错误行、混用底数、错单位、公式与错表', async () => {
  for (const [rows, expected] of [
    [[[10, '00121', 2], [20, '00121', 1]], /第 3 行「本次母件底数」/],
    [[[10, '00121', 1, '吨']], /第 2 行「单位」/],
    [[[10, '001', 1]], /第 2 行「子件料号」/],
    [[[10, '', 1, '张', '纸箱']], /第 2 行「型号／图号」/],
  ]) await assert.rejects(readMaterialWorkbook('PACKAGE', await filled('PACKAGE', rows), find), expected)
  await assert.rejects(readMaterialWorkbook('PACKAGE', await filled('PACKAGE', [[1,'00121',2]], sheet => { sheet.C2.f = '1+1' }), find), /第 2 行「子件原始用量」/)
  await assert.rejects(readMaterialWorkbook('SOLDER', await filled('PACKAGE', [[1,'00121',2]]), find), /焊料明细/)
})
test('焊料上传采用核实的档案和单件公斤数，拒绝重复料号和错误单位', async () => {
  const lookup = async materialNo => ({ status: 'FOUND', material: { materialNo, name: '焊丝', drawingNo: 'H01', fingerprint: 'v1' } })
  const first = ['00131', 1e-8, 'kg']
  const form = await readMaterialWorkbook('SOLDER', await filled('SOLDER', [first]), lookup)
  assert.deepEqual(solderPayload('UPLOAD', form, 4).items, [{ materialNo:'00131', materialFingerprint:'v1', quantityPerProduct:'0.00000001' }])
  await assert.rejects(readMaterialWorkbook('SOLDER', await filled('SOLDER', [first, first]), lookup), /第 3 行「焊料料号」/)
  await assert.rejects(readMaterialWorkbook('SOLDER', await filled('SOLDER', [['00131', 5, 'g']]), lookup), /第 2 行「单位」/)
})

test('包装只读模板列，按表头识别换列及带格式的空列，空料号保留型号、图号和单位', async () => {
  const file = await filled('PACKAGE', [
    [10, '', 1, '只', '瓦楞纸箱', 'BOX-A', '大号'],
    ['', '', 2, '只', '垫板', 'BOARD-A'],
    ['', '', 1, '只', '垫板', 'BOARD-B'],
    ['', '', 2, '只', '蜂窝板', 'CORE-A'],
    ['', '00121', 0.0166760162601626, '块'],
  ], sheet => {
    for (let i = 1; i <= 6; i++) [sheet['A'+i],sheet['C'+i]] = [sheet['C'+i],sheet['A'+i]]
    sheet.F1.v = ' 型号 / 图号 † '
    sheet['!ref'] = 'A1:I22'
    sheet.I1 = { t:'s', v:'备注' }
    sheet.I13 = { t:'s', v:'不属于模板的内容' }
  })
  const data = await readMaterialWorkbook('PACKAGE', file, find)
  assert.equal(data.parentBaseQuantity, '10')
  assert.deepEqual(data.items.map(row => row.componentMaterialNo || row.componentModel), ['BOX-A','BOARD-A','BOARD-B','CORE-A','00121'])
  assert.deepEqual(data.items.map(row => row.quantity), ['1','2','1','2','0.01667602'])
  assert.equal(data.items[0].componentSpec, '大号')
  assert.equal(data.items[0].componentMaterialNo, '')
})
test('包装十进制四舍五入至八位，不受显示精度或二进制舍入影响，不接受舍为零或进位超限', async () => {
  for (const [qty,expected] of [[0.0725665,'0.0725665'], [0.004884248,'0.00488425'], ['0.123456785','0.12345679'],[5e-9,'0.00000001'],[1.999999995,'2'],['999999999999.123456789','999999999999.12345679']]) {
    const data = await readMaterialWorkbook('PACKAGE',await filled('PACKAGE', [['2.111111115','00121',qty]]),find)
    assert.equal(data.items[0].quantity,expected)
    assert.equal(data.parentBaseQuantity,'2.11111112')
  }
  for (const bad of [1e-9,0,-1,'999999999999.999999995']) {
    await assert.rejects(readMaterialWorkbook('PACKAGE',await filled('PACKAGE',[[1,'00121',bad]]),find), /第 2 行「子件原始用量」/)
  }
})
test('包装缺列或重复模板列不静默错读，焊料保留原精度规则', async () => {
  for (const [value, error] of [['旧列',/缺少.*子件料号/],['单位',/重复.*单位/]]) {
    const file = await filled('PACKAGE',[[1,'00121',1]],s=>{s.B1.v=value})
    await assert.rejects(readMaterialWorkbook('PACKAGE',file,find),error)
  }
  await assert.rejects(readMaterialWorkbook('SOLDER',await filled('SOLDER',[['00121','1.234567891234','kg']]),find),/11 位小数/)
})

test('包装表有单位和名称时直接按料号或型号计价，整表无需查询料品档案', async () => {
  const file = await filled('PACKAGE', [[10, '00121', 2, '只', '垫板', '不同的型号'], ['', '', 1, '只', '瓦楞纸箱', 'BZ-S6B-02-003']])
  const form = await readMaterialWorkbook('PACKAGE', file, () => assert.fail('完整上传行无需查询档案'))
  const saved = packagePayload('UPLOAD', form, 3)
  assert.equal(saved.items[0].componentMaterialNo, '00121')
  assert.equal(saved.items[0].componentModel, '不同的型号')
  assert.equal(saved.items[0].unit, '只')
  assert.equal(saved.items[1].componentMaterialNo, undefined)
  assert.equal(saved.items[1].componentModel, 'BZ-S6B-02-003')
})

test('包装料号为独立斜杠时按图号补价，保留真实料号中的斜杠', async () => {
  const rows = [[1, ' / ', .5, '只', '瓦楞纸箱', 'BZ-S040A-02-109'], ['', '／', 1, '只', '热塑袋', 'A/B'], ['', 'P/01', 2, '只', '泡沫板', 'P2']]
  const parsed = await readMaterialWorkbook('PACKAGE', await filled('PACKAGE', rows), find)
  const saved = packagePayload('UPLOAD', parsed, 1)
  assert.deepEqual(saved.items.map(row => row.componentMaterialNo || row.componentModel), ['BZ-S040A-02-109', 'A/B', 'P/01'])
  for (const drawing of ['', '/', '／']) {
    const file = await filled('PACKAGE', [[1, '/', 1, '只', '纸箱', drawing]])
    await assert.rejects(readMaterialWorkbook('PACKAGE', file, find), /第 2 行.*图号/)
  }
})
