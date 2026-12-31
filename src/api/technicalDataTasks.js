import { requestToken } from '../utils/oaSession'
import { request } from './http'
import { technicalProfilePayload } from '../utils/technicalDataPlateMaterial'

const id = (value) => encodeURIComponent(String(value))

export const fetchTechnicalBomOriginals = itemIds =>
  request('/api/v2/technical-data/bom-originals', { params: { itemIds: itemIds.join(',') }, suppressErrorToast: true })

export const downloadTechnicalBomOriginal = ({ itemId, productId, sha256, fileName }) =>
  downloadTechnicalDataPath(`/api/v2/technical-data/bom-originals/${id(itemId)}/${id(productId)}/${id(sha256)}`, fileName)

// Failed best-effort cleanup leaves the upload subject to server expiry; it must not change save feedback.
export const discardTemporaryTechnicalAttachment = (productId, sha256) =>
  request(`/api/v2/technical-data/products/${id(productId)}/temporary-attachments/${id(sha256)}`, { method: 'DELETE', suppressErrorToast: true })

export const fetchQuoteBomPreviewSource = (itemId, accountingMonth) =>
  request(`/api/v2/technical-data/quote-items/${id(itemId)}/bom-preview/source`, { params: { accountingMonth }, suppressErrorToast: true })

export const searchQuoteBomPreviewReferences = (itemId, accountingMonth, keyword) =>
  request(`/api/v2/technical-data/quote-items/${id(itemId)}/bom-preview/references`, { params: { accountingMonth, keyword }, suppressErrorToast: true })
export const fetchQuoteBomPreviewReference = (itemId, accountingMonth, code) =>
  request(`/api/v2/technical-data/quote-items/${id(itemId)}/bom-preview/reference`, { params: { accountingMonth, code }, suppressErrorToast: true })
export const checkQuoteBomPreviewReference = (itemId, accountingMonth, body) =>
  request(`/api/v2/technical-data/quote-items/${id(itemId)}/bom-preview/check-reference`, { method: 'POST', params: { accountingMonth }, body, suppressErrorToast: true })
export const uploadQuoteBomPreview = (itemId, accountingMonth, file) => {
  const body = new FormData(); body.append('file', file)
  return request(`/api/v2/technical-data/quote-items/${id(itemId)}/bom-preview/upload`, { method: 'POST', params: { accountingMonth }, body, suppressErrorToast: true })
}
export const downloadQuoteBomPreviewTemplate = (itemId, accountingMonth, exampleCode) =>
  downloadTechnicalDataPath(`/api/v2/technical-data/quote-items/${id(itemId)}/bom-preview/template`, 'BOM填写模板.xlsx', { accountingMonth, exampleCode })

export const fetchTechnicalBom = (productId, versionId) =>
  request(`/api/v2/technical-data/products/${id(productId)}/bom`, { params: { versionId }, suppressErrorToast: true })
export const fetchTechnicalBomCandidates = (productId, hierarchy, expectedVersion) =>
  request(`/api/v2/technical-data/products/${id(productId)}/bom/candidates`, { params: { hierarchy, expectedVersion }, suppressErrorToast: true })
export const fetchTechnicalBomRecipe = (productId, hierarchy, expectedVersion) =>
  request('/api/v2/technical-data/products/' + id(productId) + '/bom/recipe', { params: { hierarchy, expectedVersion }, suppressErrorToast: true })
export const fetchRecipeUsageHistory = (productId, params) =>
  request(`/api/v2/technical-data/products/${id(productId)}/${params.hierarchy ? 'bom' : 'manufacturing'}/recipe-history`,
    { params, suppressErrorToast: true })
export const fetchTechnicalBomScrapOptions = (productId, hierarchy, expectedVersion) =>
  request(`/api/v2/technical-data/products/${id(productId)}/bom/material-scrap-options`, { params: { hierarchy, expectedVersion }, suppressErrorToast: true })
export const searchTechnicalBomRecovery = (productId, hierarchy, expectedVersion, keyword) =>
  request(`/api/v2/technical-data/products/${id(productId)}/bom/recovery-options`, { params: { hierarchy, expectedVersion, keyword }, suppressErrorToast: true })
