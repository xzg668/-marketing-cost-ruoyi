import { comparisonMetrics } from './monthlyCostComparison.js'

export const financeCategories = [
  { key: 'FINISHED', label: '成品' }, { key: 'MAKE', label: '自制件' },
  { key: 'PURCHASE', label: '采购件' }, { key: 'OUTSOURCE', label: '委外加工件' },
]
const field = (key, label, width = 126) => ({ key, label, width })
const basis = field('BASIS', '核算基价（元/公斤）', 150)
const costs = comparisonMetrics.map(([key, label]) => field(key, label))
const total = field('TOTAL', '总价')
const makeCosts = [basis, field('MATERIAL', '材料费'), field('DIRECT_LABOR', '直接人工工资'), total]

export function fixedFields(category) {
  const prefix = category === 'FINISHED' ? '父件' : '物料'
  const fields = [field('code', prefix + '编码', 155), field('name', prefix + '名称', 170),
    field('model', prefix + '型号', 150), field('specification', prefix + '规格', 150)]
  if (category === 'MAKE') fields.push(field('childrenCodes', '子件料号', 148), field('childrenModels', '子件型号', 150))
  fields.push(field('unit', '计量单位', 88), field('firstQuotedAt', '生效时间', 172))
  if (category === 'FINISHED') fields.push(field('firstOa', '首次报价 OA 单号', 212))
  return [...fields, field('change', '变化', 132)]
}
export function monthFields(category) {
  if (category === 'FINISHED') return [basis, ...costs, field('productProperty', '产品属性'),
    field('unapproved', '未审批项'), field('lossRate', '净损失率'), field('wageSource', '直接人工工资来源', 178)]
  return category === 'MAKE' ? makeCosts : [total]
}
export function differenceFields(category, metrics) {
  const selected = category === 'FINISHED' ? costs.filter(f => metrics.includes(f.key)) : monthFields(category)
  return selected.flatMap(f => (category === 'FINISHED' ? ['amount', 'rate'] : ['amount']).map(kind => ({
    key: f.key, kind, label: category === 'FINISHED' ? f.label + (kind === 'rate' ? '差异率' : '差异金额')
      : (f.key === 'BASIS' ? '核算基价' : f.label) + '差额', width: category === 'FINISHED' ? 152 : 130,
  })))
}
export function monthLabel(month) {
  if (!month) return ''
  const [year, number] = month.split('-')
  return year + '年' + Number(number) + '月'
}
function fixedDecimal(value, digits, shift = 0) {
  if (value == null || value === '') return ''
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(value))
  if (!match) return String(value)
  const fraction = match[3] || ''
  let integer = BigInt(match[2] + fraction)
  const exponent = digits + shift + Number(match[4] || 0) - fraction.length
  if (exponent >= 0) integer *= 10n ** BigInt(exponent)
  else {
    const divisor = 10n ** BigInt(-exponent)
    integer = (integer + divisor / 2n) / divisor
  }
  const raw = String(integer).padStart(digits + 1, '0')
  return (integer !== 0n ? match[1] : '') + (digits ? raw.slice(0, -digits) + '.' + raw.slice(-digits) : raw)
}
export function cell(values, key) {
  if (!values) return ''
  if (key === 'BASIS') return fixedDecimal(values.basis?.pricePerKg, 6)
  if (key === 'lossRate') return values.lossRate == null ? '' : fixedDecimal(values.lossRate, 2, 2) + '%'
  if (['unapproved', 'wageSource', 'productProperty'].includes(key)) return values[key] || ''
  return fixedDecimal(values.amounts?.[key], 6)
}
export function differenceCell(row, key, kind) {
  const d = row.differences?.[key]
  if (!d) return ''
  if (d[kind] == null) return '—'
  return kind === 'rate' ? fixedDecimal(d.rate, 2, 2) + '%' : fixedDecimal(d.amount, 6)
}
export function financeRowNote(issues = []) {
  return (issues || []).filter(issue => !/^子件 .+ 缺少型号$/u.test(issue)).join('。')
}
export function fixedCell(row, key) {
  if (key === 'childrenCodes' || key === 'childrenModels')
    return (row.children || []).map(c => (key === 'childrenCodes' ? c.code : c.model) || '').join('\n')
  if (key === 'firstQuotedAt') {
    const value = row.firstQuotedAt
    if (Array.isArray(value)) {
      const [y, m, d, h = 0, min = 0, s = 0] = value
      const pad = n => String(n).padStart(2,'0')
      return `${y}-${pad(m)}-${pad(d)} ${pad(h)}:${pad(min)}:${pad(s)}`
    }
    return typeof value === 'string' ? value.replace('T',' ').slice(0,19) : ''
  }
  return row.material?.[key] ?? row[key] ?? ''
}
