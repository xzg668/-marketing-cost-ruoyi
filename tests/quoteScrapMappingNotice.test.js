import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'

const source = fs.readFileSync(new URL('../src/components/quotation/QuoteScrapMappingNotice.vue', import.meta.url), 'utf8')
const { descriptor } = parse(source)
const script = compileScript(descriptor, { id: 'scrap-mapping-notice' }).content
  .replace(/^import .+ from .+$/gm, '').replace('export default', 'return')
const renderer = Vue.createRenderer({
  createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null,
})

test('同料号缺口只提示一次，读取失败保留上次结果，导入后成功复查清除', async () => {
  const code = { sourceNodeId: 1, materialBasis: 'CODE', materialNo: '337106621' }
  const spec = { sourceNodeId: 3, materialBasis: 'SPEC', materialNo: 'SUS301-CSP EH t0.15' }
  let current = [code, { ...code, sourceNodeId: 2 }, spec]
  let recheck, stopped = false, calls = 0
  const deps = {
    ...Vue, startTechnicalSourceRefresh(read) {
      recheck = read
      return { check: read, stop: () => { stopped = true } }
    },
    async fetchQuoteScrapMappingGaps(item, month) {
      calls++
      assert.equal(item, '718'); assert.equal(month, '2026-11')
      if (current instanceof Error) throw current
      return current
    },
  }
  const component = new Function(...Object.keys(deps), script)(...Object.values(deps))
  component.render = () => null
  const app = renderer.createApp(component, { itemId: '718', month: '2026-11', revision: 0 })
  const state = app.mount({}).$.setupState
  await Vue.nextTick()
  assert.deepEqual(state.gaps.map(row => row.materialNo), ['337106621', 'SUS301-CSP EH t0.15'])
  current = Error('来源读取失败'); await recheck()
  assert.equal(state.error, true); assert.equal(state.gaps.length, 2)
  current = []; await recheck()
  assert.equal(state.error, false); assert.equal(state.gaps.length, 0)
  assert.equal(calls, 3)
  app.unmount(); assert.equal(stopped, true)
})
