import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { parse, babelParse, compileScript } from '@vue/compiler-sfc'
import * as Vue from 'vue'
import { drawingRecipeChildIds } from '../src/utils/technicalBomWorkbench.js'

const descriptor = parse(readFileSync(new URL('../src/components/technical-data/TechnicalDataDrawingForm.vue', import.meta.url), 'utf8')).descriptor
const imports = babelParse(descriptor.scriptSetup.content, { sourceType: 'module' }).program.body
  .filter(node => node.type === 'ImportDeclaration').flatMap(node => node.specifiers.map(s => s.local.name))
const script = compileScript(descriptor, { id: 'drawing-current-source' }).content.replace(/^import .* from .*$/gm, '').replace('export default', 'return')
const renderer = Vue.createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null })
const response = materialNo => ({ editable: true, drawingOptions: [{ drawingNo: 'A' }, { drawingNo: 'B' }],
  drawing: { evidence: { drawingNo: 'A' }, nodes: [{ sourceNodeId: 1 }] }, resolutions: [{ sourceNodeId: 1, materialNo }] })
function mount(read, props = {}) {
  const calls = [], deps = { ...Object.fromEntries(imports.map(name => [name, {}])), ...Vue,
    drawingRecipeChildIds, useRouter: () => ({}), showErrorOnce() {}, fetchTechnicalDataDrawing: async (...args) => { calls.push(args); return read(...args) } }
  const component = new Function(...Object.keys(deps), script)(...Object.values(deps));component.render = () => null
  const input = Vue.reactive({ productId: 19, sourceRevision: 'A', ...props });let vm
  const app = renderer.createApp({ setup: () => () => Vue.h(component, { ...input, ref: value => { vm = value } }) });app.mount({})
  return { app, input, calls, get state() { return vm.$.setupState } }
}
const flush = async () => { await Vue.nextTick();await new Promise(resolve => setImmediate(resolve));await Vue.nextTick() }
test('finance resolution updates the original rows while retaining the selected drawing and confirmation input', async () => {
  let value = response(null);const h = mount(() => value)
  try {
    await flush();h.state.drawingNo = 'B';h.state.maintained = true
    value = response('U9-001');h.input.sourceRevision = 'B';await flush()
    assert.equal(h.state.rows[0].currentMaterialNo, 'U9-001');assert.equal(h.state.drawingNo, 'B');assert.equal(h.state.maintained, true)
    const count = h.calls.length;h.input.sourceRevision = 'B';await flush();assert.equal(h.calls.length, count)
  } finally { h.app.unmount() }
})
test('a frozen drawing version does not fetch current source revisions', async () => {
  const h = mount(() => response('SAVED'), { versionId: 9 })
  try { await flush();h.input.sourceRevision = 'B';await flush();assert.deepEqual(h.calls, [[19,9]]);assert.equal(h.state.rows[0].currentMaterialNo, 'SAVED') }
  finally { h.app.unmount() }
})
test('failure retains the last rows and input, and the original read can retry', async () => {
  let fail = false;const h = mount(() => { if (fail) throw Error('unavailable');return response('SAVED') })
  try {
    await flush();h.state.drawingNo = 'B';h.state.maintained = true;fail = true;h.input.sourceRevision = 'B';await flush()
    assert.match(h.state.loadError, /读取失败.*已保留/);assert.equal(h.state.rows[0].currentMaterialNo,'SAVED');assert.equal(h.state.maintained,true)
    fail = false;await h.state.load(true);assert.equal(h.state.loadError,'');assert.equal(h.state.drawingNo,'B')
  } finally { h.app.unmount() }
})
test('an older source response cannot replace newer material resolutions', async () => {
  const pending = [];let hold = false;const h = mount(() => hold ? new Promise(resolve => pending.push(resolve)) : response('INITIAL'))
  try {
    await flush();hold = true;h.input.sourceRevision = 'B';await flush();h.input.sourceRevision = 'C';await flush()
    assert.equal(pending.length,2);pending[1](response('C'));await flush();pending[0](response('B'));await flush()
    assert.equal(h.state.rows[0].currentMaterialNo,'C')
  } finally { h.app.unmount() }
})

test('opening a drawing at a known revision reads its rows once', async () => {
  const h = mount(() => response('001'))
  try {
    await flush()
    assert.deepEqual(h.calls, [[19, undefined]])
  } finally { h.app.unmount() }
})

test('a drawing read started before a raw-material edit cannot replace its open row', async () => {
  let release
  const request = new Promise(resolve => { release = resolve })
  let read = () => response('ORIGINAL')
  const h = mount(() => read())
  try {
    await flush()
    read = () => request
    h.input.sourceRevision = 'B'
    await flush()
    h.input.holdSourceUpdates = true
    h.input.sourceRevision = undefined
    await flush()
    release(response('LATE'))
    await flush()
    assert.equal(h.state.rows[0].currentMaterialNo, 'ORIGINAL')
    read = () => response('LATEST')
    h.input.holdSourceUpdates = false
    h.input.sourceRevision = 'B'
    await flush()
    assert.equal(h.state.rows[0].currentMaterialNo, 'LATEST')
  } finally { h.app.unmount() }
})