export const saveTechnicalBomRecovery = (productId, body) =>
  request(`/api/v2/technical-data/products/${id(productId)}/bom/recovery`, { method: 'PUT', body, suppressErrorToast: true })
export const searchTechnicalBomReferences = (productId, keyword) =>
  request(`/api/v2/technical-data/products/${id(productId)}/bom/references`, { params: { keyword }, suppressErrorToast: true })
export const fetchTechnicalBomReference = (productId, code) =>
  request(`/api/v2/technical-data/products/${id(productId)}/bom/reference`, { params: { code }, suppressErrorToast: true })
export const searchTechnicalBomReplacements = (productId, keyword) =>
  request(`/api/v2/technical-data/products/${id(productId)}/bom/replacement-options`, { params: { keyword }, suppressErrorToast: true })
export const searchQuoteBomPreviewReplacements = (itemId, accountingMonth, keyword) =>
  request(`/api/v2/technical-data/quote-items/${id(itemId)}/bom-preview/replacement-options`, { params: { accountingMonth, keyword }, suppressErrorToast: true })
export const checkTechnicalBomReference = (productId, body) =>
  request(`/api/v2/technical-data/products/${id(productId)}/bom/check-reference`, { method: 'POST', body, suppressErrorToast: true })
export const previewTechnicalBomUpload = (productId, file) => {
  const body = new FormData(); body.append('file', file)
  return request(`/api/v2/technical-data/products/${id(productId)}/bom/upload-preview`, { method: 'POST', body, suppressErrorToast: true })
}
export const saveTechnicalBom = (productId, body) =>
  request(`/api/v2/technical-data/products/${id(productId)}/bom`, { method: 'PUT', body, suppressErrorToast: true })
export const downloadTechnicalBom = (productId, kind, fileName, { versionId, exampleCode } = {}) =>
  downloadTechnicalDataFile(productId, 'bom', kind, fileName, versionId, { exampleCode })

export const startAdminTechnicalDataEntry = (itemId, accountingMonth) =>
  request(`/api/v2/technical-data/quote-items/${id(itemId)}/admin-entry`, {
    method: 'POST', params: { accountingMonth }, suppressErrorToast: true,
  })

export const saveAdminTechnicalDataForQuote = (taskId, expectedVersion) =>
  request(`/api/v2/technical-data/tasks/${id(taskId)}/admin-direct-save`, {
    method: 'POST', body: { expectedVersion }, suppressErrorToast: true,
  })

export const publishTechnicalDataTasks = ({ requestId, oaFormItemIds, accountingMonth, productAccountingMonths, assigneeUserId, moduleAssignees, assigneeUserIds, productAssignees, redispatchRecipients, checkFingerprints, dueAt }) =>
  request('/api/v2/technical-data/tasks/publish-from-quote', {
    method: 'POST',
    body: { requestId, oaFormItemIds, accountingMonth, productAccountingMonths, assigneeUserId, moduleAssignees, assigneeUserIds, productAssignees, redispatchRecipients, checkFingerprints, dueAt },
    suppressErrorToast: true,
  })

export const fetchQuoteDrawingMaterials = (itemId, params) =>
  request(`/api/v2/technical-data/quote-items/${id(itemId)}/preview/drawing-materials`, { params, suppressErrorToast: true })

export const previewTechnicalData = (itemId, body) =>
  request(`/api/v2/technical-data/quote-items/${id(itemId)}/preview`, { method: 'POST', body, suppressErrorToast: true })

export const checkTechnicalDataSources = (itemId, accountingMonth) =>
  request(`/api/v2/technical-data/quote-items/${id(itemId)}/check`, {
    method: 'POST', params: { accountingMonth }, suppressErrorToast: true,
  })

export const fetchTechnicalDataAssignees = (keyword = '', limit = 50, offset = 0) =>
  request('/api/v2/technical-data/assignees', { params: { keyword, limit, offset } })

export const fetchTechnicalDataProducts = ({
  current = 1,
  size = 20,
  taskStatus,
  accountingMonth,
  keyword,
  oaNo,
  oaFormItemId,
  fromCosting,
} = {}) => request('/api/v2/technical-data/products', {
  params: { current, size, taskStatus, accountingMonth, keyword, oaNo, oaFormItemId,
    ...(fromCosting ? { fromCosting: true } : {}) },
  suppressErrorToast: true,
})

