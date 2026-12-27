import test from 'node:test'
import assert from 'node:assert/strict'
import { feeEntryRoute } from '../src/utils/quoteProductFeeEntry.js'

const identity = { oaNo: 'OA-A', oaFormItemId: 91, versionId: 114, pricingMonth: '2026-12', monthly: false }
const code = 'OTHER_EXP_TECH_CERTIFICATION'
test('从见机表进入同单同产品同月同版本的单项费用，复制地址可重复打开', () => {
  const target = feeEntryRoute(identity, code)
  assert.deepEqual(target, { name: 'quote-product-fee', params: { oaNo: 'OA-A', itemId: '91', feeCode: code },
    query: { pricingMonth: '2026-12', versionId: '114' } })
})
test('普通使用月价的当前报价仍可进入，缺少范围的快照不能生成补录地址', () => {
  assert.deepEqual(feeEntryRoute({ ...identity, monthly: true }, code), feeEntryRoute(identity, code))
  for (const invalid of [{ versionId: null }, { oaFormItemId: 0 }, { oaNo: '' },
    { pricingMonth: '2026-13' }, { pricingMonth: '2026-7' }, { pricingMonth: ['2026-12'] }, { versionId: ['114'] }]) {
    assert.equal(feeEntryRoute({ ...identity, ...invalid }, code), null)
  }
  assert.equal(feeEntryRoute(identity, 'toString'), null)
})

test('仅当前可办理的快照显示补录，迟到的权限结果不能覆盖另一产品', async () => {
  const { effectScope, ref, nextTick } = await import('vue')
  const { useProductFeeAccess } = await import('../src/composables/useProductFeeAccess.js')
  const active = ref(false), current = ref(identity), pending = []
  const scope = effectScope()
  const allowed = scope.run(() => useProductFeeAccess(() => active.value, () => current.value,
    (...args) => new Promise(resolve => pending.push({ args, resolve }))))
  assert.equal(pending.length, 0)
  active.value = true
  assert.deepEqual(pending[0].args, ['OA-A', '91', { pricingMonth: '2026-12', versionId: '114' }])
  current.value = { ...identity, oaFormItemId: 92 }
  pending[0].resolve({ available: true })
  await nextTick()
  assert.equal(allowed.value, false)
  pending[1].resolve({ available: true })
  await nextTick()
  assert.equal(allowed.value, true)
  active.value = false
  assert.equal(allowed.value, false)
  scope.stop()
})

test('费用页返回同一产品的核算页，只展示结果且保留费用适用月份', async () => {
  const { feeReturnRoute } = await import('../src/utils/quoteProductFeeEntry.js')
  assert.deepEqual(feeReturnRoute(identity), { name: 'ingest-quote-product-costing', params: { oaNo: 'OA-A', itemId: '91' },
    query: { tab: 'COST_RUN', productFeeMonth: '2026-12' } })
})

