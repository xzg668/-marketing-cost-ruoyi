// Keep the 8-place quantity and 6-place line amount on the same half-up boundaries as costing.
function decimal(value) {
  const text = String(value ?? '').trim()
  const match = /^(\d+)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(text)
  if (!match || text.length > 64 || Math.abs(Number(match[3] || 0)) > 64) return null
  const fraction = match[2] || ''
  const power = fraction.length - Number(match[3] || 0)
  const units = BigInt(match[1] + fraction)
  return { units: units * BigInt(10) ** BigInt(Math.max(-power, 0)), scale: BigInt(10) ** BigInt(Math.max(power, 0)) }
}

function rounded(n, d) {
  return (n + d / BigInt(2)) / d
}

function usage(child, base) {
  const q = decimal(child), b = decimal(base)
  if (!q?.units || !b?.units) return null
  return rounded(q.units * b.scale * BigInt(1e8), b.units * q.scale)
}

export function quantityPerProduct(child, base) {
  const result = usage(child, base)
  return result == null ? null : Number(result) / 1e8
}

export function validPackageNumber(value) {
  const v = decimal(value)
  return !!v?.units && v.units < BigInt(1e12) * v.scale && (v.units * BigInt(1e8)) % v.scale === BigInt(0)
}

function priceOrigin(systemPrice, uploaded, revised, edited, price, canEnter) {
  if (systemPrice && uploaded) return '上传价'
  if (systemPrice && revised != null) return '补录价'
  if (systemPrice) return '系统价'
  if (edited) return '包装补价'
  if (price != null) return '价格模块'
  return canEnter ? '待补价' : '待核实'
}

export function packageCostSummary(form, lookup) {
  let total = BigInt(0), missing = 0, invalid = 0
  const rows = form.items.map(row => {
    const automatic = lookup(row)
    const systemPrice = automatic.unitPrice != null
    const canEnter = !systemPrice && automatic.canEnter === true
    const edited = !systemPrice && row.confirmedUnitPrice != null && row.confirmedUnitPrice !== ''
    const price = systemPrice ? row.uploadedUnitPrice || automatic.revisedUnitPrice || automatic.unitPrice
      : edited ? row.confirmedUnitPrice : automatic.draftPrice
    const origin = priceOrigin(systemPrice, row.uploadedUnitPrice, automatic.revisedUnitPrice, edited, price, canEnter)
    const perProduct = usage(row.quantity, form.parentBaseQuantity)
    const p = decimal(price)
    const badInput = !validPackageNumber(form.parentBaseQuantity) || !validPackageNumber(row.quantity) || !perProduct
      || (edited && !validPackageNumber(price))
    let amount = null
    if (badInput) invalid++
    else if (!p) missing++
    else {
      const micros = rounded(perProduct * p.units, p.scale * BigInt(100))
      total += micros
      amount = Number(micros) / 1e6
    }
    return { row, automatic, price, origin, systemPrice, canEnter, edited, badInput, amount, perProduct: perProduct == null ? null : Number(perProduct) / 1e8 }
  })
  return { rows, missing, invalid, total: !rows.length || missing || invalid ? null : Number(total) / 1e6 }
}
