import { businessYear } from './businessTime.js'

export function nextVacuumYear(configs, year = businessYear()) {
  const configured = new Set(configs.map(row => Number(row.year)))
  while (configured.has(year)) year++
  return String(year)
}

export const vacuumColumns = [
  { key: 'index', label: '序号' },
  { key: 'model', label: '型号' },
  { key: 'quantity', label: '满炉摆放总数量 N' },
  { key: 'kwh', label: '整炉耗电量', unit: '度' },
  { key: 'unitKwh', label: '单台耗电', unit: '度' },
  { key: 'unitPrice', label: '电费', unit: '元/度' },
  { key: 'cost', label: '单只耗电费用', unit: '元' },
  { key: 'amount', label: '上浮5%', unit: '元' },
]

// AH、AJ 是展示值，AK 由服务端根据未舍入的数据计算。
export function vacuumRow(entry, index) {
  const { model, quantity, required, kwh, unitKwh, unitPrice, cost, amount } = entry
  return {
    index, model, quantity: required ? quantity : '无需用电',
    kwh: kwh ?? '—', unitKwh: unitKwh ?? '—', unitPrice: unitPrice ?? '—', cost: cost ?? '—',
    amount: required ? amount ?? '待配置' : '—',
  }
}

export function canImportVacuum(plan) {
  return Boolean(plan?.fingerprint && !plan.errors.length && (plan.added > 0 || plan.updated > 0))
}
