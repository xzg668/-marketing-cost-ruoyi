import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'
import { businessPricingMonth } from '../src/pages/materialPricePriorityUtils.js'
import { monthlyRepricePublication } from '../src/utils/monthlyRepricePublication.js'

const source = readFileSync(new URL('../src/pages/MonthlyRepricePage.vue', import.meta.url), 'utf8')
  .match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/import[\s\S]*?from ['"][^'"]+['"]/g, '')

function mount(status = 'CONFIRMED', fetcher) {
  let poll, unmount, mounted, calls = 0, cleared = false
  const destinations = []
  const user = { businessUnitType: 'COMMERCIAL' }
  let onUnitChange
  const context = {
    ref: value => ({ value }),
    computed: get => ({ get value() { return get() } }),
    watch: (source, callback) => { if(String(source).includes('user.businessUnitType')) onUnitChange=callback },
    nextTick: async () => {},
    onMounted: callback => { mounted = callback },
    onUnmounted: callback => { unmount = callback },
    useUserStore: () => user,
    useRouter: () => ({ push: destination => destinations.push(destination) }),
    monthlyRepricePublication,
    businessPricingMonth: () => businessPricingMonth(new (context.Date || Date)()),
    fetchRepriceCurrent: options => { calls++; return fetcher ? fetcher(options) : Promise.resolve({ batch: { status } }) },
    fetchMonthlyRepriceBatches: async () => ({ list: [], total: 0 }),
    window: { addEventListener() {}, removeEventListener() {} },
    document: { visibilityState: 'visible' },
    setInterval: callback => { poll = callback; return 1 },
    clearInterval: () => { cleared = true },
  }
  runInNewContext(source + '\nglobalThis.page = { view, refresh, pricingMonth, showUncalculated, percentage, run, confirmError, actionInProgress };', context)
  mounted()
  return { context, destinations, setUnit: unit => { user.businessUnitType=unit; onUnitChange() }, poll: () => poll(), unmount: () => unmount(), calls: () => calls, cleared: () => cleared }
}
const flush = () => new Promise(resolve => setImmediate(resolve))

const originalBatch = { repriceNo:'MRP-DEC',businessUnitType:'COMMERCIAL',totalCount:327,
  successCount:289,failedCount:38,status:'FAILED',resultRevision:330,checkStatus:'PENDING' }

for (const status of ['FAILED','RUNNING','WAIT_CONFIRM']) {
  test(`${status} 只发一次确认且绑定当前结果修订，重复点击不会发布两次`, async () => {
    const batch={...originalBatch,status,...(status==='WAIT_CONFIRM'?{checkStatus:'PASSED',checkedRevision:330}:{})}
    const {context,calls}=mount(status,async()=>({batch,canOperate:true}))
    const requests=[]
    let finish
    context.checkAndConfirmReprice=(no,revision)=>new Promise(resolve=>{requests.push([no,revision]);finish=resolve})
    await flush()
    const request=context.page.run('confirm')
    assert.equal(context.page.actionInProgress.value,'confirm')
    await context.page.run('confirm')
    assert.deepEqual(requests,[['MRP-DEC',330]])
    finish({canOperate:true,quotationBlocked:false,batch:{...batch,status:'CONFIRMED',publishedRevision:330,confirmedAt:'saved'}})
    await request
    await context.page.run('confirm')
    assert.equal(requests.length,1)
    assert.equal(context.page.view.value.batch.status,'CONFIRMED')
    assert.equal(calls(),1)
  })
}

test('只读、无成功数、检查中、版本缺失或待确认版本过期均不能发请求',async()=>{
  const {context}=mount('FAILED')
  await flush()
  const sent=[]
  context.checkAndConfirmReprice=(...args)=>sent.push(args)
  for (const [canOperate,patch] of [
    [false,{}],[true,{successCount:0}],[true,{status:'CHECKING'}],[true,{resultRevision:null}],
    [true,{status:'WAIT_CONFIRM',checkedRevision:329,checkStatus:'PASSED'}],
    [true,{businessUnitType:'HOUSEHOLD'}],
  ]) {
    context.page.view.value={canOperate,batch:{...originalBatch,...patch}}
    await context.page.run('confirm')
  }
  assert.deepEqual(sent,[])
})

test('确认响应丢失时自动核对已发布的相同版本，仅发一条POST及一条独立的状态GET',async()=>{
  let server={batch:originalBatch,canOperate:true}
  const gets=[]
  const {context}=mount('FAILED',async options=>{gets.push(options);return server})
  let posts=0
  context.checkAndConfirmReprice=async()=>{
    posts++
    server={canOperate:true,batch:{...originalBatch,status:'CONFIRMED',confirmedAt:'saved',publishedRevision:330}}
    throw new Error('Network Error')
  }
  await flush()
  await context.page.run('confirm')
  assert.equal(context.page.confirmError.value,'')
  assert.equal(context.page.view.value.batch.publishedRevision,330)
  assert.equal(gets.length,2)
  assert.ok(gets[1].dedupKey)
  await context.page.run('confirm')
  assert.equal(posts,1)
})

