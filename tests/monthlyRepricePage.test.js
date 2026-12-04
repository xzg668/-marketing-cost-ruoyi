import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import { runInNewContext } from 'node:vm'
import { parse } from '@vue/compiler-sfc'
import { compile, createSSRApp, h } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { monthlyRepricePublication } from '../src/utils/monthlyRepricePublication.js'
const root=path.resolve(import.meta.dirname,'..')
const api=fs.readFileSync(path.join(root,'src/api/monthlyReprice.js'),'utf8')
const page=fs.readFileSync(path.join(root,'src/pages/MonthlyRepricePage.vue'),'utf8')

function fragmentByClass(node, name) {
  if (node.props?.some(prop => prop.name === 'class' && prop.value?.content.split(' ').includes(name)))
    return node.loc.source
  for (const child of node.children || []) {
    const panel = fragmentByClass(child, name)
    if (panel) return panel
  }
}

const template = parse(page).descriptor.template.ast
const toolbar = ['head-actions', 'progress-caption', 'progress-row', 'release-section']
  .map(name => fragmentByClass(template, name)).join('\n')
async function renderToolbar(canOperate, fields, { confirmError = '', quotationBlocked = true } = {}) {
  const batch = { status: 'FAILED', repriceNo: 'MRP', pricingMonth: '2026-12', totalCount: 327,
    successCount: 289, failedCount: 38, resultRevision: 330, checkedRevision: null, ...fields }
  const view = { batch, canOperate, quotationBlocked, statistics: { successful: 289, failed: 38, running: 0, pending: 0 } }
  const publication = monthlyRepricePublication(view)
  const app = createSSRApp({
    render: compile(toolbar),
    setup: () => ({ batch, view, publication, percentage: publication.percentage, pricingMonth: batch.pricingMonth,
      busy: false, actionInProgress:'',confirmError,confirmNeedsRefresh:Boolean(confirmError),error: '', refresh() {}, run() {}, showUncalculated() {} }),
  })
  for (const [component, tag] of [['ElButton', 'button'], ['ElTag', 'span']]) {
    app.component(component, { setup: (_, { slots }) => () => h(tag, slots.default?.()) })
  }
  const html = await renderToString(app)
  return { html, buttons: [...html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)]
    .map(match => match[1].replace(/<[^>]*>/g, '').trim()) }
}

describe('1130 调价入口与旧历史读取',()=>{
  it('一键、重试及确认使用新契约，不再调用六个停用操作',()=>{
    for(const route of ['/1130/current','/1130/start','/retry','/confirm']) assert.ok(api.includes(route))
    for(const name of ['createMonthlyRepriceBatch','expandMonthlyRepriceBatch','prepareMonthlyRepriceLinkedPrice','cancelMonthlyRepriceBatch','retryMonthlyRepriceFailedTasks']) assert.ok(!api.includes(name))
  })
  it('确认只调用原confirm端点，传当前结果版本', async () => {
    const calls=[]
    const ctx={ request:(path, options)=>calls.push({path,options}) }
    const body=api.replace(/^import .*$/gm,'').replaceAll('export const','const')
    runInNewContext(body + '\nglobalThis.submit=checkAndConfirmReprice',ctx)
    await ctx.submit('本批/1',330)
    assert.deepEqual(JSON.parse(JSON.stringify(calls)),[{path:'/api/v1/monthly-reprice/1130/%E6%9C%AC%E6%89%B9%2F1/confirm',options:{method:'POST',body:{resultRevision:330},suppressErrorToast:true}}])
    assert.doesNotMatch(page,/recheckReprice|run\('recheck'\)/)
  })
  it('按钮使用服务端真实总监资格，确认绑定当前检查版本',()=>{
    assert.match(page,/view.canOperate/)
    assert.match(page,/publication.canConfirm/)
    assert.match(page,/checkAndConfirmReprice\(submitted.repriceNo,submitted.resultRevision\)/)
    assert.doesNotMatch(page,/v-hasPermi|v-hasRole/)
  })
  it('技术只读账号可查看批次，检查通过后也没有调价确认按钮', async () => {
    const checked = { status: 'WAIT_CONFIRM', checkStatus: 'PASSED', checkedRevision: 330 }
    const operator = await renderToolbar(true, checked)
    assert.ok(operator.buttons.includes('确认调价'))
    const technician = await renderToolbar(false, checked)
    assert.ok(technician.buttons.includes('刷新'))
    assert.ok(!technician.buttons.some(label => label.includes('确认调价') || label.includes('确认本次补算')))
  })
  it('处理100%只需一次确认，成功数清楚可见，发布前保留待检查状态', async () => {
    const unchecked = await renderToolbar(true, { checkStatus: 'PENDING' })
    assert.equal(unchecked.buttons.filter(b=>b.includes('确认调价')).length,1)
    assert.ok(unchecked.buttons.includes('确认调价'))
    assert.match(unchecked.html,/已核算成功 289 项/)
    assert.match(unchecked.html, /327 \/ 327/)
    assert.match(unchecked.html, /100%/)
    assert.match(unchecked.html, /38 项失败/)
    assert.match(unchecked.html, /待检查成功结果/)
    assert.doesNotMatch(unchecked.html, /已调价/)
    for (const fields of [
      { status: 'CHECKING' },
      { status: 'WAIT_CONFIRM', checkStatus: 'FAILED', checkedRevision: 330 },
      { status: 'WAIT_CONFIRM', checkStatus: 'PASSED', checkedRevision: 329 },
    ]) {
      assert.ok(!(await renderToolbar(true, fields)).buttons.includes('确认调价'))
    }
    const partial = await renderToolbar(false, { status: 'CONFIRMED', confirmedAt: '2026-12-02T20:25:00',
      publishedRevision: 330, checkedRevision: 330, checkStatus: 'PASSED' }, { quotationBlocked: false })
    assert.match(partial.html, />已调价<\/span>/)
    assert.match(partial.html, /289 项已调价，报价已恢复/)
    assert.match(partial.html, /38 项核算失败/)
    assert.doesNotMatch(partial.html, /327 项已调价/)
  })
  it('检查报告中的特殊字符仅作为纯文本显示',async()=>{
    const {html}=await renderToolbar(true,{}, { confirmError: '检查失败 <img src=x onerror=alert(1)>' })
    assert.match(html,/&lt;img src=x onerror=alert\(1\)&gt;/)
    assert.doesNotMatch(html,/<img src=x/)
  })
  it('保留历史列表、结果分页及保存明细读取',()=>{
    for(const name of ['fetchMonthlyRepriceBatches','fetchMonthlyRepriceResults','fetchMonthlyRepricePartItems','fetchMonthlyRepriceCostItems']) assert.ok(page.includes(name))
    assert.match(page,/v.list/)
    assert.match(page,/resultPage/)
  })
  it('业务单元切换和离开页面使迟到请求失效',()=>{
    assert.match(page,/user.businessUnitType/)
    assert.match(page,/current===epoch/)
    assert.match(page,/onUnmounted/)
    assert.match(page,/clearInterval/)
  })
})
