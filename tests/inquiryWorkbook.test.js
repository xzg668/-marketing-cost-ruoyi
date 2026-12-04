import test from 'node:test'
import assert from 'node:assert/strict'
import * as XLSX from 'xlsx'
import { createHouseholdExport } from '../src/utils/householdInquiryWorkbook.js'
import { createWorkbook } from '../src/utils/workbookTransfer.js'
import { workbookDefinitions } from '../src/utils/workbookCatalog.js'
import { inquiryTemplateRows } from '../src/utils/inquiryWorkbook.js'

for (const template of [true, false]) test(`${template ? '模板' : '导出'}保留无编码询价、公式及区间`, () => {
  const input = inquiryTemplateRows()
  input[1].source.rule.compiled.expression = '(([factor_0])*0.02+1)/1.13'
  const book = createWorkbook(XLSX, workbookDefinitions.inquiry, input, template)
  const restored = XLSX.read(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }), { type: 'buffer', cellFormula: true })
  const rows = XLSX.utils.sheet_to_json(restored.Sheets['询价'], { defval: '' })
  assert.equal(rows.length, 5)
  for (const row of rows) for (const name of ['料号', '供方名称', '供应商代码']) assert.equal(row[name], '')
  assert.deepEqual(rows.slice(2).map(row => [row['区间下限'], row['区间上限'], row['区间单价(元)']]),
    [[90000, 100000, 2], [100000, 110000, 2.4], [110000, '', 2.8]])
  assert.ok(restored.Sheets['询价'].H3.f.includes("'影响因素'!$B$2"))
  assert.doesNotMatch(restored.Sheets['询价'].H3.f, /\[|\]/)
  assert.deepEqual(rows.slice(2).map(row => row['行情因素']), Array(3).fill('1#电解铜'))
  assert.equal(restored.Sheets['影响因素'].A2.v, '1#电解铜')
  assert.equal(restored.Sheets['影响因素'].B2.v, 90)
})

test('询价导出保留已保存的行情因素标识，便于原样重导', () => {
  const saved = inquiryTemplateRows().at(-1)
  saved.source.rule.range.factorKey = 'AVG|1#CU'
  const book = createWorkbook(XLSX, workbookDefinitions.inquiry, [saved])
  const rows = XLSX.utils.sheet_to_json(book.Sheets['询价'])
  assert.deepEqual(rows.map(row => row['行情因素']), Array(3).fill('AVG|1#CU'))
})

test('询价填写说明给出财务全称及能逐格照填的区间示例', () => {
  const create = template => XLSX.utils.sheet_to_json(
    createWorkbook(XLSX, workbookDefinitions.inquiry, [], template).Sheets['填写说明'],
    { header: 1, defval: '' })
  const instructions = create(true)
  const factors = ['1#电解铜', '1#锌', 'A00铝', 'H65黄铜边料', '美国柜装黄铜']
  for (const factor of factors) {
    assert.ok(instructions.some(row => row[1] === factor), `缺少目录全称 ${factor}`)
  }
  assert.deepEqual(instructions.find(row => row[0] === '铜价第2档'),
    ['铜价第2档', 'M 填 100000，N 填 110000', 'O 填 2.4'])
  assert.deepEqual(instructions.find(row => row[0] === '锌价第2档'),
    ['锌价第2档', 'M 填 30，N 留空', 'O 填 1.65'])
  assert.match(instructions.find(row => row[0] === '未命中当月行情')[1], /基价.*区间/)
  assert.equal(create(false).some(row => row[0] === '铜价第2档'), false)
})

test('导出的毛重和净重来自对应原稿行，保留空白与零', () => {
  const [fixed, linked, ranged] = inquiryTemplateRows()
  linked.source.rule.originalFields = { '毛重(克)': '', '净重(克)': '1190.5' }
  ranged.rangeWeights = [
    { gross: '12.50', net: '0' }, { gross: '', net: '8.1' }, { gross: '0', net: '' },
  ]
  const book = createWorkbook(XLSX, workbookDefinitions.inquiry, [fixed, linked, ranged])
  const restored = XLSX.read(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }), { type: 'buffer' })
  const rows = XLSX.utils.sheet_to_json(restored.Sheets['询价'], { defval: '' })
  assert.deepEqual(rows.map(row => [row['毛重（克）'], row['净重（克）']]),
    [['', ''], ['', 1190.5], [12.5, 0], ['', 8.1], [0, '']])
})

