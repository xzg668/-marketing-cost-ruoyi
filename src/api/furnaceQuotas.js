import { request } from './http'
import { downloadAuthenticatedBlob } from '../utils/auxiliaryClassification'
import { furnaceNames } from '../utils/furnaceQuotas'

const root = '/api/v1/furnace-shift-quotas'
const quiet = { suppressErrorToast: true }
const url = (path, params) => root + path + '?' + new URLSearchParams(params)

export const listQuotas = type => request(url('', { type }), quiet)
export const quotaChanges = (type, year) => request(url('/' + year + '/history', { type }), quiet)
export const listFurnaceProcesses = (type, month, keyword, page) =>
  request(url('/processes', { type, month, keyword, page }), quiet)
export const downloadFurnaceProcesses = (type, month, keyword) =>
  downloadAuthenticatedBlob(url('/processes/export', { type, month, keyword }),
    furnaceNames[type] + '-' + month + '-炉焊费用计算表.xlsx')
export const downloadQuotaTemplate = type =>
  downloadAuthenticatedBlob(url('/template', { type }), furnaceNames[type] + '单班能耗定额导入模板.xlsx')

export function saveQuota(input, revision) {
  return revision
    ? request(root + '/' + input.furnaceType + '/' + input.year + '/' + input.effectiveMonth,
      { ...quiet, method: 'PUT', body: { revision, input } })
    : request(root, { ...quiet, method: 'POST', body: input })
}

export function uploadQuotas(type, file, fingerprint) {
  const body = new FormData()
  body.append('file', file)
  if (fingerprint) body.append('fingerprint', fingerprint)
  return request(url(fingerprint ? '/import-confirm' : '/import-preview', { type }),
    { ...quiet, method: 'POST', body, timeout: 180000 })
}
