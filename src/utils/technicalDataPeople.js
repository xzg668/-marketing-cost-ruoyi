export function technicalDataPersonLabel(person) {
  if (!person) return ''
  const name = person.employeeNo ? `${person.name}（${person.employeeNo}）` : person.name
  return person.departmentLabel ? `${name} · ${person.departmentLabel}` : name
}

// 部门归属是选人和分工的键，提交给 OA 的身份仍然是关联工号的 userId。
export const technicalPersonKey = person => person.selectionId ?? person.userId

export function technicalDataAffiliations(people) {
  const entries = new Map()
  for (const person of people || []) {
    if (person.userId == null) continue
    const departments = String(person.department || '').split('；')
    const labels = departments.map(path => path.split('/').filter(Boolean).at(-1) || '')
    departments.forEach((department, index) => {
      const departmentId = person.departmentId || person.departmentIds?.[index] || department
      const key = JSON.stringify([person.employeeNo || person.userId, departmentId])
      if (entries.has(key)) return
      if (person.selectionId != null || (departments.length === 1 && !person.departmentIds?.length)) {
        entries.set(key, person)
        return
      }
      const label = labels.indexOf(labels[index]) === labels.lastIndexOf(labels[index])
        ? labels[index] : labels[index] + ' · 部门编号 ' + departmentId
      entries.set(key, { ...person, selectionId: key, department, departmentId,
        departmentLabel: departments.length > 1 ? label : '' })
    })
  }
  return [...entries.values()]
}

// 远程搜索只返回当前关键词的人。保留已选记录，部门节点和不存在的人员不能进入分工。
export function selectedTechnicalPeople(ids, previous, results) {
  const people = new Map([...previous, ...technicalDataAffiliations(results)].map(person => [technicalPersonKey(person), person]))
  const selection = [...new Set(ids || [])].map(id => people.get(id))
  return selection.every(Boolean) ? selection : previous
}

const paths = value => String(value || '').split('；').map(path => path.split('/').map(part => part.trim()).filter(Boolean)).filter(path => path.length)

function departmentLocation(person) {
  const targets = paths(person.targetDepartment)
  const departments = paths(person.department)
  // 父子范围同时命中时只展示一条实际归属，优先放在更具体的部门下。
  targets.sort((a, b) => b.length - a.length)
  for (const target of targets) {
    for (const department of departments) {
      const start = department.findIndex((_, index) => target.every((part, offset) => department[index + offset] === part))
      if (start !== -1) {
        return { target: target.join('/'), name: target.at(-1), department: department.slice(start + target.length).join(' / ') }
      }
    }
  }
  return {
    target: targets[0]?.join('/') || '未提供大部门',
    name: targets[0]?.at(-1) || '未提供大部门',
    department: departments[0]?.slice(-2).join(' / ') || '',
  }
}

/** 将当前搜索结果组织为事业部 → 实际部门 → 人员；计数仅表示本次返回的人员。 */
export function buildTechnicalDataPeopleTree(people) {
  const divisions = new Map()
  const departments = new Map()
  for (const person of technicalDataAffiliations(people)) {
    const location = departmentLocation(person)
    let division = divisions.get(location.target)
    if (!division) {
      division = { value: `division:${encodeURIComponent(location.target)}`, label: location.name, kind: 'division', count: 0, children: [] }
      divisions.set(location.target, division)
    }
    division.count++
    let parent = division
    if (location.department) {
      const key = JSON.stringify([location.target, location.department])
      parent = departments.get(key)
      if (!parent) {
        parent = { value: `department:${encodeURIComponent(key)}`, label: location.department, kind: 'department', count: 0, children: [] }
        departments.set(key, parent)
        division.children.push(parent)
      }
      parent.count++
    }
    parent.children.push({
      value: technicalPersonKey(person),
      label: technicalDataPersonLabel(person),
      kind: 'person',
      person,
      title: [technicalDataPersonLabel(person), person.targetDepartment, person.department, person.position].filter(Boolean).join('\n'),
    })
  }
  return [...divisions.values()]
}
