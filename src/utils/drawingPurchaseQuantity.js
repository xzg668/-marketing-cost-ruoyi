import { technicalBomQuantity } from './technicalBomQuantity.js'

export const purchaseUnits = Object.freeze([
  { value: '千克', label: '千克（kg）' }, { value: '克', label: '克（g）' },
  { value: '米', label: '米（m）' }, { value: '升', label: '升（L）' },
  { value: '毫升', label: '毫升（mL）' }, { value: '平方米', label: '平方米（㎡）' },
  { value: '卷', label: '卷' },
])

// 用十进制位数对齐已保存的数量，避免把 0.000364 × 2 显示成浮点近似值。
function decimal(value) {
  const text = technicalBomQuantity(value)
  if (!/^\d{1,30}(?:\.\d{1,30})?$/.test(text)) return null
  const [whole, fraction = ''] = text.split('.')
  const digits = BigInt(whole + fraction)
  return digits > 0n ? { digits, scale: fraction.length } : null
}

function display(digits, scale) {
  if (scale <= 0) return digits.toString() + '0'.repeat(-scale)
  const text = digits.toString().padStart(scale + 1, '0')
  return (text.slice(0, -scale) + '.' + text.slice(-scale)).replace(/0+$/, '').replace(/\.$/, '')
}

export function perPieceAmount(actual, count) {
  const a = decimal(actual), n = decimal(count)
  if (!a || !n) return ''
  const scaled = a.digits * 10n ** BigInt(n.scale + 16)
  const divisor = n.digits * 10n ** BigInt(a.scale)
  return display((scaled + divisor / 2n) / divisor, 16)
}

export function purchasePreview(row, unit, amount) {
  const count = decimal(row.quantityPerParent)
  if (!count) return { error: '请核对图库数量。' }
  let basis
  if (unit === '件') basis = decimal(1)
  else if (['千克', '克'].includes(unit)) {
    basis = decimal(row.sourceNetWeight)
    const from = String(row.sourceNetWeightUnit || '').trim().toLowerCase()
    if (!basis || !['克', 'g', '千克', 'kg', '公斤'].includes(from)) {
      return { error: '缺少有效的图库单重，请先核对单重和单位。' }
    }
    if (['千克', 'kg', '公斤'].includes(from)) basis.scale -= 3
    if (unit === '千克') basis.scale += 3
  } else if (purchaseUnits.some(option => option.value === unit)) {
    basis = decimal(amount)
    if (!/^\d+(?:\.\d{1,12})?$/.test(amount) || !basis) {
      return { error: '请输入大于 0 的单件计价用量，最多 12 位小数。' }
    }
  } else return { error: '请选择计价单位。' }
  const actual = display(count.digits * basis.digits, count.scale + basis.scale)
  if (!/^\d{1,12}(?:\.\d{1,8})?$/.test(actual)) return { error: '实际用量最多支持 12 位整数和 8 位小数，请核对计价单位和数量。' }
  return { perPiece: display(basis.digits, basis.scale), actual }
}

export function compatiblePurchaseUnit(left, right) {
  const normalize = value => {
    const unit = String(value ?? '').split(/[,，]/).at(-1).trim()
    return ({ kg:'千克', 公斤:'千克', g:'克', m:'米', l:'升', ml:'毫升', 'm²':'平方米', '㎡':'平方米' })[unit.toLowerCase()] || unit
  }
  const expected = normalize(left)
  return !!expected && expected === normalize(right)
}
