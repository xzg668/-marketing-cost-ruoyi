import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from 'vue/compiler-sfc'

const page = readFileSync(new URL('../src/pages/SpecialModelPropertyPage.vue', import.meta.url), 'utf8')
const api = readFileSync(new URL('../src/api/specialModelProperties.js', import.meta.url), 'utf8')

test('特殊型号模板和筛选结果只导出型号、产品属性两列，不带年度或示例', () => {
  const { descriptor, errors } = parse(page)
  assert.deepEqual(errors, [])
  compileScript(descriptor, { id: 'special-model' })
  assert.match(page, /\['型号', '产品属性'\]/)
  assert.match(page, /template \? \[\] : filtered\.value/)
  assert.match(page, /板换.*标准品/)
  assert.doesNotMatch(page + api, /propertyYear|importMode/)
})

test('新增、修改、删除和导入按权限展示，修改删除携带版本', () => {
  for (const action of ['edit', 'import', 'remove']) assert.match(page, new RegExp('base:special-model-property:' + action))
  assert.match(api, /params: \{ revision \}/)
  assert.match(page, /revision: form\.revision/)
  assert.match(api, /body\.append\('file', file\)/)
  assert.match(page, /未列出的型号/)
  assert.match(page, /user\.businessUnitType/)
})
