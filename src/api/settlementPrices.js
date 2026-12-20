import { request } from './http'
import { downloadAuthenticatedBlob } from '../utils/auxiliaryClassification'
const prices = '/api/v1/settlement-prices'
export const fetchSettlementPrices = (params) => request(`${prices}/pricing`, { params })
export const fetchSettlementEffectiveHistory = (id, priceMonth) => request(`${prices}/${id}/effective-history`, { params: { priceMonth } })
export const fetchSettlementImports = params => request(`${prices}/imports`, { params, suppressErrorToast: true })
export const voidSettlementImport = id => request(`${prices}/imports/${id}/void`, { method: 'POST', suppressErrorToast: true })
export const fetchSettlementHistory = (id) => request(`${prices}/${id}/history`)
export const downloadSettlementTemplate = options => downloadAuthenticatedBlob(
  `${prices}/template`, '家用结算价简版模板.xlsx', options)
const referenceName = row => `结算价参考稿-${row.month || row.priceMonth}-${row.id}.xlsx`
export const downloadSettlementReference = (row, options) => downloadAuthenticatedBlob(
  `${prices}/${row.id}/reference`, referenceName(row), options)
export const downloadSettlementRecord = (row, options) => downloadAuthenticatedBlob(
  `${prices}/${row.id}/download`,
  headers => headers.get('X-Settlement-Workbook') === 'reference'
    ? referenceName(row) : row.sourceFileName || row.file_name,
  options)
const upload = (file, month, fingerprint) => {
  const body = new FormData()
  body.append('file', file); body.append('priceMonth', month)
  if (fingerprint) body.append('previewFingerprint', fingerprint)
  return body
}
export const previewSettlement = (file, month) => request(`${prices}/import/preview`, { method: 'POST', body: upload(file, month), suppressErrorToast: true })
export const importSettlement = (file, month, fingerprint) => request(`${prices}/import`, { method: 'POST', body: upload(file, month, fingerprint), suppressErrorToast: true })
