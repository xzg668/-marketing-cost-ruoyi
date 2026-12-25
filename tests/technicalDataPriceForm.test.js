import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'
import * as rules from '../src/utils/technicalDataPrice.js'
const { descriptor } = parse(fs.readFileSync(new URL('../src/components/technical-data/TechnicalDataPriceForm.vue', import.meta.url), 'utf8'))
const script = compileScript(descriptor, { id: 'price-form-test' }).content.replace(/^import .+ from .+$/gm, '').replace('export default', 'return')
const renderer = Vue.createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null })
const rows = ['A', 'B'].map(itemKey => ({ itemKey, materialNo: '', specification: `规格${itemKey}`, name: '包装', status: 'MISSING' }))
const workspace = () => ({ editable: true, expectedVersion: 2, owners: [], requirements: { items: rows, fingerprint: 'v2' }, issues: [] })
async function mount(overrides = {}, priceInspection) {
  const deps = { ...Vue, ...rules, useRoute: () => ({ query: {} }), useRouter: () => ({ push() {} }),
    ElMessage: { warning() {}, success() {} }, showErrorOnce() {},
    fetchTechnicalDataPrice: async () => workspace(), fetchTechnicalDataPriceReferences: async () => [],
    recheckTechnicalDataPrice: async () => workspace(), saveTechnicalDataPrice: async () => workspace(), ...overrides }
  const component = new Function(...Object.keys(deps), script)(...Object.values(deps)); component.render = () => null
  const app = renderer.createApp(component, { productId: 46, editable: true, priceInspection }); const state = app.mount({}).$.setupState
  await Promise.resolve(); await Vue.nextTick(); return { app, state }
}
test('价格页按本次 BOM、组织和单位列出手工型号各处的成品用量', async () => {
  const data = workspace()
  data.requirements.items = [{ ...rows[0], materialNo: 'DRAW-P:ABC', unit: '千克', organizationCode: '210' }]
  const part = { materialCode: 'DRAW-P:ABC', unit: '千克', priceOrgCode: '210', qtyPerTop: 0.01 }
  const priceInspection = Vue.reactive({ settlementRows: [part, { ...part, qtyPerTop: 0.2 },
    { ...part, unit: '克' }, { ...part, priceOrgCode: '211' }, { ...part, materialCode: 'DRAW-P:ABCD' }] })
  const { app, state } = await mount({ fetchTechnicalDataPrice: async () => data }, priceInspection)
  try {
    assert.deepEqual(state.selectedQuantities, [0.01, 0.2])
    priceInspection.pending = true
    assert.deepEqual(state.selectedQuantities, [])
    priceInspection.pending = false
    state.workspace.historical = true
    assert.deepEqual(state.selectedQuantities, [])
  } finally { app.unmount() }
})
test('退回包装在价格页只显示本次固定单价，切换时不带入另一行的旧价', async () => {
  const data = workspace()
  data.requirements.items = rows.map(r => ({ ...r, status: 'REVISION' }))
  data.content = { items: rows.map((row, i) => ({ ...row, entryMode: 'FIXED', unitPrice: ['2.9212', '1.2974'][i] })) }
  const demands = [
    { input: { purpose: 'SOLDER' }, entryKey: 'A', uploadedUnitPrice: 999 },
    { input: { purpose: 'PACKAGE' }, entryKey: 'A', revisedUnitPrice: 2.9212, unitPrice: 1.2974 },
    { input: { purpose: 'PACKAGE' }, entryKey: 'B', revisedUnitPrice: 1.2974, unitPrice: 2.9212 },
  ]
  const { app, state } = await mount({ fetchTechnicalDataPrice: async () => data }, { demands })
  try {
    assert.doesNotMatch(descriptor.template.content, /已采用月价|packageTrials/)
    assert.equal(state.draft.unitPrice, '2.9212')
    state.select(data.requirements.items[1])
    assert.equal(state.draft.unitPrice, '1.2974')
  } finally { app.unmount() }
})
test('原价格检查刷新保留当前规格选择、未保存金额及各填写方式缓冲', async () => {
  const { app, state } = await mount()
  try {
    state.select(rows[1]); state.changeMode('FIXED'); state.draft.unitPrice = '12.123456789'
    state.changeMode('MANUAL'); state.draft.formula = 'net_weight + process_fee'; state.draft.parameters.netWeight = '0.25'
    await state.recheck(); assert.equal(state.selectedKey, 'B'); assert.equal(state.draft.formula, 'net_weight + process_fee')
    state.changeMode('FIXED'); assert.equal(state.draft.unitPrice, '12.123456789')
    state.materialKeyword = '规格B'; assert.deepEqual(state.filteredRows.map(x => x.itemKey), ['B'])
    assert.deepEqual(rules.pricePayload(state.drafts, rows, 2, 'v2').items.map(x => x.itemKey), ['A', 'B'])
  } finally { app.unmount() }
})
test('规格来源按完整条目标识匹配，空料号不能把两种规格归到同一办理人', async () => {
  const data = workspace(); data.owners = [{ materialNo: '', itemKey: 'A', productId: 47 }]
  const { app, state } = await mount({ fetchTechnicalDataPrice: async () => data })
  try {
    assert.deepEqual(state.visibleRows.map(x => x.itemKey), ['B']); assert.equal(state.selectedKey, 'B'); assert.equal(state.itemEditable, true)
    state.draft.notes = '保留当前说明'; state.choose({ formula: 'net_weight', parameters: { netWeight: '1' } })
    assert.equal(state.draft.notes, '保留当前说明')
  } finally { app.unmount() }
})
test('旧参考公式查询不能覆盖新查询或提前结束新请求', async () => {
  const pending = new Map(); const { app, state } = await mount({ fetchTechnicalDataPriceReferences: (_id, _by, key) => new Promise(resolve => pending.set(key, resolve)) })
  try {
    state.keyword = 'A'; const a = state.search(); state.keyword = 'B'; const b = state.search()
    pending.get('A')([{ id: 1 }]); await a; assert.equal(state.searching, true); assert.deepEqual(state.references, [])
    pending.get('B')([{ id: 2 }]); await b; assert.deepEqual(state.references, [{ id: 2 }]); assert.equal(state.searching, false)
  } finally { app.unmount() }
})
test('关闭价格页后迟到的检查不能恢复旧产品内容', async () => {
  let resolve; const { app, state } = await mount({ recheckTechnicalDataPrice: () => new Promise(done => { resolve = done }) })
  state.draft.notes = '当前内容'; const pending = state.recheck(); app.unmount()
  resolve({ ...workspace(), content: { items: [{ itemKey: 'A', notes: '迟到的旧内容' }] } }); await pending
  assert.equal(state.draft.notes, '当前内容')
})

