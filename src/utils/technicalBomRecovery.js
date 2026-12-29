import { singlePartScrapWeight } from './technicalBomWorkbench.js'

function grams(value, unit) {
  if (value == null || value === '') return null
  switch (String(unit).trim().toLowerCase()) {
    case '克': case 'g': return value
    case '公斤': case '千克': case 'kg': return Number((Number(value) * 1000).toPrecision(15))
    default: return null
  }
}

// 已确认后缺项消失。按本版本的直接投料计算单件毛重，不能用整棵树的总用量。
export function recoveryRows(nodes, gaps = [], adopted = {}) {
  const missing = new Map(gaps.map(row => [row.hierarchy, row]))
  const rawByParent = new Map()
  for (const node of nodes) {
    const path = node.input.hierarchy
    if (!path.includes('.')) continue
    const parent = path.slice(0, path.lastIndexOf('.'))
    rawByParent.set(parent, rawByParent.has(parent) ? null : node)
  }
  return nodes.flatMap(node => {
    const { hierarchy, name, material } = node.input
    const gap = missing.get(hierarchy)
    const selected = node.scrapChoice
    if (!gap && !selected) return []
    const raw = rawByParent.get(hierarchy)
    const code = selected?.rawMaterialNo || gap.materialCode
    if (raw?.resolvedMaterialCode !== code || (gap && gap.parentCode !== node.resolvedMaterialCode)) return []
    const specification = raw.input.specification || raw.input.material || material || raw.input.model || ''
    const original = grams(node.input.netWeight, node.input.netWeightUnit)
    const net = adopted?.[node.resolvedMaterialCode] ?? selected?.netWeightChange?.afterG
      ?? selected?.netWeightG ?? gap?.netWeightG ?? original
    return [{
      hierarchy, name, parentCode: node.resolvedMaterialCode, code, specification,
      keyword: specification.trim().split(/[\sΦφ×]/)[0] || code,
      quantity: raw.quantityPerParent, unit: raw.purchasingUnit,
      gross: gap?.grossWeightG ?? grams(raw.quantityPerParent, raw.purchasingUnit),
      original, net, scrap: selected?.scrap, noScrap: selected?.noScrap === true
    }]
  })
}

export function recoveryWeight(row, net, noScrap) {
  if (noScrap && (net == null || net === '')) return null
  if (!(Number(net) > 0) || !Number.isFinite(Number(net))) return { invalid: true, text: '请填写大于 0 的单件净重（g）' }
  if (row.gross == null) return { invalid: true, text: '请核实原料的单件毛重和单位' }
  return singlePartScrapWeight(Number(row.gross) / 1000, net, noScrap)
}

export function savedRecovery(row) {
  if (row.noScrap) return { noScrap: true }
  if (!row.scrap) return null
  return row.scrap.entryMode === 'MANUAL' ? { scrapText: row.scrap.materialNo } : { scrapMaterialNo: row.scrap.materialNo }
}
