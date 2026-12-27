import test from 'node:test'
import assert from 'node:assert/strict'
import { effectScope, shallowRef } from 'vue'
import { useJjbTrial, trialRateField } from '../src/composables/useJjbTrial.js'

function source(versionId = 1) {
  return {
    identity: { versionId, oaNo: 'OA', oaFormItemId: 7, monthly: true, status: 'SUCCESS' },
    header: { productProperty: '标准品' },
    rows: [
      { section: 'ORDINARY_PARTS', kind: 'PART', code: 'LOSS', rate: '4' },
      { section: 'ORDINARY', kind: 'COST', code: 'LOSS', rate: '0.000000123456789012' },
      ...['MGMT_EXP', 'SALES_EXP', 'FIN_EXP'].map((code, i) => ({
        section: 'THREE_EXPENSES', kind: 'COST', code, rate: ['0', '0.12', '0'][i], remark: i === 1 ? '（OEM）' : '',
      })),
    ],
    totals: { totalCost: '112.000000' },
  }
}

function setup(t, download) {
  const scope = effectScope()
  t.after(() => scope.stop())
  const sheet = shallowRef(source())
  let user = 'A'
  const pending = [], downloads = []
  const trial = scope.run(() => useJjbTrial(() => sheet.value, {
    account: () => user,
    preview: (identity, changes) => new Promise((resolve, reject) => {
      pending.push({ identity, changes, reject, done(total = '112.000000', key = 'abc') {
        resolve({ sheet: { ...source(identity.versionId), totals: { totalCost: total } }, previewKey: key })
      } })
    }),
    download: download ?? (async (...args) => downloads.push(args)),
  }))
  return { sheet, trial, pending, downloads, switchUser: () => { user = 'B' } }
}

test('只编辑费用科目，OEM 营业费率、零值、长小数和原属性完整带出', async t => {
  const { sheet, trial, pending } = setup(t)
  assert.equal(trialRateField(sheet.value.rows[0]), undefined)
  assert.equal(trialRateField(sheet.value.rows[2]), 'managementPercent')
  assert.equal(trialRateField(sheet.value.rows[3]), 'salesPercent')
  const task = trial.open()
  assert.deepEqual({ ...trial.draft.value }, { lossPercent: '0.0000123456789012', managementPercent: '0',
    salesPercent: '12', financePercent: '0', productProperty: '标准品' })
  assert.deepEqual(pending[0].changes, {})
  pending[0].done()
  await task
  assert.equal(trial.canExport.value, true)
})

test('只发变更值，切换页签保留试算，恢复只清副本，不能导出上一次的结果', async t => {
  const { sheet, trial, pending, downloads } = setup(t)
  const start = JSON.stringify(sheet.value)
  const open = trial.open()
  pending[0].done()
  await open
  trial.edit('salesPercent', '0')
  trial.edit('productProperty', '非标品')
  await trial.exportTrial()
  assert.equal(downloads.length, 0)
  const first = trial.calculate()
  assert.deepEqual(pending[1].changes, { salesPercent: '0', productProperty: '非标品' })
  trial.edit('salesPercent', '10.1257')
  const last = trial.calculate()
  pending[2].done('115.631985', 'second')
  await last
  pending[1].done('105.000000', 'late')
  await first
  assert.equal(trial.display.value.totals.totalCost, '115.631985')
  trial.close()
  assert.equal(trial.display.value, sheet.value)
  await trial.open()
  assert.equal(trial.display.value.totals.totalCost, '115.631985')
  await trial.exportTrial()
  assert.deepEqual(downloads[0][1], { changes: { salesPercent: '10.1257', productProperty: '非标品' }, previewKey: 'second' })
  const reset = trial.reset()
  if (pending[3]) pending[3].done()
  await reset
  assert.equal(trial.display.value.totals.totalCost, '112.000000')
  assert.equal(trial.draft.value.salesPercent, '12')
  assert.equal(JSON.stringify(sheet.value), start)
})

test('切换版本、登录身份和关闭页面都不能让旧试算或下载落到新版本', async t => {
  const { trial, pending, sheet, downloads, switchUser } = setup(t)
  const old = trial.open()
  sheet.value = source(2)
  pending[0].done('80.000000')
  await old
  assert.equal(trial.active.value, false)
  assert.equal(trial.display.value, sheet.value)
  const current = trial.open()
  pending[1].done()
  await current
  await trial.exportTrial()
  assert.equal(downloads[0][0].versionId, 2)
  assert.equal(downloads[0][2](), true)
  switchUser()
  assert.equal(downloads[0][2](), false)
  await trial.exportTrial()
  assert.equal(downloads.length, 1)
  sheet.value = { ...source(3), identity: { ...source(3).identity, monthly: false } }
  assert.equal(trial.available.value, false)
})

test('请求失败时显示实际原因，禁止导出并保留已输入的参数供修改', async t => {
  const { trial, pending, downloads } = setup(t)
  const open = trial.open()
  pending[0].done()
  await open
  trial.edit('lossPercent', '-2')
  const invalid = trial.calculate()
  pending[1].reject(new Error('净损失率应大于等于零'))
  await invalid
  assert.match(trial.error.value, /净损失率/)
  assert.equal(trial.draft.value.lossPercent, '-2')
  assert.equal(trial.canExport.value, false)
  await trial.exportTrial()
  assert.equal(downloads.length, 0)
})

