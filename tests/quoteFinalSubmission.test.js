import assert from 'node:assert/strict'
import { test } from 'node:test'
import { effectScope, ref } from 'vue'
import { canPickCost, repricingReminder, submissionCounts, useQuoteFinalSubmission, submissionProducts } from '../src/composables/useQuoteFinalSubmission.js'
const flush = () => new Promise(resolve => setImmediate(resolve))
const pending = () => { let resolve, reject; const promise = new Promise((ok, no) => { resolve = ok; reject = no }); return { promise, resolve, reject } }
const ready = { status: 'READY', canHandle: true, canConfirm: true, periodMonth: '2026-09', fingerprint: 'a'.repeat(64), costs: [{ itemId: 1, totalCost: '152.503400', status: 'READY' }] }
test('上期四款已交，五款按新价重算后只允许原报价员重交，待交数按本期计算', () => {
  const state = { ...ready, status: 'PARTIAL', personalSelection: true, totalProducts: 5, readyProducts: 0,
    repricing: { closedMonth: '2026-08', closedProducts: 4, previousItemIds: [1,2,3,4] },
    resubmittableItemIds: [1,2,3,4], costs: [1,2,3,4,5].map(itemId => ({ itemId, status: 'READY' })) }
  assert.match(repricingReminder(state), /2026-08.*4\/5.*2026-09.*整单核算.*全部 5 款/)
  assert.match(repricingReminder(state), /上期已交/)
  assert.doesNotMatch(repricingReminder({ ...state, repricing: { ...state.repricing, previousItemIds: [] } }), /上期已交/)
  assert.match(repricingReminder({ ...state, readyProducts: 1 }), /本月已核算 1\/5 款/)
  state.readyProducts = 5
  assert.match(repricingReminder(state), /5 款新成本待提交/)
  const other = { ...state, resubmittableItemIds: [] }
  assert.equal(canPickCost(other,1), false)
  assert.equal(canPickCost(other,5), true)
  assert.throws(() => submissionProducts(other, new Set(['1']), {}), /原报价员/)
  const products = submissionProducts(state,new Set(['1','2','3','4','5']),{})
  assert.deepEqual(submissionCounts(state, products), { remaining: 0, repeated: 4, added: 1 })
  state.costs[0].submittedDivisions = ['原部门']
  assert.deepEqual(submissionCounts(state, products.slice(0,2)), { remaining: 3, repeated: 2, added: 0 })
  assert.equal(repricingReminder(ready), '')
})
function harness(api) {
  const scope = effectScope(), oaNo = ref('A')
  const panel = scope.run(() => useQuoteFinalSubmission(oaNo, api))
  return { scope, oaNo, ...panel, submit: (confirm = async () => '报价已复核') => panel.submit(confirm) }
}
test('调价后旧提交不计为新成本，一款都没出时不能发 OA', async () => {
  const state = { ...ready, status: 'PARTIAL', submissionId: 11, resubmittableItemIds: [1], readyProducts: 0,
    repricing: { closedMonth: '2026-08', closedProducts: 1, previousItemIds: [1] } }
  const h = harness({ fetch: async () => state, submit: () => assert.fail('不能重发旧成本') })
  await flush()
  assert.equal(h.canSubmit.value, false)
  assert.equal(await h.submit(), null)
  h.scope.stop()
})
test('调价切月后同一条提交记录也要清空上月勾选、评审意见和有效期', async () => {
  let state = { ...ready, status: 'PARTIAL', personalSelection: true, submissionId: 12,
    resubmittableItemIds: [1], validityMonths: [1, 3, 6],
    costs: [{ ...ready.costs[0], submittedDivisions: ['电子产品事业部'], validMonth: 3 }] }
  const h = harness({ fetch: async () => state, submit: async () => { throw Error('网络中断') } })
  await flush()
  h.select(1, true)
  await assert.rejects(h.submit(() => '上月评审'), /网络中断/)
  state = { ...state, periodMonth: '2026-10', fingerprint: 'b'.repeat(64), costs: ready.costs }
  await h.refresh()
  assert.equal(h.selected.value.size, 0)
  assert.deepEqual(h.months.value, {})
  h.select(1, true)
  h.months.value[1] = 1
  await h.submit((_, rows, draft) => { assert.equal(draft, ''); return null })
  h.scope.stop()
})
test('整单或勾选提交都需要本人填写意见，空白和超长不发送，取消不清选择', async () => {
  for (const personalSelection of [true, false]) {
    const state = { ...ready, personalSelection, validityMonths: [1, 3, 6] }
    const requests = []
    const h = harness({ fetch: async () => state, submit: async (_, body) => {
      requests.push(body)
      return { ...state, status: 'SUBMITTED', canConfirm: false }
    } })
    await flush()
    h.select(1, true)
    h.months.value[1] = 6
    await h.submit(() => null)
    for (const input of ['', ' 　\t\n\u00a0\ufeff']) await assert.rejects(h.submit(() => input), /请填写评审意见/)
    await assert.rejects(h.submit(() => '评'.repeat(201)), /200 字/)
    assert.equal(requests.length, 0)
    const text = '评'.repeat(199) + '📌'
    await h.submit(() => '  ' + text + '　')
    assert.equal(requests[0].remark, text)
    assert.deepEqual(requests[0].products, [{ itemId: 1, validMonth: 6 }])
    h.scope.stop()
  }
})
test('三款共用一条评审意见。网络重试原文沿用编号，改意见换编号，切单不带入', async () => {
  const state = { ...ready, costs: [1, 2, 3].map(itemId => ({ ...ready.costs[0], itemId })) }
  const requests = []
  const h = harness({ fetch: async () => state, submit: async (_, body) => {
    requests.push(body)
    throw Error('网络中断')
  } })
  await flush()
  const first = '核对过运费\n请审批'
  for (const [draft, input] of [['', first], [first, first + '  '], [first, '更正运费后请审批']]) {
    await assert.rejects(h.submit((_, products, initial) => {
      assert.equal(initial, draft)
      assert.deepEqual(products, [{ itemId: 1 }, { itemId: 2 }, { itemId: 3 }])
      return input
    }), /网络中断/)
  }
  assert.equal(requests[0].remark, first)
  assert.equal(requests[0].requestKey, requests[1].requestKey)
  assert.notEqual(requests[1].requestKey, requests[2].requestKey)
  h.oaNo.value = 'B'
  await flush()
  await h.submit((_, products, initial) => { assert.equal(initial, ''); return null })
  assert.equal(requests.length, 3)
  h.scope.stop()
})
test('无办理权限不能确认，整单也须明确确认且弹窗期间防重', async () => {
  let data = { ...ready, canHandle: false }
  const h = harness({ fetch: async () => data, submit: async () => assert.fail('不允许发送') })
  await flush()
  assert.equal(h.canSubmit.value, false)
  await h.submit(() => assert.fail('只读不弹确认框'))
  data = ready
  await h.refresh()
  const dialog = pending()
  const first = h.submit(() => dialog.promise)
  assert.equal(h.canSubmit.value, false)
  await h.submit(() => assert.fail('不要重复确认'))
  dialog.resolve(null)
  await first
  assert.equal(h.canSubmit.value, true)
  h.scope.stop()
})
test('金额保持字符串精度，读取和刷新不发送 OA，双击仅提交一次', async () => {
  const sent = pending(), requests = []
  const h = harness({ fetch: async () => ready, submit: async (oaNo, body) => { requests.push({ oaNo, body }); return sent.promise } })
  await flush(); await h.refresh(); assert.equal(requests.length, 0)
  assert.equal(h.costsByItem.value.get('1').totalCost, '152.503400')
  const first = h.submit(); assert.equal(h.canSubmit.value, false); await h.submit(); assert.equal(requests.length, 1)
  assert.equal(requests[0].body.fingerprint, ready.fingerprint)
  sent.resolve({ ...ready, status: 'SUBMITTED', canConfirm: false }); await first
  await h.submit(); assert.equal(requests.length, 1); h.scope.stop()
})
test('部分核算保留已有成本，点击时不发送未完成的整单', async () => {
  let calls = 0
  const h = harness({ fetch: async () => ({ ...ready, canConfirm: false, status: 'NOT_READY', readyProducts: 1, totalProducts: 2 }), submit: async () => { calls++ } })
  await flush(); assert.equal(h.costsByItem.value.size, 1); await h.submit(); assert.equal(calls, 0); h.scope.stop()
})
test('响应丢失后状态未知，刷新和重复点击不能重发', async () => {
  let calls = 0, lost = false
  const h = harness({ fetch: async () => lost ? { ...ready, status: 'UNKNOWN', canConfirm: false } : ready, submit: async () => { calls++; lost = true; throw Error('连接中断') } })
  await flush(); await assert.rejects(h.submit()); await h.refresh(); await h.submit(); assert.equal(calls, 1); assert.equal(h.state.value.status, 'UNKNOWN'); h.scope.stop()
})
test('明确拒绝后新点击有新请求编号', async () => {
  const keys = []
  const h = harness({ fetch: async () => ready, submit: async (_, body) => { keys.push(body.requestKey); return { ...ready, status: 'REJECTED' } } })
  await flush(); await h.submit(); await h.submit(); assert.equal(keys.length, 2); assert.notEqual(keys[0], keys[1]); h.scope.stop()
})
test('切换单据忽略迟到的原单回执', async () => {
  const sent = pending()
  const h = harness({ fetch: async () => ready, submit: () => sent.promise })
  await flush(); const first = h.submit(); await flush(); assert.equal(h.sending.value, true); h.oaNo.value = 'B'; await flush()
  sent.resolve({ ...ready, status: 'SUBMITTED', canConfirm: false }); assert.equal(await first, null)
  assert.equal(h.state.value.status, 'READY'); assert.equal(h.sending.value, false); h.scope.stop()
})
test('读取失败清空旧成本，点击提交不沿用过期金额', async () => {
  let fail = false
  const h = harness({ fetch: async () => { if (fail) throw Error('读取失败'); return ready }, submit: async () => {} })
  await flush(); fail = true; await h.refresh(); assert.equal(h.costsByItem.value.size, 0); assert.equal(h.canSubmit.value, false); h.scope.stop()
})

