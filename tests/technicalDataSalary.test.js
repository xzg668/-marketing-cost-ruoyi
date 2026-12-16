import test from 'node:test'
import assert from 'node:assert/strict'
import { salaryReferencePayload, salaryUploadPayload, salaryManualPayload, salaryTotal } from '../src/utils/technicalDataSalary.js'

const source = () => ({ materialNo: 'REF-A', fingerprint: 'fingerprint-a',
  direct: { amountYuan: '4.050877', sourcePeriod: '2026-11' },
  indirect: { amountYuan: '0.099600', sourcePeriod: '2026-01' }, issues: [] })

test('工资参考一次选择两项，仅提交身份，不由客户端改写金额和来源期间', () => {
  assert.deepEqual(salaryReferencePayload(source(), 7), { entryMode: 'REFERENCE', expectedVersion: 7,
    referenceMaterialNo: 'REF-A', referenceFingerprint: 'fingerprint-a' })
  assert.equal(salaryTotal('4.050877', '0.099600'), '4.150477')
  assert.equal(salaryTotal('3.998735', '0.099600'), '4.098335')
})
test('工资展示区分缺失和有效零金额，十进制求和不丢精度', () => {
  assert.equal(salaryTotal(null, '1'), '—')
  assert.equal(salaryTotal('0', '0'), '0.000000')
  assert.equal(salaryTotal('0.1', '0.2'), '0.300000')
  assert.equal(salaryTotal('999999999999.999999', '0.000001'), '1000000000000.000000')
  assert.equal(salaryTotal('0.00000001', '0.00000002'), '0.00000003')
})
test('参考成品只有直接人工时可以选择，缺直接人工及异常来源继续阻止保存', () => {
  assert.equal(salaryReferencePayload({ ...source(), indirect: null }, 1).referenceMaterialNo, 'REF-A')
  for (const value of [null, { ...source(), direct: null }, { ...source(), issues: ['来源异常'] }]) {
    assert.throws(() => salaryReferencePayload(value, 1), /直接人工/)
  }
})
test('上传的元金额不再除以100，仅提交文件摘要和辅助工资来源', () => {
  const upload = { fileSha256: 'file-a', amountFen: '52.6034', amountYuan: '0.52603400', items: [{ row: 3 }], issues: [] }
  const indirect = { ...source(), direct: null }
  assert.deepEqual(salaryUploadPayload(upload, indirect, 9, true), { entryMode: 'UPLOAD', expectedVersion: 9, hasIndirectSalary: true,
    fileSha256: 'file-a', referenceMaterialNo: 'REF-A', referenceFingerprint: 'fingerprint-a' })
  assert.equal(salaryTotal(upload.amountYuan, indirect.indirect.amountYuan), '0.625634')
  assert.throws(() => salaryUploadPayload({ ...upload, issues: ['公式错误'] }, indirect, 9), /校验通过/)
  assert.throws(() => salaryUploadPayload(upload, source(), 9, true), /辅助人员/)
  assert.throws(() => salaryUploadPayload(upload, null, 9, true), /辅助人员/)
  assert.throws(() => salaryUploadPayload(upload, null, 9, null), /是否有辅助人员工资/)
  assert.deepEqual(salaryUploadPayload(upload, null, 9, false), {
    entryMode: 'UPLOAD', expectedVersion: 9, fileSha256: 'file-a', hasIndirectSalary: false,
  })
})

test('直接人工参考料号时默认跟随，单独手填辅助工资保留直接人工料号、指纹及调整', () => {
  const reference = source()
  const adjustment = { mode: 'FACTOR', value: '1.1' }
  const original = salaryReferencePayload(reference, 8, adjustment)
  const indirectManual = { amount: '0.123456', note: '试制辅助工时' }
  assert.deepEqual(salaryReferencePayload(reference, 8, adjustment, indirectManual), { ...original, indirectManual })
  assert.deepEqual(salaryReferencePayload(reference, 8, adjustment, null), original)
  assert.equal(salaryReferencePayload({ ...reference, indirect: null }, 8, null, indirectManual).indirectManual.amount, '0.123456')
  assert.throws(() => salaryReferencePayload(null, 8, null, indirectManual), /直接人工/)
})

test('工时表和手填直接工资均可独立填写辅助工资，显式零和无辅助工资区分', () => {
  const upload = { fileSha256: 'wage-file', amountYuan: '0.52603400', items: [{}], issues: [] }
  const indirectManual = { amount: '0', note: '工序核定' }
  assert.deepEqual(salaryUploadPayload(upload, null, 1, true, indirectManual), {
    entryMode: 'UPLOAD', fileSha256: 'wage-file', expectedVersion: 1, hasIndirectSalary: true, indirectManual,
  })
  assert.deepEqual(salaryManualPayload('1.25', '组装', null, 2, true, indirectManual), {
    entryMode: 'MANUAL', manual: { amount: '1.25', note: '组装' }, expectedVersion: 2, hasIndirectSalary: true, indirectManual,
  })
  assert.throws(() => salaryUploadPayload(upload, null, 1, false, indirectManual), /辅助/)
  assert.throws(() => salaryManualPayload('1', '组装', { ...source(), direct: null }, 1, true, indirectManual), /辅助/)
  for (const amount of ['', ' ', '-1', '1.0000001', '1e3', '1000000000000', null]) {
    assert.throws(() => salaryReferencePayload(source(), 1, null, { ...indirectManual, amount }), /辅助/)
  }
  for (const note of [' ', '字'.repeat(501)]) {
    assert.throws(() => salaryUploadPayload(upload, null, 1, true, { amount: '0.1', note }), /辅助/)
  }
})