test('真实失败原因只读取当前业务单元、同批次、同版且操作者可看的检查报告',async()=>{
  const evidence={problems:[null,{},'首条\n原因','第二条','长'.repeat(500),'被省略的第四条']}
  const failed={...originalBatch,checkedRevision:330,checkStatus:'FAILED',checkResultJson:JSON.stringify(evidence)}
  for(const [patch,canOperate,expectReasons] of [
    [{},true,true],[{},false,false],[{businessUnitType:'HOUSEHOLD'},true,false],
    [{repriceNo:'ANOTHER'},true,false],[{checkedRevision:329},true,false],
    [{checkResultJson:'{invalid'},true,false],
  ]){
    let observed={canOperate:true,batch:originalBatch}
    const {context}=mount('FAILED',async()=>observed)
    await flush()
    context.checkAndConfirmReprice=async()=>{observed={canOperate,batch:{...failed,...patch}};throw new Error('服务器内部错误')}
    await context.page.run('confirm')
    const message=context.page.confirmError.value
    assert.equal(message.includes('首条 原因'),expectReasons)
    assert.ok(message.length<510)
    assert.doesNotMatch(message,/服务器内部错误|被省略的第四条/)
    if(expectReasons) assert.match(message,/检查未通过.+第二条/)
  }
})

test('版本变化后呈现新的成功数，只有用户再次点击才会确认新修订',async()=>{
  let observed={canOperate:true,batch:originalBatch}
  const {context}=mount('FAILED',async()=>observed)
  await flush()
  const posts=[]
  context.checkAndConfirmReprice=async(no,rev)=>{
    posts.push(rev)
    if(rev===330){
      observed={canOperate:true,batch:{...originalBatch,resultRevision:331,successCount:290,failedCount:37}}
      throw new Error('服务器内部错误')
    }
    return {canOperate:true,batch:{...observed.batch,status:'CONFIRMED',publishedRevision:331,confirmedAt:'saved'}}
  }
  await context.page.run('confirm')
  assert.deepEqual(posts,[330])
  assert.match(context.page.confirmError.value,/结果已更新.+290 项.+重新核对/)
  await context.page.run('confirm')
  assert.deepEqual(posts,[330,331])
})

test('确认及状态核对都未取得结果，错误提示保留至用户刷新，不能自动重发',async()=>{
  let networkOkay=true,posts=0
  const {context}=mount('FAILED',async()=>{if(!networkOkay)throw new Error('Network Error');return {canOperate:true,batch:originalBatch}})
  await flush()
  context.checkAndConfirmReprice=async()=>{posts++;networkOkay=false;throw new Error('服务器内部错误')}
  await context.page.run('confirm')
  assert.match(context.page.confirmError.value,/未能确认本次发布状态/)
  await context.page.run('confirm')
  assert.equal(posts,1)
  networkOkay=true
  await context.page.refresh(true)
  assert.equal(context.page.confirmError.value,'')
})

test('错误后的状态核对仍在请求时切换业务单元，不带回前一单元的原因和数据',async()=>{
  const initial={canOperate:true,batch:originalBatch}
  let resolveStatus
  const {context,setUnit}=mount('FAILED',async options=>options?new Promise(resolve=>{resolveStatus=resolve}):initial)
  await flush()
  context.checkAndConfirmReprice=async()=>{throw new Error('服务器内部错误')}
  const old=context.page.run('confirm')
  await flush()
  setUnit('HOUSEHOLD')
  resolveStatus({canOperate:true,batch:{...originalBatch,checkedRevision:330,checkStatus:'FAILED',checkResultJson:{problems:['前一部门单据']}}})
  await old
  assert.equal(context.page.confirmError.value,'')
  assert.ok(!context.page.view.value?.batch?.checkResultJson)
})

test('服务端检查失败保留具体原因；切换单元后原确认响应不会覆盖当前视图',async()=>{
  const current={batch:originalBatch,canOperate:true}
  const {context,setUnit}=mount('FAILED',async()=>current)
  await flush()
  context.checkAndConfirmReprice=async()=>{throw new Error('成本版本与报价任务不一致')}
  await context.page.run('confirm')
  assert.equal(context.page.confirmError.value,'成本版本与报价任务不一致')
  await context.page.refresh(true)
  let finish
  context.checkAndConfirmReprice=()=>new Promise(resolve=>{finish=resolve})
  const old=context.page.run('confirm')
  setUnit('HOUSEHOLD')
  await flush()
  finish({batch:{...originalBatch,status:'CONFIRMED'},canOperate:true})
  await old
  assert.equal(context.page.view.value.batch.status,'FAILED')
  assert.equal(context.page.actionInProgress.value,'')
})

