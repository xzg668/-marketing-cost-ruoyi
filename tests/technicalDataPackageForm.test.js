import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'
import * as workbook from '../src/utils/technicalMaterialWorkbook.js'
import { packageCostSummary } from '../src/utils/technicalPackageCost.js'
import * as packaging from '../src/utils/technicalDataPackage.js'

const source = fs.readFileSync(new URL('../src/components/technical-data/TechnicalDataPackageForm.vue', import.meta.url), 'utf8')
const { descriptor } = parse(source)
const script = compileScript(descriptor, { id: 'package-form-test' }).content
  .replace(/^import .+ from .+$/gm, '').replace('export default', 'return')
const renderer = Vue.createRenderer({
  createComment: () => ({}), insert: () => {}, remove: () => {},
  parentNode: () => null, nextSibling: () => null,
})

function reference(parentNodeId = 511903, base = 150) {
  return {
    evidence: { parentNodeId, parentBaseQuantity: base, topProductCode: '1145900000060',
      parentMaterialNo: '9830000025710', parentName: '包装组件', fingerprint: `source-${parentNodeId}` },
    children: [{ sourceNodeId: parentNodeId + 1, materialNo: '250011406', name: '瓦楞纸箱',
      model: 'BZ-YCQ-04-001', quantity: 1, unit: '只' }],
  }
}
function component(sources = [reference()]) {
  return { key: 'packaging-structure', materialNo: '9830000025710', name: '包装组件', sources }
}

async function mount(components, options = {}) {
  const sent = [], messages = [], priceCalls = []
  const workspace = { editable: true, expectedVersion: 1, packaging: null, items: [], issues: [] }
  const dependencies = {
    computed: Vue.computed, reactive: Vue.reactive, ref: Vue.ref, watch: Vue.watch,
    ...packaging, ...workbook, packageCostSummary, TechnicalMaterialUpload: {},
    ElMessage: { warning: text => messages.push(text), success: text => messages.push(text) },
    showErrorOnce: error => messages.push(error.message),
    previewTechnicalData: options.preview,
    fetchTechnicalDataPackage: async () => workspace,
    fetchTechnicalDataPackageReferences: async () => {
      if (options.failedSearch) throw new Error('包装来源读取失败')
      return { components }
    },
    previewPackagePrices: async (...args) => { priceCalls.push(args); return { items: [], issues: [] } },
    fetchTechnicalDataPackageMaterials: async () => options.materials ?? [],
    saveTechnicalDataPackage: async (id, payload) => {
      sent.push({ id, payload })
      if (payload.entryMode === 'REFERENCE' && (!payload.referenceParentNodeId || !payload.referenceFingerprint)) {
        throw new Error('请选择明确的包装来源')
      }
      return { ...workspace, expectedVersion: 2, packaging: {
        entryMode: payload.entryMode, parentBaseQuantity: payload.parentBaseQuantity,
        source: components.flatMap(c => c.sources).find(s => s.evidence.parentNodeId === payload.referenceParentNodeId)?.evidence,
      }, items: [] }
    },
  }
  const form = new Function(...Object.keys(dependencies), script)(...Object.values(dependencies))
  form.render = () => null
  const app = renderer.createApp(form, { productId: 6, quoteItemId: 22, month: '2026-12', editable: true, priceInspection: options.priceInspection })
  const instance = app.mount({}).$
  await Promise.resolve(); await Vue.nextTick()
  instance.setupState.mode = 'REFERENCE'
  instance.setupState.keyword = '9830000025710'
  return { app, state: instance.setupState, sent, messages, priceCalls }
}

