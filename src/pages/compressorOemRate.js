// 本栏始终按百分数输入，接口以小数保存，精度为小数点后六位。
export function parseCompressorPercent(text) {
  const input = String(text ?? '').trim()
  if (!/^\d{1,3}(?:\.\d{1,4})?\s*[%％]?$/.test(input)) return null
  const percent = Number(input.replace(/[%％]$/, ''))
  return percent <= 100 ? Number((percent / 100).toFixed(6)) : null
}

export function formatCompressorPercent(rate) {
  return String(Number((Number(rate) * 100).toFixed(4)))
}
