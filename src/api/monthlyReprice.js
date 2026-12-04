import { downloadAuthenticatedBlob } from '../utils/auxiliaryClassification'
import { request } from './http'

export const fetchMonthlyRepriceBatches = (params) =>
  request('/api/v1/monthly-reprice/batches', { params })

export const fetchMonthlyRepriceResults = (repriceNo, params) =>
  request(`/api/v1/monthly-reprice/batches/${repriceNo}/results`, { params })

export const fetchMonthlyRepricePartItems = (repriceNo, resultId) =>
  request(`/api/v1/monthly-reprice/batches/${repriceNo}/results/${resultId}/part-items`)

export const fetchMonthlyRepriceCostItems = (repriceNo, resultId) =>
  request(`/api/v1/monthly-reprice/batches/${repriceNo}/results/${resultId}/cost-items`)

export const fetchMonthlyRepriceResultSources = (repriceNo, resultId, params) =>
  request(`/api/v1/monthly-reprice/batches/${encodeURIComponent(repriceNo)}/results/${resultId}/sources`, { params })

export const fetchMonthlyComparisonHistoricalSources = (versionId, params) =>
  request(`/api/v1/monthly-reprice/1130/comparison/versions/${versionId}/sources`, { params })

export const fetchMonthlyRepriceAuditLogs = (params) =>
  request('/api/v1/monthly-reprice/audit-logs', { params })

export const fetchRepriceCurrent = (options) => request('/api/v1/monthly-reprice/1130/current', options)
export const startReprice = () => request('/api/v1/monthly-reprice/1130/start', { method: 'POST' })
export const fetchUncalculatedReprice = (params) => request('/api/v1/monthly-reprice/1130/uncalculated', { params })
export const retryReprice = (no, selection) => request(`/api/v1/monthly-reprice/1130/${encodeURIComponent(no)}/retry`, { method: 'POST', body: selection })
export const checkAndConfirmReprice = (no, resultRevision) => request(`/api/v1/monthly-reprice/1130/${encodeURIComponent(no)}/confirm`, { method: 'POST', body: { resultRevision }, suppressErrorToast: true })

export const fetchMonthlyCostComparison = (params) => request('/api/v1/monthly-reprice/1130/comparison', { params: { ...params, metrics: params.metrics == null ? undefined : params.metrics.length ? params.metrics.join(',') : 'NONE' }, suppressErrorToast: true })

export const fetchMonthlyFinanceReport = (params) =>
  request('/api/v1/monthly-reprice/1130/comparison/finance', { params, suppressErrorToast: true })

export const downloadMonthlyFinanceReport = (params, options) => {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value == null || value === '') continue
    query.set(key, key === 'metrics' ? (value.length ? value.join(',') : 'NONE') : String(value))
  }
  const names = { FINISHED: '成品', MAKE: '自制件', PURCHASE: '采购件', OUTSOURCE: '委外加工件' }
  const name = params.all ? '制造成本明细对比' : names[params.category] + '成本对比'
  return downloadAuthenticatedBlob(
    `/api/v1/monthly-reprice/1130/comparison/finance/export?${query}`,
    `${name}_${params.baselineMonth}_${params.comparisonMonth}.xlsx`, options,
  )
}

export const downloadMonthlyCostComparison = (params, options) => {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== '') query.set(key, key === 'metrics' ? (value.length ? value.join(',') : 'NONE') : String(value))
  return downloadAuthenticatedBlob(`/api/v1/monthly-reprice/1130/comparison/export?${query}`, `制造成本明细对比_${params.baselineMonth}_${params.comparisonMonth}.xlsx`, options)
}
