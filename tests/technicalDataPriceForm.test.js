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
async function mount(overrides = {}) {
  const deps = { ...Vue, ...rules, useRoute: () => ({ query: {} }), useRouter: () => ({ push() {} }),
    ElMessage: { warning() {}, success() {} }, showErrorOnce() {},
    fetchTechnicalDataPrice: async () => workspace(), fetchTechnicalDataPriceReferences: async () => [],
    recheckTechnicalDataPrice: async () => workspace(), saveTechnicalDataPrice: async () => workspace(), ...overrides }
  const component = new Function(...Object.keys(deps), script)(...Object.values(deps)); component.render = () => null
  const app = renderer.createApp(component, { productId: 46, editable: true }); const state = app.mount({}).$.setupState
  await Promise.resolve(); await Vue.nextTick(); return { app, state }
}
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
    assert.equal(state.itemEditable, false); state.select(rows[1]); assert.equal(state.itemEditable, true)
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
    assert.equal(state.ownerLabel(state.selected), '待财务补齐供货比率')
    assert.deepEqual(rules.pricePayload(state.drafts, data.requirements.items, 2, 'v2').items, [])
  } finally { app.unmount() }
})

test('资料刷新沿用当前物料选择和未保存缓冲，同时展示新公共价格', async () => {
  let latest = workspace()
  const { app, state } = await mount({ fetchTechnicalDataPrice: async () => latest })
  try {
    state.select(rows[1]); state.changeMode('FIXED'); state.draft.unitPrice = '7.123456789'
    latest = { ...workspace(), requirements: { fingerprint: 'new', items: [rows[0], { ...rows[1], status: 'AVAILABLE', unitPrice: 5 }] } }
    await state.refresh()
    assert.equal(state.selectedKey, 'B'); assert.equal(state.selected.status, 'AVAILABLE'); assert.equal(state.itemEditable, false)
    assert.equal(state.draft.unitPrice, '7.123456789')
  } finally { app.unmount() }
})
