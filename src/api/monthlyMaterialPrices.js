import { request } from './http'

const base = '/api/v1/monthly-material-prices'
const quiet = { suppressErrorToast: true }
export const fetchMonthlyMaterialPrices = params => request(base, { ...quiet, params })
export const fetchMonthlyMaterialPrice = id => request(`${base}/${id}`, quiet)
export const fetchMonthlyMaterialQuotations = id => request(`${base}/${id}/quotations`, quiet)
export const fetchMonthlyMaterialReferences = ({ id, ...params }) => request(`${base}/${id}/references`, { ...quiet, params })
export const voidMonthlyMaterialPrice = id => request(`${base}/${id}/void`, { ...quiet, method: 'POST' })
