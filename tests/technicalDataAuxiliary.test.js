import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { auxiliaryFromCms, auxiliaryAmountText, auxiliaryFromUpload, manualAuxiliary, auxiliaryPayload, auxiliaryTotal } from '../src/utils/technicalDataAuxiliary.js'

const source = { materialNo: 'REFERENCE-PRODUCT', name: '参考成品', model: 'MODEL', fingerprint: 'abc',
  items: [{ sourceId: 1, subjectCode: '01', subjectName: '清洗类', sourcePeriod: '2026-08', sourceAmount: 10 }] }

test('参考辅料保留表面处理原额并采用服务端扣除烧结基座后的金额，允许净额为零和手工调整', () => {
  const item = { sourceId: 2, subjectCode: '0202', subjectName: '表面处理类', sourceAmount: 1.426482,
    surface: { excludedAmount: 1.338326, remainingAmount: 0.088156 } }
  const form = auxiliaryFromCms({ ...source, items: [item, ...source.items] })
  assert.equal(form.items[0].sourceAmount, 1.426482)
  assert.equal(form.items[0].amount, '0.088156')
  assert.equal(auxiliaryTotal(form.items), '10.088156')
  form.items[0].amount = '0.071'
  assert.deepEqual(auxiliaryPayload('REFERENCE', form, 1).items[0], { itemKey: 'CMS:2', amount: '0.071' })
  item.surface = { excludedAmount: 1.426482, remainingAmount: 0 }
  assert.equal(auxiliaryFromCms({ ...source, items: [item] }).items[0].amount, '0')
})

test('TW-11 edits 10 to 12 directly, keeps the original and only sends identity and current amount', () => {
  const form = auxiliaryFromCms(source)
  assert.equal(form.items[0].amount, '10')
  form.items[0].amount = '12'
  assert.equal(form.items[0].sourceAmount, 10)
  assert.equal(source.items[0].sourceAmount, 10)
  assert.deepEqual(auxiliaryPayload('REFERENCE', form, 3), { expectedVersion: 3, entryMode: 'REFERENCE',
    referenceMaterialNo: 'REFERENCE-PRODUCT', referenceFingerprint: 'abc', items: [{ itemKey: 'CMS:1', amount: '12' }] })
})

test('TW-11 blank stays incomplete, explicit zero is accepted and decimal totals remain exact', () => {
  assert.equal(auxiliaryAmountText(1e-8), '0.00000001')
  assert.equal(auxiliaryAmountText(null), '')
  const form = auxiliaryFromCms(source)
  form.items[0].amount = ''
  assert.equal(auxiliaryPayload('REFERENCE', form, 0).items[0].amount, null)
  assert.equal(auxiliaryTotal(form.items), '待填完整')
  form.items[0].amount = '0'
  assert.equal(auxiliaryPayload('REFERENCE', form, 0).items[0].amount, '0')
  assert.equal(auxiliaryTotal(form.items), '0')
  assert.equal(auxiliaryTotal([{ amount: '.1' }]), '待填完整')
  assert.equal(auxiliaryTotal([{ amount: '0.1' }, { amount: '0.2' }]), '0.3')
  assert.equal(auxiliaryTotal([{ amount: '0.08157002' }, { amount: '0.25' }, { amount: '0.00673167' }]), '0.33830169')
  for (const amount of ['-1', '1e100', '0.000000001', '1000000000000']) {
    form.items[0].amount = amount
    assert.throws(() => auxiliaryPayload('REFERENCE', form, 0), /本次金额/)
  }
})

test('TW-11 upload preserves category and allows an empty finance subject, switching mode isolates sources', () => {
  const upload = { fileName: '辅料.xlsx', fileSha256: 'def', sheetName: '辅料', items: [
    { itemKey: 'UPLOAD:辅料:1', name: '清洗液', amountPerProduct: 0.25, category: '清洗类', secondarySubjectName: null } ] }
  const form = auxiliaryFromUpload(upload)
  form.items[0].amount = '0.5'
  assert.equal(form.items[0].source.upload.item.category, '清洗类')
  assert.equal(form.items[0].source.upload.item.secondarySubjectName, null)
  assert.deepEqual(auxiliaryPayload('UPLOAD', form, 1), { expectedVersion: 1, entryMode: 'UPLOAD', fileSha256: 'def',
    items: [{ itemKey: 'UPLOAD:辅料:1', amount: '0.5' }] })
  assert.equal(auxiliaryFromCms(source).items[0].amount, '10')
})

test('TW-11 uses the reviewed direct amount form and removes abandoned manual pricing routes', () => {
  const form = readFileSync(new URL('../src/components/technical-data/TechnicalDataAuxiliaryForm.vue', import.meta.url), 'utf8')
  const router = readFileSync(new URL('../src/router/index.js', import.meta.url), 'utf8')
  assert.match(form, /上传辅料表/)
  assert.match(form, /v-model="row.amount"/)
  assert.doesNotMatch(form, /multiplier|用量倍数|lossRate/)
  assert.doesNotMatch(router, /TechnicalDataAuxiliaryPage|auxiliary\/entry|auxiliary\/reference/)
})


test('manual auxiliary saves one exact amount with a distinct source key', () => {
  const form = manualAuxiliary('0.03170001')
  assert.deepEqual(auxiliaryPayload('MANUAL', form, 2), {
    expectedVersion: 2, entryMode: 'MANUAL', items: [{ itemKey: 'MANUAL_AUXILIARY', amount: '0.03170001' }],
  })
})

test('板换只缺用电时只提交明确选择和满炉数，免收时去掉残留数量', () => {
  const power = (choice, quantity) => auxiliaryPayload('PLATE_VACUUM_ONLY', null, 3, { choice, quantity })
  assert.throws(() => power('', ''), /是否需要真空炉用电/)
  for (const n of ['', '0', '-1', '1.2', '2147483648']) assert.throws(() => power('YES', n), /正整数/)
  assert.deepEqual(power('YES', '240'), {
    expectedVersion: 3, entryMode: 'PLATE_VACUUM_ONLY', items: [], vacuumChoice: 'YES', vacuumQuantity: 240,
  })
  assert.deepEqual(power('NO', '240'), {
    expectedVersion: 3, entryMode: 'PLATE_VACUUM_ONLY', items: [], vacuumChoice: 'NO',
  })
})

test('板换辅料与用电一起补录时保留原辅料金额，不把满炉数或用电费放入辅料行', () => {
  const form = manualAuxiliary('1.25')
  const plain = auxiliaryPayload('MANUAL', form, 7)
  const filled = auxiliaryPayload('MANUAL', form, 7, { choice: 'YES', quantity: '240' })
  assert.deepEqual(filled, { ...plain, vacuumChoice: 'YES', vacuumQuantity: 240 })
  assert.equal(filled.items[0].amount, '1.25')
  assert.equal(filled.items.length, 1)
  assert.equal('vacuumChoice' in plain, false)
})
