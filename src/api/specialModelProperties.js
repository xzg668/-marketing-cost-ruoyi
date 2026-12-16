import { request } from './http'

const base = '/api/v1/special-model-properties'

export const fetchSpecialModels = () => request(base)
export const createSpecialModel = (body) => request(base, { method: 'POST', body })
export const updateSpecialModel = (id, body) => request(`${base}/${id}`, { method: 'PUT', body })
export const deleteSpecialModel = (id, revision) => request(`${base}/${id}`, { method: 'DELETE', params: { revision } })

export function importSpecialModels(file) {
  const body = new FormData()
  body.append('file', file)
  return request(`${base}/import`, { method: 'POST', body, timeout: 180000 })
}
