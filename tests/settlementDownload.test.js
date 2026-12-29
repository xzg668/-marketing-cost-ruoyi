import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const helper = read('../src/utils/auxiliaryClassification.js').replace(/^import .*$/gm, '').replaceAll('export ', '').replaceAll('import.meta.env', 'viteEnv')
const settlement = read('../src/api/settlementPrices.js').replace(/^import .*$/gm, '').replaceAll('export ', '')
function fixture(response) {
  const calls = [], downloads = []
  const fetch = async path => { calls.push(path); return response }
  const url = { createObjectURL: () => 'blob:workbook', revokeObjectURL() {} }
  const doc = { createElement: () => ({ click() { downloads.push(this.download) } }) }
  const load = new Function('fetch', 'accountToken', 'URL', 'document', 'viteEnv',
    helper + '\n' + settlement + '\nreturn downloadSettlementRecord')
  return { calls, downloads, download: load(fetch, () => 'test', url, doc, {}) }
}

const response = kind => new Response(new Blob(['book']), { headers: { 'X-Settlement-Workbook': kind } })
test('原件在时按上传文件名下载，原件缺失时整批参考稿有自己的文件名', async () => {
  const original = fixture(response('original'))
  await original.download({ id: 1, file_name: '原件.xls', original_available: true })
  assert.deepEqual(original.downloads, ['原件.xls'])
  for (const detail of [
    { id: 47, sourceFileName: '原件.xls', priceMonth: '2026-12' },
    { id: 47, file_name: '原件.xls', month: '2026-12', original_available: true },
    { id: 47, file_name: '原件.xls', month: '2026-12', original_available: false },
  ]) {
    const file = fixture(response('reference'))
    await file.download(detail)
    assert.deepEqual(file.calls, ['/api/v1/settlement-prices/47/download'])
    assert.deepEqual(file.downloads, ['结算价参考稿-2026-12-47.xlsx'])
  }
})
test('无权限和页面已切换时不触发任何文件，也不再另发参考稿请求', async () => {
  const denied = fixture(Response.json({ msg: '无权限' }, { status: 403 }))
  await assert.rejects(denied.download({ id: 47 }), /无权限/)
  assert.equal(denied.calls.length, 1)
  assert.deepEqual(denied.downloads, [])
  const stale = fixture(response('reference'))
  await stale.download({ id: 47 }, { isCurrent: () => false })
  assert.deepEqual(stale.calls, [])
  assert.deepEqual(stale.downloads, [])
})
