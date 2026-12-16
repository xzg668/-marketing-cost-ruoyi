// 只计算默认日期。用户选定的日期、月份及接口返回的业务日期直接保留。
const calendar = new Intl.DateTimeFormat('en', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
})

export function businessDate(at = new Date()) {
  const parts = Object.fromEntries(calendar.formatToParts(at).map(({ type, value }) => [type, value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

export const businessPricingMonth = (at) => businessDate(at).slice(0, 7)
export const businessYear = (at) => Number(businessDate(at).slice(0, 4))
