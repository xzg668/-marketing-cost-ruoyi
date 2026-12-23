export const blankFurnacePart = () => ({ name: '', specification: '', process: '', seconds: '' })

// 在编辑和显示之间只传四列技术输入。计算金额、年度和单班费由服务端取得。
export function furnaceState(sheet) {
  return { enabled: Boolean(sheet), parts: sheet?.lines.map(({ part }) => ({ ...part })) ?? [], sheet: sheet ?? null }
}

export function furnaceKey(state) {
  return state.enabled ? [true, state.parts, state.sheet?.year, state.sheet?.revision ?? null] : [false]
}

export function furnacePayload(state) {
  if (!state.enabled) return { parts: [] }
  if (!state.parts.length) throw new Error('请上传炉焊退火明细或新增一行')
  if (!state.sheet) throw new Error('请核对炉焊退火填写项，完成计算后再保存')
  return { year: state.sheet.year, revision: state.sheet.revision, parts: state.parts.map(({ name, specification, process, seconds }) =>
    ({ name, specification, process, seconds })) }
}

export const furnaceColumns = [
  ['materialName', '零部名称'], ['specification', '规格'], ['processName', '工序'],
  ['speedHz', '工艺网速（Hz）'], ['distanceCm', '每小时距离（cm）'], ['seconds', '节拍（S）'],
  ['hours', '有效工作时间（h）'], ['output', '班产（只）'], ['ammoniaShift', '液氨（元/班）'],
  ['electricityShift', '电费（元/班）'], ['ammonia', '液氨（元/只）'], ['electricity', '电费（元/只）'],
  ['paste', '青铜焊膏'], ['before', '上浮前'], ['uplift', '上浮比例'], ['after', '上浮后（元/只）'],
].map(([key, label]) => ({ key, label }))
