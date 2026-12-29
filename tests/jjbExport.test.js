import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import XLSX from 'xlsx'

// Execute the production API and download helper with only HTTP/browser boundaries supplied.
const api = readFileSync(new URL('../src/api/quoteRequests.js', import.meta.url), 'utf8')
  .replace(/^import .*$/gm, '').replaceAll('export ', '').replaceAll('import.meta.env', 'viteEnv')
const helper = readFileSync(new URL('../src/utils/auxiliaryClassification.js', import.meta.url), 'utf8')
  .replace(/^import .*$/gm, '').replaceAll('export ', '').replaceAll('import.meta.env', 'viteEnv')
function fixture(fetch, formatJjbExport = file => file) {
  const events = { urls: [], clicks: 0, revoked: 0, filename: null, token: 'test-token' }
  const accountToken = () => events.token
  const download = new Function('fetch', 'accountToken', 'URL', 'document', 'viteEnv', `${helper};return downloadAuthenticatedBlob`)(
    async (...args) => { events.urls.push(args); return fetch(...args) }, accountToken,
    { createObjectURL: blob => { events.blob = blob; return 'blob:test' }, revokeObjectURL: () => { events.revoked++ } },
    { createElement: () => ({ set href(v) {}, set download(v) { events.filename = v }, click() { events.clicks++ } }) }, {},
  )
  const run = new Function('request', 'downloadAuthenticatedBlob', 'accountToken', 'viteEnv', 'formatJjbExport', `${api};return exportQuoteCostRunVersion`)(
    () => { throw new Error('JSON API should not run') }, download, accountToken, {}, formatJjbExport)
  const trial = (...args) => new Function('request', 'downloadAuthenticatedBlob', 'accountToken', 'viteEnv',
    'formatJjbExport', `${api};return exportJjbTrial`)(null, download, accountToken, {}, formatJjbExport)(...args)
  return { events, run, trial }
}
const response = () => ({ ok: true, headers: { get: () => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }, blob: async () => new Blob(['xlsx']) })
test('download pins and encodes the displayed OA, item and version and sends authentication', async () => {
  const f = fixture(async () => response())
  await f.run('OA /甲', 12, 113)
  assert.equal(f.events.urls[0][0], '/api/v1/quote-requests/OA%20%2F%E7%94%B2/items/12/cost-run/versions/113/export')
  assert.equal(f.events.urls[0][1].headers.Authorization, 'Bearer test-token')
  assert.equal(f.events.filename, 'cost-run_OA _甲_12_113.xlsx')
  assert.equal(f.events.clicks, 1); assert.equal(f.events.revoked, 1)
})
test('missing version never falls back to current product data', async () => {
  const f = fixture(async () => response())
  for (const args of [['OA', 12, null], ['OA', null, 113], ['', 12, 113]]) await assert.rejects(f.run(...args), /明确/)
  assert.equal(f.events.urls.length, 0)
})
test('JSON permission errors are not downloaded under an xlsx filename', async () => {
  const f = fixture(async () => ({ ok: true, headers: { get: () => 'application/json' }, json: async () => ({ code: 403, msg: '版本无权访问' }) }))
  await assert.rejects(f.run('OA', 12, 113), /版本无权访问/); assert.equal(f.events.clicks, 0)
})
test('account change while request is pending discards the old download', async () => {
  let resolve; const f = fixture(() => new Promise(r => { resolve = r }))
  const task = f.run('OA', 12, 113); f.events.token = 'another-account'; resolve(response()); await task
  assert.equal(f.events.clicks, 0)
})
test('leaving the selected version while request is pending discards the old download', async () => {
  let resolve, current = true; const f = fixture(() => new Promise(r => { resolve = r }))
  const task = f.run('OA', 12, 113, { isCurrent: () => current }); current = false; resolve(response()); await task
  assert.equal(f.events.clicks, 0)
})

test('切换账号后丢弃尚在处理表头的文件', async () => {
  const f = fixture(async () => response(), async blob => {
    f.events.token = 'another-account'
    return blob
  })
  assert.equal(await f.run('OA', 12, 113), false)
  assert.equal(f.events.clicks, 0)
  assert.equal(f.events.blob, undefined)
})

