import assert from 'node:assert/strict'
import test from 'node:test'
import * as XLSX from 'xlsx'
import { materialWorkbookBytes, readMaterialWorkbook } from '../src/utils/technicalMaterialWorkbook.js'
import { packageRow, packagePayload, restorePackageItems, packageImportedPrice } from '../src/utils/technicalDataPackage.js'
import { packageCostSummary } from '../src/utils/technicalPackageCost.js'
import { packageCostWorkbookBytes } from '../src/utils/technicalPackageCostWorkbook.js'

const scope = { oaNo: 'OA-017', month: '2026-12', product: '00120' }
const catalog = async () => assert.fail('填写完整的行无需查询档案')
const read = (file, lookup = catalog) => readMaterialWorkbook('PACKAGE', file, lookup)
function edit(bytes, change) {
  const book = XLSX.read(bytes, { type: 'array' })
  change(book.Sheets[book.SheetNames[0]], book)
  return new File([XLSX.write(book, { type: 'buffer', bookType: 'xlsx' })], '包装.xlsx')
}
function example() {
  return { parentBaseQuantity: '10', items: [
    packageRow({ componentMaterialNo: '00012', componentName: '纸箱', componentSpec: 'S', unit: '只', quantity: 2, evidence: { kind: 'UPLOAD_CODE' } }),
    packageRow({ componentModel: 'BZ-001', componentName: '垫板', unit: '块', quantity: 3 }),
  ] }
}
async function costs(form = example(), lookup = row => row.uploadedCode ? { unitPrice: 10 } : { canEnter: true }) {
  return packageCostWorkbookBytes({ ...scope, base: form.parentBaseQuantity, summary: packageCostSummary(form, lookup) })
}
test('下载费用明细原表可直接回传，系统价不变成补价，空料号按型号保存', async () => {
  const form = example()
  form.items[1].confirmedUnitPrice = '1.25'
  const bytes = await costs(form)
  const imported = await read(new File([bytes], '直接回传.xlsx'))
  assert.equal(imported.parentBaseQuantity, '10')
  const payload = packagePayload('UPLOAD', imported, 8)
  assert.deepEqual(payload.items.map(r => [r.componentMaterialNo, r.componentModel, r.quantity, r.confirmedUnitPrice]),
    [['00012', '', '2', undefined], [undefined, 'BZ-001', '3', '1.25']])
})
test('模板与费用明细共用 B2、前六列和起始行，填模板可以只写底数、料号和用量', async () => {
  const bytes = await materialWorkbookBytes('PACKAGE')
  const sheet = XLSX.read(bytes, {type:'array'}).Sheets['包装明细']
  const detail = XLSX.read(await costs(), {type:'array'}).Sheets['包装费用明细']
  const headers = ws => [...'ABCDEF'].map(letter => ws[letter + '4']?.v.replace(/ [*†]$/, ''))
  assert.deepEqual(headers(sheet), ['子件料号','名称','型号／图号','规格','子件原始用量','单位'])
  assert.deepEqual(headers(sheet), headers(detail))
  assert.match(sheet.A2.v, /母件底数/)
  const ready = edit(bytes, s => {
    XLSX.utils.sheet_add_aoa(s, [[100]], {origin:'B2'})
    XLSX.utils.sheet_add_aoa(s, [['00123','','','',20],['','垫板','PAD','',10,'张']], {origin:'A5'})
  })
  const data = await read(ready, async materialNo => [{materialNo, name:'箱', unit:'只'}])
  assert.equal(data.parentBaseQuantity, '100')
  assert.deepEqual(data.items.map(r=>[r.componentName, r.quantity]), [['箱','20'],['垫板','10']])
})
test('回传采用原始用量、底数和本月单价，忽略 G/I 公式、过期计算值和合计行', async () => {
  const file = edit(await costs(), sheet => {
    sheet.B2.v = 20
    sheet.E6.v = 4
    sheet.H6 = { t: 'n', v: 1.23456789 }
    sheet.G6 = { t: 'n', v: 700 }
    sheet.I6 = { t: 'n', v: 800 }
    sheet.I7 = { t: 'n', v: 900 }
  })
  const imported = await read(file)
  const summary = packageCostSummary(imported, row => row.componentMaterialNo ? { unitPrice: 11 } : { canEnter: true })
  assert.equal(summary.rows[1].price, '1.23456789')
  assert.deepEqual(summary.rows.map(r => r.perProduct), [0.1, 0.2])
  assert.equal(summary.rows[0].automatic.unitPrice, 11)
  assert.equal(summary.rows[0].price, '10')
  assert.equal(summary.total, 1.246914)
})
test('旧版九列费用明细可填空价回传，输入列的公式、丢列、错行和多表混用须指出原因', async () => {
  const bytes = await costs()
  const legacy = edit(bytes, sheet => {
    for (const k of Object.keys(sheet)) if (/^J\d+$/.test(k)) delete sheet[k]
    sheet['!ref'] = 'A1:I7'
    sheet.H6 = { t: 'n', v: 5 }
  })
  assert.equal((await read(legacy)).items[1].confirmedUnitPrice, '5')
  for (const [change, pattern] of [
    [s => {s.B2.f = '1+2'}, /第 2 行.*母件底数/],
    [s => {s.E6.f = '1+2'}, /第 6 行.*子件原始用量/],
    [s => {s.H6 = {t:'n',v:3,f:'1+2'}}, /第 6 行.*本月单价/],
    [s => {s.H6 = {t:'s',v:'价格待定'}}, /第 6 行.*本月单价/],
    [s => {delete s.H4}, /第 4 行.*本月单价/],
    [s => {s.E4.v='单位'}, /第 4 行.*重复.*单位/],
    [s => {XLSX.utils.sheet_add_aoa(s,[['0002','箱','','',1,'只']],{origin:'A8'})}, /合计.*明细/],
    [(s,b) => XLSX.utils.book_append_sheet(b, XLSX.utils.aoa_to_sheet([['包装明细']]), '包装明细'), /同时|只保留/],
  ]) await assert.rejects(read(edit(bytes,change)), pattern)
})
test('500 行费用明细不把表头及合计算入上限，501 行不截断', async () => {
  const rows = count => ({parentBaseQuantity:'10',items:Array.from({length:count},(_,i)=>packageRow({
    componentMaterialNo: String(i).padStart(6,'0'), componentName:'纸箱', quantity:1, unit:'只', evidence:{kind:'UPLOAD_CODE'},
  }))})
  assert.equal((await read(new File([await costs(rows(500))], '500.xlsx'))).items.length,500)
  await assert.rejects(read(new File([await costs(rows(501))], '501.xlsx')), /500 行/)
})