test('家用导出保留八种原稿克重、空白和零，并提供导入所需标题', () => {
  const data = [{ materialCode: '001', copperWeight: '57.4', zincWeight: '0.8', stainlessWeight: '66.1',
    stainless304Weight: '0', stainless316LWeight: '0', carbonSteelWeight: '0', silverWeight: '0',
    sourceRow: 3, householdRate: '0.085' }]
  const book = createWorkbook(XLSX, workbookDefinitions.household, data)
  const sheet = XLSX.read(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }), { type: 'buffer' }).Sheets['明细表2']
  assert.equal(sheet.B1.v, '明细表2')
  const [row] = XLSX.utils.sheet_to_json(sheet, { range: 1, defval: '' })
  assert.deepEqual(['铜重','锌重','不锈钢重','铝重','304不锈钢重','316L不锈钢重','碳钢重','白银重'].map(h => row[(h === '碳钢重' || h === '白银重' ? h.slice(0,-1) : h)+'（克）']),
    [57.4, 0.8, 66.1, '', 0, 0, 0, 0])
  assert.equal(row['两项费用比例%'], 0.085)
})

test('家用原稿按批次导出所选行，同名工作表分开，保存原位置、零值和公式缓存', async () => {
  const archive = XLSX.utils.book_new()
  const sheet = XLSX.utils.aoa_to_sheet([
    ['', '明细表2'], workbookDefinitions.household.templateColumns.map(column => column.label), ['排除的料号'], ['001', '线圈', 'M1', 0],
  ])
  sheet.E4 = { t: 'n', v: 2.75, f: 'D4+2.75' }
  sheet['!ref'] = 'A1:N4'
  XLSX.utils.book_append_sheet(archive, sheet, '家用原稿')
  const bytes = XLSX.write(archive, { type: 'buffer', bookType: 'xlsx' })
  const data = [1, 2].map(id => ({ price: { id, importBatchId: id, materialCode: '001' },
    originalRows: [{ sourceRow: 4, weights: {} }] }))
  const book = await createHouseholdExport(XLSX, workbookDefinitions.household, data, async () => bytes)
  const read = XLSX.read(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }), { type: 'buffer' })
  assert.deepEqual(read.SheetNames, ['家用原稿', '家用原稿（2）', '询价导出索引'])
  for (const name of read.SheetNames.slice(0, 2)) {
    const exported = read.Sheets[name]
    assert.equal(exported.A3, undefined)
    assert.equal(exported.A4.v, '001')
    assert.equal(exported.D4.v, 0)
    assert.equal(exported.E4.f, 'D4+2.75')
    assert.equal(exported.E4.v, 2.75)
  }
  assert.equal(read.Workbook.Sheets.at(-1).Hidden, 1)
})

test('首行表头的汇总原稿可导出第二行，筛选后一并导回同名批次', async () => {
  const archive = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(archive, XLSX.utils.aoa_to_sheet([
    workbookDefinitions.household.templateColumns.map(column => column.label), ['001', '线圈', 'M1'], ['002', '阀', 'M2'],
  ]), '采购十二月')
  const bytes = XLSX.write(archive, { type: 'buffer', bookType: 'xlsx' })
  const data = [1, 2].map(id => ({ price: { id, importBatchId: id, materialCode: '001' },
    originalRows: [{ sourceRow: 2, weights: {} }] }))
  const book = await createHouseholdExport(XLSX, workbookDefinitions.household, data, async () => bytes)
  for (const name of ['采购十二月', '采购十二月（2）']) {
    assert.equal(book.Sheets[name].A2.v, '001')
    assert.equal(book.Sheets[name].A3, undefined)
  }
  const combined = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' })
  const reexport = await createHouseholdExport(XLSX, workbookDefinitions.household,
    [{ ...data[1], worksheetName: '采购十二月（2）' }], async () => combined)
  assert.equal(reexport.Sheets['采购十二月（2）'].A2.v, '001')
})
