import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parse, compileScript } from '@vue/compiler-sfc'
import * as Vue from 'vue'

const file = new URL('../src/components/technical-data/TechnicalCmsProductChoice.vue', import.meta.url)
const script = compileScript(parse(readFileSync(file, 'utf8')).descriptor, { id: 'cms-choice' }).content
  .replace(/^import .+ from .+$/gm, '').replace('export default', 'return')
const renderer = Vue.createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null })
const candidates = ['A','B'].map(materialCode => ({ materialCode, name: '单向阀', model: 'Y', specification: materialCode }))
const initial = { editable: true, revision: 'first', match: { candidates, model: 'Y' } }
async function mount(data, override = {}) {
  const writes = [], changes = []
  const deps = { ...Vue, fetchTechnicalCmsProduct: async () => data, selectTechnicalCmsProduct: async (id, body) => {
    writes.push([id, body])
    return { ...initial, revision: 'second', match: { ...initial.match, selected: body.materialCode } }
  } }
  delete deps['module.exports']
  const component = new Function(...Object.keys(deps), script)(...Object.values(deps))
  component.render = () => null
  const app = renderer.createApp(component, { itemId: 42, month: '2026-12', onSaved: value => changes.push(value), ...override })
  const state = app.mount({}).$.setupState
  await Vue.nextTick()
  return { app, writes, changes, state }
}
test('同型号多料号时没有默认选项，主动选择后按当月版本只写工资和辅料来源', async () => {
  const { app, writes, changes, state } = await mount(initial)
  try {
    assert.equal(state.selected, undefined)
    assert.equal(state.needsChoice, true)
    assert.deepEqual(writes, [])
    await state.choose('B')
    assert.deepEqual(writes, [[42, { materialCode: 'B', accountingMonth: '2026-12', revision: 'first' }]])
    assert.equal(changes.length, 1)
    assert.deepEqual(state.selected, candidates[1])
    assert.equal(state.needsChoice, false)
  } finally { app.unmount() }
})
test('无候选、唯一料号、只读或其他资料未保存时不能改选', async () => {
  for (const [data, disabled] of [[initial, true], [{ ...initial, editable: false }, false],
    [{ ...initial, match: { candidates: [] } }, false], [{ ...initial, match: { candidates: [candidates[0]], selected: 'A' } }, false]]) {
    const { app, state, writes } = await mount(data, { disabled })
    try {
      await state.choose('B')
      assert.deepEqual(writes, [])
    } finally { app.unmount() }
  }
})
