import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'
import * as solder from '../src/utils/technicalDataSolder.js'

const { descriptor } = parse(fs.readFileSync(new URL('../src/components/technical-data/TechnicalDataSolderForm.vue', import.meta.url), 'utf8'))
const script = compileScript(descriptor, { id: 'solder-form-test' }).content.replace(/^import .+ from .+$/gm, '').replace('export default', 'return')
const renderer = Vue.createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null })
async function mount(inspection, lookup = async () => ({}), content = null, workspace = {}) {
  const deps = { ...Vue, TechnicalReferenceSearch: {}, TechnicalVacuumFields: {}, TechnicalMaterialUpload: {}, readMaterialWorkbook: null, ...solder, ElMessage: { warning() {}, success() {} }, showErrorOnce() {},
    fetchTechnicalDataSolder: async () => ({ editable: true, content, expectedVersion: 0, priceRequirements: [{ materialNo: 'OLD', status: 'MISSING' }], issues: [], ...workspace }),
    fetchTechnicalDataSolderMaterial: lookup, fetchTechnicalDataSolderReferences: async () => [], saveTechnicalDataSolder: async () => ({}) }
  const component = new Function(...Object.keys(deps), script)(...Object.values(deps));component.render = () => null
  const app = renderer.createApp(component, { productId: 46, editable: true, priceInspection: inspection });const instance = app.mount({}).$
  await Promise.resolve();await Vue.nextTick()
  return { app, state: instance.setupState, form: instance.exposed }
}
const demand = (code, status, message = '') => ({ input: { purpose: 'MATERIAL', materialCode: code }, status, message })

test('未选择与明确不需要焊料是不同状态，已保存的零焊料可重开', async () => {
  const screen = await mount()
  try {
    assert.equal(screen.form.canSave.value, false)
    assert.deepEqual(screen.form.getPreviewInputs(), {})
    screen.state.needsSolder = 'NO'
    assert.equal(screen.form.canSave.value, true)
    assert.deepEqual(screen.form.getPreviewInputs(), { solder: { expectedVersion: 0, entryMode: 'NONE', items: [] } })
    assert.equal(screen.state.priceMessage, '')
  } finally { screen.app.unmount() }
  const reopened = await mount(undefined, undefined, { entryMode: 'NONE', items: [] })
  try {
    assert.equal(reopened.state.needsSolder, 'NO')
    assert.equal(reopened.state.inputKey, reopened.state.savedInput)
    reopened.state.needsSolder = 'YES'
    assert.equal(reopened.form.canSave.value, false)
  } finally { reopened.app.unmount() }
})

test('焊料价格提示跟随当前明细和检查，删除后不保留已保存的旧缺价', async () => {
  const inspection = Vue.reactive({ demands: [demand('HAS', 'AVAILABLE'), demand('MISS', 'MISSING'), demand('OTHER', 'MISSING')], checking: false, pending: false, error: '' })
  const screen = await mount(inspection)
  try {
    screen.state.needsSolder = 'YES';screen.state.mode = 'MANUAL'
    screen.state.form.items = [solder.solderRow({ materialNo: 'HAS' }), solder.solderRow({ materialNo: 'MISS' })]
    assert.equal(screen.state.priceRequirements.length, 2);assert.match(screen.state.priceMessage, /MISS/);assert.doesNotMatch(screen.state.priceMessage, /OTHER|OLD/)
    screen.state.removeRow(screen.state.form.items[1]);assert.equal(screen.state.priceMessage, '')
    assert.equal(screen.state.priceRequirements[0].status, 'OK')
  } finally { screen.app.unmount() }
})

test('检查中隐藏旧价格，失败可重试，财务比率等待不写成技术缺价格', async () => {
  const inspection = Vue.reactive({ demands: [demand('RATIO', 'WAIT_FINANCE_RATIO', '待财务完善供货比率')], pending: false, checking: false, error: '' })
  const screen = await mount(inspection)
  try {
    screen.state.needsSolder = 'YES';screen.state.mode = 'MANUAL'
    screen.state.form.items = [solder.solderRow({ materialNo: 'RATIO' })]
    assert.equal(screen.state.priceMessage, '待财务完善供货比率');assert.doesNotMatch(screen.state.priceMessage, /暂无可用价格/)
    inspection.pending = true;assert.equal(screen.state.priceRequirements.length, 0);assert.match(screen.state.priceMessage, /待检查/)
    inspection.pending = false;inspection.checking = true;assert.match(screen.state.priceMessage, /正在检查/)
    inspection.checking = false;inspection.error = 'failed';assert.match(screen.state.priceMessage, /查询失败/)
  } finally { screen.app.unmount() }
})

test('更换料号后先返回的新结果保留，晚到的旧查询不能覆盖名称图号', async () => {
  const pending = new Map();const screen = await mount(undefined, (_id, code) => new Promise(resolve => pending.set(code, resolve)))
  try {
    screen.state.needsSolder = 'YES';screen.state.mode = 'MANUAL'
    await Vue.nextTick()
    const row = screen.state.form.items[0];screen.state.changeMaterial(row, 'A');const a = screen.state.lookup(row)
    screen.state.changeMaterial(row, 'B');const b = screen.state.lookup(row)
    const result = code => ({ status: 'FOUND', message: '料品档案自动带出', material: { materialNo: code, name: `焊料${code}`, drawingNo: `图号${code}`, fingerprint: code } })
    pending.get('B')(result('B'));await b;pending.get('A')(result('A'));await a
    assert.equal(row.materialNo, 'B');assert.equal(row.name, '焊料B');assert.equal(row.drawingNo, '图号B');assert.equal(row.materialFingerprint, 'B')
  } finally { screen.app.unmount() }
})

test('退回补用电时沿用首轮焊料，填写满炉数和切换免收不会重发焊料明细', async () => {
  const workspace = { vacuumOnly: true, vacuumModel: 'S11AH-62L-04' }
  const screen = await mount(undefined, undefined, { entryMode: 'NONE', items: [] }, workspace)
  try {
    assert.equal(screen.state.vacuum.choice, '')
    assert.equal(screen.state.inputKey, screen.state.savedInput)
    screen.state.vacuum.choice = 'YES'
    screen.state.vacuum.quantity = '240'
    assert.notEqual(screen.state.inputKey, screen.state.savedInput)
    assert.deepEqual(screen.form.getPreviewInputs().solder, {
      expectedVersion: 0, entryMode: 'PLATE_VACUUM_ONLY', items: [], vacuumChoice: 'YES', vacuumQuantity: 240,
    })
    screen.state.vacuum.choice = 'NO'
    assert.deepEqual(screen.form.getPreviewInputs().solder, {
      expectedVersion: 0, entryMode: 'PLATE_VACUUM_ONLY', items: [], vacuumChoice: 'NO',
    })
  } finally { screen.app.unmount() }
})

test('重新打开板换用电稿时，是否用电和满炉数恢复为已保存状态', async () => {
  for (const required of [true, false]) {
    const content = { entryMode: 'PLATE_VACUUM_ONLY', items: [], vacuum: { required, quantity: required ? 240 : null } }
    const screen = await mount(undefined, undefined, content, { vacuumOnly: true, vacuumModel: 'S11AH-62L-04' })
    try {
      assert.equal(screen.state.vacuum.choice, required ? 'YES' : 'NO')
      assert.equal(screen.state.vacuum.quantity, required ? '240' : '')
      assert.equal(screen.state.inputKey, screen.state.savedInput)
      assert.equal(screen.form.canSave.value, true)
    } finally { screen.app.unmount() }
  }
})
