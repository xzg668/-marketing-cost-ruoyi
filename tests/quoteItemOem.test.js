import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from '@vue/compiler-sfc'
import { compile, createSSRApp, h } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { requiresProductSelection } from '../src/composables/useQuoteFinalSubmission.js'

const { template } = parse(readFileSync(new URL('../src/pages/QuoteRequestDetailPage.vue', import.meta.url), 'utf8')).descriptor
const start = template.content.lastIndexOf('<el-table', template.content.indexOf('id="quote-product-table"'))
const render = compile(template.content.slice(start, template.content.indexOf('</el-table>', start) + '</el-table>'.length))

async function renderProductColumns(row, overrides = {}) {
  const app = createSSRApp({ render, setup: () => ({
    filteredProductRows: [row], rowClassName: () => '', showProductFields: false,
    submittedCost: () => null, finalState: null, showValidity: false, requiresProductSelection,
    canEditOem: true, batchRun: null, oemSavingId: '', actionLoadingId: '',
    ...overrides,
  }) })
  app.component('el-table', (_, { slots }) => slots.default())
  app.component('el-table-column', ({ label }, { slots }) =>
    h('div', [label, label === '是否 OEM' && slots.default({ row })]))
  app.component('el-select', {
    props: ['modelValue', 'disabled'],
    setup: props => () => h('select', { disabled: props.disabled }, props.modelValue ? '是' : '否'),
  })
  app.component('el-button', (_, { slots }) => h('button', slots.default()))
  for (const name of ['el-tag', 'el-option', 'el-checkbox', 'DrawingVerificationPanel']) app.component(name, () => null)
  return renderToString(app)
}

test('产品明细默认显示是否 OEM，展开更多字段后仍只有一个选择框', async () => {
  const row = { materialNo: '1145900000989', oem: false }
  const initial = await renderProductColumns(row)
  assert.match(initial, /是否 OEM.*<select[^>]*>否<\/select>/)
  assert.doesNotMatch(initial, /客户图号|去配置 OEM|是否需要辅料/)
  const expanded = await renderProductColumns(row, { showProductFields: true })
  assert.match(expanded, /客户图号/)
  assert.equal(expanded.match(/<select/g)?.length, 1)
})

test('已交接的一行只能查看原 OEM 选择', async () => {
  const html = await renderProductColumns({ oem: true }, { submittedCost: () => ({ validMonth: 3 }) })
  assert.match(html, /是否 OEM.*是/)
  assert.doesNotMatch(html, /<select/)
})

test('选择 OEM 后区分压缩机专用费率和三项费用率表，无需按料号配置，辅料仍可独立选择', async () => {
  const row = { materialNo: '1003900002521', oem: true }
  const selected = await renderProductColumns(row)
  assert.match(selected, /<select[^>]*>是<\/select>/)
  assert.doesNotMatch(selected, /去配置|<button/)
  assert.match(selected, /压缩机.*专用费率.*三项费用率表/)
  assert.doesNotMatch(await renderProductColumns(row, { showProductFields: true }), /去配置/)
  assert.match(await renderProductColumns({ sunlModel: 'Y08A', oem: true }), /是否需要辅料/)
  assert.match(await renderProductColumns(row, { batchRun: { active: true } }), /<select[^>]*disabled/)
  assert.match(selected, /是否需要辅料.*<select[^>]*>否<\/select>/)
  row.oemAuxiliaryRequired = true
  assert.match(await renderProductColumns(row), /是否需要辅料.*<select[^>]*>是<\/select>/)
  assert.match(await renderProductColumns(row, { oemSavingId: '2' }), /是否需要辅料.*<select[^>]*disabled/)
  const readOnly = await renderProductColumns(row, { canEditOem: false })
  assert.match(readOnly, /是否 OEM.*<span>是<\/span>/)
  assert.match(readOnly, /是否需要辅料.*<span>是<\/span>/)
  assert.doesNotMatch(readOnly, /<select|去配置 OEM/)
})

test('工装大修费仅 OEM 可见，缺少新字段的旧行按是显示，压缩机也能独立改选', async () => {
  const row = { materialNo: '1001900000803', oem: false }
  assert.doesNotMatch(await renderProductColumns(row), /是否含有工装大修费/)
  row.oem = true
  assert.match(await renderProductColumns(row), /是否含有工装大修费.*<select[^>]*>是<\/select>/)
  row.oemToolingOverhaulIncluded = false
  row.oemAuxiliaryRequired = true
  const changed = await renderProductColumns(row)
  assert.match(changed, /是否需要辅料.*<select[^>]*>是<\/select>/)
  assert.match(changed, /是否含有工装大修费.*<select[^>]*>否<\/select>/)
  for (const busy of [{ batchRun: { active: true } }, { oemSavingId: '7' }, { actionLoadingId: '5' }]) {
    assert.match(await renderProductColumns(row, busy), /是否含有工装大修费.*<select[^>]*disabled/)
  }
  row.oemCompressor = true
  const compressor = await renderProductColumns(row)
  assert.match(compressor, /是否需要辅料.*<select[^>]*>是<\/select>/)
  assert.match(compressor, /是否含有工装大修费.*<select[^>]*>否<\/select>/)
  const readOnly = await renderProductColumns(row, { canEditOem: false })
  assert.doesNotMatch(readOnly, /<select/)
  assert.match(readOnly, /是否含有工装大修费.*<span>否<\/span>/)
})
