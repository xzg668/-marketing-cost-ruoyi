import { computed, reactive, shallowRef, watch } from 'vue'
import { technicalDataPersonLabel, technicalPersonKey } from '../utils/technicalDataPeople.js'
import { canDispatchWorkbenchRow, canReturnRow, workbenchRowKey } from '../utils/technicalDataWorkbench.js'

// 同一料号可能有多行。翻页或刷新清单换了行对象，也按本单、本月的产品明细保留分工。
const itemKey = row => JSON.stringify([row.oaNo, row.accountingMonth, row.product.oaFormItemId])

// 表格跨页保留的是旧行。只取消已证实不再适用的勾选，未读到的其他页不能推断为已失效。
export function outdatedSelections(selected, records, total) {
  const currentRows = new Map(records.map(row => [itemKey(row), row]))
  return selected.filter(row => {
    const current = currentRows.get(itemKey(row))
    if (!current) return records.length === total
    return workbenchRowKey(current) !== workbenchRowKey(row)
      || current.redispatchRecipientId !== row.redispatchRecipientId
      || current.assigneeUserId !== row.assigneeUserId
      || canDispatchWorkbenchRow(current) !== canDispatchWorkbenchRow(row)
      || canReturnRow(current) !== canReturnRow(row)
  })
}

const needsDispatch = row => row.taskStatus === 'UNASSIGNED' && canDispatchWorkbenchRow(row)

// 按同单、同月的实际可分派明细计数。筛选后的总数和当前页行数都不能代表整单。
export function useTechnicalDispatchReminder(selection, records, completeList, fetchProducts) {
  const scope = computed(() => {
    const rows = selection.value
    const first = rows[0]
    if (!first?.oaNo || !first.accountingMonth || !rows.some(needsDispatch)
      || !rows.every(row => (needsDispatch(row) || row.redispatchRecipientId)
      && row.oaNo === first.oaNo && row.accountingMonth === first.accountingMonth)) return ''
    return JSON.stringify([first.oaNo, first.accountingMonth])
  })
  const candidates = shallowRef(null)
  watch([scope, records, completeList], async ([key, page, complete], _, onCleanup) => {
    candidates.value = null
    if (!key) return
    const { oaNo, accountingMonth } = selection.value[0]
    const ids = new Set()
    function collect(rows) {
      for (const row of rows) {
        if (row.oaNo === oaNo && row.accountingMonth === accountingMonth && needsDispatch(row)) ids.add(itemKey(row))
      }
    }
    if (complete) {
      collect(page)
      candidates.value = ids
      return
    }
    let cancelled = false
    onCleanup(() => { cancelled = true })
    try {
      const size = 100
      for (let current = 1; ; current++) {
        const result = await fetchProducts({ oaNo, accountingMonth, taskStatus: 'UNASSIGNED', current, size })
        if (cancelled) return
        collect(result.records)
        if (current * size >= result.total) break
        if (result.records.length < size) return
      }
      candidates.value = ids
    } catch {
      // 数量仅用于提醒，查询失败时不推断已选齐，也不替财务改动勾选。
    }
  }, { immediate: true })

  return computed(() => {
    if (!scope.value) return ''
    const prefix = selection.value.some(row => row.redispatchRecipientId) ? '首次分派提醒。' : '本轮 OA 只能分派一次。'
    const ids = candidates.value
    if (!ids) return prefix + '请核对本单待分派的产品是否已选齐。'
    const chosen = new Set(selection.value.filter(needsDispatch).map(itemKey))
    for (const key of chosen) if (!ids.has(key)) return prefix + '待分派清单有变化，请刷新后核对。'
    const remaining = ids.size - chosen.size
    return remaining > 0 ? prefix + `本单共 ${ids.size} 款待分派，已选 ${chosen.size} 款，还有 ${remaining} 款未选。` : ''
  })
}

export function useTechnicalDispatchPlan(selection) {
  const assignments = reactive(new Map())
  const ownerOf = row => assignments.get(itemKey(row))
  const pending = computed(() => selection.value.filter(row => !ownerOf(row)))
  const existingPending = computed(() => pending.value.filter(row => row.redispatchRecipientId))
  const groups = computed(() => {
    const byPerson = new Map()
    for (const row of selection.value) {
      const person = ownerOf(row)
      if (!person) continue
      const key = technicalPersonKey(person)
      if (!byPerson.has(key)) byPerson.set(key, { key, person, count: 0 })
      byPerson.get(key).count++
    }
    return [...byPerson.values()]
  })
  const nameOf = person => groups.value.filter(group => group.person.name === person.name).length > 1
    ? technicalDataPersonLabel(person) : person.name

  watch(selection, rows => {
    const kept = new Set(rows.map(itemKey))
    for (const key of assignments.keys()) if (!kept.has(key)) assignments.delete(key)
  }, { flush: 'sync' })

  function assignPending(person) {
    if (person?.userId == null) return
    for (const row of pending.value) assignments.set(itemKey(row), person)
  }

  function keepOwners() {
    for (const row of existingPending.value) {
      assignments.set(itemKey(row), { userId: row.assigneeUserId, name: row.assigneeName })
    }
  }

  function removeOwner(row) {
    assignments.delete(itemKey(row))
  }

  return { pending, existingPending, groups, nameOf, ownerOf, assignPending, keepOwners, removeOwner, clear: () => assignments.clear() }
}