export const fetchTechnicalDataTask = (taskId, { fresh = false } = {}) =>
  request(`/api/v2/technical-data/tasks/${id(taskId)}`, {
    suppressErrorToast: true, dedupKey: fresh ? `fetchTechnicalDataTask:${taskId}:fresh` : undefined,
  })

export const fetchTechnicalDataDrawing = (productId, versionId) =>
  request(`/api/v2/technical-data/products/${id(productId)}/drawing`, {
    params: { versionId }, suppressErrorToast: true,
  })

export const recheckTechnicalDataDrawing = (productId, { expectedVersion, maintained, drawingNo }) =>
  request(`/api/v2/technical-data/products/${id(productId)}/drawing/recheck`, {
    method: 'POST', body: { expectedVersion, maintained, drawingNo }, suppressErrorToast: true,
  })

export const fetchTechnicalMakeParts = productId =>
  request(`/api/v2/technical-data/products/${id(productId)}/manufacturing/make-parts`, { suppressErrorToast: true })

export const saveTechnicalMakePart = (productId, body) =>
  request(`/api/v2/technical-data/products/${id(productId)}/manufacturing/make-parts`, {
    method: 'PUT', body, suppressErrorToast: true,
  })

export const fetchTechnicalDataManufacturing = (productId, versionId) =>
  request(`/api/v2/technical-data/products/${id(productId)}/manufacturing`, {
    params: { versionId }, suppressErrorToast: true,
  })

export const fetchQuoteTechnicalDataManufacturing = (itemId, accountingMonth) =>
  request(`/api/v2/technical-data/quote-items/${id(itemId)}/manufacturing`, {
    params: { accountingMonth }, suppressErrorToast: true,
  })

export const fetchTechnicalDataRawMaterial = (productId, materialNo) =>
  request(`/api/v2/technical-data/products/${id(productId)}/manufacturing/raw-material`, {
    params: { materialNo }, suppressErrorToast: true,
  })

export const searchManufacturingRecovery = (productId, keyword) =>
  request(`/api/v2/technical-data/products/${id(productId)}/manufacturing/recovery-options`, { params: { keyword }, suppressErrorToast: true })
export const fetchManufacturingMaterialOptions = (productId, keyword) =>
  request(`/api/v2/technical-data/products/${id(productId)}/manufacturing/material-options`, {
    params: { keyword, includeManual: true }, suppressErrorToast: true,
  })

export const recordTechnicalScrapGap = (productId, body) =>
  request(`/api/v2/technical-data/products/${id(productId)}/manufacturing/scrap-gap`, {
    method: 'PUT', body, suppressErrorToast: true,
  })

export const fetchDrawingMaterialOptions = (productId, keyword) =>
  request(`/api/v2/technical-data/products/${id(productId)}/manufacturing/drawing-material-options`, {
    params: { keyword }, suppressErrorToast: true,
  })

export const fetchDrawingPartSuggestions = (productId, keyword) =>
  request(`/api/v2/technical-data/products/${id(productId)}/manufacturing/drawing-material-suggestions`, {
    params: { keyword }, suppressErrorToast: true,
  })

export const saveDrawingSupply = (productId, body) =>
  request(`/api/v2/technical-data/products/${id(productId)}/manufacturing/drawing-supply`, {
    method: 'PUT', body, suppressErrorToast: true,
  })

export const saveTechnicalDataManufacturing = (productId, body) =>
  request(`/api/v2/technical-data/products/${id(productId)}/manufacturing`, {
    method: 'PUT', body, suppressErrorToast: true,
  })

export const openTechnicalMaterialGaps = taskId =>
  request(`/api/v2/technical-data/tasks/${id(taskId)}/open-material-gaps`, { method: 'POST', suppressErrorToast: true })

export const fetchTechnicalDataWorkflow = (taskId, { fresh = false } = {}) =>
  request(`/api/v2/technical-data/tasks/${id(taskId)}/workflow`, {
    suppressErrorToast: true, dedupKey: fresh ? `fetchTechnicalDataWorkflow:${taskId}:fresh` : undefined,
  })

export const previewTechnicalDataReturn = taskIds =>
  request('/api/v2/technical-data/returns/preview', { method: 'POST', body: { taskIds }, suppressErrorToast: true })
