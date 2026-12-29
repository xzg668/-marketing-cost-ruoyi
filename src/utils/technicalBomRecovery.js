// 只显示后端按本次结算用料识别的缺项，以及本版本已选的回收料。
export function recoveryRows(nodes, gaps = []) {
  const missing = new Map(gaps.map(row => [row.hierarchy, row]))
  const rawByParent = new Map()
  for (const node of nodes) {
    const path = node.input.hierarchy
    if (path.includes('.')) rawByParent.set(path.slice(0, path.lastIndexOf('.')), node)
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
    return [{
      hierarchy, name, parentCode: node.resolvedMaterialCode, code, specification,
      keyword: specification.trim().split(/[\sΦφ×]/)[0] || code,
      quantity: raw.quantityPerParent, unit: raw.purchasingUnit,
      gross: gap?.grossWeightG, net: gap?.netWeightG, scrap: selected?.scrap, noScrap: selected?.noScrap === true
    }]
  })
}
