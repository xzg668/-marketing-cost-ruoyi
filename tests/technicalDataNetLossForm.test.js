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
async function mount(search) {
  const deps = { ...Vue, ...rules, ElMessage: { warning() {}, success() {} }, showErrorOnce() {},
    fetchTechnicalDataNetLoss: async () => ({ editable: true, expectedVersion: 0, content: null, issues: [] }),
    fetchTechnicalDataNetLossReferences: search, saveTechnicalDataNetLoss: async () => ({}) }
  const component = new Function(...Object.keys(deps), script)(...Object.values(deps));component.render = () => null
  const app = renderer.createApp(component, { productId: 46, editable: true });const state = app.mount({}).$.setupState
  await Promise.resolve();await Vue.nextTick();return { app, state }
}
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
