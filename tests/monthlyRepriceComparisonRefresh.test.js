import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { computed, effectScope, nextTick, reactive, ref, watch } from 'vue'

const filename = new URL('../src/components/MonthlyCostComparisonPanel.vue', import.meta.url)
const script = readFileSync(filename, 'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1]
  .replace(/import [^\n]+\n/g, '')
const settle = () => new Promise(resolve => setImmediate(resolve))

function mount(t, fetcher, overrides = {}, downloadMonthlyCostComparison) {
  const requests = []
  const props = reactive({ embedded:true, active:true, month:'2026-12', batchKey:'batch|289|38', ...overrides })
  const user = reactive({businessUnitType:'COMMERCIAL'})
  const listeners = new Map()
  const document = {visibilityState:'visible',addEventListener:(event,listener)=>listeners.set(event,listener),
    removeEventListener:event=>listeners.delete(event)}
  let mounted, unmount
  const ctx = {computed, ref, watch, AbortController, downloadMonthlyCostComparison, defineProps:()=>props, useUserStore:()=>user, document,
    onMounted:callback=>{mounted=callback}, onUnmounted:callback=>{unmount=callback},
    fetchMonthlyCostComparison: query=>{
      requests.push(JSON.parse(JSON.stringify(query)))
      return fetcher ? fetcher(query) : Promise.resolve({ totalProducts:1 })
    }}
  const scope = effectScope()
  scope.run(()=>runInNewContext(script+'\nglobalThis.component={query,download,result,loading,error,exportError,exporting,expandedObjects,metrics,page,baseline,comparison,oaNo,source};',ctx))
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
  resolvers.shift()({totalProducts:10})
  await settle()
  assert.equal(requests.length,2)
  resolvers.shift()({totalProducts:12})
  await settle()
  assert.equal(component.result.value.totalProducts,12)
  assert.equal(component.loading.value,false)
  assert.equal(requests.length,2)
})

test('后台更新沿用已查询的OA、月份、差异项、分页与展开；浏览历史月份不触发重查',async t=>{
  const {props,component,requests}=mount(t)
  await settle()
  component.metrics.value=['MATERIAL']
  component.oaNo.value='OA-SELECTED'
  component.page.value=3
  await component.query(false)
  component.expandedObjects.value.add('PRODUCT-1')
  component.source.value={resultId:18}
  component.oaNo.value='OA-UNAPPLIED'
  props.batchKey='batch|290|37'
  await settle()
  assert.equal(requests.length,3)
  assert.deepEqual(requests[2],requests[1])
  assert.equal(component.expandedObjects.value.has('PRODUCT-1'),true)
  assert.equal(component.source.value.resultId,18)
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
  const retry=component.download()
  assert.equal(component.exportError.value,'')
  finish.resolve(true)
  await retry
  assert.equal(downloads.length,2)
})
