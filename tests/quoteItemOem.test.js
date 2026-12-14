import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from '@vue/compiler-sfc'
import { compile, createSSRApp, h } from 'vue'
import { renderToString } from '@vue/server-renderer'

const { template } = parse(readFileSync(new URL('../src/pages/QuoteRequestDetailPage.vue', import.meta.url), 'utf8')).descriptor
const start = template.content.lastIndexOf('<el-table', template.content.indexOf('id="quote-product-table"'))
const render = compile(template.content.slice(start, template.content.indexOf('</el-table>', start) + '</el-table>'.length))

async function renderProductColumns(row, overrides = {}) {
  const app = createSSRApp({ render, setup: () => ({
    filteredProductRows: [row], rowClassName: () => '', showProductFields: false,
    canEditOem: true, canUseOemConfig: true, batchRun: null, oemSavingId: '', actionLoadingId: '',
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
  for (const name of ['el-tag', 'el-option', 'DrawingVerificationPanel']) app.component(name, () => null)
  return renderToString(app)
}

test('产品明细默认显示是否 OEM，展开更多字段后仍只有一个选择框', async () => {
  const row = { materialNo: '1145900000989', oem: false }
  const initial = await renderProductColumns(row)
  assert.match(initial, /是否 OEM.*<select[^>]*>否<\/select>/)
  assert.doesNotMatch(initial, /客户图号|去配置 OEM/)
  const expanded = await renderProductColumns(row, { showProductFields: true })
  assert.match(expanded, /客户图号/)
  assert.equal(expanded.match(/<select/g)?.length, 1)
})

test('OEM 行保留配置入口、核算中禁用和只读显示', async () => {
  const row = { materialNo: '1145900000989', oem: true }
  const selected = await renderProductColumns(row)
  assert.match(selected, /<select[^>]*>是<\/select>.*去配置 OEM/)
  assert.match(await renderProductColumns(row, { batchRun: { active: true } }), /<select[^>]*disabled/)
  const readOnly = await renderProductColumns(row, { canEditOem: false, canUseOemConfig: false })
  assert.match(readOnly, /是否 OEM.*<span>是<\/span>/)
  assert.doesNotMatch(readOnly, /<select|去配置 OEM/)
})
