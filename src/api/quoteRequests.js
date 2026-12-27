import { request } from './http'
import { downloadAuthenticatedBlob } from '../utils/auxiliaryClassification'
import { formatJjbExport } from '../utils/jjbExport'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || ''
const encodePath = (value) => encodeURIComponent(String(value || '').trim())

export const fetchQuoteRequests = (params) =>
  request('/api/v1/quote-requests', { params })

export const fetchQuoteRequestDetail = (oaNo) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}`)

export const updateQuoteItemOem = (oaNo, itemId, selection) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/oem`, {
    method: 'PUT', body: selection,
  })

export const fetchQuoteCostingGapDetails = (oaNo, category) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/costing-gaps`, { params: { category }, suppressErrorToast: true })

export const exportQuoteCostingGaps = async (oaNo, category, options) => {
  const labels = { RATIO: '缺供货比率', PRICE: '缺价格', OTHER: '其他原因' }
  if (!oaNo || !labels[category]) throw new Error('请选择报价单和缺口类别')
  const token = localStorage.getItem('token')
  return downloadAuthenticatedBlob(`/api/v1/quote-requests/${encodePath(oaNo)}/costing-gaps/export?category=${category}`,
    `${labels[category]}_${oaNo}.xlsx`.replace(/[\\/:*?"<>|]/g, '_'), {
      ...options, isCurrent: () => token === localStorage.getItem('token') && (options?.isCurrent?.() ?? true),
    })
}

const drawingWorkspacePath = (oaNo, itemId) =>
  `/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/drawing-verifications`

export const fetchDrawingVerificationWorkspace = (oaNo, itemId, accountingMonth) =>
  request(drawingWorkspacePath(oaNo, itemId), { params: { accountingMonth }, suppressErrorToast: true })

export const fetchDrawingVerificationResult = (oaNo, itemId, accountingMonth, resultId) =>
  request(`${drawingWorkspacePath(oaNo, itemId)}/results/${encodePath(resultId)}`, {
    params: { accountingMonth }, suppressErrorToast: true,
  })

export const operateDrawingVerification = (oaNo, itemId, accountingMonth, body) =>
  request(drawingWorkspacePath(oaNo, itemId), {
    method: 'POST', params: { accountingMonth }, body, timeout: 600000, suppressErrorToast: true,
  })

export const fetchElectronicDrawingMaterialResolution = (taskId, accountingMonth) =>
  request(`/api/v1/quote-requests/electronic-drawing/tasks/${encodePath(taskId)}/material-resolution`, {
    params: { accountingMonth },
    suppressErrorToast: true,
  })

export const searchElectronicDrawingMaterialOptions = (taskId, params) =>
  request(`/api/v1/quote-requests/electronic-drawing/tasks/${encodePath(taskId)}/material-options`, {
    params,
    suppressErrorToast: true,
  })

export const saveElectronicDrawingMaterialResolutions = (taskId, body, accountingMonth) =>
  request(`/api/v1/quote-requests/electronic-drawing/tasks/${encodePath(taskId)}/material-resolutions`, {
    method: 'PUT',
    params: { accountingMonth },
    body,
    suppressErrorToast: true,
  })

export const fetchDrawingRecipeHistory = (taskId, params) =>
  request("/api/v1/quote-requests/electronic-drawing/tasks/" + encodePath(taskId) + "/recipe-history", {
    params, suppressErrorToast: true,
  })

export const saveDrawingRecipeUsage = (taskId, body, accountingMonth) =>
  request("/api/v1/quote-requests/electronic-drawing/tasks/" + encodePath(taskId) + "/recipe-usage", {
    method: 'PUT', params: { accountingMonth }, body, suppressErrorToast: true,
  })

export const saveElectronicDrawingBomCorrection = (taskId, body, accountingMonth) =>
  request(`/api/v1/quote-requests/electronic-drawing/tasks/${encodePath(taskId)}/bom-correction`, {
    method: 'PUT', params: { accountingMonth }, body, suppressErrorToast: true,
  })

export const prepareQuoteModelProduct = (oaNo, itemId, selection) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/model-bom/prepare`, {
    method: 'POST', body: selection, suppressErrorToast: true,
  })

export const fetchQuoteProductFees = (oaNo, itemId, params) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/product-fees`, { params, suppressErrorToast: true })

export const requestQuoteProductFees = (oaNo, itemId, params) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/product-fees/request`, {
    method: 'POST', params, suppressErrorToast: true,
  })

export const submitQuoteProductFees = (oaNo, itemId, params, expectedVersion) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/product-fees/submit`, {
    method: 'POST', params, body: { expectedVersion }, suppressErrorToast: true,
  })

export const fetchQuoteCostingWorkbench = (oaNo, itemId) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/costing-workbench`)

