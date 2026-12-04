import { requestToken } from '../utils/oaSession'
import { request } from './http'
import { downloadAuthenticatedBlob } from '../utils/auxiliaryClassification'
import { inquiryPreviewForm, inquiryPublishIdentity } from '../pages/householdInquiryUtils'

const base = '/api/v1/household-inquiries'
const quiet = { suppressErrorToast: true }
export const fetchHouseholdInquiries = params => request(base, { ...quiet, params })
export const fetchHouseholdExportPage = params => request(`${base}/export`, { ...quiet, params })
export const fetchHouseholdInquiry = id => request(`${base}/${id}`, quiet)
export const fetchHouseholdHistory = ({ sourceId, ...params }) => request(sourceId ? `${base}/${sourceId}/history` : `${base}/history`, { ...quiet, params })
export const fetchHouseholdFinancial = id => request(`${base}/${id}/financial-reference`, quiet)
export const trialHouseholdInquiry = (id, body) => request(`${base}/${id}/trial`, { ...quiet, method: 'POST', body })
export const fetchHouseholdImports = params => request(`${base}/imports`, { ...quiet, params })
export const voidHouseholdImport = id => request(`${base}/imports/${id}/void`, { ...quiet, method: 'POST' })
export const fetchHouseholdImport = id => request(`${base}/imports/${id}`, quiet)
export async function readHouseholdOriginal(id) {
  const response = await fetch((import.meta.env.VITE_API_BASE_URL || '') + base + '/' + id + '/original', {
    headers: { Authorization: 'Bearer ' + requestToken(window.location.pathname) },
  })
  if (!response.ok || response.headers.get('content-type')?.includes('json'))
    throw new Error('无法读取对应批次的询价原稿，请确认原件下载权限和归档状态')
  return response.arrayBuffer()
}
export const downloadHouseholdOriginal = (id, filename = '家用询价原件.xls', options) => downloadAuthenticatedBlob(`${base}/${id}/original`, filename, options)
export const downloadHouseholdImportOriginal = (id, filename = '家用询价原件.xls', options) => downloadAuthenticatedBlob(`${base}/imports/${id}/original`, filename, options)
export const householdImportApi = {
  preview: (file, metadata) => request(`${base}/import-preview`, { ...quiet, method: 'POST', body: inquiryPreviewForm(file, metadata) }),
  publish: identity => request(`${base}/import-publish`, { ...quiet, method: 'POST', body: inquiryPublishIdentity(identity) }),
  readPreview: id => request(`${base}/import-previews/${encodeURIComponent(id)}`, quiet),
  cancel: id => request(`${base}/import-previews/${encodeURIComponent(id)}/cancel`, { ...quiet, method: 'POST' }),
}
