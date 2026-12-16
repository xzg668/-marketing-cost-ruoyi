import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const page = readFileSync(new URL('../src/pages/ProductPropertyPage.vue', import.meta.url), 'utf8')
const api = readFileSync(new URL('../src/api/productProperties.js', import.meta.url), 'utf8')

test('产品属性页面以年度业务清单和独立上浮规则为准', () => {
  assert.match(page, /当前业务单元、年度和料号/)
  assert.match(page, /系数 = 1 \+ 年度上浮比例/)
  assert.match(page, /板换统一按标准品核算，系数为 1\.0/)
  assert.match(page, /特殊型号配置，再查 U9 料品档案/)
  assert.match(page, /预计年用量达到 10 万只时按标准品核算，系数为 1/)
  assert.match(page, /预计年用量（万只）/)
  assert.match(page, /非标品.*标准品.*定制品.*OEM/s)
  assert.doesNotMatch(page, /OA报价|新增产品属性|编辑产品属性/)
})

test('直接上传 A-E A-F 和系统导出的 Excel，导入只新增或更新', () => {
  assert.match(page, /A–E \/ A–F/)
  assert.match(page, /文件中的年度须与所选导入年度一致/)
  assert.match(page, /只新增或更新文件中的料号/)
  assert.doesNotMatch(page, /全量|importMode/)
  assert.match(api, /new FormData\(\)/)
  assert.match(api, /body\.append\('file', file\)/)
  assert.doesNotMatch(api, /importMode/)
})

test('产品列表使用服务端分页，规则与清单同页维护', () => {
  assert.match(page, /el-pagination/)
  assert.match(page, /productModel: filters\.value\.productModel\.trim\(\)/)
  assert.match(api, /product-properties\/rules/)
  assert.match(api, /method: 'PUT'/)
})
