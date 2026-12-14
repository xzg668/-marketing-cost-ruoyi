import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { computed, ref, reactive, watch, nextTick } from 'vue'
const source = fs.readFileSync(new URL('../src/components/MaterialSpecialPricePanel.vue', import.meta.url), 'utf8').split('<script setup>')[1].split('</script>')[0].replace(/^import .*$/gm, '')
const pending = () => { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }
function panel(api = {}) {
  const { props, emit, ...overrides } = api
  const user = reactive({ permissions: ['base:material-price-type:edit'], businessUnitType: 'COMMERCIAL' })
  const bindings = { computed, ref, watch, onMounted() {}, onBeforeUnmount() {}, useUserStore: () => user, ElMessage: { success() {} }, defineProps: () => props || {}, defineEmits: () => emit || (() => {}), fetchSpecialPriceRules: async () => [], findSpecialPriceMaterial: async () => [], saveSpecialPriceRule: async () => true, ...overrides }
  return { user, ...new Function(...Object.keys(bindings), `${source}; return { load, edit, lookup, save, rows, form, opened, error, editError, saving }`)(...Object.values(bindings)) }
}
test('迟到的旧查询不能覆盖新筛选结果', async () => {
  const first = pending(), second = pending(); let call = 0
  const p = panel({ fetchSpecialPriceRules: () => (++call === 1 ? first.promise : second.promise) })
  const a = p.load(), b = p.load(); second.resolve([{ materialCode: '339950198' }]); await b
  first.resolve([{ materialCode: '201851022' }]); await a
  assert.equal(p.rows.value[0].materialCode, '339950198')
})
test('改料号后迟到的档案不能填入新物料', async () => {
  const master = pending(); const p = panel({ findSpecialPriceMaterial: () => master.promise })
  p.edit(); p.form.value.materialCode = '201851022'; const reading = p.lookup(); p.form.value.materialCode = '339950198'
  master.resolve([{ materialName: '调理芯片', materialModel: 'SNU529W' }]); await reading
  assert.equal(p.form.value.materialName, '')
})
test('档案型号为空时保持为空，规格正常带出', async () => {
  const p = panel({ findSpecialPriceMaterial: async () => [{ materialName: '信号调理芯片', materialSpec: 'SNU501', materialModel: null }] })
  p.edit(); p.form.value.materialCode = '339950198'; await p.lookup()
  assert.equal(p.form.value.materialModel, ''); assert.equal(p.form.value.materialSpec, 'SNU501')
})
test('保存中重复点击只提交一次，业务单元切换清理旧配置', async () => {
  const response = pending(); let saves = 0
  const p = panel({ saveSpecialPriceRule: () => { ++saves; return response.promise } })
  p.edit(); p.form.value.materialCode = '201851022'; const a = p.save(); await p.save(); assert.equal(saves, 1)
  p.user.businessUnitType = 'HOUSEHOLD'; await nextTick(); assert.equal(p.opened.value, false); assert.equal(p.rows.value.length, 0)
  response.resolve(true); await a; assert.equal(p.saving.value, false)
})
test('只有查看权限不能提交配置', async () => {
  let saves = 0; const p = panel({ saveSpecialPriceRule: async () => { ++saves } })
  p.user.permissions = ['base:material-price-type:list']; p.edit(); p.form.value.materialCode = '201851022'; await p.save()
  assert.equal(saves, 0)
})
test('从取价来源进入时带入料号和组织并指定委外加工费用途', async () => {
  const saved = []
  const p = panel({
    props: { processingFee: { materialCode: '2012300161201', priceOrgCode: '210' } },
    emit() {},
    saveSpecialPriceRule: async (id, body) => saved.push(body),
  })
  p.edit()
  assert.equal(p.form.value.materialCode, '2012300161201')
  assert.equal(p.form.value.priceOrgCode, '210')
  assert.equal(p.form.value.priceUsage, 'OUTSOURCE_PROCESS_FEE')
  await p.save()
  assert.equal(saved.length, 0)
  p.form.value.priceType = 'FIXED'
  await p.save()
  assert.equal(saved[0].priceUsage, 'OUTSOURCE_PROCESS_FEE')
  assert.equal(saved[0].refreshMode, 'LATEST_VALID')
})

test('报价员仅确认当前委外行的询价固定价，不能读写通用价格配置', async () => {
  const sent = []
  let mounted
  const p = panel({
    props: {
      processingFee: { materialCode: '1009000300043', priceOrgCode: '210', materialName: '弹簧-委外加工费',
        processingFeeReview: { confirmedType: 'ORDER', policyVersion: 4, options: [
          { type: 'INQUIRY_FIXED', unitPrice: '2.23', unit: '只', inquiryRuleId: 125 },
        ] } },
      quote: { oaNo: '003', itemId: 1108, periodMonth: '2026-12', bomBuildBatchId: 'build-1' },
    },
    onMounted: fn => { mounted = fn },
    fetchSpecialPriceRules: async () => assert.fail('不能读取财务维护列表'),
    saveSpecialPriceRule: async () => assert.fail('不能使用通用编辑接口'),
    chooseFixedInquiryFee: async (...args) => sent.push(args),
  })
  p.user.permissions = ['ingest:quote:cost-run:execute']
  await mounted()
  assert.equal(p.form.value.priceType, 'ORDER')
  await p.save()
  assert.equal(sent.length, 0)
  p.form.value.priceType = 'INQUIRY_FIXED'
  await p.save()
  assert.deepEqual(sent, [['003', 1108, { materialCode: '1009000300043', priceOrgCode: '210',
    periodMonth: '2026-12', bomBuildBatchId: 'build-1', expectedVersion: 4, inquiryRuleId: 125 }]])
})

test('无固定询价候选或无核算权限时不能通过工作台提交加工费', async () => {
  let mounted
  const props = {
    quote: { oaNo: '003', itemId: 1108, periodMonth: '2026-12', bomBuildBatchId: 'current' },
    processingFee: { materialCode: '1009000300043', priceOrgCode: '210', processingFeeReview: {
      policyVersion: 3, options: [{ type: 'ORDER' }],
    } },
  }
  const p = panel({
    props, onMounted: fn => { mounted = fn },
    chooseFixedInquiryFee: () => assert.fail('不可提交'),
    saveSpecialPriceRule: () => assert.fail('不可改财务配置'),
  })
  p.user.permissions = ['ingest:quote:cost-run:execute']
  await mounted()
  p.form.value.priceType = 'INQUIRY_FIXED'
  await p.save()
  props.processingFee.processingFeeReview.options.push({ type: 'INQUIRY_FIXED', inquiryRuleId: 42 })
  p.user.permissions = ['ingest:quote:list']
  await p.save()
  assert.equal(p.opened.value, true)
})
