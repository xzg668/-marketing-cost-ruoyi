export const blankFurnacePart = () => ({ name: '', specification: '', process: '', seconds: '' })

// 空值保留老产品原状，只有主动选“否”才明确停用已生效的工艺。
export function furnaceState(sheet, noFurnace) {
  return { enabled: sheet ? true : noFurnace ? false : null,
    parts: sheet?.lines.map(({ part }) => ({ ...part })) ?? [], sheet: sheet ?? null }
}

// 只试算已具备炉型与节拍的行，原行号用于将服务端结果放回相应位置。
export function furnaceTrial(parts, selectType) {
  const rows = [], indexes = []
  parts.forEach((part, index) => {
    if (!part.seconds?.trim() || selectType && !part.furnaceType) return
    rows.push(part)
    indexes.push(index)
  })
  const complete = rows.length > 0 && rows.length === parts.length &&
    rows.every(p => p.name?.trim() && p.specification?.trim() && p.process)
  return { rows, indexes, complete }
}

function versions(sheet) {
  return Object.fromEntries(Object.entries(sheet?.rates ?? {}).map(([type, value]) =>
    [type, value.period + '/' + value.revision]))
}

export function furnaceKey(state) {
  return state.enabled ? [true, state.parts, state.sheet?.year, versions(state.sheet)] : [state.enabled]
}

export function furnacePayload(state) {
  if (state.enabled == null) return undefined
  if (!state.enabled) return { parts: [] }
  if (!state.parts.length) throw new Error('请上传炉焊退火明细或新增一行')
  if (!state.sheet) throw new Error('请核对炉焊退火填写项，完成计算后再保存')
  const parts = state.parts.map(({ name, specification, process, seconds, furnaceType }) =>
    ({ name, specification, process, seconds, ...(furnaceType ? { furnaceType } : {}) }))
  return { year: state.sheet.year, versions: versions(state.sheet), parts }
}

export const furnaceRate = (sheet, part) => sheet?.rates?.[part.furnaceType] ?? sheet
export const upliftText = ratio => ratio == null ? '—' : Number((Number(ratio) * 100).toFixed(6)) + '%'

export const furnaceColumns = [
  ['materialName', '零部名称'], ['specification', '规格'], ['processName', '工序'],
  ['speedHz', '工艺网速（Hz）'], ['distanceCm', '每小时距离（cm）'], ['seconds', '节拍（S）'],
  ['hours', '有效工作时间（h）'], ['output', '班产（只）'], ['ammoniaShift', '液氨（元/班）'],
  ['electricityShift', '电费（元/班）'], ['ammonia', '液氨（元/只）'], ['electricity', '电费（元/只）'],
  ['paste', '青铜焊膏'], ['before', '上浮前'], ['uplift', '上浮比例'], ['after', '上浮后（元/只）'],
].map(([key, label]) => ({ key, label }))