test('下载只将父件型号、编码、规格改用父件名称的字体，保留共用样式的其他格和计算明细', async () => {
  const { formatJjbExport } = await import('../src/utils/jjbExport.js')
  const { CFB } = XLSX
  const archive = CFB.utils.cfb_new()
  const put = (path, xml) => CFB.utils.cfb_add(archive, '/xl/' + path, new TextEncoder().encode(xml))
  const styles = '<fonts count="2"><font><b/><color theme="1"/></font><font><b/><color rgb="FFFF0000"/></font></fonts>' +
    '<cellXfs count="3"><xf fontId="0"/><xf fontId="1" borderId="8"><alignment horizontal="center"/></xf>' +
    '<xf fontId="1" borderId="14" fillId="2"/></cellXfs>'
  const header = '<row r="4"><c r="A4" s="0"><v>父件名称</v></c><c r="D4" s="1"><v>父件型号</v></c></row>' +
    '<row r="5"><c r="A5" s="1"><v>父件编码</v></c><c r="D5" s="2"><v>父件规格</v></c></row>'
  const rest = '<row r="6"><c r="H6" s="2"><v>毛重</v></c><c r="L6" s="1"><v>材质</v></c></row>' +
    '<row r="7"><c r="G7" s="1"><v>51.842893</v></c></row>'
  put('styles.xml', '<styleSheet>' + styles + '</styleSheet>')
  put('worksheets/sheet1.xml', '<worksheet>' + header + rest + '</worksheet>')
  put('worksheets/sheet2.xml', '<worksheet>' + header + '</worksheet>')
  const file = new Blob([CFB.write(archive, { fileType: 'zip', type: 'array' })], { type: response().headers.get() })
  const f = fixture(async () => ({ ...response(), blob: async () => file }), formatJjbExport)
  assert.equal(await f.run('OA', 12, 113), true)
  const result = CFB.read(new Uint8Array(await f.events.blob.arrayBuffer()), { type: 'array' })
  const read = path => new TextDecoder().decode(CFB.find(result, '/xl/' + path).content)
  const formats = read('styles.xml').split('<cellXfs')[1].split('</cellXfs>')[0].match(/<xf\b[^>]*\/>|<xf\b[^>]*>.*?<\/xf>/gs)
  const sheet = read('worksheets/sheet1.xml')
  const format = cell => formats[sheet.match(new RegExp(`<c r="${cell}" s="([0-9]+)"`))[1]]
  for (const cell of ['A4', 'D4', 'A5', 'D5']) assert.match(format(cell), /fontId="0"/)
  assert.match(format('D4'), /borderId="8"><alignment horizontal="center"/)
  assert.match(format('D5'), /borderId="14" fillId="2"/)
  assert.match(format('L6'), /fontId="1"/)
  assert.ok(sheet.includes(rest))
  assert.equal(read('worksheets/sheet2.xml'), '<worksheet>' + header + '</worksheet>')
  assert.equal(f.events.blob.type, file.type)
  assert.equal(await formatJjbExport(f.events.blob), f.events.blob)

  // 若模板已有其他字体标记，即使坐标相同也不更改。
  put('styles.xml', '<styleSheet>' + styles.replace('FFFF0000', 'FF0000FF') + '</styleSheet>')
  const nonRed = new Blob([CFB.write(archive, { fileType: 'zip', type: 'array' })])
  assert.equal(await formatJjbExport(nonRed), nonRed)
})

test('财务试算下载用独立 POST 传百分数和试算校验值，正式下载仍使用原 GET', async () => {
  const f = fixture(async () => response())
  const payload = { changes: { salesPercent: '0' }, previewKey: 'preview-1' }
  await f.trial({ oaNo: 'OA /甲', oaFormItemId: 12, versionId: 113 }, payload, () => true)
  const [path, req] = f.events.urls[0]
  assert.equal(path, '/api/v1/quote-requests/OA%20%2F%E7%94%B2/items/12/cost-run/versions/113/finance-trial/export')
  assert.equal(req.method, 'POST')
  assert.equal(req.headers['Content-Type'], 'application/json')
  assert.equal(req.headers.Authorization, 'Bearer test-token')
  assert.deepEqual(JSON.parse(req.body), payload)
  assert.match(f.events.filename, /财务试算版.*113\.xlsx$/)
  await f.run('OA', 12, 113)
  assert.equal(f.events.urls[1][1].method ?? 'GET', 'GET')
  assert.equal(f.events.urls[1][1].body, undefined)
})
