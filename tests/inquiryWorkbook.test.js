import test from 'node:test'
import assert from 'node:assert/strict'
import * as XLSX from 'xlsx'
import { createHouseholdExport } from '../src/utils/householdInquiryWorkbook.js'
import { createWorkbook, writeWorkbook } from '../src/utils/workbookTransfer.js'
import { workbookDefinitions } from '../src/utils/workbookCatalog.js'
import { inquiryMaterialLabel, inquiryMaterialValue } from '../src/utils/inquiryMaterial.js'
import { inquiryTemplateRows } from '../src/utils/inquiryWorkbook.js'

for (const template of [true, false]) test(`${template ? '模板' : '导出'}在料号列填写型号，保留无供方询价、公式及区间`, () => {
  const input = inquiryTemplateRows()
  input[1].source.rule.compiled.expression = '(([factor_0])*0.02+1)/1.13'
  const book = createWorkbook(XLSX, workbookDefinitions.inquiry, input, template)
  const restored = XLSX.read(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }), { type: 'buffer', cellFormula: true })
  const rows = XLSX.utils.sheet_to_json(restored.Sheets['询价'], { defval: '' })
  assert.equal(rows.length, 5)
  for (const row of rows) {
    assert.equal(row['料号'], row['规格型号'])
    assert.ok(row['料号'])
    assert.equal(row['供方名称'], '')
    assert.equal(row['供应商代码'], '')
  }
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

function readMarked(book, address) {
  const bytes = writeWorkbook(XLSX, book)
  const zip = XLSX.CFB ?? XLSX.default.CFB
  const xml = new TextDecoder().decode(zip.find(zip.read(new Uint8Array(bytes), { type: 'array' }),
    '/xl/worksheets/sheet1.xml').content)
  const header = xml.match(new RegExp('<c r="' + address + '"[^>]*>(.*?)</c>'))[1]
  assert.match(header, /<color rgb="FFCC0000"/)
  assert.match(header, /<t[^>]*>\* 料号<\/t>/)
  const sheet = XLSX.read(bytes, { type: 'array', cellFormula: true, cellNF: true }).Sheets[book.SheetNames[0]]
  assert.equal(sheet[address].v, '* 料号')
  return sheet
}

test('两套填写模板实际下载的料号为红色必填，说明指明只有型号的填法', () => {
  for (const [kind, address] of [['inquiry', 'A1'], ['household', 'A2']]) {
    const book = createWorkbook(XLSX, workbookDefinitions[kind], [], true)
    const sheet = readMarked(book, address)
    const notes = XLSX.utils.sheet_to_csv(book.Sheets['填写说明'])
    assert.match(notes, /料号必填.*只有型号/)
    assert.doesNotMatch(notes, /料号和规格型号至少填写一项/)
    assert.equal(sheet[kind === 'inquiry' ? 'A2' : 'A3'].z, '@')
  }
})

test('询价重导优先保留真实料号，历史无料号的每一档填入型号', () => {
  const [fixed, , ranged] = inquiryTemplateRows()
  fixed.source.rule.materialCode = '00127'
  ranged.source.rule.materialCode = ''
  const sheet = readMarked(createWorkbook(XLSX, workbookDefinitions.inquiry, [fixed, ranged]), 'A1')
  assert.equal(sheet.A2.v, '00127')
  for (const line of [3, 4, 5]) assert.equal(sheet['A' + line].v, '示例-区间')
})

test('家用标准导出与原稿导出补齐型号，保留原件、版本索引和公式，标星文件可再导出', async () => {
  const definition = workbookDefinitions.household
  const price = { materialCode: null, specification: 'M-001', id: 4, importBatchId: 52, unitPrice: '3.25' }
  const source = { price, originalRows: [{ sourceRow: 3, weights: { copperWeight: 0 } }] }
  const weights = await createHouseholdExport(XLSX, definition, [source])
  assert.equal(readMarked(weights, 'A2').A3.v, 'M-001')
  assert.equal(weights.Sheets['询价导出索引'].B2.v, '')
  const original = XLSX.utils.book_new()
  const raw = XLSX.utils.aoa_to_sheet([['明细表'], definition.templateColumns.map(c => c.label),
    [null, '线圈', 'M-001', '件', 3.25, 0, 0, 8.5]])
  raw.A3 = { t: 'e', v: 42 }
  raw.E3.f = '3+0.25'
  XLSX.utils.book_append_sheet(original, raw, '原稿')
  let bytes = XLSX.write(original, { type: 'array', bookType: 'xlsx' })
  for (let i = 0; i < 2; i++) {
    const book = await createHouseholdExport(XLSX, definition, [source], async () => bytes)
    const saved = readMarked(book, 'A2')
    assert.equal(saved.A3.v, 'M-001')
    assert.equal(saved.C3.v, 'M-001')
    assert.equal(saved.E3.f, '3+0.25')
    assert.equal(book.Sheets['询价导出索引'].D2.v, '4')
    bytes = writeWorkbook(XLSX, book)
  }
  assert.deepEqual(raw.A3, { t: 'e', v: 42 })
})

test('料号栏和可重导副本使用同一个完整值，按型号匹配的询价不附加说明', () => {
  for (const [materialCode, specification, expected] of [
    ['001234', 'MODEL-001', '001234'],
    ['MODEL-A', '', 'MODEL-A'],
    [null, 'MQ-TEST-010020', 'MQ-TEST-010020'],
    ['', 'P-TEST-001', 'P-TEST-001'],
  ]) {
    const row = { materialCode, specification }
    assert.equal(inquiryMaterialLabel(row), expected)
    assert.equal(inquiryMaterialValue(row), expected)
  }
})
