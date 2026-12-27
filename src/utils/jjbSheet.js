// Values are already rounded by the saved-version reader. Never calculate a formal amount here.
export const jjbColumns = Object.freeze([
  ['code', '子件编码'], ['name', '部品名'], ['drawingNo', '部品图号／规格'], ['unitPrice', '部品单价'],
  ['quantity', '部品用量'], ['unit', '计量单位'], ['amount', '部品价格'], ['grossWeight', '毛重'], ['netWeight', '净重'],
  ['rawUnitPrice', '原材料\n单价'], ['scrapUnitPrice', '废料\n单价'], ['material', '材质'],
  ['shape', '形态属性'], ['priceSource', '价格来源'], ['processingFee', '加工费'], ['basis', '备注-CMS\n来源信息'],
])
// Reference widths with a measurement-unit column beside the saved quantity, A:P.
export const jjbColumnWidths = Object.freeze([15.9166666667, 19, 32, 14.5, 17.5, 10, 15.75, 17.8333333333, 13.5833333333, 13.25, 18.4166666667, 19.0833333333, 14.8333333333, 21.25, 13.4166666667, 13.5833333333])

export function sheetHeaderRows(sheet) {
  const h = sheet.header || {}, q = h.quotation || {}, id = sheet.identity || {}
  const values = [
    ['OA单号', id.oaNo, null, '报价员', q.quoterName, '申请部门', q.applicantDept, '申请处室', q.applicantOffice, '不锈钢-316L\n（元/吨）', savedMoney(q.sus316lPrice), '电解铜\n（元/吨）', savedMoney(q.copperPrice), '电解铝\n（元/吨）', savedMoney(q.aluminumPrice)],
    ['客户名称', h.customerName, null, '客户编号', h.customerCode, '是否通过海外\n仓库发终端客户', q.overseasSalesMode, '销售价格\n是否联动', q.priceLinkMode, '不锈钢-304\n（元/吨）', savedMoney(q.sus304Price), '电解锌\n（元/吨）', savedMoney(q.zincPrice), '/', ''],
    ['父件名称', h.productName, null, '父件型号', h.productModel, '业务类型', q.businessType, '事业部', q.division, '美国柜装黄铜\n（元/公斤）', savedMoney(q.brassPrice), 'H65黄铜边料\n（元/公斤）', savedMoney(q.brassScrapPrice), '/', ''],
    ['父件编码', id.productCode, null, '父件规格', q.spec, '裸品码', h.bareCode, '客户Cu\n（元/公斤）', savedMoney(q.customerCuPrice), '白银', savedMoney(q.silverPrice), '黄金', savedMoney(q.goldPrice), '/', ''],
  ]
  return values.map((row, index) => ({ height: [48, 64, 57, 60][index], cells: row.flatMap((value, column) => column === 2 ? [] : [{ column: column >= 5 ? column + 1 : column, colspan: [1, 4].includes(column) ? 2 : 1, value: value ?? '', label: [0, 3, 5, 7, 9, 11, 13].includes(column) }]) }))
}

export const productFeeNames = Object.freeze({
  OTHER_EXP_TECH_MOULD: '模具费', OTHER_EXP_TECH_CERTIFICATION: '认证费',
  OTHER_EXP_TECH_DEPRECIATION: '折旧费', OTHER_EXP_TECH_TOOLING: '工装夹具费',
})

export function netWeightChangeNote(line) {
  if (line?.originalNetWeightG == null || line.netWeightG == null) return ''
  const grams = value => String(value).replace(/(\.\d*?[1-9])0+$|\.0+$/, '$1')
  return `原净重 ${grams(line.originalNetWeightG)} g，技术改为 ${grams(line.netWeightG)} g`
}

function isOemSalesRate(row) {
  return row.code === 'SALES_EXP' && row.remark?.includes('（OEM）')
}

