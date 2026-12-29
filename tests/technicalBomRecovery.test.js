import assert from 'node:assert/strict'
import test from 'node:test'
import { recoveryRows, recoveryWeight, savedRecovery } from '../src/utils/technicalBomRecovery.js'

function pair(path) {
  return [
    { resolvedMaterialCode: '1008000300443', input: { hierarchy: path, name: '毛细管', material: 'SUS316L Φ1.4×0.7 M' } },
    { resolvedMaterialCode: '301370003', purchasingUnit: 'KG', quantityPerParent: '0.0078', input: { hierarchy: path + '.1', specification: 'SUS316L Φ1.4×0.7' } }
  ]
}
const gap = { hierarchy: '1.2.5', parentCode: '1008000300443', materialCode: '301370003', grossWeightG: '7.800', netWeightG: '7.2' }

test('档案、提交时净重和本单当前有效重量分别展示，重存净重保留原回收方式', () => {
  const nodes = pair(gap.hierarchy)
  Object.assign(nodes[0].input, { netWeight: 7.2, netWeightUnit: '克' })
  const choice = { rawMaterialNo: gap.materialCode, netWeightChange: { afterG: 7.1 },
    scrap: { materialNo: '手填废铜', entryMode: 'MANUAL' } }
  nodes[0].scrapChoice = choice
  const [current] = recoveryRows(nodes, [], { [gap.parentCode]: 7 })
  assert.equal(current.original, 7.2)
  assert.equal(current.net, 7)
  assert.equal(recoveryRows(nodes)[0].net, 7.1)
  assert.deepEqual(savedRecovery(current), { scrapText: '手填废铜' })
  choice.scrap = { materialNo: '301991071' }
  assert.deepEqual(savedRecovery(recoveryRows(nodes)[0]), { scrapMaterialNo: '301991071' })
  assert.deepEqual(savedRecovery({ noScrap: true }), { noScrap: true })
  assert.equal(savedRecovery({}), null)
})

test('单件净重留空时允许技术填写，不用投料量代替，按单件克数计算', () => {
  const [row] = recoveryRows(pair(gap.hierarchy), [{ ...gap, netWeightG: null }])
  assert.equal(row.net, null)
  for (const value of [null, '', 0, -1, '7.81', 'abc']) assert.equal(recoveryWeight(row, value, false).invalid, true)
  assert.equal(recoveryWeight(row, '7.20', false).text, '单件废料重 0.6 g（毛重 − 净重）')
  assert.equal(recoveryWeight(row, '7.8', false).text, '单件废料重 0 g（毛重 − 净重）')
  assert.equal(recoveryWeight(row, null, true), null)
  assert.equal(recoveryWeight({ gross: null }, 7, false).invalid, true)
})

test('004 已选回收后重开仍用直接原料单件毛重和母件净重，千克换成克', () => {
  const nodes = pair('1.2.5')
  Object.assign(nodes[0].input, { netWeight: '0.0072', netWeightUnit: '千克' })
  nodes[0].scrapChoice = { rawMaterialNo: '301370003', scrap: { materialNo: '301991071' } }
  const [row] = recoveryRows(nodes)
  assert.equal(Number(row.gross), 7.8)
  assert.equal(Number(row.net), 7.2)
  nodes[0].scrapChoice.netWeightG = '7.15'
  assert.equal(Number(recoveryRows(nodes)[0].net), 7.15)
})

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