test('见机表授权后在四个毛重格显示补录，打开旧版仍显示原金额、小计和两项成本', async () => {
  const { readFileSync } = await import('node:fs')
  const { parse } = await import('@vue/compiler-sfc')
  const { compile, createSSRApp } = await import('vue')
  const { renderToString } = await import('@vue/server-renderer')
  const { sheetRowCells, rowBasis, savedMoney } = await import('../src/utils/jjbSheet.js')
  const descriptor = parse(readFileSync(new URL('../src/components/JjbSheet.vue', import.meta.url), 'utf8')).descriptor
  const tpl = descriptor.template.content
  const render = compile('<table>' + tpl.slice(tpl.indexOf('<tbody '), tpl.lastIndexOf('</tbody>') + 8) + '</table>')
  const rows = ['MOULD', 'CERTIFICATION', 'DEPRECIATION', 'TOOLING'].map((suffix, index) =>
    ({ kind: 'FEE', code: 'OTHER_EXP_TECH_' + suffix, name: suffix, key: suffix, amount: index ? null : '0.000000' }))
  rows.push({ kind: 'SUBTOTAL', code: 'PRODUCT_FEES_SUBTOTAL', key: 'subtotal', name: '新品费用小计', amount: '0.000000' })
  async function html(feeAccess, wageVersion = '') {
    return renderToString(createSSRApp({ render,
      components: { FinanceDirectWageEditor: { props: ['itemId', 'productCode', 'month', 'sheetVersion'],
        template: '<button>{{ itemId }}/{{ productCode }}/{{ month }}/{{ sheetVersion }}</button>' } },
      setup: () => ({ groups: [
        { code: 'ORDINARY', rows: [{ kind: 'COST', code: 'DIRECT_LABOR', name: '直接人工工资', amount: '4.250000' }] },
        { code: 'PRODUCT_FEES', rows },
      ], sheet: { identity: { ...identity, productCode: 'TEST-A' }, header: {} },
      inTrial: false, rowBasis, sheetRowCells, savedMoney, numericColumns: new Set(), feeAccess, wageVersion,
      jjbColumns: Array(16), totals: [{ key: 'TOTAL_1', name: '成本1', amount: '85.548432' },
        { key: 'TOTAL_2', name: '成本2', amount: '86.123456' }] }) }))
  }
  const current = await html(true), archived = await html(false)
  const wagesOnly = await html(false, 'COST-V2')
  assert.equal((wagesOnly.match(/data-column="grossWeight"[^>]*><button>91\/TEST-A\/2026-12\/COST-V2/g) || []).length, 1)
  assert.doesNotMatch(wagesOnly, /jjb-fee-link/)
  assert.doesNotMatch(archived, /TEST-A/)
  assert.equal((current.match(/data-column="grossWeight"[^>]*><button[^>]+class="jjb-fee-link"/g) || []).length, 4)
  assert.doesNotMatch(archived, /jjb-fee-link/)
  for (const table of [current, archived]) {
    assert.match(table, /0\.000000/)
    assert.match(table, /85\.548432/)
    assert.match(table, /86\.123456/)
  }
  assert.match(descriptor.styles[0].content, /@media print\s*\{\s*\.jjb-fee-link\s*\{\s*display:\s*none/)
})

test('只有已授权的精确任务、产品和月份能够打开本项产品资料输入框', async () => {
  const { matchesFeeTask, feeTechnicalLocation } = await import('../src/utils/quoteProductFeeEntry.js')
  const work = { taskId: 123, productId: 456, ...identity, feeCode: code }
  const task = { id: 123, oaNo: 'OA-A', accountingMonth: '2026-12', products: [{ id: 456, oaFormItemId: 91 }] }
  assert.equal(matchesFeeTask(work, task), true)
  for (const changed of [{ taskId: 124 }, { productId: 457 }, { oaFormItemId: 92 }, { oaNo: 'OA-B' }, { pricingMonth: '2027-01' }]) {
    assert.equal(matchesFeeTask({ ...work, ...changed }, task), false)
  }
  const target = feeTechnicalLocation(work)
  assert.equal(target.path, '/collaboration/tasks')
  assert.deepEqual(target.query, { oaNo: 'OA-A', oaFormItemId: '91', accountingMonth: '2026-12',
    productFeeCode: code, productFeeVersionId: '114' })
})

test('打开或刷新补录链接只查询，显式开始时防连点，旧产品响应不能更新现页', async () => {
  const { useProductFeeEntry } = await import('../src/composables/useProductFeeEntry.js')
  const { effectScope, ref, nextTick } = await import('vue')
  const target = ref(feeEntryRoute(identity, code)), calls = [], writes = []
  const scope = effectScope()
  const view = scope.run(() => useProductFeeEntry(target, async (...args) => { calls.push(args); return { available: true, action: 'REQUEST' } },
    (...args) => new Promise(resolve => writes.push({ args, resolve }))))
  await nextTick()
  assert.equal(calls.length, 1); assert.equal(writes.length, 0)
  const pending = view.start()
  await view.start()
  assert.equal(writes.length, 1)
  target.value = feeEntryRoute({ ...identity, oaFormItemId: 92 }, code)
  writes[0].resolve({ available: true, action: 'EDIT', taskId: 3, productId: 14 })
  await pending
  assert.equal(view.access.value.action, 'REQUEST')
  await view.reload()
  assert.equal(calls.length, 3); assert.equal(writes.length, 1)
  scope.stop()
})

test('仅真实费用专项 PROFILE 可提交单项费用且不选产品属性，普通补录保持必填', async () => {
  const { isJjbFeeProfile, validateTechnicalDataProfile } = await import('../src/utils/technicalDataWorkbench.js')
  const scope = { modules: [{ moduleType: 'PROFILE', requirementReasonCode: 'JJB_PRODUCT_FEES_REQUESTED' }] }
  const draft = { expectedVersion: 0, unitCertificationFee: '2.300001' }
  assert.equal(isJjbFeeProfile(scope), true)
  assert.equal(validateTechnicalDataProfile(draft, scope), '')
  for (const product of [{}, { modules: [{ moduleType: 'SALARY', requirementReasonCode: 'JJB_PRODUCT_FEES_REQUESTED' }] }])
    assert.match(validateTechnicalDataProfile(draft, product), /请选择产品属性/)
  assert.match(validateTechnicalDataProfile({ ...draft, unitCertificationFee: '-2' }, scope), /认证费/)
})

test('仅发起页的显式点击在目标路由对象消费一次核算意图，刷新或历史返回不触发', async () => {
  const { createRouter, createMemoryHistory } = await import('vue-router')
  const { returnForFeeCosting, takeFeeCostingClick } = await import('../src/utils/quoteProductFeeEntry.js')
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/fees', component: {} }, { path: '/cost/:oaNo/:itemId', name: 'ingest-quote-product-costing', component: {} },
  ] })
  await router.push('/fees')
  await returnForFeeCosting(router, identity, 'admin:COMMERCIAL')
  const entry = router.currentRoute.value
  assert.equal(takeFeeCostingClick({ ...entry }, 'admin:COMMERCIAL'), false)
  assert.equal(takeFeeCostingClick(entry, 'admin:COMMERCIAL'), true)
  assert.equal(takeFeeCostingClick(entry, 'admin:COMMERCIAL'), false)
  await router.push('/fees')
  await returnForFeeCosting(router, identity, 'admin:COMMERCIAL')
  assert.equal(takeFeeCostingClick(router.currentRoute.value, 'other:COMMERCIAL'), false)
  await router.push('/fees')
  const remove = router.beforeEach(() => false)
  await returnForFeeCosting(router, identity, 'admin:COMMERCIAL')
  remove()
  await router.push(entry.fullPath)
  assert.equal(takeFeeCostingClick(router.currentRoute.value, 'admin:COMMERCIAL'), false)
})

