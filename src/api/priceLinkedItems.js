import { request } from './http'

export const fetchLinkedItems = (params) =>
  request('/api/v1/price-linked/items', { params })

export const fetchLinkedItemsPage = (params) =>
  request('/api/v1/price-linked/items/page', { params })

export const createLinkedItem = (body) =>
  request('/api/v1/price-linked/items', { method: 'POST', body })

export const updateLinkedItem = (id, body) =>
  request(`/api/v1/price-linked/items/${id}`, { method: 'PATCH', body })

export const updateLinkedNetWeight = (id, body) =>
  request(`/api/v1/price-linked/items/${id}/net-weight`, { method: 'PATCH', body, suppressErrorToast: true })

export const deleteLinkedItem = (id) =>
  request(`/api/v1/price-linked/items/${id}`, { method: 'DELETE' })

export const importLinkedItems = (body) =>
  request('/api/v1/price-linked/items/import', { method: 'POST', body })

/**
 * T19：公式编辑器实时预览 —— 规范化 + 变量赋值 + 结果 + trace。
 * 对应后端 POST /api/v1/price-linked/formula/preview（T14）。
 */
export const previewFormula = (body) =>
  request('/api/v1/price-linked/formula/preview', { method: 'POST', body })

/**
 * T19：联动 + 固定 Excel 批量导入 —— 走 multipart/form-data（T18）。
 * @param {File|Blob} file   前端上传文件
 * @param {string}    pricingMonth 价期月（如 "2026-02"）
 * @param {object}    options 月度影响因素自动绑定上下文
 */
export const importLinkedItemsExcel = (file, pricingMonth, options = {}) => {
  const form = buildLinkedItemsExcelForm(file, pricingMonth, options)
  if (options.previewFileSha256) {
    form.append('previewFileSha256', options.previewFileSha256)
  }
  if (options.previewFingerprint) form.append('previewFingerprint', options.previewFingerprint)
  return request('/api/v1/price-linked/items/import-excel', {
    method: 'POST',
    body: form,
  })
}

/**
 * PLI2-11：选择 Excel 后先预检。预检只解析和核对，不写数据库。
 */
export const previewLinkedItemsExcel = (file, pricingMonth, options = {}) =>
  request('/api/v1/price-linked/items/import-excel/preview', {
    method: 'POST',
    body: buildLinkedItemsExcelForm(file, pricingMonth, options),
    suppressErrorToast: true,
  })

const buildLinkedItemsExcelForm = (file, pricingMonth, options = {}) => {
  const form = new FormData()
  form.append('file', file)
  form.append('pricingMonth', pricingMonth)
  if (options.priceOrgCode) form.append('priceOrgCode', options.priceOrgCode)
  if (options.technicalContext) {
    for (const key of ['technicalVersionId', 'oaNo', 'oaFormItemId']) form.append(key, options.technicalContext[key])
  }
  if (options.businessUnitType) {
    form.append('businessUnitType', options.businessUnitType)
  }
  if (options.overwriteManual !== undefined) {
    form.append('overwriteManual', String(!!options.overwriteManual))
  }
  if (options.formulaEffectiveDate) {
    form.append('formulaEffectiveDate', options.formulaEffectiveDate)
  }
  if (options.factorPriceConflictStrategy) {
    form.append('factorPriceConflictStrategy', options.factorPriceConflictStrategy)
  }
  return form
}

export const fetchLinkedImportedFiles = (params) =>
  request('/api/v1/price-linked/items/imported-files', { params, suppressErrorToast: true })

export const previewVoidLinkedImportedFile = (id, params) =>
  request(`/api/v1/price-linked/items/imported-files/${id}/void-preview`, { params, suppressErrorToast: true })

export const voidLinkedImportedFile = (id, params) =>
  request(`/api/v1/price-linked/items/imported-files/${id}/void`, { method: 'POST', params, suppressErrorToast: true })

/**
 * T19：查询单条联动计算结果的 trace JSON（T16）—— 404 的情况由 errorHandler 统一提示。
 */
export const fetchTrace = (id) =>
  request(`/api/v1/price-linked/items/${id}/trace`)

/** PLI2-11：查询类型 2 联动价版本保存的原 Excel 导入依据。 */
export const fetchLinkedImportBasis = (id) =>
  request(`/api/v1/price-linked/items/${id}/import-basis`)
