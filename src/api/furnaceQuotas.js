import { request } from './http'
import { downloadAuthenticatedBlob } from '../utils/auxiliaryClassification'

const root = '/api/v1/furnace-shift-quotas'
const quiet = { suppressErrorToast: true }
export const listQuotas = () => request(root, quiet)
export const quotaChanges = year => request(root + '/' + year + '/history', quiet)
export const downloadQuotaTemplate = () => downloadAuthenticatedBlob(root + '/template', '炉焊单班能耗定额导入模板.xlsx')
export const calculateQuota = input => request(root + '/calculate', { ...quiet, method: 'POST', body: input })

export function saveQuota(input, revision) {
  return revision
    ? request(root + '/' + input.year, { ...quiet, method: 'PUT', body: { revision, input } })
    : request(root, { ...quiet, method: 'POST', body: input })
}

export function uploadQuotas(file, fingerprint) {
  const body = new FormData()
  body.append('file', file)
  if (fingerprint) body.append('fingerprint', fingerprint)
  return request(root + (fingerprint ? '/import-confirm' : '/import-preview'),
    { ...quiet, method: 'POST', body, timeout: 180000 })
}
