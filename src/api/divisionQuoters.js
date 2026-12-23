import { request } from './http'

const base = '/api/v1/division-quoters'

export function fetchDivisionQuoters() {
  return request(base, { suppressErrorToast: true })
}

export function saveDivisionQuoter({ id, division, userId, enabled, revision }) {
  return request(id ? `${base}/${id}` : base, {
    method: id ? 'PUT' : 'POST',
    body: { division, userId, enabled, revision },
    suppressErrorToast: true,
  })
}
