import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as XLSX from 'xlsx'
import { buildQuoteGapWorkbook, buildScrapGapWorkbook, buildOtherGapWorkbook } from '../src/utils/quoteGapWorkbook.js'
import { scrapMappingWorkbook, workbookDefinitions } from '../src/utils/workbookCatalog.js'

const gap = (code, category) => ({ materialCode: 'parent', gapMaterialCode: code, materialName: '测试件',
  financeMaterial: { category, model: 'M01', material: '铜', reason: '请确认来源', organization: 'COMMERCIAL', unit: '件' } })
const data = [gap('001', '缺价格'), gap('001', '缺价格'), gap('002', '缺供货比率'),
  gap('003', '其他缺项'), gap('004', '缺废料映射')]

test('联动价格缺口按组织和原料合并，保留补录说明和处理动作', () => {
  const raw = gap('M01', '未采用联动价')
  raw.financeMaterial.reason = '测试件（M01）未采用联动价。请财务补录联动价格表后重新核算。'
  raw.displayAction = '补录联动价格表'
  const book = buildOtherGapWorkbook(XLSX, [...data, raw, { ...raw, materialCode: 'B' }], '未采用联动价')
  const rows = XLSX.utils.sheet_to_json(book.Sheets['未采用联动价'], { header: 1 })
  assert.equal(rows.length, 2)
  assert.deepEqual(rows[1], ['M01', 'M01', '测试件', '铜', raw.financeMaterial.reason, raw.displayAction])
})
const reopen = book => XLSX.read(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }), { type: 'buffer' })
test('缺价格文件兼容询价列，只带缺价子件和本月导入链接', () => {
  const url = 'http://localhost/price/inquiry?gapMonth=2026-12'
  const book = reopen(buildQuoteGapWorkbook(XLSX, data, url))
  const [headers, ...rows] = XLSX.utils.sheet_to_json(book.Sheets['询价'], { header: 1 })
  assert.deepEqual(book.SheetNames, ['询价', '影响因素', '填写说明'])
  assert.deepEqual(headers.slice(0, 17), workbookDefinitions.inquiry.columns.map(c => c.label))
  assert.equal(rows.length, 1)
  assert.deepEqual(rows[0].slice(0, 3), ['001', '测试件', 'M01'])
  assert.equal(rows[0][17], '铜')
  assert.equal(book.Sheets['询价'].S1.l.Target, url)
  assert.equal(book.Sheets['填写说明'].A5.l.Target, url)
  assert.equal(book.Sheets['询价'].G2, undefined)
  assert.throws(() => buildQuoteGapWorkbook(XLSX, [data[2]]), /没有缺价格/)
})
test('缺废料关系文件匹配映射表的三行表头，回收料号留给财务填写', () => {
  const url = 'http://localhost/base/cms-cost/material-scrap-refs'
  const book = reopen(buildScrapGapWorkbook(XLSX, [data[4], data[4]], url))
  const sheet = book.Sheets['废料映射']
  assert.equal(sheet.A1.v, 'materialCode')
  assert.equal(sheet.F3.v, '回收料号')
  assert.equal(sheet.F4?.v || '', '')
  assert.equal(sheet.A4.v, '004')
  assert.equal(sheet.D4.v, 'M01')
  assert.equal(XLSX.utils.sheet_to_json(sheet, { header: 1 }).at(-1).at(-1), '铜')
  assert.equal(sheet.A5, undefined)
  assert.ok(Object.values(book.Sheets['填写说明']).some(cell => cell?.l?.Target === url))
})
test('其他待处理文件只保留实际原因，多种原因分别列明', () => {
  const different = { ...data[3], financeMaterial: { ...data[3].financeMaterial, reason: '请确认委外加工费' } }
  const book = reopen(buildOtherGapWorkbook(XLSX, [...data, data[3], different]))
  const [headers, ...rows] = XLSX.utils.sheet_to_json(book.Sheets['其他待处理'], {header: 1})
  assert.deepEqual(headers, ['料号', '型号', '品名', '材质', '待处理原因', '建议处理'])
  assert.deepEqual(rows.map(row => row.slice(0, 5)), [
    ['003', 'M01', '测试件', '铜', '请确认来源'], ['003', 'M01', '测试件', '铜', '请确认委外加工费'],
  ])
})

test('补充废料映射模板列出两方品名、规格、单位，只有两个料号必填', async () => {
  const { createWorkbook, writeWorkbook } = await import('../src/utils/workbookTransfer.js')
  const template = createWorkbook(XLSX, scrapMappingWorkbook, [], true)
  const book = XLSX.read(writeWorkbook(XLSX, template), { type: 'array', cellNF: true })
  const sheet = book.Sheets['废料映射']
  const [header, first] = XLSX.utils.sheet_to_json(sheet, { header: 1 })
  assert.deepEqual(header, ['* 物料料号', '物料品名', '物料规格', '物料单位',
    '* 回收料号', '回收料品名', '回收料规格', '回收料单位'])
  assert.ok(first.every(value => !value))
  assert.equal(sheet.A2.z, '@')
  assert.equal(sheet.E2.z, '@')
  assert.match(XLSX.utils.sheet_to_csv(book.Sheets['填写说明']), /选填/)
})

test('废料映射的空白模板和缺项文件均将两个必填表头写成红色星号', async () => {
  const { createWorkbook, writeWorkbook } = await import('../src/utils/workbookTransfer.js')
  for (const [book, addresses] of [
    [createWorkbook(XLSX, scrapMappingWorkbook, [], true), ['A1', 'E1']],
    [buildScrapGapWorkbook(XLSX, [data[4]], 'http://localhost/import'), ['A3', 'F3']],
  ]) {
    const bytes = writeWorkbook(XLSX, book)
    const sheet = XLSX.read(bytes, {type: 'array'}).Sheets['废料映射']
    const zip = XLSX.CFB ?? XLSX.default.CFB
    const xml = new TextDecoder().decode(zip.find(zip.read(new Uint8Array(bytes), {type: 'array'}),
      '/xl/worksheets/sheet1.xml').content)
    assert.deepEqual(addresses.map(address => sheet[address].v), ['* 物料料号', '* 回收料号'])
    assert.equal(xml.match(/<color rgb="FFCC0000"/g).length, 2)
  }
})

test('缺价格导出按真实料号优先，只有型号时也带入必填料号列', async () => {
  const { writeWorkbook } = await import('../src/utils/workbookTransfer.js')
  const item = { ...gap('', '缺价格'), materialCode: '' }
  const book = buildQuoteGapWorkbook(XLSX, [data[0], item], 'http://localhost/price/inquiry')
  const sheet = XLSX.read(writeWorkbook(XLSX, book), { type: 'array' }).Sheets['询价']
  assert.equal(sheet.A1.v, '* 料号')
  assert.equal(sheet.A2.v, '001')
  assert.equal(sheet.A3.v, 'M01')
  assert.equal(sheet.C3.v, 'M01')
})
