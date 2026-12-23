import { request } from './http'
import { downloadAuthenticatedBlob } from '../utils/auxiliaryClassification'

const root = '/api/v1/plate-vacuum'
const quiet = { suppressErrorToast: true }

export const listVacuumConfigs = () => request(root + '/configs', quiet)

export function saveVacuumConfig({ year, kwh, unitPrice, revision }) {
  const editing = revision != null
  return request(root + '/configs' + (editing ? '/' + year : ''), {
    ...quiet, method: editing ? 'PUT' : 'POST', body: { year, kwh, unitPrice, revision },
  })
}

export const listVacuumEntries = params => request(root + '/entries', { ...quiet, params })
export const downloadVacuumTemplate = () => downloadAuthenticatedBlob(root + '/template', '板换真空炉用电费用一览表导入模板.xlsx')

export function exportVacuumEntries(year, keyword) {
  const query = new URLSearchParams({ year, keyword })
  return downloadAuthenticatedBlob(root + '/export?' + query, year + '年板换真空炉用电费用一览表.xlsx')
}

export function uploadVacuumEntries(file, year, fingerprint) {
  const body = new FormData()
  body.append('file', file)
  body.append('year', year)
  if (fingerprint) body.append('fingerprint', fingerprint)
  const path = fingerprint ? '/import-confirm' : '/import-preview'
  return request(root + path, { ...quiet, method: 'POST', body, timeout: 180000 })
}
