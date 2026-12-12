import { request } from './http'

const base = '/api/v1/drawing-match-rules'
export const listDrawingMatchRules = () => request(base)
export const createDrawingMatchRule = (body) => request(base, { method: 'POST', body })
export const updateDrawingMatchRule = (id, body) => request(`${base}/${id}`, { method: 'PUT', body })