test('自行录入从档案按料号选垫板，用量由用户填写并按料号查价和保存', async () => {
  const screen = await mount([], { materials: [{ materialNo: '250030015', name: '垫板',
    model: 'FDF2A-027901', specification: 'FDF2A-027901', unit: '块' }] })
  try {
    screen.state.mode = 'MANUAL'
    screen.state.childKeyword = '250030015'
    await screen.state.searchChildren()
    assert.equal(screen.state.childOptions.length, 1)
    screen.state.selectChild(screen.state.childOptions[0])
    const row = screen.state.form.items[0]
    assert.equal(row.quantity, '')
    assert.equal(row.componentName, '垫板')
    assert.equal(row.unit, '块')
    assert.equal(screen.state.form.parentBaseQuantity, '')
    screen.state.form.parentBaseQuantity = '150'
    row.quantity = '3'
    await new Promise(resolve => setTimeout(resolve, 280))
    assert.deepEqual(screen.priceCalls, [[6, ['250030015']]])
    await screen.state.save(false)
    const saved = screen.sent[0].payload.items[0]
    assert.equal(saved.componentMaterialNo, '250030015')
    assert.equal(saved.componentModel, 'FDF2A-027901')
    assert.equal(saved.sourceNodeId, null)
    assert.equal(saved.quantity, '3')
  } finally { screen.app.unmount() }
})

test('同型号不同规格按当前用价身份分别显示，编辑或失败时不显示旧单价', async () => {
  const priceInspection = Vue.reactive({ demands: [
    { input: { purpose: 'PACKAGE', materialCode: '', specification: 'A', unit: '只', basisQuantity: 0.01 }, status: 'AVAILABLE', unitPrice: '3.5' },
    { input: { purpose: 'PACKAGE', materialCode: '', specification: 'B', unit: '只', basisQuantity: 0.02 }, status: 'MISSING' },
  ], pending: false, checking: false, error: '' })
  const screen = await mount([], { priceInspection })
  try {
    screen.state.mode = 'MANUAL';screen.state.form.parentBaseQuantity = '100'
    const a = packaging.packageRow({ componentModel: 'BOX', componentSpec: 'A', quantity: 1, unit: '只' })
    const b = packaging.packageRow({ componentModel: 'BOX', componentSpec: 'B', quantity: 2, unit: '只' })
    screen.state.form.items.push(a, b);await Vue.nextTick()
    assert.equal(screen.state.priceLabel(a), '3.5 元/只');assert.equal(screen.state.priceLabel(b), '缺价格')
    priceInspection.pending = true;assert.equal(screen.state.priceLabel(a), '填写完成后检查')
    priceInspection.pending = false;priceInspection.error = '失败';assert.equal(screen.state.priceLabel(a), '查价失败，请重新检查')
    await new Promise(resolve => setTimeout(resolve, 280));assert.equal(screen.priceCalls.length, 0)
  } finally { screen.app.unmount() }
})

test('查询包装失败保留最后合法来源、底数和修改过的用量', async () => {
  const options = {};const screen = await mount([component()], options)
  try {
    await screen.state.searchReferences();screen.state.form.parentBaseQuantity = '200';screen.state.form.items[0].quantity = '3'
    const before = JSON.stringify(screen.state.form);options.failedSearch = true
    await screen.state.searchReferences();assert.equal(JSON.stringify(screen.state.form), before)
    assert.ok(screen.messages.includes('包装来源读取失败'))
  } finally { screen.app.unmount() }
})

test('原取价合并同料用量后仍显示对应单位单价，不将其他单位的同规格串用', async () => {
  const priceInspection = { demands: [
    { input: { purpose: 'PACKAGE', materialCode: 'HAS', unit: '只', basisQuantity: 2.001 }, status: 'AVAILABLE', unitPrice: '2.5' },
    { input: { purpose: 'PACKAGE', materialCode: '', specification: 'A', unit: '只', basisQuantity: 1 }, status: 'AVAILABLE', unitPrice: '3.5' },
    { input: { purpose: 'PACKAGE', materialCode: '', specification: 'A', unit: '张', basisQuantity: 1 }, status: 'MISSING' },
  ], pending: false, checking: false, error: '' }
  const screen = await mount([], { priceInspection })
  try {
    screen.state.mode = 'MANUAL';screen.state.form.parentBaseQuantity = '1000'
    assert.equal(screen.state.priceLabel(packaging.packageRow({ componentModel: 'HAS', quantity: 1, unit: '只' })), '2.5 元/只')
    assert.equal(screen.state.priceLabel(packaging.packageRow({ componentModel: 'BOX', componentSpec: 'A', quantity: 1000, unit: '只' })), '3.5 元/只')
    assert.equal(screen.state.priceLabel(packaging.packageRow({ componentModel: 'BOX', componentSpec: 'A', quantity: 1000, unit: '张' })), '缺价格')
  } finally { screen.app.unmount() }
})

