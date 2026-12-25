// 与服务端 DrawingPartIdentity 一致，只把单独出现的符号当作空白。
export function partNumber(value) {
  const text = String(value ?? '').trim()
  return ['/', '／', '-', '－', '—', '–'].includes(text) ? '' : text
}

export function suggestionKeywords(drawing, name, material) {
  const code = partNumber(drawing)
  if (code) return [code]
  const part = partNumber(name), spec = partNumber(material)
  if (!part || !spec || part.toUpperCase() === spec.toUpperCase()) return [part || spec].filter(Boolean)
  return [part, spec]
}

export function partDescription(name, material) {
  return suggestionKeywords('', name, material).join(' · ')
}

// 同时命中名称和材质的候选优先，单一结果也留给技术员确认。
export function mergeSuggestions(groups) {
  const rows = new Map()
  for (const options of groups) {
    for (const item of options) {
      const existing = rows.get(item.materialNo)
      if (existing) existing.hits++
      else rows.set(item.materialNo, { item, hits: 1 })
    }
  }
  return [...rows.values()].sort((a, b) => b.hits - a.hits).map(row => row.item)
}