test('有效期必须本人逐行选择，原单字段和已有金额均不作为默认选项', async () => {
  const current = { ...ready, validityMonths: [1, 3, 6], costs: [
    { ...ready.costs[0], sourceRowIndex: 9, productCode: 'ABC', validMonth: 6 },
    { ...ready.costs[0], sourceRowIndex: 11, itemId: 2 },
  ] }
  const requests = []
  const h = harness({ fetch: async () => current, submit: async (_, body) => {
    requests.push(body)
    return { ...current, status: 'SUBMITTED', canConfirm: false }
  } })
  await flush()
  await assert.rejects(h.submit(), /第 9 行（ABC）请选择成本有效期/)
  h.months.value[1] = 3
  h.months.value[2] = 4
  await assert.rejects(h.submit(), /第 11 行请选择成本有效期/)
  assert.equal(requests.length, 0)
  h.months.value[2] = 1
  await h.refresh()
  await h.submit()
  assert.deepEqual(requests[0].products, [{ itemId: 1, validMonth: 3 }, { itemId: 2, validMonth: 1 }])
  assert.deepEqual(h.months.value, {})
  h.scope.stop()
})

test('多事业部保留勾选，未核算的同事产品不阻止本人提交，取消提醒时不发送', async () => {
  const current = { ...ready, multiDivision: true, currentDivisions: ['电子产品事业部'], nextQuoters: ['胡颖岚'],
    validityMonths: [1,3,6], costs: [
      { ...ready.costs[0], sourceRowIndex: 2 },
      { ...ready.costs[0], itemId: 2, status: 'NOT_READY', sourceRowIndex: 4 },
      { ...ready.costs[0], itemId: 3, submittedDivisions: ['商用部品事业部'], validMonth: 3, sourceRowIndex: 5 },
    ] }
  const requests = []
  const h = harness({ fetch: async () => current, submit: async (_, body) => {
    requests.push(body)
    return { ...current, status: 'PARTIAL', canConfirm: false }
  } })
  await flush()
  await assert.rejects(h.submit(), /请勾选/)
  h.select(2, true)
  await assert.rejects(h.submit(), /第 4 行尚未完成核算/)
  h.select(2, false)
  h.select(1, true)
  h.months.value[1] = 6
  await h.refresh()
  await h.submit(async () => null)
  assert.equal(requests.length, 0)
  await h.submit(async (state, products) => {
    assert.equal(state.nextQuoters[0], '胡颖岚')
    assert.equal(products.length, 1)
    return '本人产品已复核'
  })
  assert.deepEqual(requests[0].products, [{ itemId: 1, validMonth: 6 }])
  assert.equal(h.selected.value.size, 0)
  h.scope.stop()
})