test('只读办理显示服务端原因，并进入返回的原任务，其他角色仍按本产品分派', async () => {
  const { feeTechnicalLocation } = await import('../src/utils/quoteProductFeeEntry.js')
  const scope = { ...identity, feeCode: code, taskId: 610 }
  assert.deepEqual(feeTechnicalLocation(scope, 'VIEW').query, {
    oaNo: 'OA-A', oaFormItemId: '91', accountingMonth: '2026-12', productFeeCode: code, productFeeVersionId: '114',
    supplement: '610', module: 'PROFILE',
  })
  assert.equal(feeTechnicalLocation(scope, 'DISPATCH').query.supplement, undefined)
  assert.equal(feeTechnicalLocation({ ...scope, taskId: null }, 'VIEW').query.supplement, undefined)

  const { readFileSync } = await import('node:fs')
  const { parse } = await import('@vue/compiler-sfc')
  const { compile, createSSRApp } = await import('vue')
  const { renderToString } = await import('@vue/server-renderer')
  const template = parse(readFileSync(new URL('../src/pages/QuoteProductFeePage.vue', import.meta.url), 'utf8')).descriptor.template.content
  const section = template.slice(template.indexOf('<p v-if="access.action'), template.indexOf('<div class="fee-actions">'))
  const render = compile(section)
  const reason = '资料已冻结，请通过原技术资料任务退回后办理'
  const view = value => renderToString(createSSRApp({ render, setup: () => ({ access: { action: 'VIEW', reason: value } }) }))
  assert.match(await view(reason), new RegExp(reason))
  assert.match(await view(null), /查看本产品的办理进度/)
})
