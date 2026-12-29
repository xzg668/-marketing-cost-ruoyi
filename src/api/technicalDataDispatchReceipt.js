import { request } from './http'

// 服务切换时原 POST 可能已到 OA。这里只查报价系统的回执，绝不重发分派。
export async function queryDispatchReceipt(requestId, automatic = false) {
  const pauses = automatic ? [0, 1000, 2000, 3000, 5000, 5000, 7000, 7000] : [0]
  let receipt
  for (const pause of pauses) {
    if (pause) await new Promise(resolve => setTimeout(resolve, pause))
    try {
      receipt = await request('/api/v2/technical-data/tasks/publish-from-quote/result', {
        params: { requestId }, timeout: 4000, suppressErrorToast: true,
      })
      if (!['PENDING', 'NOT_FOUND'].includes(receipt.status)) return receipt
    } catch (cause) {
      if (cause.resultCode && cause.httpStatus !== 408 && !(cause.httpStatus >= 500)) throw cause
    }
  }
  return receipt ?? { status: 'PENDING' }
}