test('新品没有有效期。最后一位必须选齐剩余产品，跳过已转交的产品', () => {
  const state = { ...ready, multiDivision: true, nextQuoters: [], validityMonths: [], costs: [
    { ...ready.costs[0], submittedDivisions: ['电子产品事业部'] },
    { ...ready.costs[0], itemId: 2 }, { ...ready.costs[0], itemId: 3 },
  ] }
  assert.throws(() => submissionProducts(state, new Set(['2']), {}), /所有剩余产品/)
  assert.deepEqual(submissionProducts(state, new Set(['3', '2']), {}), [{ itemId: 2 }, { itemId: 3 }])
})

test('切换报价单清空勾选和月份。旧确认框无法向新单发送产品', async () => {
  const choice = pending()
  const current = { ...ready, multiDivision: true, nextQuoters: [], validityMonths: [1,3,6] }
  const h = harness({ fetch: async () => current, submit: async () => assert.fail('不应发送') })
  await flush()
  h.select(1,true)
  h.months.value[1] = 3
  const submission = h.submit(() => choice.promise)
  h.oaNo.value = 'B'
  await flush()
  choice.resolve('原单意见')
  await assert.rejects(submission, /已变化/)
  assert.deepEqual(h.months.value, {})
  assert.equal(h.selected.value.size, 0)
  h.scope.stop()
})

