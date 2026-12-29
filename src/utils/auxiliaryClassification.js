import { accountToken } from './accountSession.js'

export const classificationScope = (oaNo, itemId, month) => JSON.stringify([oaNo, String(itemId), month])
export const canConfirmClassification = (preview, file, scope, currentScope) => Boolean(file && preview?.valid && preview.fingerprint && scope === currentScope)

export async function downloadAuthenticatedBlob(path, filename, { isCurrent = () => true, signal, transformBlob, jsonBody } = {}) {
  const active = () => !signal?.aborted && isCurrent()
  if (!active()) return false
  const options = { headers: { Authorization: `Bearer ${accountToken()}` }, signal }
  if (jsonBody !== undefined) {
    options.method = 'POST'
    options.headers['Content-Type'] = 'application/json'
    options.body = JSON.stringify(jsonBody)
  }
  const response = await fetch((import.meta.env.VITE_API_BASE_URL || '') + path, options)
  if (!active()) return false
  const contentType = response.headers.get('content-type') || ''
  if (!response.ok || contentType.includes('json')) {
    let message = '下载文件失败'
    try { message = (await response.json()).msg || message } catch { /* 非 JSON 错误保留下载上下文。 */ }
    if (!active()) return false
    throw new Error(message)
  }
  let blob = await response.blob()
  if (!active()) return false
  if (transformBlob) {
    blob = await transformBlob(blob)
    if (!active()) return false
  }
  const url = URL.createObjectURL(blob)
  try {
    const link = document.createElement('a')
    link.href = url
    link.download = typeof filename === 'function' ? filename(response.headers) : filename
    if (!active()) return false
    link.click()
    return true
  } finally { URL.revokeObjectURL(url) }
}
