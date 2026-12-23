import test from 'node:test'
import assert from 'node:assert/strict'
import { canImportWeights, weightDetails, partFields, dimensionFields, results, dateTime } from '../src/utils/plateMakeWeights.js'

const sample = {
  input: { partModel: 'S-01', materialNo: null, density: '7.93', netVolume: '25.087049', radius: '0' },
  grossWeight: '0.2857493028', netWeight: '0.19894029857', scrapWeight: '0.08680900423',
}

test('展开行包含模板所有输入、五项公式和备注，保留零值和净重精度', () => {
  const details = weightDetails(sample)
  assert.equal(details.length, 22)
  assert.equal(new Set(details.map(item => item.key)).size, 22)
  assert.equal(details.find(x => x.key === 'netWeight').current, '0.19894029857')
  assert.equal(details.find(x => x.key === 'radius').current, '0')
  assert.equal(details.find(x => x.key === 'materialNo').current, '—')
  assert.equal(details.find(x => x.key === 'density').label, '材料密度（g/cm³）')
})

test('加工类型和零件料号独立展示，旧快照可读，前导零保留', () => {
  const next = { ...sample, input: { ...sample.input, processType: '冲压', partNo: '000082' } }
  assert.deepEqual(partFields.map(x => x.label),
    ['序号', '大类', '加工类型', '零件料号', '零部件名称', '零部件型号', '原材料料号', '原材料规格'])
  assert.deepEqual(weightDetails(next, sample).map(x => [x.label, x.previous, x.current]), [
    ['加工类型', '—', '冲压'], ['零件料号', '—', '000082'],
  ])
  assert.deepEqual(weightDetails({ ...sample, input: { ...sample.input, processType: null, partNo: null } }, sample), [])
})

test('只有填报项能修改，五项计算值单独展示', () => {
  const editable = [...partFields, ...dimensionFields].map(x => x.key)
  assert.deepEqual(results.filter(x => editable.includes(x.key)), [])
  assert.deepEqual(dimensionFields.filter(x => x.required).map(x => x.key), ['length', 'width', 'thickness', 'density', 'netVolume'])
  assert.deepEqual(results.map(x => x.key), ['grossWeight', 'netWeight', 'scrapWeight', 'grossVolume', 'scrapVolume'])
})

test('补填料号和改净体积时能查看每一项变更，空值与零分开', () => {
  const next = { ...sample, input: { ...sample.input, materialNo: '0001', netVolume: '20', radius: null },
    netWeight: '0.1586', scrapWeight: '0.1271493028' }
  assert.deepEqual(weightDetails(next, sample).map(x => [x.key, x.previous, x.current]), [
    ['materialNo', '—', '0001'], ['radius', '0', '—'], ['netVolume', '25.087049', '20'],
    ['netWeight', '0.19894029857', '0.1586'], ['scrapWeight', '0.08680900423', '0.1271493028'],
  ])
  assert.deepEqual(weightDetails(sample, sample), [])
})

test('无预览、有错行和相同文件不可确认，允许新增或增量更新', () => {
  const data = { errors: [], inserted: 1, updated: 0, fingerprint: 'version' }
  assert.equal(canImportWeights(null), false)
  assert.equal(canImportWeights({ ...data, errors: [{ row: 6 }] }), false)
  assert.equal(canImportWeights({ ...data, fingerprint: null }), false)
  assert.equal(canImportWeights({ ...data, inserted: 0, unchanged: 2 }), false)
  assert.equal(canImportWeights(data), true)
  assert.equal(canImportWeights({ ...data, inserted: 0, updated: 2 }), true)
})

test('后端已保存的北京时间保持原值', () => {
  assert.equal(dateTime('2026-12-21T12:30:45.278'), '2026-12-21 12:30:45')
})
