import { request } from './http'
import { downloadAuthenticatedBlob } from '../utils/auxiliaryClassification'

const base = '/api/v1/plate-make-weights'

export const fetchWeights = params => request(base, { params, suppressErrorToast: true })
export const fetchWeightHistory = id => request(`${base}/${id}/history`, { suppressErrorToast: true })
export const downloadWeightTemplate = () => downloadAuthenticatedBlob(`${base}/template`, '板换自制件重量数据导入模板.xlsx')
export const calculateWeight = input => request(`${base}/calculate`, {
  method: 'POST', body: input, suppressErrorToast: true,
})
export const editWeight = (id, revision, input) => request(`${base}/${id}`, {
  method: 'PUT', body: { revision, input }, suppressErrorToast: true,
})

function upload(path, file, fingerprint) {
  const body = new FormData()
  body.append('file', file)
  if (fingerprint) body.append('fingerprint', fingerprint)
  return request(`${base}/${path}`, { method: 'POST', body, timeout: 180000, suppressErrorToast: true })
}
export const previewWeights = file => upload('import-preview', file)
export const importWeights = (file, fingerprint) => upload('import-confirm', file, fingerprint)
