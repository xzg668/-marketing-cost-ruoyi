import assert from 'node:assert/strict'
import test from 'node:test'
import { nextTick, ref } from 'vue'
import { outdatedSelections, useTechnicalDispatchPlan, useTechnicalDispatchReminder } from '../src/composables/useTechnicalDispatchPlan.js'

const a = { name: '甲', userId: 51, employeeNo: '1051' }
const b = { name: '乙', userId: 52, employeeNo: '1052' }
const item = id => ({
  oaNo: 'OA-1', accountingMonth: '2026-12', product: { oaFormItemId: id, materialNo: '同一料号' },
})
const pendingItem = id => {
  const row = item(id)
  row.taskStatus = 'UNASSIGNED'
  row.product.modules = [{ moduleType: 'PACKAGE', required: true }]
  return row
}

test('已分派产品可沿用原人或单独换人，未分派产品仍按原来方式选人并提示漏选', async () => {
  const original = id => ({ ...pendingItem(id), taskStatus: 'PENDING', redispatchRecipientId: 900 + id,
    assigneeUserId: a.userId, assigneeName: a.name })
  const rows = ref([original(1), original(2), pendingItem(3)])
  const notice = useTechnicalDispatchReminder(rows, ref([...rows.value, pendingItem(4)]), ref(true))
  const plan = useTechnicalDispatchPlan(rows)
  await nextTick()
  assert.match(notice.value, /2 款待分派，已选 1 款，还有 1 款未选/)
  assert.doesNotMatch(notice.value, /只能分派一次/)
  assert.equal(plan.existingPending.value.length, 2)
  plan.keepOwners()
  assert.deepEqual(plan.pending.value.map(row => row.product.oaFormItemId), [3])
  plan.removeOwner(rows.value[1])
  plan.assignPending(b)
  assert.deepEqual(rows.value.map(row => plan.ownerOf(row).userId), [51, 52, 52])
  assert.equal(plan.existingPending.value.length, 0)
  assert.equal(plan.pending.value.length, 0)
  rows.value = [original(1)]
  assert.equal(notice.value, '')
})

test('财务刚勾一款就提醒本轮只能分派一次，只计算本单本月可分派的产品', async () => {
  const products = [1, 2, 3].map(pendingItem)
  const records = ref([...products, pendingItem(1),
    { ...pendingItem(4), oaNo: 'OA-2' },
    { ...pendingItem(5), accountingMonth: '2026-11' },
    { ...pendingItem(6), taskStatus: 'SUBMITTED' },
    { ...pendingItem(7), sourceSystem: 'QUOTE_ADMIN_DIRECT' },
    { ...pendingItem(8), sourceCheck: { sharedModules: [{ moduleType: 'PACKAGE', status: 'APPROVED' }] } },
  ])
  const selected = ref([])
  let calls = 0
  const notice = useTechnicalDispatchReminder(selected, records, ref(true), () => { calls++ })
  assert.equal(notice.value, '')
  selected.value = [products[0]]
  await nextTick()
  assert.equal(notice.value, '本轮 OA 只能分派一次。本单共 3 款待分派，已选 1 款，还有 2 款未选。')
  selected.value = products.slice(0, 2)
  assert.match(notice.value, /已选 2 款，还有 1 款未选/)
  selected.value = products
  assert.equal(notice.value, '')
  selected.value = [products[1], records.value[4]]
  assert.equal(notice.value, '')
  selected.value = [records.value[6]]
  assert.equal(notice.value, '')
  assert.equal(calls, 0)
})

test('筛选或跨页仅按同一 OA 和月份取完整待分派清单，增选不重复发请求', async () => {
  const all = Array.from({ length: 101 }, (_, i) => pendingItem(i + 1))
  const selected = ref([all[0]])
  const calls = []
  const notice = useTechnicalDispatchReminder(selected, ref([all[0]]), ref(false), async query => {
    calls.push(query)
    return { total: all.length, records: query.current === 1 ? all.slice(0, 100) : all.slice(100) }
  })
  await new Promise(resolve => setImmediate(resolve))
  assert.match(notice.value, /101 款待分派，已选 1 款，还有 100 款未选/)
  selected.value = [all[0], all[100]]
  await nextTick()
  assert.match(notice.value, /已选 2 款，还有 99 款未选/)
  assert.deepEqual(calls, [1, 2].map(current => ({
    oaNo: 'OA-1', accountingMonth: '2026-12', taskStatus: 'UNASSIGNED', current, size: 100,
  })))
})