test('查询到唯一包装来源后自动带出母件底数与子件，并以完整来源保存', async () => {
  const screen = await mount([component()])
  try {
    await screen.state.searchReferences()
    assert.equal(screen.state.form.parentBaseQuantity, '150')
    assert.equal(screen.state.form.source.parentNodeId, 511903)
    assert.equal(screen.state.form.items.length, 1)
    await screen.state.save(false)
    assert.equal(screen.sent[0].payload.referenceParentNodeId, 511903)
    assert.equal(screen.sent[0].payload.referenceFingerprint, 'source-511903')
    assert.equal(screen.sent[0].payload.items[0].sourceNodeId, 511904)
    assert.ok(!screen.messages.includes('请选择明确的包装来源'))
  } finally { screen.app.unmount() }
})

test('多个来源明确等待选择，未选择时阻止空来源请求，选定后带出对应底数', async () => {
  const options = [reference(), reference(600000, 200)]
  const screen = await mount([component(options)])
  try {
    await screen.state.searchReferences()
    screen.state.form.parentBaseQuantity = '150'
    await screen.state.save(false)
    assert.equal(screen.sent.length, 0)
    assert.ok(screen.messages.some(message => message.includes('来源')))
    assert.equal(screen.state.selectedComponent.sources.length, 2)
    screen.state.selectSourceById(600000)
    assert.equal(screen.state.form.parentBaseQuantity, '200')
    assert.equal(screen.state.form.items[0].sourceNodeId, 600001)
    await screen.state.save(false)
    assert.equal(screen.sent[0].payload.referenceParentNodeId, 600000)
  } finally { screen.app.unmount() }
})

test('同一包装多个来源底数一致时直接带出底数，并保留原来源选择', async () => {
  const screen = await mount([component([reference(), reference(600000, '150.00000000')])])
  try {
    await screen.state.searchReferences()
    assert.equal(screen.state.form.parentBaseQuantity, '150')
    assert.equal(screen.state.form.source, null)
    assert.equal(screen.state.selectedComponent.sources.length, 2)
    screen.state.selectSourceById(600000)
    assert.equal(Number(screen.state.form.parentBaseQuantity), 150)
    await screen.state.save(false)
    assert.equal(screen.sent[0].payload.referenceParentNodeId, 600000)
    assert.equal(screen.sent[0].payload.items[0].sourceParentNodeId, 600000)
  } finally { screen.app.unmount() }
})

test('多个组件不默认取第一项，选定来源后可修改本次底数且不改来源值', async () => {
  const first = component()
  const second = { ...component([reference(600000, 200)]), key: 'another-package', materialNo: 'OTHER' }
  const screen = await mount([first, second])
  try {
    await screen.state.searchReferences()
    assert.equal(screen.state.selectedComponent, null)
    assert.equal(screen.state.form.source, null)
    await screen.state.save(false)
    assert.equal(screen.sent.length, 0)
    screen.state.selectComponent(second)
    assert.equal(screen.state.form.parentBaseQuantity, '200')
    screen.state.form.parentBaseQuantity = '250'
    await screen.state.save(false)
    assert.equal(screen.sent[0].payload.parentBaseQuantity, '250')
    assert.equal(screen.sent[0].payload.referenceParentNodeId, 600000)
    assert.equal(second.sources[0].evidence.parentBaseQuantity, 200)
  } finally { screen.app.unmount() }
})