export const submitTechnicalDataReturn = body =>
  request('/api/v2/technical-data/returns', { method: 'POST', body, suppressErrorToast: true })
export const fetchTechnicalDataReturn = batchId =>
  request(`/api/v2/technical-data/returns/${id(batchId)}`, { suppressErrorToast: true })
export const retryTechnicalDataReturn = (batchId, expectedAttempt, reasons) =>
  request(`/api/v2/technical-data/returns/${id(batchId)}/retry`, {
    method: 'POST', body: { expectedAttempt, reasons }, suppressErrorToast: true,
  })
export const confirmTechnicalDataReturnPeople = (batchId, expectedAttempt, note) =>
  request(`/api/v2/technical-data/returns/${id(batchId)}/confirm-people`, {
    method: 'POST', body: { expectedAttempt, note }, suppressErrorToast: true,
  })

export const validateTechnicalDataTask = taskId =>
  request(`/api/v2/technical-data/tasks/${id(taskId)}/validate`, { method: 'POST', suppressErrorToast: true })

export const fetchTechnicalDataDocument = (formId, submissionId) =>
  request(submissionId
    ? `/api/v2/technical-data/forms/${id(formId)}/submissions/${id(submissionId)}`
    : `/api/v2/technical-data/forms/${id(formId)}/workbench`, { suppressErrorToast: true })

export const submitTechnicalDataDocument = (formId, body) =>
  request(`/api/v2/technical-data/forms/${id(formId)}/submit`, {
    method: 'POST', body, suppressErrorToast: true,
  })

export const saveTechnicalDataProfile = (productId, profile) =>
  request(`/api/v2/technical-data/products/${id(productId)}/profile`, {
    method: 'PATCH',
    body: technicalProfilePayload(profile),
    suppressErrorToast: true,
  })

export const fetchTechnicalDataPackage = (productId, versionId) =>
  request(`/api/v2/technical-data/products/${id(productId)}/package`, {
    params: { versionId },
    suppressErrorToast: true,
  })

export const fetchTechnicalDataPackageReferences = (productId, keyword = '') =>
  request(`/api/v2/technical-data/products/${id(productId)}/package/references`, {
    params: { keyword },
    suppressErrorToast: true,
  })

export const fetchTechnicalDataPackageMaterials = (productId, keyword) =>
  request(`/api/v2/technical-data/products/${id(productId)}/package/materials`, {
    params: { keyword },
    suppressErrorToast: true,
  })

export const previewPackagePrices = (productId, materialCodes) =>
  request(`/api/v2/technical-data/products/${id(productId)}/package/price-preview`, {
    method: 'POST', body: materialCodes, suppressErrorToast: true,
  })

export const saveTechnicalDataPackage = (productId, body) =>
  request(`/api/v2/technical-data/products/${id(productId)}/package`, {
    method: 'PUT',
    body,
    suppressErrorToast: true,
  })

export const fetchTechnicalDataSolder = (productId, versionId = null) =>
  request(`/api/v2/technical-data/products/${id(productId)}/solder`, {
    method: 'GET', suppressErrorToast: true, params: versionId == null ? {} : { versionId },
  })

export const fetchTechnicalDataSolderReferences = (productId, keyword, preferExact = false) =>
  request(`/api/v2/technical-data/products/${id(productId)}/solder/references`, {
    method: 'GET', suppressErrorToast: true, params: { keyword, preferExact },
  })

export const fetchTechnicalDataSolderMaterial = (productId, materialNo) =>
  request(`/api/v2/technical-data/products/${id(productId)}/solder/material`, {
    method: 'GET', suppressErrorToast: true, params: { materialNo },
  })

export const saveTechnicalDataSolder = (productId, data) =>
  request(`/api/v2/technical-data/products/${id(productId)}/solder`, { method: 'PUT', body: data, suppressErrorToast: true })

export const fetchTechnicalDataAuxiliary = (productId, versionId) =>
  request(`/api/v2/technical-data/products/${id(productId)}/auxiliary`, {
    params: { versionId }, suppressErrorToast: true,
  })

