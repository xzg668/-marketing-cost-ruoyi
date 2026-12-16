const normalize = text => String(text ?? '').normalize('NFKC').replace(/\s/g, '').toLowerCase()

export function departmentMatches(keyword, row) {
  const term = normalize(keyword)
  return !term || normalize(row.path).includes(term) || normalize(row.id).includes(term)
}

// 仅由 OA 部门编号拼树。名称或完整路径相同，也不能合并两个部门。
export function organizationTree(view = {}) {
  const byId = new Map((view.departments || []).map(dept => [dept.id, { ...dept, children: [] }]))
  const roots = [], expanded = new Set()
  for (const node of byId.values()) {
    const parent = byId.get(node.parentId)
    ;(parent ? parent.children : roots).push(node)
  }
  const defaultIds = new Set(view.defaultIds)
  const addedIds = new Set((view.additions || []).map(dept => dept.id))
  for (const id of [...defaultIds, ...addedIds]) {
    let node = byId.get(id)
    while (node && (node = byId.get(node.parentId))) expanded.add(node.id)
  }

  function prepare(nodes, inherited) {
    const names = new Map()
    for (const row of nodes) names.set(row.name, (names.get(row.name) || 0) + 1)
    for (const row of nodes) {
      row.duplicate = names.get(row.name) > 1
      row.origin = defaultIds.has(row.id) ? '原有范围' : addedIds.has(row.id) ? '已新增' : ''
      row.included = inherited || Boolean(row.origin)
      prepare(row.children, row.included)
    }
    // 让已配置范围所在的分支靠前，其余部门保持 OA 返回顺序。
    nodes.sort((a, b) => Number(expanded.has(b.id)) - Number(expanded.has(a.id)))
  }
  prepare(roots, false)
  const current = (view.configured || []).map(path => ({
    key: path, name: path.split('/').at(-1), path, origin: '原有范围',
    missing: Boolean(view.missingDefaults?.includes(path)),
  }))
  for (const item of view.additions || []) {
    const node = byId.get(item.id)
    current.push({
      key: item.id, name: node?.name || item.name, path: node?.path || item.name, id: item.id,
      origin: '已新增', missing: view.available !== false && !node,
    })
  }
  return { roots, byId, expanded: [...expanded], current }
}

// 搜索只改变展示。提交时只发新增范围最上层的部门 ID，已同步的范围始终保留。
export function scopeSelection(tree, ids) {
  const requested = new Set(ids)
  const roots = [], covered = new Set()
  function cover(node) {
    if (node.included) return
    covered.add(node.id)
    node.children.forEach(cover)
  }
  for (const id of requested) {
    const node = tree.byId.get(id)
    if (!node || node.included) continue
    let parent = tree.byId.get(node.parentId)
    while (parent && !requested.has(parent.id)) parent = tree.byId.get(parent.parentId)
    if (!parent) {
      roots.push(node)
      cover(node)
    }
  }
  return { roots, covered }
}