for (const status of ['CONFIRMED', 'WAIT_CONFIRM', 'FAILED']) {
  test(`${status} 批次结束后不再每两秒轮询`, async () => {
    const page = mount(status)
    await flush()
    page.poll(); await flush(); page.poll(); await flush()
    assert.equal(page.calls(), 1)
    page.unmount()
    assert.equal(page.cleared(), true)
  })
}

for (const status of ['QUEUED', 'RUNNING', 'CHECKING']) {
  test(`${status} 保留进度轮询，完成后停止`, async () => {
    const page = mount(status)
    await flush()
    page.poll(); await flush()
    assert.equal(page.calls(), 2)
    page.context.page.view.value = { batch: { status: 'CONFIRMED' } }
    page.poll(); await flush()
    assert.equal(page.calls(), 2)
  })
}

test('批次仍有失败项时继续刷新补算进度，待队列清空后停止', async () => {
  let statistics = { pending: 2, running: 1 }
  const page = mount('FAILED', async () => ({ batch: { status: 'FAILED' }, statistics }))
  await flush()
  page.poll(); await flush()
  assert.equal(page.calls(), 2)
  statistics = { pending: 0, running: 1 }
  page.poll(); await flush()
  assert.equal(page.calls(), 3)
  statistics = { pending: 0, running: 0 }
  page.poll(); await flush()
  page.poll(); await flush()
  assert.equal(page.calls(), 4)
})

test('当前没有批次时不持续空查，手动刷新仍有效', async () => {
  const page = mount(null, async () => ({ batch: null }))
  await flush()
  page.poll(); await flush()
  assert.equal(page.calls(), 1)
  await page.context.page.refresh()
  assert.equal(page.calls(), 2)
})

test('月初按北京时间显示目标月，已存在的批次仍显示保存月份', async () => {
  const page = mount(null, async () => ({ batch: null }))
  page.context.Date = class extends Date {
    constructor() { super('2026-12-01T06:12:19Z') }
    getFullYear() { return 2026 }
    getMonth() { return 10 }
  }
  await flush()
  assert.equal(page.context.page.pricingMonth.value, '2026-12')
  page.context.page.view.value = { batch: { pricingMonth: '2026-11', status: 'WAIT_CONFIRM' } }
  assert.equal(page.context.page.pricingMonth.value, '2026-11')
})

test('已入批的95项全部处理，另73条待加入来源仍可按原月份筛选', async () => {
  const page = mount('CONFIRMED', async () => ({ batch: { pricingMonth: '2026-12', status: 'CONFIRMED',
    successCount: 95, totalCount: 95, unresolvedSourceCount: 73 } }))
  await flush()
  assert.equal(page.context.page.percentage.value, 100)
  page.context.page.showUncalculated('PENDING_ADMISSION')
  assert.deepEqual(JSON.parse(JSON.stringify(page.destinations)), [{ path: '/cost/uncalculated',
    query: { month: '2026-12', status: 'PENDING_ADMISSION' } }])
})

test('慢请求期间不重叠轮询或焦点刷新', async () => {
  let complete
  const page = mount('RUNNING', () => new Promise(resolve => { complete = resolve }))
  page.context.page.view.value = { batch: { status: 'RUNNING' } }
  page.poll(); page.poll(); page.context.page.refresh()
  assert.equal(page.calls(), 1)
  complete({ batch: { status: 'CONFIRMED' } }); await flush()
  page.poll(); await flush()
  assert.equal(page.calls(), 1)
})

test('隐藏页面暂停进度轮询，恢复显示后继续', async () => {
  const page = mount('RUNNING')
  await flush()
  page.context.document.visibilityState = 'hidden'
  page.poll(); await flush()
  assert.equal(page.calls(), 1)
  page.context.document.visibilityState = 'visible'
  page.poll(); await flush()
  assert.equal(page.calls(), 2)
})

test('停留在有失败项的未确认批次会间歇检查新进度，发布后队列空则停止',async()=>{
  let now=100000
  let batch={...originalBatch}
  const p=mount('FAILED',async()=>({batch}))
  p.context.Date={now:()=>now}
  await flush()
  await p.context.page.refresh()
  const initial=p.calls()
  now+=14000
  p.poll()
  assert.equal(p.calls(),initial)
  now+=1000
  batch={...batch,status:'CONFIRMED',confirmedAt:'saved',publishedRevision:330}
  p.poll();await flush()
  assert.equal(p.calls(),initial+1)
  now+=30000
  p.poll()
  assert.equal(p.calls(),initial+1)
})
