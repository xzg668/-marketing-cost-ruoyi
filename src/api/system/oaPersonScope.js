import { request } from '../http'

const path = '/api/v1/system/oa-person-scope'
export const fetchOaPersonScope = () => request(path, { timeout: 120000, suppressErrorToast: true })
export const fetchOaSyncStatus = () => request(path + '/status', { suppressErrorToast: true })
export const addOaDepartments = departmentIds => request(path, {
  method: 'POST', body: { departmentIds }, suppressErrorToast: true,
})
