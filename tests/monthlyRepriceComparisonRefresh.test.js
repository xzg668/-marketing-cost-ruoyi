import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { computed, effectScope, nextTick, reactive, ref, watch } from 'vue'

const filename = new URL('../src/components/MonthlyCostComparisonPanel.vue', import.meta.url)
const script = readFileSync(filename, 'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1]
  .replace(/import [^\n]+\n/g, '')
const settle = () => new Promise(resolve => setImmediate(resolve))

function mount(t, fetcher, overrides = {}, downloadMonthlyFinanceReport) {
  const requests = []
  const props = reactive({ embedded:true, active:true, month:'2026-12', batchKey:'batch|289|38', ...overrides })
  const user = reactive({businessUnitType:'COMMERCIAL'})
  const listeners = new Map()
  const document = {visibilityState:'visible',addEventListener:(event,listener)=>listeners.set(event,listener),
    removeEventListener:event=>listeners.delete(event)}
  let mounted, unmount
  const ctx = {computed, ref, watch, AbortController, setTimeout, clearTimeout, downloadMonthlyFinanceReport, defineProps:()=>props, useUserStore:()=>user, document,
    onMounted:callback=>{mounted=callback}, onUnmounted:callback=>{unmount=callback},
    fetchMonthlyFinanceReport: query=>{
      requests.push(JSON.parse(JSON.stringify(query)))
      return fetcher ? fetcher(query) : Promise.resolve({ total:1 })
    }}
  const scope = effectScope()
  scope.run(()=>runInNewContext(script+'\nglobalThis.component={query,download,result,loading,error,exportError,exporting,category,changeCategory,changePage,metrics,draftMetrics,metricsOpen,page,baseline,comparison,oaNo,productCode};',ctx))
  mounted()
  t.after(()=>{unmount();scope.stop()})
  return {props, component:ctx.component, requests, hide(hidden){
    document.visibilityState=hidden?'hidden':'visible'
    listeners.get('visibilitychange')()
  }}
}

test('进入当期批次自动读取上月结账和本月对比，重复状态及隐藏标签不重复读取',async t=>{
  const {props,requests,hide}=mount(t)
  await settle()
  assert.equal(requests.length,1)
  assert.equal(requests[0].baselineMonth,'2026-11')
  assert.equal(requests[0].comparisonMonth,'2026-12')
  props.batchKey='batch|289|38'
  await nextTick()
  assert.equal(requests.length,1)
  props.active=false
  props.batchKey='batch|290|37'
  await settle()
  assert.equal(requests.length,1)
  props.active=true
  await settle()
  assert.equal(requests.length,2)
  hide(true)
  props.batchKey='batch|291|36'
  await settle()
  assert.equal(requests.length,2)
  hide(false)
  await settle()
  assert.equal(requests.length,3)
})

test('慢首次查询不中断；连续补算只在完成后补查一次最新状态',async t=>{
  const resolvers=[]
  const {props,component,requests}=mount(t,()=>new Promise(resolve=>resolvers.push(resolve)))
  await nextTick()
  props.batchKey='batch|290|37'
  await nextTick()
  props.batchKey='batch|291|36'
  await nextTick()
  assert.equal(requests.length,1)
  assert.equal(component.loading.value,true)
  resolvers.shift()({total:10})
  await settle()
  assert.equal(requests.length,2)
  resolvers.shift()({total:12})
  await settle()
  assert.equal(component.result.value.total,12)
  assert.equal(component.loading.value,false)
  assert.equal(requests.length,2)
})

test('后台更新沿用已查询的OA、月份、差异项、分页和正在编辑的条件；浏览历史月份不触发重查',async t=>{
  const {props,component,requests}=mount(t)
  await settle()
  component.metrics.value=['MATERIAL']
  component.oaNo.value='OA-SELECTED'
  component.page.value=3
  await component.query(false)
  component.draftMetrics.value=['LOSS']
  component.metricsOpen.value=true
  component.oaNo.value='OA-UNAPPLIED'
  props.batchKey='batch|290|37'
  await settle()
  assert.equal(requests.length,3)
  assert.deepEqual(requests[2],requests[1])
  assert.equal(component.metricsOpen.value,true)
  assert.equal(component.draftMetrics.value[0],'LOSS')
  assert.equal(component.oaNo.value,'OA-UNAPPLIED')
  component.comparison.value='2026-10'
  component.baseline.value='2026-09'
  await component.query(true)
  props.batchKey='batch|291|36'
  await settle()
  assert.equal(requests.length,4)
})

test('独立报表和无当前批次仍保留手动查询',async t=>{
  const {props,component,requests}=mount(t,null,{embedded:false})
  await settle()
  assert.equal(requests.length,0)
  props.embedded=true
  props.batchKey=''
  await settle()
  assert.equal(requests.length,0)
  await component.query(true)
  assert.equal(requests.length,1)
})


test('导出只请求一次，期间批次变化不取消下载；刷新报表仍保留导出失败原因',async t=>{
  const downloads=[]
  let finish
  const send=(selection,options)=>{
    downloads.push({selection,options})
    return new Promise((resolve,reject)=>{finish={resolve,reject}})
  }
  const {props,component,requests}=mount(t,null,{},send)
  await settle()
  const first=component.download()
  await component.download()
  props.batchKey='batch|290|37'
  await nextTick()
  assert.equal(component.exporting.value,true)
  assert.equal(downloads.length,1)
  assert.equal(downloads[0].options.signal.aborted,false)
  assert.equal(requests.length,1)
  finish.reject(new Error('服务器返回失败'))
  await first
  await settle()
  assert.equal(requests.length,2)
  assert.match(component.exportError.value,/服务器返回失败/)
  assert.equal(component.exporting.value,false)
  const retry=component.download(true)
  assert.equal(component.exportError.value,'')
  finish.resolve(true)
  await retry
  assert.equal(downloads.length,2)
  assert.equal(downloads[0].selection.all,false)
  assert.equal(downloads[1].selection.all,true)
  assert.equal(downloads[1].selection.category,'FINISHED')
  assert.equal(downloads[1].selection.page,undefined)
})

test('快速切换分类只显示最后的结果，翻页沿用已查询条件', async t => {
  const pending=[]
  const {component,requests}=mount(t,()=>new Promise(resolve=>pending.push(resolve)))
  await nextTick()
  component.changeCategory('MAKE')
  component.changeCategory('OUTSOURCE')
  assert.deepEqual(requests.map(r=>r.category),['FINISHED','MAKE','OUTSOURCE'])
  assert.ok(requests.every(r=>r.page===1 && r.baselineMonth==='2026-11' && r.comparisonMonth==='2026-12'))
  pending[2]({category:'OUTSOURCE',total:31,ready:true})
  pending[1]({category:'MAKE',total:562,ready:true})
  pending[0]({category:'FINISHED',total:253,ready:true})
  await settle()
  assert.equal(component.result.value.category,'OUTSOURCE')
  component.productCode.value='正在输入'
  component.changePage(2)
  assert.equal(requests[3].productCode,undefined)
  assert.equal(requests[3].page,2)
  pending[3]({category:'OUTSOURCE',total:31,ready:true})
  await settle()
})