export const fetchQuoteEffectiveBom = (oaNo, itemId, options = {}) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/effective-bom`, options)

export const removeQuoteDrawingPurchase = (oaNo, itemId, body) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/effective-bom/drawing-purchase-removal`, {
    method: 'POST', body, suppressErrorToast: true,
  })

export const rebuildQuoteEffectiveBom = (oaNo, itemId) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/effective-bom/rebuild`, {
    method: 'POST',
  })

export const selectQuoteMaterialShape = (oaNo, itemId, body) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/effective-bom/material-shape`, {
    method: 'PATCH', body,
  })

export const selectQuoteMaterialShapes = (oaNo, itemId, body) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/effective-bom/material-shape/batch`, {
    method: 'PATCH', body,
  })

export const previewQuoteEffectiveBomAlternative = (oaNo, itemId, body) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/effective-bom/alternative-preview`, {
    method: 'POST',
    body,
  })

export const prepareQuoteEffectiveBomCosting = (oaNo, itemId) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/effective-bom/prepare-costing`, {
    method: 'POST',
  })

export const fetchQuoteBomAlternativeGroups = (oaNo, itemId, params) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/costing-bom/alternative-groups`, {
    params,
  })

export const fetchQuoteBomAlternativeFeatureStatus = (oaNo, itemId) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/costing-bom/alternative-groups/feature-status`)

export const selectQuoteBomAlternative = (oaNo, itemId, groupKey, body) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/costing-bom/alternative-groups/${encodePath(groupKey)}/selection`, {
    method: 'PUT',
    body,
  })

export const fetchQuoteBomAlternativeHistory = (oaNo, itemId, groupKey, params) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/costing-bom/alternative-groups/${encodePath(groupKey)}/history`, {
    params,
  })

// 当前接口只读自动识别正式价格类型，不生成 OA 级确认副本。
export const fetchQuotePriceTypeRecognition = (oaNo, itemId, params) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/price-type-recognition`, { params })

export const fetchQuotePricePrepare = (oaNo, itemId, params) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/price-prepare`, { params })

export const confirmQuoteScrapMappings = (oaNo, itemId, periodMonth) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/price-prepare/confirm-scrap-mappings`, {
    method: 'POST', params: { periodMonth },
  })

export const fetchQuoteGapMaterials = (oaNo, itemId, params) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/price-prepare/gap-materials`, { params })

export const checkQuotePriceSources = (oaNo, itemId, body = {}) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/price-prepare/check`, {
    method: 'POST',
    body,
  })

export const generateQuotePricePrepare = (oaNo, itemId, body = {}) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/price-prepare/generate`, {
    method: 'POST',
    body,
  })

export const confirmSupplierPriceReview = (oaNo, itemId, body) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/supplier-price-reviews/confirm`, {
    method: 'POST',
    body,
  })

export const saveSupplierPriceReviews = (oaNo, itemId, body) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/supplier-price-reviews/save`, {
    method: 'POST', body, suppressErrorToast: true,
  })

export const selectQuoteSupplier = (oaNo, itemId, body) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/supplier-price-reviews/select-supplier`, {
    method: 'POST', body, suppressErrorToast: true,
  })

export const repriceSavedSupplierReviews = (oaNo, itemId, body) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/supplier-price-reviews/reprice-saved`, {
    method: 'POST', body, suppressErrorToast: true,
  })

export const fetchPendingSupplierReprice = (oaNo, itemId, periodMonth) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/supplier-price-reviews/pending-reprice`, {
    params: { periodMonth }, suppressErrorToast: true,
  })

export const supplierRatioExportUrl = (oaNo, itemId, periodMonth) =>
  `/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/supplier-price-reviews/export?periodMonth=${encodeURIComponent(periodMonth)}`

export const exportQuoteSupplierRatios = async (oaNo, itemId, periodMonth, options) => {
  if (!oaNo || !itemId || !periodMonth) throw new Error('导出需要明确的报价产品和核算月份')
  const filename = `供货比率补齐_${oaNo}_${itemId}_${periodMonth}.xlsx`.replace(/[\\/:*?"<>|]/g, '_')
  const token = localStorage.getItem('token')
  const url = supplierRatioExportUrl(oaNo, itemId, periodMonth)
  const drawing = options?.drawing
  const scope = drawing ? '&' + new URLSearchParams(drawing).toString() : ''
  return downloadAuthenticatedBlob(url + scope, filename, {
    ...options,
    isCurrent: () => token === localStorage.getItem('token') && (options?.isCurrent?.() ?? true),
  })
}

export const fetchQuoteCostRun = (oaNo, itemId, params) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/cost-run`, { params })

export const fetchQuoteCostResultHistory = (oaNo, itemId) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/cost-result-history`)

export const fetchQuoteMonthlyCostResultDetail = (oaNo, itemId, resultId) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/cost-result-history/monthly/${encodePath(resultId)}`)

export const submitQuoteProductCostRun = (oaNo, itemId, body = {}) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/cost-runs`, {
    method: 'POST',
    body,
  })

