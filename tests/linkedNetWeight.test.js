import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/pages/PriceLinkedResultPage.vue', import.meta.url), 'utf8')
const api = readFileSync(new URL('../src/api/priceLinkedItems.js', import.meta.url), 'utf8')

test('原稿更正只发报价行、当前业务单元和修改前后克重', () => {
  assert.match(source, /row.expressionVersion === 'ORIGINAL_V1'" v-hasPermi="\['price:linked-item:edit'\]"/)
  assert.match(source, /updateLinkedNetWeight\(row.id, \{ businessUnitType: unit, expectedNetWeight: row.netWeight \?\? null, netWeight \}\)/)
  assert.match(api, /price-linked\/items\/\$\{id\}\/net-weight.*method: 'PATCH'/)
})

test('净重输入只接受正数，最多六位小数', () => {
  const validator = source.match(/inputValidator: \(input\) => ([^\n]+)\s+\|\| '请输入大于 0 的克数/)
  assert.ok(validator)
  const valid = new Function('input', 'return ' + validator[1])
  for (const input of ['12.3', ' 0.000001 ', '10', '999999999999.999999']) assert.equal(valid(input), true)
  for (const input of ['0', '0.0', '', '-1', 'NaN', '1e6', '1.1234567', '1234567890123', '1克']) assert.equal(valid(input), false)
})