export function sheetRowCells(row, group, index) {
  const part = ['PART', 'HOUSEHOLD', 'EXPLANATION'].includes(row.kind) ||
    (['OTHER_EXP_PACKAGE', 'BOM_BUCKET_PACKAGE'].includes(row.code) && row.displayCode != null)
  const grouped = ['THREE_EXPENSES', 'PRODUCT_FEES'].includes(group.code)
  const cells = jjbColumns.map(([key], column) => ({ column, key, value: '', colspan: 1, rowspan: 1 }))
  if (part) {
    for (const c of cells) c.value = row[c.key] ?? ''
    cells[0].value = row.displayCode ?? cells[0].value
    cells[1].value = row.displayName ?? cells[1].value
  } else {
    cells[grouped || row.kind === 'SUBTOTAL' ? 2 : 1].value = row.name || ''
    cells[grouped || row.kind === 'SUBTOTAL' ? 2 : 1].key = 'name'
    for (let c = 3; c <= 10; c++) cells[c].value = row[jjbColumns[c][0]] ?? ''
  }
  if (group.code === 'PRODUCT_FEES' && row.kind === 'FEE' && Object.hasOwn(productFeeNames, row.code)) {
    cells[7].productFeeCode = row.code
  }
  if (group.code === 'ORDINARY' && row.kind === 'COST' && row.code === 'DIRECT_LABOR'
      && cells[7].value === '' && row.remark !== 'OEM 压缩机按整机取价，本项不计') {
    cells[7].directWage = true
  }
  if (grouped) {
    if (index === 0) Object.assign(cells[0], { value: group.label, rowspan: group.rows.length, label: true })
    else cells[0].omit = true
  }
  if (row.code === 'MANUFACTURE_COST') {
    Object.assign(cells[0], { value: row.name, colspan: 3, label: true, key: 'name' })
    cells[1].omit = cells[2].omit = true
  }
  if (row.kind === 'PROPERTY') {
    cells[0].value = '产品属性'; cells[0].label = true
    cells[1].value = ''; cells[2].value = row.name === '产品属性' ? row.remark || '' : row.name || ''
    cells[6].value = row.coefficient ?? ''; cells[6].key = 'coefficient'
  }
  const grossSource = row.manufacturing?.length === 1 ? row.manufacturing[0].grossWeightSource : null
  if (row.grossWeight != null && grossSource) cells[7].value = `${row.grossWeight}（${grossSource}）`
  const note = row.manufacturing?.length === 1 && netWeightChangeNote(row.manufacturing[0])
  if (note) {
    cells[8].changedWeight = true
    cells[8].value = [row.netWeight, note].filter(Boolean).join('\n')
  }
  if (row.settlementCopperWeightG != null) cells[8].value =
    [cells[8].value, `${row.settlementCopperWeightG} g`, '（家用结算Cu重）'].filter(value => value != null && value !== '').join('\n')
  if (row.kind === 'HOUSEHOLD') cells[13].value = row.priceSource || '询价（家用部件）'
  const showExpenseRate = group.code === 'THREE_EXPENSES' && row.rate != null &&
    (isOemSalesRate(row) || !group.rows.some(isOemSalesRate))
  if (['LOSS', 'MANUFACTURE'].includes(row.code) || showExpenseRate) {
    cells[3].value = rowBasis(row); cells[3].key = 'rate'
  }
  if (row.processingFee) {
    const { amount, unit, taxBasis } = row.processingFee
    cells[14].value = `${amount} ${unit}${taxBasis ? `（${taxBasis}）` : ''}`
  }
  cells[14].title = [cells[14].value, row.remark].filter(Boolean).join('\n')
  cells[15].value = row.cmsSourceNote || ''
  return cells.filter(c => !c.omit)
}
export const sectionLabels = Object.freeze({
  ORDINARY_PARTS: '普通部品', MATERIAL_DETAIL: '辅料、焊料、包装及其他费用', ORDINARY: '普通成本',
  THREE_EXPENSES: '三项费用', SEPARATE_PARTS: '单独计费零件', HOUSEHOLD: '家用询价部件', PRODUCT_FEES: '新品费用',
  PROPERTY: '产品属性', HISTORICAL_DETAIL: '历史费用原始明细',
})
export function sheetGroups(sheet) {
  const groups = []
  for (const row of sheet?.rows || []) {
    let group = groups.at(-1)
    if (group?.code !== row.section) {
      group = { code: row.section, label: sectionLabels[row.section] || row.section, rows: [] }
      groups.push(group)
    }
    group.rows.push(row)
  }
  return groups
}
export function savedMoney(value) {
  if (value == null || value === '') return ''
  if (typeof value !== 'string' || !/^-?\d+\.\d{6}$/.test(value)) throw new Error('保存金额必须为六位十进制文本')
  return value
}
// Move the decimal point for a rate label. This does not compute any monetary value.
export function ratePercent(value) {
  if (value == null || value === '') return ''
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(value))
  if (!match) return ''
  const decimals = (match[3] || '').padEnd(2, '0')
  const whole = `${match[2]}${decimals.slice(0, 2)}`.replace(/^0+(?=\d)/, '')
  const fraction = decimals.slice(2).replace(/0+$/, '')
  return `${match[1]}${whole}${fraction ? `.${fraction}` : ''}%`
}
export function rowBasis(row) {
  if (row.separateCalculation?.manufactureRate != null) {
    const c = row.separateCalculation
    return `基础金额 ${c.baseAmount}；净损失率 ${ratePercent(c.lossRate)}；零件制造费用率 ${ratePercent(c.manufactureRate)}；三项费用率 ${ratePercent(c.threeExpenseRate)}`
  }
  if (row.kind === 'HOUSEHOLD') return `H=${ratePercent(row.householdRate)}；S=${ratePercent(row.salesRate)}`
  if (row.kind === 'PROPERTY') return row.coefficient == null ? '' : `系数 ${row.coefficient}（已在保存金额中应用）`
  if (row.kind === 'FEE') return ({ MISSING: '未填写', EXPLICIT_NONE: '明确无费用', EXPLICIT_AMOUNT: '有效填写金额', LEGACY: '历史保存值' })[row.feeState] || ''
  if (row.code === 'ADJUSTED_MANUFACTURE_COST') return row.rate == null ? '' : `系数 ${row.rate}`
  if (row.rate != null) {
    const oemNote = isOemSalesRate(row) ? '（OEM）' : ''
    return ratePercent(row.rate) + oemNote
  }
  return row.sources?.map(s => [s.table, s.id].filter(v => v != null).join(' #')).filter(Boolean).join('；') || ''
}
export function sheetTotals(sheet) {
  return [
    { key: 'TOTAL_1', name: '不含税总成本1', amount: sheet?.totals?.totalCost ?? null },
    { key: 'CU_DIFFERENCE', name: '材料成本差异', amount: sheet?.totals?.cuMaterialAdjustment ?? null },
    { key: 'TOTAL_2', name: '不含税总成本2', amount: sheet?.totals?.finalQuoteAmount ?? null },
  ]
}

// Provenance comes from this calculation's saved remark, never from today's source tables.
export function manufacturingGrossWeightSource(row) {
  if (row?.itemProcessType !== '毛坯加工') return ''
  const remark = row.remark || ''
  if (remark.includes('毛重来源=SRM联动价表；')) return 'SRM联动价表'
  if (remark.includes('毛重来源=SRM区间价表；')) return 'SRM区间价表'
  if (remark.includes('毛重取U9 BOM用量')) return 'U9 BOM用量'
  if (remark.includes('毛重按本件净重加U9副产品废料重反算')) return remark.includes('净重取父子材料净重配置') ? '父子净重配置＋U9副产品重量反算' : 'U9理论净重＋副产品重量反算'
  if (remark.includes('毛重按本件净重加0g废料重反算')) return 'U9理论净重＋确认无废料'
  return ''
}
export function grossWeightWithSource(value, source) {
  return value == null || value === '' ? '' : `${value}${source ? `（${source}）` : ''}`
}