test('returned quote can submit existing costs without recalculation', async () => {
  const requests = []
  const state = { ...ready, status: 'RETURNED', readyProducts: 1, totalProducts: 1 }
  const h = harness({ fetch: async () => state, submit: async (_, body) => {
    requests.push(body)
    return { ...state, status: 'SUBMITTED', canConfirm: false }
  } })
  await h.refresh()
  assert.equal(h.canSubmit.value, true)
  await h.submit()
  assert.equal(requests.length, 1)
  assert.equal(requests[0].fingerprint, state.fingerprint)
  assert.equal(h.canSubmit.value, false)
  h.scope.stop()
})

test('家用单由本人勾选四款，不代交另外六款，不要求下一位报价员', async () => {
  const current = { ...ready, personalSelection: true, multiDivision: false, nextQuoters: [], validityMonths: [1,3,6],
    costs: Array.from({ length: 10 }, (_, i) => ({ itemId: i + 1, sourceRowIndex: i * 2 + 1,
      status: i < 4 ? 'READY' : 'NOT_READY' })) }
  const sent = []
  const h = harness({ fetch: async () => current, submit: async (_, body) => {
    sent.push(body.products)
    return { ...current, status: 'PARTIAL', canHandle: false, canConfirm: false }
  } })
  await flush()
  await assert.rejects(h.submit(), /请勾选/)
  for (const id of [1,2,3,4]) h.select(id, true)
  await assert.rejects(h.submit(), /第 1 行请选择成本有效期/)
  h.months.value = { 1: 1, 2: 3, 3: 3, 4: 6 }
  h.select(7, true)
  await assert.rejects(h.submit(), /第 13 行尚未完成核算/)
  h.select(7, false)
  await h.submit(() => null)
  assert.equal(sent.length, 0)
  await h.submit()
  await h.submit()
  assert.deepEqual(sent, [[{ itemId: 1, validMonth: 1 }, { itemId: 2, validMonth: 3 },
    { itemId: 3, validMonth: 3 }, { itemId: 4, validMonth: 6 }]])
  h.scope.stop()
})

