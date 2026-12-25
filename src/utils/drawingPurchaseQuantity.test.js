import assert from 'node:assert/strict'
import test from 'node:test'
import { compatiblePurchaseUnit, purchaseUnits, purchasePreview, perPieceAmount } from './drawingPurchaseQuantity.js'

const drawing = { quantityPerParent: 2, sourceNetWeight: '0.364', sourceNetWeightUnit: 'g' }
test('计价数量先换单重单位，再乘图纸数量，整件不乘单重', () => {
  assert.deepEqual(purchaseUnits.map(row => row.value), ['千克', '克', '米', '升', '毫升', '平方米', '卷'])
  assert.deepEqual(purchasePreview(drawing, '千克'), { perPiece: '0.000364', actual: '0.000728' })
  assert.deepEqual(purchasePreview(drawing, '克'), { perPiece: '0.364', actual: '0.728' })
  assert.deepEqual(purchasePreview(drawing, '件'), { perPiece: '1', actual: '2' })
  assert.equal(purchasePreview({ ...drawing, sourceNetWeightUnit: 'kg' }, '克').actual, '728')
})
test('用量小数在展示和修改时不截为整数，不能用 1 代替缺失用量', () => {
  for (const unit of ['米','升','毫升','平方米', '卷']) {
    assert.equal(purchasePreview(drawing, unit, '0.12345678').actual, '0.24691356')
    assert.equal(perPieceAmount('0.24691356', 2), '0.12345678')
    for (const value of ['0','-1','', '0.000000001', '1.1234567890123', '1e1', '1.2.3']) assert.ok(purchasePreview(drawing, unit, value).error)
  }
  assert.ok(purchasePreview({ ...drawing, sourceNetWeight: null }, '千克').error)
  assert.ok(purchasePreview({ ...drawing, sourceNetWeightUnit: '?' }, '克').error)
  assert.ok(purchasePreview({ ...drawing, quantityPerParent: 0 }, '件').error)
  assert.deepEqual(purchasePreview(drawing, '卷', '0.000037'), { perPiece: '0.000037', actual: '0.000074' })
  assert.ok(purchasePreview(drawing, '包').error)
})

test('选择参考采购价时统一单位名称，不把克价与千克价混用', () => {
  assert.equal(compatiblePurchaseUnit('千克', 'CNY，kg'), true)
  assert.equal(compatiblePurchaseUnit('克', '千克'), false)
  assert.equal(compatiblePurchaseUnit('件', 'kg'), false)
  assert.equal(compatiblePurchaseUnit('升', 'mL'), false)
  assert.equal(compatiblePurchaseUnit('平方米', '㎡'), true)
})
