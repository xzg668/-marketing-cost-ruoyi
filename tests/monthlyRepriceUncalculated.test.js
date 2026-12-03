import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'

const script = readFileSync(new URL('../src/pages/MonthlyRepriceUncalculatedPage.vue', import.meta.url), 'utf8')
  .match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/import[\s\S]*?from ['"][^'"]+['"]/g, '')
const flush = () => new Promise(resolve => setImmediate(resolve))

function mount(canOperate = true, totalForRequest = () => 73) {
  const requests = [], retries = []
  const row = { kind: 'SOURCE', id: 12, status: 'PENDING_ADMISSION', customer: null, canRetry: canOperate }
  let ready
  const context = {
    ref: value => ({ value }),
    nextTick: async () => {},
    watch: () => {},
    onMounted: callback => { ready = callback },
    onUnmounted: () => {},
    useRoute: () => ({ query: { month: '2026-12', status: 'PENDING_ADMISSION' } }),
    useRouter: () => ({}),
    useUserStore: () => ({ businessUnitType: 'COMMERCIAL' }),
    setInterval: () => 1,
    fetchUncalculatedReprice: async request => {
      requests.push(request)
      return { repriceNo: 'DECEMBER', canOperate, total: totalForRequest(retries), statistics: { pendingAdmissionSources: 73 }, list: [row] }
    },
    retryReprice: async (number, selection) => { retries.push({ number, ...selection }) },
  }
  runInNewContext(script + '\nglobalThis.page = { retry, addAllPending, statusLabels, page, status, submission };', context)
  ready()
  return { ...context.page, row, requests, retries }
}

test('待加入的原报价按主批次所选月份打开，逐条加入无需客户', async () => {
  const page = mount()
  await flush()
  assert.equal(page.requests[0].month, '2026-12')
  assert.equal(page.requests[0].status, 'PENDING_ADMISSION')
  assert.equal(page.statusLabels.PENDING_ADMISSION, '待加入核算')
  await page.retry([page.row])
  assert.deepEqual(JSON.parse(JSON.stringify(page.retries)), [{ number: 'DECEMBER', taskIds: [], sourceIds: [12] }])
})

test('加入本月全部待核算来源使用独立操作，保留未勾选失败任务', async () => {
  const page = mount()
  await flush()
  await page.addAllPending()
  assert.deepEqual(JSON.parse(JSON.stringify(page.retries)), [{ number: 'DECEMBER', allPendingSources: true }])
  assert.equal(page.requests.length, 2)
  assert.equal(page.requests[1].status, undefined)
})

test('只读账号不能加入待核算来源', async () => {
  const page = mount(false)
  await flush()
  await page.addAllPending()
  await page.retry([page.row])
  assert.equal(page.retries.length, 0)
})

test('重试本页失败项只提交勾选的任务并保留当前页和状态筛选', async () => {
  const page = mount()
  await flush()
  page.page.value = 2
  page.status.value = 'FAILED'
  await page.retry([
    { kind: 'TASK', id: 1205, status: 'FAILED', canRetry: true },
    { kind: 'TASK', id: 1206, status: 'FAILED', canRetry: true },
    { kind: 'TASK', id: 1209, status: 'RUNNING', canRetry: false },
  ])
  assert.deepEqual(JSON.parse(JSON.stringify(page.retries)), [{ number: 'DECEMBER', taskIds: [1205, 1206], sourceIds: [] }])
  assert.equal(page.requests.at(-1).page, 2)
  assert.equal(page.requests.at(-1).status, 'FAILED')
  assert.match(page.submission.value, /本页所选的 2 条/)
})

test('提交后末页消失时自动回到最近仍有记录的一页', async () => {
  const page = mount(true, retries => retries.length ? 50 : 63)
  await flush()
  page.page.value = 4
  await page.retry([{ kind: 'TASK', id: 1205, status: 'FAILED', canRetry: true }])
  assert.deepEqual(page.requests.map(request => request.page), [1, 4, 3])
  assert.equal(page.page.value, 3)
})
