import { inquiryMaterialNote, markInquiryMaterial } from './inquiryMaterial.js'
import { createWorkbook } from './workbookTransfer.js'
import { workbookDefinitions } from './workbookCatalog.js'

export function buildQuoteGapWorkbook(XLSX, gaps, inquiryUrl) {
  const book = XLSX.utils.book_new()
  const prices = new Map()
  for (const gap of gaps) {
    const info = gap.financeMaterial
    if (info?.category !== '缺价格') continue
    const code = gap.gapMaterialCode || gap.materialCode || info.model
    if (code) prices.set(JSON.stringify([info.organization, code]), { code, info, name: gap.materialName || '' })
  }
  if (!prices.size) throw new Error('当前没有缺价格的物料')
  function append(name, rows, widths) {
    const sheet = XLSX.utils.aoa_to_sheet(rows)
    sheet['!cols'] = widths.map(wch => ({ wch }))
    XLSX.utils.book_append_sheet(book, sheet, name)
  }
  const template = workbookDefinitions.inquiry
  const headers = [...template.columns.map(column => column.label), '材料牌号及规格']
  const rows = [...prices.values()].map(({ code, name, info }) => {
    const row = Array(headers.length).fill(null)
    row[0] = code
    row[1] = name
    row[2] = info.model || ''
    row[4] = info.unit || ''
    row[headers.length - 1] = info.material || ''
    return row
  })
  append(template.sheet, [headers, ...rows], headers.map(() => 23))
  markInquiryMaterial(book, template.sheet, 1)
  append('影响因素', [['行情因素', '原稿参考价']], [32, 22])
  append('填写说明', [
    ['固定价', '在询价表 F 列填“固定价”，G 列填实际报价。'],
    ['联动价', 'F 列填“联动价”，H 列填 Excel 公式。在影响因素表填写实际行情名称和参考价，公式引用对应价格单元格。计算并保存后导入。'],
    ['区间价', 'F 列填“区间价”，K 至 O 列填写行情因素、单位、下限、上限、区间单价。每档一行。'],
    ['导入', '填好本次要导入的询价，移除尚未取得报价的行，再到询价页面选文件预览并导入。'],
  ], [16, 105])
  if (inquiryUrl) {
    const help = book.Sheets['填写说明']
    XLSX.utils.sheet_add_aoa(help, [['去询价导入']], { origin: -1 })
    help.A5.l = { Target: inquiryUrl, Tooltip: '打开本次报价月份的询价导入窗口' }
    const sheet = book.Sheets['询价']
    XLSX.utils.sheet_add_aoa(sheet, [['去询价导入']], { origin: 'S1' })
    sheet.S1.l = { Target: inquiryUrl }
  }
  XLSX.utils.sheet_add_aoa(book.Sheets['填写说明'], [['红色 * 料号', inquiryMaterialNote]], { origin: -1 })
  return book
}

export function buildScrapGapWorkbook(XLSX, gaps, importUrl) {
  const definition = workbookDefinitions.cmsScrap
  const columns = definition.templateColumns
  const entries = new Map()
  for (const row of gaps) {
    const info = row.financeMaterial
    const materialCode = row.actionMaterialNo || row.gapMaterialCode
    if (!materialCode) continue
    entries.set(JSON.stringify([info.organization, materialCode]), {
      materialCode, materialName: row.materialName, materialSpec: info.specification,
      materialModel: info.model, materialUnit: info.unit, material: info.material,
    })
  }
  const book = createWorkbook(XLSX, { ...definition, columns: [...columns, { field: 'material', label: '材质' }],
    exportLeadingRows: definition.leadingRows, exportRequiredFields: definition.templateRequiredFields,
    notes: [['填写', '红色 * 为必填。A 列物料料号已带出，请填写 F 列回收料号，再到 CMS 回收废料映射页面导入。']] },
    [...entries.values()])
  const help = book.Sheets['填写说明']
  XLSX.utils.sheet_add_aoa(help, [['去导入回收废料映射']], { origin: -1 })
  const last = XLSX.utils.decode_range(help['!ref']).e.r + 1
  help['A' + last].l = { Target: importUrl }
  return book
}

export function buildOtherGapWorkbook(XLSX, gaps, label = '其他待处理') {
  const rows = new Map()
  for (const gap of gaps) {
    const info = gap.financeMaterial
    if (label === '未采用联动价') {
      if (info?.category !== label) continue
    } else if (info?.category !== '其他缺项' && !(info?.category === '缺废料映射' && !gap.actionMaterialNo && !gap.gapMaterialCode)) continue
    const row = [gap.gapMaterialCode || gap.materialCode || '', info.model || '', gap.materialName || '',
      info.material || '', info.reason || gap.message || '', gap.displayAction || gap.suggestedAction || '']
    rows.set(JSON.stringify([info.organization, ...row]), row)
  }
  const book = XLSX.utils.book_new()
  const sheet = XLSX.utils.aoa_to_sheet([['料号', '型号', '品名', '材质', '待处理原因', '建议处理'], ...rows.values()])
  sheet['!cols'] = [22, 28, 32, 24, 75, 65].map(wch => ({ wch }))
  XLSX.utils.book_append_sheet(book, sheet, label)
  return book
}
