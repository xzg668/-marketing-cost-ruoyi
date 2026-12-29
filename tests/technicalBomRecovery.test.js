import assert from 'node:assert/strict'
import test from 'node:test'
import { recoveryRows } from '../src/utils/technicalBomRecovery.js'

function pair(path) {
  return [
    { resolvedMaterialCode: '1008000300443', input: { hierarchy: path, name: '毛细管', material: 'SUS316L Φ1.4×0.7 M' } },
    { resolvedMaterialCode: '301370003', purchasingUnit: 'KG', quantityPerParent: '0.0078', input: { hierarchy: path + '.1', specification: 'SUS316L Φ1.4×0.7' } }
  ]
}
const gap = { hierarchy: '1.2.5', parentCode: '1008000300443', materialCode: '301370003', grossWeightG: '7.800', netWeightG: '7.2' }

test('只显示本次结算缺回收料的制造件，保留原料、净重和材质牌号', () => {
  const nodes = [...pair('1.2.5'), ...pair('1.3.5')]
  const rows = recoveryRows(nodes, [gap])
  assert.equal(rows.length, 1)
  assert.equal(rows[0].hierarchy, '1.2.5')
  assert.equal(rows[0].keyword, 'SUS316L')
  assert.equal(rows[0].gross, '7.800')
  assert.equal(rows[0].net, '7.2')
  assert.equal(rows[0].code, '301370003')
  assert.deepEqual(recoveryRows(nodes), [])
})
test('已选废料在重开和历史版本中只读自己的 BOM 位置，换料后不误用旧值', () => {
  const nodes = [...pair('1.2.5'), ...pair('1.3.5')]
  nodes[0].scrapChoice = { rawMaterialNo: '301370003', scrap: { materialNo: '301991071', name: '废不锈钢316L' } }
  const rows = recoveryRows(nodes)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].scrap.materialNo, '301991071')
  nodes[1].resolvedMaterialCode = 'new'
  assert.deepEqual(recoveryRows(nodes, [gap]), [])
})
test('换母件后不显示上次检查到的旧缺料', () => {
  const nodes = pair('1.2.5')
  nodes[0].resolvedMaterialCode = 'new'
  assert.deepEqual(recoveryRows(nodes, [gap]), [])
})
test('本位置明确无废料时不再要求选料，也不套用到另一位置', () => {
  const nodes = [...pair('1.2.5'), ...pair('1.3.5')]
  nodes[0].scrapChoice = { rawMaterialNo: '301370003', noScrap: true }
  const rows = recoveryRows(nodes)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].noScrap, true)
  assert.equal(rows[0].scrap, undefined)
})
