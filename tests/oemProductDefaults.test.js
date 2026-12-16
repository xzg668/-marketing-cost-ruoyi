import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from '@vue/compiler-sfc'
import { computed, ref } from 'vue'
import { visibleCompositionColumns } from '../src/utils/costAmountComposition.js'

const read = name => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8')
const script = parse(read('pages/OemProductConfigPage.vue')).descriptor.scriptSetup.content
const factory = new Function('computed', 'ref', 'onMounted', 'ElMessage', 'useUserStore',
  'fetchOemProductDefaults', 'updateOemProductDefault', script.replace(/^import .*$/gm, '') +
  'return { load, pageNo, total, rows, saving, visible, draft, changed, edit, save, canEdit, error, loading }')
const api = new Function('request', read('api/oemProductDefaults.js').replace(/^import .*$/gm, '')
  .replaceAll('export const', 'const') + 'return { fetchOemProductDefaults, updateOemProductDefault }')
const row = { id: 17, productCode: 'A-17', oem: true, auxiliaryRequired: false, toolingOverhaulIncluded: false, revision: 7 }
const quoter = { permissions: ['ingest:quote:list', 'base:oem-product:list'], roles: ['bu_staff'] }
const page = ({ user = quoter, fetch = async () => ({ list: [row], total: 1 }), save = async () => {} } = {}) =>
  factory(computed, ref, () => {}, { success() {}, error() {} }, () => user, fetch, save)

test('默认选择只提交三项业务值和打开时的版本，取消 OEM 时恢复两项初始值', async () => {
  const sent = []
  const client = api((path, args) => sent.push([path, args]))
  client.fetchOemProductDefaults({ pageNo: 2, keyword: 'A-17' })
  assert.deepEqual(sent[0], ['/api/v1/oem-product-defaults', { params: { pageNo: 2, keyword: 'A-17' } }])
  const screen = page({ save: client.updateOemProductDefault })
  screen.edit(row)
  await screen.save()
  assert.equal(sent.length, 1)
  screen.draft.value.auxiliaryRequired = true
  assert.equal(row.auxiliaryRequired, false)
  await screen.save()
  assert.deepEqual(sent[1], ['/api/v1/oem-product-defaults/17', { method: 'PUT',
    body: { expectedRevision: 7, oem: true, auxiliaryRequired: true, toolingOverhaulIncluded: false } }])
  assert.equal(screen.visible.value, false)
  screen.edit(row)
  screen.draft.value.oem = false
  await screen.save()
  assert.deepEqual(sent[2][1].body,
    { expectedRevision: 7, oem: false, auxiliaryRequired: false, toolingOverhaulIncluded: true })
})

test('只读角色和缺报价权限的账户不能改默认值，保存中的点击不会重复提交', async () => {
  let count = 0
  const save = async () => { count++ }
  for (const user of [{ ...quoter, roles: ['finance'] }, { ...quoter, permissions: ['base:oem-product:list'] }, quoter]) {
    const screen = page({ user, save })
    screen.edit(row)
    screen.draft.value.toolingOverhaulIncluded = true
    await Promise.all([screen.save(), screen.save()])
    assert.equal(count, user === quoter ? 1 : 0)
  }
})

test('并发修改冲突后关闭旧稿，重新显示服务端结果；普通错误允许保留草稿重试', async () => {
  for (const status of [409, 500]) {
    const screen = page({ save: async () => { throw Object.assign(new Error('未保存'), { httpStatus: status }) } })
    screen.edit(row)
    screen.draft.value.toolingOverhaulIncluded = true
    await screen.save()
    assert.equal(screen.visible.value, status !== 409)
    assert.equal(screen.saving.value, false)
    if (status === 409) assert.equal(screen.rows.value[0].toolingOverhaulIncluded, false)
  }
})

test('后发查询优先，慢查询不会替换新结果', async () => {
  const calls = []
  const screen = page({ fetch: () => new Promise(resolve => calls.push(resolve)) })
  const slow = screen.load(2)
  const fast = screen.load(1)
  calls[1]({ list: [row], total: 1 })
  await fast
  calls[0]({ list: [], total: 0 })
  await slow
  assert.equal(screen.rows.value[0].id, 17)
  assert.equal(screen.pageNo.value, 1)
  assert.equal(screen.total.value, 1)
  assert.equal(screen.loading.value, false)
})

test('费用明细和下载只在保存过工装选择的行展示该字段', () => {
  const columns = item => visibleCompositionColumns({ costCode: 'OVERHAUL', composition: { rows: [item] } })
  assert.deepEqual(columns({ toolingOverhaulIncluded: '否' }), [{ key: 'toolingOverhaulIncluded', label: '是否含有工装大修费' }])
  assert.deepEqual(columns({ manhourRate: '3' }), [{ key: 'manhourRate', label: '工时工资率' }])
})
