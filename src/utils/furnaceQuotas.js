export const quotaFields = [
  ['year', '年度'], ['furnaceType', '原表炉型'], ['shiftsPerDay', '每日班次', '班'],
  ['tunnelKw', '隧道炉功率', 'kW'], ['decomposerKw', '氨分解炉功率', 'kW'],
  ['electricityKwhDay', '日耗用电', '度'], ['electricityPrice', '电价', '元/度'], ['adjustmentPercent', '电费调整', '%'],
  ['ammoniaKgDay', '液氨日用量', '千克'], ['ammoniaPrice', '液氨单价', '元/千克'],
  ['ammoniaCode', '液氨料号', '', true], ['electricityCode', '电费料号', '', true], ['remark', '备注', '', true],
].map(([key, label, unit, optional]) => ({ key, label, unit, optional }))

export const costs = [
  ['electricityDay', '日电费'], ['ammoniaDay', '日液氨费'],
  ['electricityShift', '单班电费'], ['ammoniaShift', '单班液氨费'],
].map(([key, label]) => ({ key, label, unit: '元' }))

export function quotaDetails(quota, previous) {
  const next = { ...quota.input, ...quota }
  const before = previous && { ...previous.input, ...previous }
  return [...quotaFields, ...costs]
    .filter(({ key }) => !before || next[key] !== before[key])
    .map(({ key, label, unit }) => ({
      key, label, unit, value: next[key] ?? '—', old: before?.[key] ?? '—',
    }))
}

// 接口的金额为非负十进制字符串。列表按原表取整，明细保留原精度。
export function wholeYuan(value) {
  if (value == null) return '—'
  const [integer, fraction = ''] = String(value).split('.')
  return String(BigInt(integer) + (fraction[0] >= '5' ? 1n : 0n))
}

export function newQuota(rows, now = new Date()) {
  const year = rows.length ? Number(rows[0].quota.input.year) + 1 : now.getFullYear()
  return { year: String(year), furnaceType: '不锈钢', shiftsPerDay: '3' }
}
export const dateTime = value => value?.replace('T', ' ').slice(0, 19)
