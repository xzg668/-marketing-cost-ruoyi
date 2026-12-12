import { request } from './http'
import { downloadAuthenticatedBlob } from '../utils/auxiliaryClassification'

const base = '/api/v1/monthly-tier-data'
const quiet = { suppressErrorToast: true }

export const fetchMonthlyTierData = params => request(base, { ...quiet, params })
export const saveMonthlyTierSelection = body =>
  request(`${base}/selection`, { ...quiet, method: 'PUT', body })
export const exportMonthlyTierData = params =>
  downloadAuthenticatedBlob(`${base}/export?${new URLSearchParams(params)}`, `阶梯数据_${params.month || '本月'}.xlsx`)
export function importMonthlyTierData(file) {
  const body = new FormData()
  body.append('file', file)
  return request(`${base}/import`, { ...quiet, method: 'POST', body, timeout: 120000 })
}
