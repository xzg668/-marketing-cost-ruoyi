import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as Vue from 'vue'
import { compileScript, parse } from '@vue/compiler-sfc'

const path = '../src/components/technical-data/TechnicalReferenceSearch.vue'
const { descriptor } = parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const script = compileScript(descriptor, { id: 'reference-search' }).content
  .replace(/^import .+ from .+$/gm, '').replace('export default', 'return')
const renderer = Vue.createRenderer({
  createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null,
})

function mount() {
  const calls = [], messages = [], selected = []
  const load = (term, exact) => new Promise((resolve, reject) => calls.push({ term, exact, resolve, reject }))
  const deps = {
    ref: Vue.ref, shallowRef: Vue.shallowRef, onBeforeUnmount: Vue.onBeforeUnmount, watch: Vue.watch,
    ElMessage: { warning: value => messages.push(value) }, showErrorOnce: error => messages.push(error.message),
  }
  const component = new Function(...Object.keys(deps), script)(...Object.values(deps))
  component.render = () => null
  const app = renderer.createApp(component, { label: '辅料', load, onSelect: row => selected.push(row) })
  const state = app.mount({}).$.setupState
  return { app, state, calls, messages, selected }
}

test('关键词修改可立即重查，慢响应和迟到的错误都不能覆盖当前条件', async () => {
  const { app, state, calls, messages } = mount()
  try {
    state.keyword = '旧'
    const first = state.search(true)
    state.search(true)
    assert.equal(calls.length, 1)
    state.keyword = '乙'
    assert.equal(state.searching, false)
    const second = state.search(true)
    state.keyword = ' 甲 '
    const third = state.search(true)
    assert.equal(calls[2].term, '甲')
    calls[1].reject(Error('迟到'))
    await second
    assert.equal(state.searching, true)
    calls[2].resolve([{ materialNo: '甲' }])
    await third
    calls[0].resolve([{ materialNo: '旧' }])
    await first
    assert.deepEqual(state.results, [{ materialNo: '甲' }])
    assert.equal(state.exact, true)
    assert.deepEqual(messages, [])
  } finally { app.unmount() }
})

test('焊料证据也识别完整型号，查找更多保留原候选，选择后迟到结果不重开表格', async () => {
  const { app, state, calls, selected } = mount()
  try {
    const row = { evidence: { materialNo: '77', model: 'JA-_9' } }
    state.keyword = 'ja-_9'
    const first = state.search(true)
    assert.equal(calls[0].exact, true)
    calls[0].resolve([row])
    await first
    assert.equal(state.exact, true)
    const broad = state.search(false)
    assert.equal(calls[1].exact, false)
    state.choose(row)
    calls[1].resolve([row, { evidence: { materialNo: '88' } }])
    await broad
    assert.equal(state.results, null)
    assert.deepEqual(selected, [row])
  } finally { app.unmount() }
})

test('部分匹配不再显示查找更多，无效输入不发请求，关闭后不报旧请求的错', async () => {
  const { app, state, calls, messages } = mount()
  state.keyword = '  '
  await state.search(true)
  assert.equal(calls.length, 0)
  assert.equal(messages.length, 1)
  state.keyword = 'ABC'
  const first = state.search(true)
  calls[0].resolve([{ materialNo: 'A', model: 'ABC-D' }])
  await first
  assert.equal(state.exact, false)
  const last = state.search(true)
  app.unmount()
  calls[1].reject(Error('关闭后的错误'))
  await last
  assert.equal(messages.length, 1)
})