const partial = { ...ready, status: 'PARTIAL', canHandle: false, canConfirm: false, personalSelection: true,
  submissionId: 31, resubmittableItemIds: [7, 9], validityMonths: [1, 3, 6], costs: [
    { ...ready.costs[0], itemId: 3, sourceRowIndex: 3 },
    { ...ready.costs[0], itemId: 5, sourceRowIndex: 5, submittedDivisions: ['其他事业部'], validMonth: 1 },
    { ...ready.costs[0], itemId: 7, sourceRowIndex: 7, submittedDivisions: ['本人事业部'], validMonth: 6 },
    { ...ready.costs[0], itemId: 9, sourceRowIndex: 9, submittedDivisions: ['本人事业部'], validMonth: 6 },
  ] }

test('本人已交和漏选产品可合并提交，预填原有效期，只发勾选行和本次新意见', async () => {
  const requests = []
  const h = harness({ fetch: async () => partial, submit: async (_, body) => {
    requests.push(body)
    return { ...partial, submissionId: 32, fingerprint: 'b'.repeat(64), status: 'SUBMITTED' }
  } })
  await flush()
  assert.equal(h.canSubmit.value, true)
  assert.deepEqual(h.months.value, { 7: 6, 9: 6 })
  await assert.rejects(h.submit(), /请勾选/)
  h.select(5, true)
  await assert.rejects(h.submit(), /请勾选/)
  h.select(7, true)
  h.select(3, true)
  await assert.rejects(h.submit(), /第 3 行请选择成本有效期/)
  h.months.value[3] = 1
  h.months.value[7] = 3
  await assert.rejects(h.submit(() => '  '), /评审意见/)
  await h.submit((_, products, draft) => { assert.equal(draft, ''); return '复核补交' })
  assert.equal(requests.length, 1)
  assert.equal(requests[0].resubmitOf, 31)
  assert.equal(requests[0].remark, '复核补交')
  assert.deepEqual(requests[0].products, [{ itemId: 3, validMonth: 1 }, { itemId: 7, validMonth: 3 }])
  assert.equal(h.selected.value.size, 0)
  await assert.rejects(h.submit(), /请勾选/)
  h.scope.stop()
})

test('再次提交被拒保留选择和意见，重新确认后使用新编号，未知结果不自动重发', async () => {
  const requests = []
  const h = harness({ fetch: async () => partial, submit: async (_, body) => {
    requests.push(body)
    return requests.length === 1 ? { ...partial, error: 'OA 明确拒绝' } : { ...partial, status: 'UNKNOWN' }
  } })
  await flush()
  h.select(9, true)
  await h.submit(() => '再核对')
  assert.equal(h.selected.value.has('9'), true)
  await h.submit((_, products, draft) => { assert.equal(draft, '再核对'); return draft })
  assert.notEqual(requests[0].requestKey, requests[1].requestKey)
  assert.deepEqual(requests[1].products, [{ itemId: 9, validMonth: 6 }])
  await h.submit()
  assert.equal(requests.length, 2)
  assert.equal(h.canSubmit.value, false)
  h.scope.stop()
})

test('再次提交整单中的一款，不自动带上其他款，多事业部只按补交数量扣减剩余款数', () => {
  const state = { ...partial, personalSelection: false, status: 'SUBMITTED', costs: partial.costs.slice(1) }
  assert.deepEqual(submissionProducts(state, new Set(['7']), { 7: 6 }), [{ itemId: 7, validMonth: 6 }])
  const multi = { ...partial, personalSelection: false, multiDivision: true, nextQuoters: ['另一人'] }
  assert.deepEqual(submissionProducts(multi, new Set(['7']), { 7: 1 }), [{ itemId: 7, validMonth: 1 }])
  assert.throws(() => submissionProducts(multi, new Set(['3','7']), { 3: 6, 7: 1 }), /剩余产品不足/)
})

test('家用单即使都算好了，也只提交本人勾选的未交产品', () => {
  const current = { ...ready, personalSelection: true, multiDivision: false, validityMonths: [1,3,6], costs: [
    { ...ready.costs[0], submittedDivisions: ['电子产品事业部'], validMonth: 1 },
    { ...ready.costs[0], itemId: 2 }, { ...ready.costs[0], itemId: 3 },
  ] }
  assert.deepEqual(submissionProducts(current, new Set(['1','3']), { 2: 1, 3: 6 }), [{ itemId: 3, validMonth: 6 }])
})
