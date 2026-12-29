// 报价账号只属于当前标签页。旧版浏览器共享的 token 可能已被另一账号覆盖。
const TOKEN_KEY = 'token'

export const accountToken = (session = sessionStorage) => session.getItem(TOKEN_KEY) || ''
export const saveAccountToken = (token, session = sessionStorage) => session.setItem(TOKEN_KEY, token)
export const clearAccountToken = (session = sessionStorage) => session.removeItem(TOKEN_KEY)

// 仅站内核算和资料链接沿用来源页的普通账号，不复制 OA 会话、筛选条件和待提交请求。
export function openAccountTab(path, source = window) {
  const target = new URL(path, source.location.href)
  if (target.origin !== source.location.origin) return
  const child = source.open('about:blank', '_blank')
  if (!child) return
  child.opener = null
  child.sessionStorage.clear()
  const token = accountToken(source.sessionStorage)
  if (token) saveAccountToken(token, child.sessionStorage)
  child.location.replace(target.href)
}