export const fetchTechnicalDataAuxiliaryReferences = (productId, keyword, preferExact = false) =>
  request(`/api/v2/technical-data/products/${id(productId)}/auxiliary/references`, {
    params: { keyword, preferExact }, suppressErrorToast: true,
  })

export const previewTechnicalDataAuxiliaryUpload = (productId, file, trial = false) => {
  const body = new FormData()
  body.append('file', file)
  return request(`/api/v2/technical-data/products/${id(productId)}/auxiliary/upload-preview`, {
    params: trial ? { trial: true } : undefined, method: 'POST', body, suppressErrorToast: true,
  })
}

export const saveTechnicalDataAuxiliary = (productId, body) =>
  request(`/api/v2/technical-data/products/${id(productId)}/auxiliary`, {
    method: 'PUT', body, suppressErrorToast: true,
  })

export const downloadTechnicalDataAuxiliary = (productId, kind, fileName, versionId) =>
  downloadTechnicalDataFile(productId, 'auxiliary', kind, fileName, versionId)

const furnacePath = productId => '/api/v2/technical-data/products/' + id(productId) + '/auxiliary/furnace'
export const suggestFurnaceParts = productId =>
  request(furnacePath(productId) + '/suggestions', { suppressErrorToast: true })
export const previewFurnaceCosts = (productId, parts) =>
  request(furnacePath(productId) + '/calculate', { method: 'POST', body: { parts }, suppressErrorToast: true })

export function uploadFurnaceCosts(productId, file) {
  const body = new FormData()
  body.append('file', file)
  return request(furnacePath(productId) + '/upload-preview', { method: 'POST', body, suppressErrorToast: true })
}

export const downloadFurnaceTemplate = productId =>
  downloadTechnicalDataPath(furnacePath(productId) + '/template', '炉焊退火填写模板.xlsx')

export const downloadFurnaceCosts = (productId, year, versionId, draft) =>
  downloadTechnicalDataPath(furnacePath(productId) + '/file', year + '年炉焊费用计算表.xlsx', { versionId }, draft)

export const downloadTechnicalDataSalary = (productId, kind, fileName, versionId) =>
  kind === 'template' ? downloadTechnicalDataPath('/api/v2/technical-data/salary/template', fileName)
    : downloadTechnicalDataFile(productId, 'salary', kind, fileName, versionId)

export const fetchTechnicalDataSalaryPdf = productId =>
  request(`/api/v2/technical-data/products/${id(productId)}/salary/pdf`, { suppressErrorToast: true })
export const uploadTechnicalDataSalaryPdf = (productId, file, expectedVersion, expectedSha256) => {
  const body = new FormData()
  body.append('file', file); body.append('expectedVersion', String(expectedVersion))
  if (expectedSha256) body.append('expectedSha256', expectedSha256)
  return request(`/api/v2/technical-data/products/${id(productId)}/salary/pdf`, { method: 'POST', body, suppressErrorToast: true })
}
export const downloadTechnicalDataSalaryPdf = (productId, fileName) =>
  downloadTechnicalDataPath(`/api/v2/technical-data/products/${id(productId)}/salary/pdf/file`, fileName)

async function downloadTechnicalDataFile(productId, module, kind, fileName, versionId, extra = {}) {
  if (!['template', 'file'].includes(kind)) throw new Error('补录文件类型无效')
  return downloadTechnicalDataPath(`/api/v2/technical-data/products/${id(productId)}/${module}/${kind}`, fileName, { versionId, ...extra })
}
async function downloadTechnicalDataPath(path, fileName, parameters = {}, payload) {
  const token = requestToken(window.location.pathname)
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(parameters)) if (value != null) query.set(key, String(value))
  const params = query.size ? `?${query}` : ''
  const headers = token ? { Authorization: 'Bearer ' + token } : {}
  const options = { headers }
  if (payload) {
    options.method = 'POST'
    options.body = JSON.stringify(payload)
    headers['Content-Type'] = 'application/json'
  }
  const response = await fetch((import.meta.env.VITE_API_BASE_URL || '') + path + params, options)
  if (!response.ok || response.headers.get('content-type')?.includes('application/json')) {
    const error = await response.json().catch(() => null)
    throw new Error(error?.msg || '补录文件下载失败')
  }
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = url; link.download = fileName; document.body.appendChild(link); link.click(); link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const fetchTechnicalDataNetLoss = (productId, versionId = null) =>
  request(`/api/v2/technical-data/products/${id(productId)}/net-loss`, {
    method: 'GET', suppressErrorToast: true, params: versionId ? { versionId: id(versionId) } : undefined
  })