test('Excel 另存后公式没有缓存，H 列不能静默清空，G、I 仍按页面重算', async () => {
  const bytes = await costs()
  const noCachedPrice = edit(bytes, s => { s.H6 = { t: 'n', f: '1+2' } })
  await assert.rejects(read(noCachedPrice), /第 6 行.*本月单价.*具体/)
  const valid = edit(bytes, s => {
    s.H6 = { t: 'n', v: 3 }
    delete s.G6.v
    delete s.I6.v
  })
  const data = await read(valid)
  assert.equal(packageCostSummary(data, row => row.componentMaterialNo ? { unitPrice: 10 } : { canEnter: true }).total, 2.9)
})

test('新旧费用明细校验所属单据、产品和月份，错表不能更换当前财务明细', async () => {
  const bytes = await costs()
  const finance = f => readMaterialWorkbook('PACKAGE', f, catalog, { ...scope, financeAdjustment: true })
  for (const [address, label] of [['D2',/报价单/],['G2',/产品/],['I2',/核算月份/]]) {
    await assert.rejects(finance(edit(bytes, s => { s[address].v = 'OTHER' })), label)
  }
  await assert.rejects(finance(new File([await materialWorkbookBytes('PACKAGE')],'空模板.xlsx')), /当前产品.*包装费用明细/)
  await assert.rejects(readMaterialWorkbook('SOLDER',new File([bytes], '费用.xlsx'),catalog),/焊料明细/)
  await assert.rejects(read(edit(bytes, s => { delete s.B2 })), /第 2 行.*母件底数/)
  await assert.rejects(read(edit(bytes, s => { s.A6.v = s.A5.v; s.D6.v = s.D5.v; s.F6.v = s.F5.v })), /第 6 行.*重复/)
})