test('只有供货比率未齐时不要求技术补价，也不混入价格保存请求', async () => {
  const data = workspace(); data.requirements.items = [{ ...rows[0], status: 'WAIT_FINANCE_RATIO', unitPrice: null }]
  const { app, state } = await mount({ fetchTechnicalDataPrice: async () => data })
  try {
    assert.equal(state.itemEditable, false)
    assert.equal(state.selected, undefined); assert.deepEqual(state.visibleRows, [])
    assert.deepEqual(rules.pricePayload(state.drafts, data.requirements.items, 2, 'v2').items, [])
  } finally { app.unmount() }
})

test('已有公共价格时移出待补，保留输入缓冲并定位下一个缺价', async () => {
  let latest = workspace()
  const { app, state } = await mount({ fetchTechnicalDataPrice: async () => latest })
  try {
    state.select(rows[1]); state.changeMode('FIXED'); state.draft.unitPrice = '7.123456789'
    latest = { ...workspace(), requirements: { fingerprint: 'new', items: [rows[0], { ...rows[1], status: 'AVAILABLE', unitPrice: 5 }] } }
    await state.refresh()
    assert.equal(state.selectedKey, 'A'); assert.deepEqual(state.visibleRows.map(row => row.itemKey), ['A'])
    assert.equal(state.drafts.B.unitPrice, '7.123456789')
  } finally { app.unmount() }
})

test('普通补录入口只列本人可填的缺价和退回项，历史仍可查看提交资料', async () => {
  const statuses = ['MISSING', 'REVISION', 'AVAILABLE', 'WAIT_FINANCE_SOURCE', 'WAIT_FINANCE_RATIO', 'SHARED', 'ASSIGNED', 'ERROR']
  const data = workspace()
  data.requirements.items = statuses.map(status => ({ itemKey: status, status }))
  const { app, state } = await mount({ fetchTechnicalDataPrice: async () => data })
  try {
    assert.deepEqual(state.visibleRows.map(row => row.status), ['MISSING', 'REVISION'])
    state.restore({ ...data, historical: true, content: { items: [{ itemKey: 'archived' }] } })
    assert.equal(state.visibleRows[0].status, 'RECORDED')
  } finally { app.unmount() }
})

test('未填提示按服务器条目标识显示，跳转可穿透左侧搜索且保留另一项输入', async () => {
  const data = { ...workspace(), issuesByItemKey: { B: ['请选择参考公式'] } }
  const { app, state } = await mount({ fetchTechnicalDataPrice: async () => data })
  try {
    state.materialKeyword = '规格A'
    state.drafts.A.notes = '保留'
    assert.deepEqual(state.missingRows.map(({ row }) => row.itemKey), ['B'])
    await state.openMissingRow(state.missingRows[0].row)
    assert.equal(state.selectedKey, 'B')
    assert.equal(state.materialKeyword, '')
    assert.equal(state.drafts.A.notes, '保留')
    const demands = [{ entryKey: 'A', requiresEntry: false, inputIssues: [] }, { entryKey: 'B', requiresEntry: true, inputIssues: ['请填加工费'] },
      { entryKey: 'B', requiresEntry: false, inputIssues: [] }]
    assert.deepEqual(rules.incompletePriceRows(rows, {}, { demands }).map(x => x.problems), [['请填加工费']])
    assert.deepEqual(rules.incompletePriceRows(rows, data.issuesByItemKey, { demands: [demands[2]] }), [])
    assert.equal(rules.incompletePriceRows(rows, data.issuesByItemKey, { pending: true, demands }).length, 1)
    state.restore({ ...data, historical: true })
    assert.equal(state.missingRows.length, 0)
  } finally { app.unmount() }
})