test('来源缺少底数时保留空值，仍允许技术员核实填写；手工方式不要求参考来源', async () => {
  const screen = await mount([component([reference(511903, null)])])
  try {
    await screen.state.searchReferences()
    assert.equal(screen.state.form.parentBaseQuantity, '')
    assert.equal(screen.state.form.source.parentNodeId, 511903)
    screen.state.form.parentBaseQuantity = '150'
    await screen.state.save(false)
    assert.equal(screen.sent[0].payload.parentBaseQuantity, '150')
    screen.state.mode = 'MANUAL'
    screen.state.form.parentBaseQuantity = '6'
    screen.state.form.items.push(packaging.packageRow({ componentModel: 'BOX', componentName: '纸箱', quantity: 1, unit: '只' }))
    await screen.state.save(false)
    assert.equal(screen.sent[1].payload.entryMode, 'MANUAL')
    assert.equal(screen.sent[1].payload.referenceParentNodeId, null)
  } finally { screen.app.unmount() }
})

test('017 包装逐行区分系统价、缺价、价格草稿和选供，系统价恢复时移除旧手填价', async () => {
  const rows = ['BOX', 'PAD', 'PAPER', 'TAPE'].map(code => packaging.packageRow({
    componentModel: code, componentName: code, quantity: 1, unit: '只',
  }))
  const inspection = Vue.reactive({ pending: false, checking: false, error: '', demands: rows.map((row, i) => ({
    input: { purpose: 'PACKAGE', materialCode: row.componentModel, unit: '只' },
    status: ['AVAILABLE', 'MISSING', 'INPUT_COMPLETE', 'WAIT_FINANCE_RATIO'][i],
    unitPrice: [10, null, 3, null][i],
  })) })
  const screen = await mount([], { priceInspection: inspection })
  try {
    const state = screen.state
    state.mode = 'UPLOAD'
    state.form.parentBaseQuantity = '10'
    state.form.items = rows
    assert.deepEqual(state.costs.rows.map(r => r.canEnter), [false, true, true, false])
    assert.deepEqual(state.costs.rows.map(r => r.price), [10, undefined, 3, undefined])
    state.form.items[1].confirmedUnitPrice = '2'
    state.form.items[2].confirmedUnitPrice = '4'
    inspection.demands[1].status = 'INPUT_COMPLETE'
    inspection.demands[1].reason = 'PACKAGE_PRICE_ENTERED'
    assert.equal(state.costs.rows[1].canEnter, true)
    assert.equal(state.costs.rows[1].amount, 0.2)
    Object.assign(inspection.demands[1], { status: 'AVAILABLE', unitPrice: 5, reason: 'PRICE_AVAILABLE' })
    assert.equal(state.costs.rows[1].price, 5)
    assert.equal(state.costs.rows[1].canEnter, false)
    await state.save(false)
    assert.deepEqual(screen.sent[0].payload.items.map(row => row.confirmedUnitPrice), [undefined, undefined, '4', undefined])
  } finally { screen.app.unmount() }
})

test('补小数单价时可以停在 0 继续输入，试算忽略未填完的单价且保存仍校验', async () => {
  const screen = await mount([], { priceInspection: { demands: [{
    input: { purpose: 'PACKAGE', materialCode: 'PAD', unit: '只' }, status: 'MISSING',
  }] } })
  try {
    const state = screen.state
    state.mode = 'UPLOAD'
    state.form.parentBaseQuantity = '10'
    state.form.items = [packaging.packageRow({ componentModel: 'PAD', componentName: '垫板', quantity: 1, unit: '只' })]
    const row = state.form.items[0]
    for (const invalid of ['0', '0.', '0.123456789']) {
      row.confirmedUnitPrice = invalid
      assert.equal(state.costs.invalid, 1)
      assert.equal(state.payload.items[0].confirmedUnitPrice, undefined)
      assert.equal(row.confirmedUnitPrice, invalid)
      await state.save(false)
      assert.equal(screen.sent.length, 0)
    }
    row.confirmedUnitPrice = '0.0446'
    assert.equal(state.payload.items[0].confirmedUnitPrice, '0.0446')
    assert.equal(state.costs.total, 0.00446)
  } finally { screen.app.unmount() }
})

