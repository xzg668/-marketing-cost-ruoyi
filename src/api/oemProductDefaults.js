import { request } from './http'

const path = '/api/v1/oem-product-defaults'

export const fetchOemProductDefaults = params => request(path, { params })

export const updateOemProductDefault = ({ id, revision, oem, auxiliaryRequired, toolingOverhaulIncluded }) =>
  request(`${path}/${id}`, {
    method: 'PUT',
    body: {
      expectedRevision: revision,
      oem,
      auxiliaryRequired: oem && auxiliaryRequired,
      toolingOverhaulIncluded: !oem || toolingOverhaulIncluded,
    },
  })
