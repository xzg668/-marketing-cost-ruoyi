import assert from 'node:assert/strict'
import test from 'node:test'
import { partNumber, partDescription, suggestionKeywords, mergeSuggestions } from '../src/utils/drawingPartIdentity.js'

test('没有有效图号时用名称和材质找候选，保留型号中的斜杠和连字符', () => {
  for (const code of ['/', ' ／ ', '-', '－', '—', '–', '', null, undefined]) {
    assert.equal(partNumber(code), '')
    assert.deepEqual(suggestionKeywords(code, '金丝', 'HD2-30'), ['金丝', 'HD2-30'])
  }
  assert.deepEqual(suggestionKeywords(' A/B-1 ', '接管', '铜'), ['A/B-1'])
  assert.deepEqual(suggestionKeywords('', '金丝', '金丝'), ['金丝'])
  assert.deepEqual(suggestionKeywords('-', '/', 'S304'), ['S304'])
  assert.equal(partDescription('金丝', 'HD2-30'), '金丝 · HD2-30')
  assert.equal(partDescription('HD2', 'hd2'), 'HD2')
  assert.equal(partDescription('/', 'S304'), 'S304')
  assert.equal(partDescription('胶水', '-'), '胶水')
})
test('名称和材质都命中的料号排前，去重且只返回候选', () => {
  const a = { materialNo: 'A' }, b = { materialNo: 'B' }, c = { materialNo: 'C' }
  assert.deepEqual(mergeSuggestions([[a, b], [c, b]]), [b, a, c])
  assert.deepEqual(mergeSuggestions([[a]]), [a])
})