test('下载的包装费用明细回传先按当前用量查价，当前系统价、未改的价格草稿不写成包装补价', async () => {
  const demands = ['BOX', 'PAD', 'PAPER'].map((materialCode, i) => ({
    input: { purpose: 'PACKAGE', materialCode, unit: '只' },
    status: ['AVAILABLE','INPUT_COMPLETE','MISSING'][i], unitPrice: [0,3,null][i],
  }))
  const preview = []
  const screen = await mount([], { priceInspection: { demands }, preview: async (id, request) => {
    preview.push({ id, request });return { priceDemands: demands }
  } })
  try {
    const state = screen.state
    state.mode = 'UPLOAD'
    const form = { parentBaseQuantity: '25', items: demands.map(({input}) => packaging.packageRow({
      componentModel: input.materialCode, componentName: '包装', quantity: '2', unit: '只',
    })) }
    const summary = packageCostSummary(form, row => ({ canEnter: true, draftPrice: { BOX: 19, PAD: 3, PAPER: 5 }[row.componentModel] }))
    const { packageCostWorkbookBytes } = await import('../src/utils/technicalPackageCostWorkbook.js')
    const bytes = await packageCostWorkbookBytes({base: '25', summary, month: '2026-12'})
    const file = new File([bytes], '包装费用明细.xlsx')
    await state.importFile(file)
    assert.equal(preview.length, 1)
    assert.equal(preview[0].id, 22)
    const query = preview[0].request
    assert.equal(query.expectedProductVersion,1)
    assert.equal(query.inputs.packaging.parentBaseQuantity, '25')
    assert.deepEqual(query.inputs.packaging.items.map(item=>item.confirmedUnitPrice), [undefined,undefined,undefined])
    assert.equal(screen.sent.length,0)
    // 文件中的 19 只参与本次试算。实际查出的零价仍只读且没有转换成包装补价。
    assert.equal(state.costs.total,2.16)
    assert.equal(state.costs.rows[0].automatic.unitPrice,0)
    assert.equal(state.costs.rows[0].canEnter,false)
    assert.equal(state.payload.items[0].uploadedUnitPrice,'19')
    assert.deepEqual(state.form.items.map(row => row.confirmedUnitPrice), ['', '', '5'])
    demands[2].status = 'WAIT_FINANCE_RATIO'
    const before = JSON.stringify(state.form)
    await assert.rejects(state.importFile(file), /第 7 行.*本月单价/)
    assert.equal(JSON.stringify(state.form), before)
    demands[2].status = 'MISSING'
    await state.save(false)
    assert.deepEqual(screen.sent[0].payload.items.map(row=>row.confirmedUnitPrice),[undefined,undefined,'5'])
  } finally { screen.app.unmount() }
})