test('更换单据后丢弃旧请求，查询失败仍提醒核对，不虚报缺少数量', async () => {
  let resolveFirst
  const selected = ref([pendingItem(1)])
  const notice = useTechnicalDispatchReminder(selected, ref([]), ref(false), query => {
    if (query.oaNo === 'OA-1') return new Promise(resolve => { resolveFirst = resolve })
    throw new Error('暂时断线')
  })
  selected.value = [{ ...pendingItem(9), oaNo: 'OA-2' }]
  await nextTick()
  resolveFirst({ total: 3, records: [1, 2, 3].map(pendingItem) })
  await nextTick()
  assert.match(notice.value, /本轮 OA 只能分派一次。请核对/)
  assert.doesNotMatch(notice.value, /3 款/)
  selected.value = []
  assert.equal(notice.value, '')
})

test('先勾两款选甲，再勾第三款选乙，按产品明细记录且不覆盖前两款', () => {
  const rows = ref([item(1), item(2)])
  const plan = useTechnicalDispatchPlan(rows)
  plan.assignPending(a)
  assert.equal(plan.pending.value.length, 0)
  rows.value = [...rows.value, item(3)]
  assert.deepEqual(plan.pending.value, [item(3)])
  plan.assignPending(b)
  assert.deepEqual(rows.value.map(row => plan.ownerOf(row).userId), [51, 51, 52])
  assert.deepEqual(plan.groups.value.map(group => group.count), [2, 1])
  plan.removeOwner(item(2))
  plan.assignPending(b)
  assert.deepEqual(rows.value.map(row => plan.ownerOf(row).userId), [51, 52, 52])
})

test('跨页和清单刷新保留本人所选的产品，取消勾选、换单、换月和清空不带旧分工', () => {
  const rows = ref([item(1)])
  const plan = useTechnicalDispatchPlan(rows)
  plan.assignPending(a)
  rows.value = [item(1), item(25)]
  assert.equal(plan.pending.value.length, 1)
  plan.assignPending(b)
  rows.value = [item(25)]
  rows.value = [item(1), item(25)]
  assert.equal(plan.ownerOf(item(1)), undefined)
  assert.equal(plan.ownerOf(item(25)).userId, b.userId)
  rows.value = [{ ...item(25), oaNo: 'OA-2' }, { ...item(25), accountingMonth: '2027-01' }]
  assert.equal(plan.pending.value.length, 2)
  plan.assignPending(null)
  assert.equal(plan.groups.value.length, 0)
  plan.assignPending(a)
  plan.clear()
  assert.equal(plan.pending.value.length, 2)
})

test('同名按工号区分，同一技术员分次选择后合并计数', () => {
  const rows = ref([item(1)])
  const plan = useTechnicalDispatchPlan(rows)
  plan.assignPending(a)
  rows.value = [...rows.value, item(2)]
  plan.assignPending({ ...a })
  rows.value = [...rows.value, item(3)]
  plan.assignPending({ ...b, name: a.name })
  assert.deepEqual(plan.groups.value.map(group => group.count), [2, 1])
  assert.match(plan.nameOf(a), /1051/)
  assert.match(plan.nameOf(plan.ownerOf(item(3))), /1052/)
})

test('重读同一页只取消失效勾选，保留其他页及同一明细另一月的合法分工', () => {
  const old = pendingItem(322)
  const prior = { ...old, accountingMonth: '2026-11' }
  const submitted = { ...old, taskId: 138, taskStatus: 'SUBMITTED',
    product: { ...old.product, modules: [{ ...old.product.modules[0], moduleStatus: 'SUBMITTED' }] } }
  const another = pendingItem(318)
  assert.deepEqual(outdatedSelections([prior, old, another], [submitted, { ...prior }], 25), [old])
  assert.deepEqual(outdatedSelections([prior, submitted], [{ ...prior }, { ...submitted }], 2), [])
  assert.deepEqual(outdatedSelections([another, prior], [{ ...prior }], 1), [another])
})

test('在办任务仍可沿用原人，只有接收号、负责人或可办操作变化时移除旧勾选', () => {
  const pending = { ...pendingItem(321), taskId: 298, taskStatus: 'PENDING', redispatchRecipientId: 710, assigneeUserId: 51 }
  assert.deepEqual(outdatedSelections([pending], [{ ...pending, taskStatus: 'IN_PROGRESS' }], 1), [])
  for (const change of [{ redispatchRecipientId: 711 }, { assigneeUserId: 52 }, { sourceSystem: 'QUOTE_ADMIN_DIRECT' }]) {
    assert.deepEqual(outdatedSelections([pending], [{ ...pending, ...change }], 1), [pending])
  }
})
