const routes = {
  '/base/furnace-quotas/part-brass': { type: 'PART_BRASS', label: '部品黄铜炉' },
  '/base/furnace-quotas/part-stainless': { type: 'PART_STAINLESS', label: '部品不锈钢炉' },
  '/base/furnace-quotas/valve-stainless': { type: 'VALVE_STAINLESS', label: '四通阀不锈钢炉' },
}
export const furnaceForPath = path => routes[path]
export const furnaceNames = Object.fromEntries(Object.values(routes).map(({ type, label }) => [type, label]))
export const quotaMonth = quota => quota.year + '-' + String(quota.effectiveMonth).padStart(2, '0')
export const dateTime = value => value?.replace('T', ' ').slice(0, 19)

export function applicableQuota(rows, month) {
  return rows.map(row => row.quota)
    .filter(q => q.year === month?.slice(0,4) && quotaMonth(q) <= month)
    .sort((a,b) => b.effectiveMonth - a.effectiveMonth)[0]
}

const fields = [
  ['year', '年度', '年'], ['effectiveMonth', '生效月份', '月'], ['ammoniaShift', '液氨', '元/班'],
  ['electricityShift', '电费', '元/班'], ['upliftPercent', '上浮比例', '%'], ['remark', '备注', ''],
]
export function quotaDetails(next, before) {
  return fields.filter(([key]) => !before || next[key] !== before[key])
    .map(([key, label, unit]) => ({ key, label, unit, value: next[key] ?? '—', old: before?.[key] ?? '—' }))
}

export function newQuota(rows, furnaceType, now = new Date()) {
  const year = rows.length ? Math.max(...rows.map(row => Number(row.quota.year))) + 1 : now.getFullYear()
  return { year: String(year), furnaceType, effectiveMonth: 1, upliftPercent: '5' }
}