test('重传费用明细按子件显示最新 H 列，原系统价只读，金额、合计、下载和保存一致', async () => {
  const cells = [
    ['BZ-S6B-02-003', '瓦楞纸箱', 1, 1.2974, 2.9212],
    ['BZ-S6B-03-101', '垫板', 2, 0.0446, 0.0446],
    ['BZ-S6B-03-102', '垫板', 1, 0.2734, 0.2734],
    ['BZ-S6B-03-003', '蜂窝板', 2, 2.9212, 1.2974],
    ['332040079', '白色打包带', 0.001626, 102.5575, 102.5575],
    ['251004671', '亚银纸', 0.005, 145.133, 145.133],
    ['251010180', '标签', 0.0008, 61.0531, 61.0531],
  ]
  const form = { parentBaseQuantity: '10', items: cells.map(([componentMaterialNo, componentName, quantity], i) =>
    packaging.packageRow({ componentMaterialNo, componentName, quantity, unit: i < 4 ? '只' : '卷', evidence: { kind: 'UPLOAD_CODE' } })) }
  const demands = form.items.map(({componentMaterialNo, unit}, i) => ({
    input: {purpose: 'PACKAGE', materialCode: componentMaterialNo, unit}, status: 'AVAILABLE', unitPrice: cells[i][3], monthlyPriceId: i + 1,
  })).reverse()
  const screen = await mount([], { priceInspection: { demands }, preview: async (id, request) => {
    assert.ok(request.inputs.packaging.items.every(row => !row.confirmedUnitPrice && !row.uploadedUnitPrice))
    return { priceDemands: demands }
  } })
  const { state } = screen
  try {
    state.mode = 'UPLOAD'
    Object.assign(state.form, form)
    assert.equal(state.costs.total, 0.844367)
    const { packageCostWorkbookBytes } = await import('../src/utils/technicalPackageCostWorkbook.js')
    const XLSX = await import('xlsx')
    const download = async () => XLSX.read(await packageCostWorkbookBytes({base: '10', summary: state.costs, month: '2026-12'}), { type: 'array' })
    const upload = book => state.importFile(new File([XLSX.write(book, {type:'buffer',bookType:'xlsx'})], '包装费用明细.xlsx'))
    const book = await download(), sheet = book.Sheets['包装费用明细']
    assert.equal(sheet.J5.v, '系统价')
    sheet.H5.v = 2.9212
    sheet.H8.v = 1.2974
    sheet.I12.v = 999
    await upload(book)
    assert.deepEqual(state.costs.rows.map(r => Number(r.price)), cells.map(c => c[4]))
    assert.ok(state.costs.rows.every(r => r.systemPrice && !r.canEnter && !r.edited))
    assert.deepEqual(state.costs.rows.map(r => r.amount), [0.29212, 0.00892, 0.02734, 0.25948, 0.016676, 0.072567, 0.004884])
    assert.equal(state.costs.total, 0.681987)
    assert.equal(screen.sent.length, 0)
    const latest = await download(), sheet2 = latest.Sheets['包装费用明细']
    assert.deepEqual([sheet2.H5.v, sheet2.H8.v, sheet2.I12.v], [2.9212, 1.2974, 0.681987])
    assert.equal(sheet2.J5.v, '上传价')
    await upload(latest)
    assert.equal(state.costs.total, 0.681987)
    sheet2.H5.v = 3.25
    delete sheet2.H8
    await upload(latest)
    assert.equal(Number(state.costs.rows[0].price), 3.25)
    assert.equal(Number(state.costs.rows[3].price), 2.9212)
    await state.save(false)
    const rows = screen.sent[0].payload.items
    assert.deepEqual(rows.map(r => r.uploadedUnitPrice), ['3.25', ...Array(6).fill(undefined)])
    assert.ok(rows.every(r => r.confirmedUnitPrice === undefined))
  } finally { screen.app.unmount() }
})

test('退回后显示当前补录单价，重传按 H 列重算，每行仅显示一个单价', () => {
  const demand = {status:'AVAILABLE', unitPrice:1.2974, monthlyPriceId:5604, revisedUnitPrice:2.9212}
  const lookup = () => packaging.packagePriceForDemand(demand)
  const summary = uploadedUnitPrice => packageCostSummary({parentBaseQuantity:'10',
    items:[packaging.packageRow({quantity:1, uploadedUnitPrice, evidence:{kind:'UPLOAD_CODE'}})]}, lookup)
  assert.doesNotMatch(descriptor.template.content, /已采用月价|包装费试算合计|价格模块|automatic\.unitPrice/)
  assert.equal(summary().rows[0].price, 2.9212)
  assert.equal(summary().total,0.29212)
  assert.equal(summary('3.5000').total,0.35)
  assert.equal(summary('3.5000').rows[0].automatic.unitPrice,1.2974)
  const noPrice = packageCostSummary({parentBaseQuantity:'10',
    items:[packaging.packageRow({quantity:1, uploadedUnitPrice:'3.5', evidence:{kind:'UPLOAD_CODE'}})]},
    () => packaging.packagePriceForDemand({status:'WAIT_FINANCE_RATIO'}))
  assert.equal(noPrice.total,null)
})