export const submitQuoteBatchCostRun = (oaNo, body = {}) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/cost-runs`, {
    method: 'POST',
    body,
  })

export const fetchCurrentQuoteBatchCostRun = (oaNo, params = {}) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/cost-runs/current`, { params })

export const fetchCurrentQuoteProductCostRunTask = (oaNo, itemId, params = {}) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/cost-runs/current`, { params })

const costRunVersionPath = (oaNo, itemId, versionId) =>
  `/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/cost-run/versions/${encodePath(versionId)}`

export const costRunVersionExportUrl = (oaNo, itemId, versionId) =>
  `${costRunVersionPath(oaNo, itemId, versionId)}/export`

export const previewJjbTrial = ({ oaNo, oaFormItemId, versionId }, changes) =>
  request(`${costRunVersionPath(oaNo, oaFormItemId, versionId)}/finance-trial`, {
    method: 'POST', body: changes, suppressErrorToast: true,
  })

export const exportJjbTrial = ({ oaNo, oaFormItemId, versionId }, payload, isCurrent) => {
  const filename = `见机表_财务试算版_${oaNo}_${oaFormItemId}_${versionId}.xlsx`.replace(/[\\/:*?"<>|]/g, '_')
  return downloadAuthenticatedBlob(`${costRunVersionPath(oaNo, oaFormItemId, versionId)}/finance-trial/export`,
    filename, { isCurrent, jsonBody: payload, transformBlob: formatJjbExport })
}

export const exportQuoteCostRunVersion = async (oaNo, itemId, versionId, options) => {
  if (!oaNo || !itemId || !versionId) throw new Error('导出需要明确的报价产品和成本版本')
  const filename = `cost-run_${oaNo}_${itemId}_${versionId}.xlsx`.replace(/[\\/:*?"<>|]/g, '_')
  const token = localStorage.getItem('token')
  return downloadAuthenticatedBlob(costRunVersionExportUrl(oaNo, itemId, versionId), filename, {
    ...options,
    transformBlob: formatJjbExport,
    isCurrent: () => token === localStorage.getItem('token') && (options?.isCurrent?.() ?? true),
  })
}

export const confirmQuoteRequestClassification = (oaNo, body) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/confirm-classification`, {
    method: 'POST',
    body,
  })

export const fetchQuoteFinalSubmission = (oaNo) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/final-submission`, { suppressErrorToast: true })

export const confirmQuoteFinalSubmission = (oaNo, body) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/final-submission`, {
    method: 'POST', body, suppressErrorToast: true,
  })

export const fetchQuoteCostingPreparation = (oaNo, params = {}) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/costing-preparation`, { params, suppressErrorToast: true })

export const prepareQuoteCosting = (oaNo, body) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/costing-preparation`, {
    // 整单资料检查先同步完成，再进入核算队列；100 产品并发时可能超过通用的 60 秒。
    method: 'POST', body, timeout: 600000, suppressErrorToast: true,
  })

export const fetchSavedPricingBom = (oaNo, itemId, versionId) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/items/${encodePath(itemId)}/effective-bom/material-shape`, {
    params: { versionId }, suppressErrorToast: true,
  })

export const fetchQuoteMaterialChoices = (oaNo, itemId) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/material-choices`, {
    params: itemId ? { itemId } : undefined, timeout: 600000, suppressErrorToast: true,
  })

export const fetchQuoteOrderMaterialShapes = oaNo =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/material-shapes`, { suppressErrorToast: true })
export const prepareQuoteOrderMaterialShapes = oaNo =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/material-shapes/prepare`, { method: 'POST', timeout: 600000, suppressErrorToast: true })
export const saveQuoteOrderMaterialShapes = (oaNo, body) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/material-shapes`, { method: 'PATCH', body, timeout: 600000, suppressErrorToast: true })

export const fetchQuoteOrderBomAlternatives = oaNo =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/bom-alternatives`, { timeout: 600000, suppressErrorToast: true })
export const prepareQuoteOrderBomAlternatives = oaNo =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/bom-alternatives/prepare`, { method: 'POST', timeout: 600000, suppressErrorToast: true })
export const saveQuoteOrderBomAlternatives = (oaNo, body) =>
  request(`/api/v1/quote-requests/${encodePath(oaNo)}/bom-alternatives`, { method: 'PATCH', body, timeout: 600000, suppressErrorToast: true })
