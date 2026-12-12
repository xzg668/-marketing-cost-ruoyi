import assert from 'node:assert/strict'
import test from 'node:test'
import * as XLSX from 'xlsx'
import { materialWorkbook, materialWorkbookBytes, readMaterialWorkbook } from '../src/utils/technicalMaterialWorkbook.js'
import { packagePayload, packageQuantityPerProduct } from '../src/utils/technicalDataPackage.js'
import { solderPayload } from '../src/utils/technicalDataSolder.js'

async function filled(type, rows, edit = () => {}) {
  const book = await materialWorkbook(type)
  const sheet = book.Sheets[book.SheetNames[0]]
  XLSX.utils.sheet_add_aoa(sheet, rows, { origin: 'A2' })
  edit(sheet)
  const data = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' })
  return new File([data], '填写.xlsx')
}
const master = { materialNo: '00121', name: '垫板', model: 'BZ01', unit: '块' }
const find = async code => code === master.materialNo ? [master] : []

test('实际下载的包装和焊料工作簿给必填列标红，旧表头继续支持上传', async () => {
  for (const [type, cells] of [['PACKAGE', ['A1', 'C1']], ['SOLDER', ['A1', 'B1', 'C1']]]) {
    const bytes = await materialWorkbookBytes(type)
    const archive = XLSX.default.CFB.read(new Uint8Array(bytes), { type: 'array' })
    const xml = name => new TextDecoder().decode(XLSX.default.CFB.find(archive, name).content)
    assert.match(xml('/xl/styles.xml'), /color rgb="FFC62828"/)
    const sheet = xml('/xl/worksheets/sheet1.xml')
    assert.deepEqual([...sheet.matchAll(/<c r="([A-Z]+1)" s="1"/g)].map(match => match[1]), cells)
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