export const fetchTechnicalDataNetLossReferences = (productId, searchBy, keyword) =>
  request(`/api/v2/technical-data/products/${id(productId)}/net-loss/references`, {
    method: 'GET', suppressErrorToast: true, params: { searchBy, keyword }
  })

export const saveTechnicalDataNetLoss = (productId, body) =>
  request(`/api/v2/technical-data/products/${id(productId)}/net-loss`, {
    method: 'PUT', body, suppressErrorToast: true
  })

export const fetchTechnicalDataSalary = (productId, versionId = null) =>
  request(`/api/v2/technical-data/products/${id(productId)}/salary`, {
    params: versionId == null ? {} : { versionId: id(versionId) }, suppressErrorToast: true,
  })

export const fetchTechnicalDataSalaryReferences = (productId, keyword, entryMode = 'REFERENCE', preferExact = false) =>
  request(`/api/v2/technical-data/products/${id(productId)}/salary/references`, {
    params: { keyword, entryMode, preferExact }, suppressErrorToast: true,
  })

export const saveTechnicalDataSalary = (productId, body) =>
  request(`/api/v2/technical-data/products/${id(productId)}/salary`, {
    method: 'PUT', body, suppressErrorToast: true,
  })

export const previewTechnicalDataSalaryUpload = (productId, file) => {
  const body = new FormData()
  body.append('file', file)
  return request(`/api/v2/technical-data/products/${id(productId)}/salary/upload-preview`, {
    method: 'POST', body, suppressErrorToast: true,
  })
}

export const fetchTechnicalDataPrice = (productId, versionId) =>
  request(`/api/v2/technical-data/products/${id(productId)}/price`, { params: { versionId }, suppressErrorToast: true })

const priceSlipPath = productId => `/api/v2/technical-data/products/${id(productId)}/price/slips`
export const fetchTechnicalPriceSlips = (productId, versionId) =>
  request(priceSlipPath(productId), { params: { versionId }, suppressErrorToast: true })

export function uploadTechnicalPriceSlip(productId, file, expectedVersion) {
  const body = new FormData()
  body.append('file', file)
  body.append('expectedVersion', String(expectedVersion))
  return request(priceSlipPath(productId), { method: 'POST', body, suppressErrorToast: true })
}

export const downloadTechnicalPriceSlip = (productId, file, versionId) =>
  downloadTechnicalDataPath(`${priceSlipPath(productId)}/${id(file.sha256)}`, file.fileName, { versionId })

export const fetchTechnicalDataPriceReferences = (productId, searchBy, keyword) =>
  request(`/api/v2/technical-data/products/${id(productId)}/price/references?${new URLSearchParams({ searchBy, keyword })}`, { suppressErrorToast: true })

export const saveTechnicalDataPrice = (productId, body) =>
  request(`/api/v2/technical-data/products/${id(productId)}/price`, { method: 'PUT', body, suppressErrorToast: true })

export const recheckTechnicalDataPrice = productId =>
  request(`/api/v2/technical-data/products/${id(productId)}/price/recheck`, { method: 'POST', suppressErrorToast: true })

export const checkTechnicalDataBomPrices = (productId) =>
  request(`/api/v2/technical-data/products/${id(productId)}/price/check-bom`, {
    method: 'POST', suppressErrorToast: true,
  })

export const fetchQuoteScrapMappingGaps = (itemId, accountingMonth) =>
  request(`/api/v2/technical-data/quote-items/${id(itemId)}/manufacturing/scrap-mapping-gaps`, {
    params: { accountingMonth }, suppressErrorToast: true,
  })

export const fetchTechnicalCmsProduct = (itemId, accountingMonth) =>
  request(`/api/v2/technical-data/quote-items/${id(itemId)}/cms-product`, { params: { accountingMonth }, suppressErrorToast: true })
export const selectTechnicalCmsProduct = (itemId, body) =>
  request(`/api/v2/technical-data/quote-items/${id(itemId)}/cms-product`, { method: 'PUT', body, suppressErrorToast: true })