test('等待和失败时仅打印提示，屏幕保留输入和旧结果，重试成功后可打印', async t => {
  const { trial, pending } = setup(t)
  assert.equal(trial.printNotice.value, '')
  const start = trial.open()
  assert.match(trial.printNotice.value, /正在试算/)
  pending[0].done()
  await start
  assert.equal(trial.printNotice.value, '')
  trial.edit('managementPercent', '12')
  assert.match(trial.printNotice.value, /正在试算/)
  const update = trial.calculate()
  assert.match(trial.printNotice.value, /正在试算/)
  pending[1].reject(new Error('请求超时'))
  await update
  assert.match(trial.printNotice.value, /试算失败/)
  assert.equal(trial.draft.value.managementPercent, '12')
  assert.equal(trial.display.value.totals.totalCost, '112.000000')
  const retry = trial.calculate()
  assert.match(trial.printNotice.value, /正在试算/)
  pending[2].done('124.000000')
  await retry
  assert.equal(trial.printNotice.value, '')
  assert.equal(trial.display.value.totals.totalCost, '124.000000')
})

test('迟到的失败不影响新结果，切回正式表、换版和首次试算失败分别判断', async t => {
  const { trial, sheet, pending } = setup(t)
  const first = trial.open()
  trial.edit('productProperty', '定制品')
  const latest = trial.calculate()
  pending[1].done()
  await latest
  pending[0].reject(new Error('旧请求失败'))
  await first
  assert.equal(trial.printNotice.value, '')
  const reset = trial.reset()
  pending[2].done('112.000000', '')
  await reset
  assert.match(trial.printNotice.value, /试算失败/)
  trial.close()
  assert.equal(trial.printNotice.value, '')
  const reopen = trial.open()
  assert.match(trial.printNotice.value, /正在试算/)
  sheet.value = source(2)
  pending[3].reject(new Error('上一版超时'))
  await reopen
  assert.equal(trial.printNotice.value, '')
})

test('Excel 下载中或下载失败都可以打印已成功的试算', async t => {
  const { trial, pending } = setup(t, async () => { throw new Error('下载失败') })
  const start = trial.open()
  pending[0].done()
  await start
  const exporting = trial.exportTrial()
  assert.equal(trial.exporting.value, true)
  assert.equal(trial.printNotice.value, '')
  await exporting
  assert.equal(trial.error.value, '下载失败')
  assert.equal(trial.canExport.value, false)
  assert.equal(trial.printNotice.value, '')
})

test('试算仍为完整十六列表格，行内可改净损失、三费和属性，禁用所有正式办理入口', async () => {
  const { readFileSync } = await import('node:fs')
  const { parse } = await import('@vue/compiler-sfc')
  const { compile, createSSRApp } = await import('vue')
  const { renderToString } = await import('@vue/server-renderer')
  const layout = await import('../src/utils/jjbSheet.js')
  const tpl = parse(readFileSync(new URL('../src/components/JjbSheet.vue', import.meta.url), 'utf8')).descriptor.template.content
  const render = compile('<table>' + tpl.slice(tpl.indexOf('<tbody '), tpl.lastIndexOf('</tbody>') + 8) + '</table>')
  const sheet = source()
  sheet.rows = sheet.rows.map((row, i) => ({ ...row, key: String(i), name: row.code, amount: '1.000000' }))
  sheet.rows.push({ section: 'PROPERTY', key: 'PRODUCT_PROPERTY', kind: 'PROPERTY', name: '产品属性', remark: '标准品', coefficient: '1' },
    { section: 'PRODUCT_FEES', key: 'm', kind: 'FEE', name: '模具费', code: 'OTHER_EXP_TECH_MOULD', amount: '0.000000' })
  const trial = { active: true, calculate() {}, display: sheet, draft: { productProperty: '标准品', salesPercent: '12', lossPercent: '1' } }
  const html = await renderToString(createSSRApp({ render, setup: () => ({ ...layout, trial, sheet, trialRateField,
    inTrial: true, numericColumns: new Set(), groups: layout.sheetGroups(sheet), totals: layout.sheetTotals(sheet),
    canEditShape: true, feeAccess: true, wageVersion: '1', attributes: ['标准品', '非标品', '定制品'] }) }))
  assert.equal((html.match(/<input /g) || []).length, 4)
  assert.equal((html.replace(/<[^>]*>/g, '').match(/（OEM）/g) || []).length, 1)
  assert.match(html, /<select[^>]+产品属性/)
  assert.match(html, /<option[^>]*>非标品<\/option>/)
  assert.match(html, /<option[^>]*>定制品<\/option>/)
  assert.match(html, /data-column="processingFee"/)
  assert.match(html, /112\.000000/)
  assert.doesNotMatch(html, /jjb-fee-link|jjb-trace-link|<button|finance-direct-wage-editor/)
})