test('费用明细通过单价来源区分系统价与补价，清空 H 列后不再提交原手填价', async () => {
  const form = example()
  form.items[1].confirmedUnitPrice = '8'
  const bytes = await costs(form)
  const sheet = XLSX.read(bytes, {type:'array', cellStyles:true}).Sheets['包装费用明细']
  assert.equal(sheet.J5.v, '系统价')
  assert.equal(sheet.J6.v, '包装补价')
  assert.notEqual(sheet.H5.s?.fgColor?.rgb, 'E8F5FF')
  assert.equal(sheet.H6.s.fgColor.rgb, 'E8F5FF')
  const cleared = await read(edit(bytes, s => {s.H5.v = 88; delete s.H6}))
  assert.deepEqual(cleared.items.map(r=>r.uploadedUnitPrice), ['88', ''])
  assert.deepEqual(cleared.items.map(r=>r.confirmedUnitPrice), ['', ''])
  assert.equal(packageCostSummary(cleared, row => row.componentMaterialNo ? { unitPrice: 0 } : { canEnter:true }).total, null)
})

test('财务回传保持型号身份、备注和原行顺序，允许按原表行分别改数量和补价', async () => {
  const form = example()
  const pad = form.items[1]
  pad.componentMaterialNo = pad.componentModel
  pad.remark = '保留原备注'
  const bytes = await costs(form)
  const file = edit(bytes, sheet => {
    sheet.A6 = {t:'s',v:pad.componentModel} // 旧版保存后下载会把型号也写入 A 列
    sheet.E6.v = 4
    sheet.H6 = {t:'n',v:2.75}
    for (const c of 'ABCDEFGHIJ') [sheet[c+'5'],sheet[c+'6']] = [sheet[c+'6'],sheet[c+'5']]
  })
  const data = await read(file)
  const ordered = restorePackageItems(data, form.items, true)
  assert.deepEqual(ordered.map(r => r.report.line),[6,5])
  const item = ordered[1].item
  assert.equal(item.uploadedCode,false)
  assert.equal(item.remark, '保留原备注')
  assert.equal(item.quantity, '4')
  assert.equal(item.confirmedUnitPrice, '2.75')
  assert.equal(packagePayload('UPLOAD',{...form, items:[item]},2).items[0].componentMaterialNo,undefined)
  assert.equal(pad.quantity,'3')
  assert.throws(() => restorePackageItems(data, [pad], true), /增删/)
  for (const field of ['componentModel','componentName','componentSpec','componentMaterialNo','unit']) {
    const changed = structuredClone(data)
    changed.items[0][field] = '其他子件'
    assert.throws(() => restorePackageItems(changed,form.items,true), /第 5 行.*子件/)
  }
})
test('二次回传改回退回稿价格时，仍按本次 H 列更新本单固定价', () => {
  const original = { unitPrice: 1.2974, revisedUnitPrice: 2.9212 }
  const cell = { line: 5, origin: '补录价' }
  assert.equal(packageImportedPrice('3.25', cell, original), '3.25')
  assert.equal(packageImportedPrice('2.9212', cell, original), '2.9212')
  assert.equal(packageImportedPrice('1.2974', cell, original), '1.2974')
  for (const origin of ['上传试算价', '上传价', '补录价']) {
    assert.equal(packageImportedPrice('2.9212', { ...cell, origin }, { canEnter: true }), '')
  }
})
test('旧表未标来源时按当前查价筛选，系统零价及高精度一律保留，待选供不可手填', () => {
  const cell = { line: 8 }
  for (const value of [0, 0.49682354912, 36]) {
    assert.equal(packageImportedPrice(String(value),cell,{unitPrice:value}),'')
  }
  assert.equal(packageImportedPrice('10.00',cell,{ draftPrice:'10',canEnter:true }),'')
  assert.equal(packageImportedPrice('11',cell,{ draftPrice:'10',canEnter:true }),'11')
  assert.equal(packageImportedPrice('10',{line:8,origin:'包装补价'},{ draftPrice:10,canEnter:true }),'10')
  assert.throws(() => packageImportedPrice('12',cell,{message:'待选供'}),/第 8 行.*待选供/)
  for (const price of ['0','-1','0.123456789','1000000000000']) {
    assert.throws(() => packageImportedPrice(price,cell,{canEnter:true}),/第 8 行.*单价.*8 位/)
  }
})
