import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'
import * as rules from '../src/utils/technicalDataNetLoss.js'
const { descriptor } = parse(fs.readFileSync(new URL('../src/components/technical-data/TechnicalDataNetLossForm.vue', import.meta.url), 'utf8'))
const script = compileScript(descriptor, { id: 'net-loss-form-test' }).content.replace(/^import .+ from .+$/gm, '').replace('export default', 'return')
const renderer = Vue.createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null })
const reference = code => ({ source: { materialNo: code, rate: .006, status: 'AVAILABLE' }, fingerprint: code })
async function mount(search, overrides = {}) {
  const deps = { ...Vue, ...rules, ElMessage: { warning() {}, success() {} }, showErrorOnce() {},
    fetchTechnicalDataNetLoss: async () => ({ editable: true, expectedVersion: 0, content: null, issues: [] }),
    fetchTechnicalDataNetLossReferences: search, saveTechnicalDataNetLoss: async () => ({}), ...overrides }
  const component = new Function(...Object.keys(deps), script)(...Object.values(deps));component.render = () => null
  const app = renderer.createApp(component, { productId: 46, editable: true });const state = app.mount({}).$.setupState
  await Promise.resolve();await Vue.nextTick();return { app, state }
}
test('已分派后公共零费率到达，预览和保存只确认本产品来源，撤销后不沿用为手填值', async () => {
  const current = { expectedVersion: 3, editable: true, publicFingerprint: 'now', issues: [],
    applicableRate: { status: 'AVAILABLE', sourceType: 'PUBLIC', rate: 0 }, content: { entryMode: 'MANUAL', rate: .003 } }
  const saved = { ...current, expectedVersion: 4, content: { entryMode: 'REFERENCE', rate: 0,
    sourceReference: 'PUBLIC_QUALITY_LOSS_RATE:8', reference: { fingerprint: 'now', source: { rate: 0 } } } }
  let sent
  const { app, state } = await mount(null, {
    fetchTechnicalDataNetLoss: async () => current,
    saveTechnicalDataNetLoss: async (_, data) => { sent = data; return saved }
  })
  try {
    assert.equal(state.needsPublicConfirmation, true)
    const expected = { expectedVersion: 3, entryMode: 'PUBLIC', referenceFingerprint: 'now' }
    assert.deepEqual(state.payload(), expected)
    await state.save(true)
    assert.deepEqual(sent, expected)
    assert.equal(state.needsPublicConfirmation, false)
    state.restore({ ...saved, publicFingerprint: null, applicableRate: { status: 'MISSING' } })
    assert.equal(state.confirmPublic, false)
    assert.equal(state.reference, null)
    assert.equal(state.percent, '')
  } finally { app.unmount() }
})
test('净损失率更换查询条件及查询失败均保留当前已选参考费率', async () => {
  const screen = await mount(async () => { throw new Error('source unavailable') })
  try {
    screen.state.choose(reference('SAVED'));screen.state.keyword = 'NEW';await screen.state.search()
    assert.equal(screen.state.reference.source.materialNo, 'SAVED');assert.equal(screen.state.reference.source.rate, .006)
    assert.equal(screen.state.searching, false)
  } finally { screen.app.unmount() }
})
test('净损失率旧查询晚到不能覆盖新查询结果或结束新查询状态', async () => {
  const pending = new Map();const screen = await mount((_id, _mode, keyword) => new Promise(resolve => pending.set(keyword, resolve)))
  try {
    screen.state.keyword = 'A';const a = screen.state.search();screen.state.keyword = 'B';const b = screen.state.search()
    pending.get('A')([reference('A')]);await a;assert.equal(screen.state.searching, true);assert.deepEqual(screen.state.references, [])
    pending.get('B')([reference('B')]);await b;assert.deepEqual(screen.state.references.map(x => x.source.materialNo), ['B']);assert.equal(screen.state.searching, false)
  } finally { screen.app.unmount() }
})


test('退回未改保留技术费率，已确认的公共来源变动仍需重新保存', async () => {
  const previous = { editable: true, expectedVersion: 3, moduleStatus: 'RETURNED',
    publicFingerprint: 'new', content: { entryMode: 'MANUAL', rate: .005 } }
  const { app, state } = await mount(null, { fetchTechnicalDataNetLoss: async () => previous })
  try {
    assert.equal(state.needsPublicConfirmation, false)
    assert.equal(state.percent, '0.5')
    state.restore({ ...previous, content: { entryMode: 'REFERENCE', sourceReference: 'PUBLIC_QUALITY_LOSS_RATE:8',
      reference: { fingerprint: 'old', source: { rate: 0 } } } })
    assert.equal(state.needsPublicConfirmation, true)
  } finally { app.unmount() }
})
