export const salaryAmountText = value => value == null ? '—' : String(value)

export function adjustedDirectSalary(base, adjustment) {
  if (base == null) return null
  if (!adjustment) return String(base)
  const value = String(adjustment.value ?? '')
  if (!/^\d{1,12}(\.\d{1,6})?$/.test(value)) return null
  const decimals = text => {
    const [integer, fraction = ''] = String(text).split('.')
    return [BigInt(integer + fraction), 10n ** BigInt(fraction.length)]
  }
  const [a, scale] = decimals(value)
  const [b, baseScale] = adjustment.mode === 'FACTOR' ? decimals(base) : [1n, 1n]
  const divisor = scale * baseScale
  const units = (2n * a * b * 1000000n + divisor) / (2n * divisor)
  if (units >= 1000000000000000000n) return null
  return String(units / 1000000n) + '.' + String(units % 1000000n).padStart(6, '0')
}
export function salaryReferencePayload(reference, expectedVersion, adjustment = null) {
  if (!reference?.direct || reference.issues?.length) {
    throw new Error('请选择具有有效直接人工工资的参考成品')
  }
  if (adjustment && adjustedDirectSalary(reference.direct.amountYuan, adjustment) == null)
    throw new Error('请输入有效的直接工资金额或系数，最多六位小数')
  return { ...(adjustment ? { directAdjustment: adjustment } : {}), entryMode: 'REFERENCE', expectedVersion, referenceMaterialNo: reference.materialNo,
    referenceFingerprint: reference.fingerprint }
}

export function salaryUploadPayload(upload, reference, expectedVersion, hasIndirectSalary) {
  if (!upload?.fileSha256 || upload.issues?.length || !upload.items?.length || upload.amountYuan == null) {
    throw new Error('请上传校验通过的工时表')
  }
  if (typeof hasIndirectSalary !== 'boolean') throw new Error('请选择是否有辅助人员工资')
  const body = { entryMode: 'UPLOAD', expectedVersion, fileSha256: upload.fileSha256, hasIndirectSalary }
  if (!hasIndirectSalary) return body
  if (!reference?.indirect || reference.direct || reference.issues?.length) {
    throw new Error('请选择有效的辅助人员工资参考')
  }
  return { ...body, referenceMaterialNo: reference.materialNo, referenceFingerprint: reference.fingerprint }
}

export function salaryTotal(direct, indirect) {
  if (direct == null || indirect == null) return '—'
  const fixed = value => {
    const [integer, fraction = ''] = String(value).split('.')
    if (!/^\d+$/.test(integer) || !/^\d{0,8}$/.test(fraction)) return null
    return BigInt(integer) * 100000000n + BigInt(fraction.padEnd(8, '0'))
  }
  const a = fixed(direct), b = fixed(indirect)
  if (a == null || b == null) return '—'
  const total = a + b
  const fraction = String(total % 100000000n).padStart(8, '0').replace(/0+$/, '').padEnd(6, '0')
  return `${total / 100000000n}.${fraction}`
}

export function salaryManualPayload(amount, note, reference, expectedVersion, hasIndirectSalary) {
  if (!/^\d{1,12}(\.\d{1,6})?$/.test(String(amount ?? '')) || !note?.trim() || note.trim().length > 500)
    throw new Error('请填写有效的直接工资及备注说明')
  if (typeof hasIndirectSalary !== 'boolean') throw new Error('请选择是否有辅助人员工资')
  const body = { entryMode: 'MANUAL', expectedVersion, manual: { amount: String(amount), note: note.trim() }, hasIndirectSalary }
  if (!hasIndirectSalary) return body
  if (!reference?.indirect || reference.direct || reference.issues?.length) throw new Error('请选择有效的辅助人员工资参考')
  return { ...body, referenceMaterialNo: reference.materialNo, referenceFingerprint: reference.fingerprint }
}
