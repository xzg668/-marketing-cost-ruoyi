import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileScript, parse } from '@vue/compiler-sfc'
import * as Vue from 'vue'
import { sheetRowCells } from '../src/utils/jjbSheet.js'

const version = 'COST-TEST-V2'
const product = { itemId: 91, productCode: 'TEST-A', month: '2026-12' }
const cms = { cmsAmount: 5.123456, cmsAmountText: '5.123456', cmsPeriod: '2026-01', cmsChangeId: 42 }

test('只有直接人工金额右边的空格可去补录，保留原金额和 CMS 期间', () => {
  const row = { kind: 'COST', code: 'DIRECT_LABOR', amount: '5.123456', cmsSourceNote: 'CMS 2026-01' }
  const cells = (changes, code = 'ORDINARY') => sheetRowCells({ ...row, ...changes }, { code }, 0)
  const direct = cells()
  assert.deepEqual(direct.filter(c => c.directWage).map(c => c.column), [7])
  assert.equal(direct[6].value, '5.123456')
  assert.equal(direct[15].value, 'CMS 2026-01')
  assert.ok(cells({ amount: '0.000000' })[7].directWage)
  for (const changes of [{ code: 'INDIRECT_LABOR' }, { code: 'LOSS' }, { kind: 'PART' },
    { remark: 'OEM 压缩机按整机取价，本项不计' }, { grossWeight: '6.4' }]) {
    assert.equal(cells(changes).some(c => c.directWage), false)
  }
  assert.equal(cells({}, 'HISTORICAL_DETAIL').some(c => c.directWage), false)
})

const file = new URL('../src/components/FinanceDirectWageEditor.vue', import.meta.url)
const script = compileScript(parse(readFileSync(file, 'utf8')).descriptor, { id: 'wage-entry' })
  .content.replace(/^import .+ from .+$/gm, '').replace('export default', 'return')
const renderer = Vue.createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null })
function mount(t, options = {}) {
  const actor = Vue.reactive({ userId: 13, roles: ['finance_reviewer'], permissions: ['ingest:quote:list'], businessUnitType: 'COMMERCIAL', ...options.actor })
  const calls = []
  const request = async (path, config) => {
    calls.push({ path, ...config })
    if (config.method === 'POST') {
      if (options.conflict) throw Error('工资来源或补录记录已更新')
      return {}
    }
    return options.current ?? cms
  }
  const { computed, ref, watch, onBeforeUnmount, nextTick } = Vue
  const deps = { computed, ref, watch, onBeforeUnmount, nextTick, useUserStore: () => actor, request, ElMessage: { success() {} }, ElDialog: {} }
  const editor = new Function(...Object.keys(deps), script)(...Object.values(deps))
  editor.render = () => null
  const app = renderer.createApp(editor, { ...product, sheetVersion: version, ...options.props })
  const state = app.mount({}).$.setupState
  t.after(() => app.unmount())
  return { actor, calls, state }
}

test('打开成本表不查现价，财务只填金额按本产品年度保存，对照当前 CMS 并留下可修改的依据', async t => {
  const { calls, state } = mount(t)
  assert.equal(calls.length, 0)
  await state.load()
  assert.equal(state.amount, '')
  assert.match(state.note, /COST-TEST-V2/)
  state.amount = '6.125000'
  await state.save()
  assert.equal(calls.length, 2)
  const post = calls[1]
  assert.equal(post.path, '/api/v1/quote-items/91/finance-direct-wage')
  assert.deepEqual(post.params, { productCode: 'TEST-A', year: 2026 })
  assert.deepEqual(post.body, { amount: '6.125000', note: post.body.note, expectedRevision: 0,
    expectedCmsAmount: '5.123456', expectedCmsChangeId: 42 })
  assert.match(post.body.note, /COST-TEST-V2/)
  assert.equal(state.open, false)
})

test('原入口说明仍由本人填写，缺 CMS 时保留年度补录、零值及修订号', async t => {
  const { state, calls } = mount(t, { props: { sheetVersion: undefined },
    current: { cmsAmount: null, entry: { revision: 4, amountText: '5.250000', note: '原说明' } } })
  await state.load()
  assert.equal(state.note, '原说明')
  state.amount = '0'
  state.note = ' 本年人工免收 '
  await state.save()
  assert.deepEqual(calls[1].body, { amount: '0', note: '本年人工免收', expectedRevision: 4 })
})

test('保留并发校验，保存冲突不关闭，不重复提交，不触发核算', async t => {
  const { state, calls } = mount(t, { conflict: true, current: { ...cms, correction: { active: true, revision: 8, amountText: '4.300000', note: '上次核对' } } })
  await state.load()
  assert.equal(state.amount, '4.300000')
  state.note = '临时工资'
  state.amount = '4.50'
  await Promise.all([state.save(), state.save()])
  assert.equal(calls.length, 2)
  assert.equal(calls[1].body.note, '临时工资')
  assert.equal(calls[1].body.expectedRevision, 8)
  assert.match(state.error, /已更新/)
  assert.equal(state.open, true)
})

test('无报价查看权限、角色不符和虚拟编码不显示入口，切换用户丢弃旧回复', async t => {
  for (const options of [{ actor: { permissions: [] } }, { actor: { roles: ['bu_director'] } },
    { props: { productCode: 'MODEL:ABC' } }]) {
    assert.ok(!mount(t, options).state.visible)
  }
  const { state, actor } = mount(t, { actor: { roles: ['bu_staff'] } })
  assert.ok(state.visible)
  const pending = state.load()
  actor.userId = 14
  await pending
  assert.equal(state.open, false)
  assert.equal(state.state, null)
})
