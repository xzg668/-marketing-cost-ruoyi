import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { monthlyRepricePublication } from '../src/utils/monthlyRepricePublication.js'

const state = (fields) => monthlyRepricePublication({ batch: { totalCount: 3, successCount: 2, unresolvedSourceCount: 1, ...fields } })
describe('成功子集发布与独立补算', () => {
  const decemberRun = { status: 'FAILED', totalCount: 327, successCount: 289, failedCount: 38,
    unresolvedSourceCount: 0, resultRevision: 330, checkStatus: 'PENDING', confirmedAt: null }

  it('289项成功、38项失败，327项已全部处理，成功结果仍待检查确认', () => {
    const current = state(decemberRun)
    assert.equal(current.total, 327)
    assert.equal(current.processed, 327)
    assert.equal(current.successful, 289)
    assert.equal(current.failed, 38)
    assert.equal(current.percentage, 100)
    assert.equal(current.released, false)
    assert.equal(current.allDone, false)
    assert.equal(current.canConfirm, true)
    assert.deepEqual(current.steps.map(step => step.label), ['已执行', '已执行', '已完成 · 38 项失败', '待检查成功结果'])
  })

  it('最后一项仍在跑时进度低于100%，已在自动检查时继续等待', () => {
    const running = state({ ...decemberRun, status: 'RUNNING', failedCount: 37 })
    assert.equal(running.processed, 326)
    assert.equal(running.percentage, 99)
    const checking = state({ ...decemberRun, status: 'CHECKING' })
    assert.equal(checking.percentage, 100)
    assert.equal(checking.canConfirm, false)
    const ready = { ...decemberRun, status: 'WAIT_CONFIRM', checkStatus: 'PASSED', checkedRevision: 330 }
    assert.equal(state(ready).canConfirm, true)
    assert.equal(state(ready).steps[3].label, '成功结果已检查')
    assert.equal(state({ ...ready, resultRevision: 331 }).canConfirm, false)
  })

  it('部分成功结果首次确认后仅显示部分已调价，补算中新成功的也要等待本次确认', () => {
    const partial = state({ ...decemberRun, status: 'CONFIRMED', checkStatus: 'PASSED',
      confirmedAt: '2026-12-02T20:25:00', checkedRevision: 330, publishedRevision: 330 })
    assert.equal(partial.percentage, 100)
    assert.equal(partial.releaseLabel, '部分已调价')
    assert.equal(partial.publishedCount, 289)
    assert.equal(partial.steps[3].label, '成功结果已确认')
    assert.equal(partial.allDone, false)
    const retry = state({ ...decemberRun, status: 'RUNNING', successCount: 290, failedCount: 36,
      confirmedAt: '2026-12-02T20:25:00', publishedRevision: 330, resultRevision: 331 })
    assert.equal(retry.releaseLabel, '部分已调价')
    assert.equal(retry.publishedCount, null)
    assert.equal(retry.canConfirm, true)
    assert.equal(state({ ...decemberRun, status: 'CONFIRMED', confirmedAt: '2026-12-02T20:25:00' }).publishedCount, null)
    const complete = state({ ...decemberRun, status: 'CONFIRMED', successCount: 327, failedCount: 0,
      checkedRevision: 332, resultRevision: 332, publishedRevision: 332, confirmedAt: '2026-12-02T20:25:00' })
    assert.equal(complete.releaseLabel, '已调价')
    assert.equal(complete.allDone, true)
  })
  it('当前成功结果可一次检查并确认，WAIT_CONFIRM须与已检查修订一致', () => {
    assert.equal(state({ status: 'FAILED', resultRevision: 12, checkStatus: 'PENDING' }).canConfirm, true)
    assert.equal(state({ status: 'RUNNING', resultRevision: 12 }).canConfirm, true)
    assert.equal(state({ status: 'WAIT_CONFIRM', checkStatus: 'PASSED', checkedRevision: 8, resultRevision: 8 }).canConfirm, true)
    assert.equal(state({ status: 'WAIT_CONFIRM', checkStatus: 'PASSED', checkedRevision: 8, resultRevision: 9 }).canConfirm, false)
    assert.equal(state({ status: 'WAIT_CONFIRM', checkStatus: 'FAILED', checkedRevision: 8, resultRevision: 8 }).canConfirm, false)
  })
  it('没有成功成本或没有检查依据不能显示确认按钮', () => {
    for (const resultRevision of [undefined, null, -1, 0.5, '8', Number.MAX_SAFE_INTEGER + 1]) {
      assert.equal(state({ status:'FAILED',resultRevision }).canConfirm,false)
    }
    for (const status of ['CHECKING','QUEUED','CONFIRMED']) {
      assert.equal(state({ status,resultRevision: 8 }).canConfirm,false)
    }
    assert.equal(state({ status:'FAILED',successCount:0,resultRevision:8 }).canConfirm,false)
    assert.equal(state({ status:'FAILED',confirmedAt:'saved',publishedRevision:8,resultRevision:8 }).canConfirm,false)
    assert.equal(state({ status: 'WAIT_CONFIRM', checkStatus: 'PASSED' }).canConfirm, false)
    assert.equal(state({ status: 'WAIT_CONFIRM', checkStatus: 'PASSED', checkedRevision: 8, resultRevision: 8, successCount: 0 }).canConfirm, false)
  })
  it('已放行补算期间不会被显示为整月未确认或全部完成', () => {
    for (const status of ['RUNNING', 'FAILED', 'CHECKING', 'WAIT_CONFIRM', 'CONFIRMED']) {
      const current = state({ status, confirmedAt: '2026-11-06T09:00:00' })
      assert.equal(current.released, true)
      assert.equal(current.allDone, false)
      assert.equal(current.uncalculated, 1)
      assert.equal(current.unresolved, 1)
      assert.match(current.confirmLabel, /本次补算/)
    }
  })
  it('缺客户来源也必须解决，全部计算且确认后才能显示本月完成', () => {
    assert.equal(state({ status: 'CONFIRMED', successCount: 3, confirmedAt: 'saved' }).allDone, false)
    assert.equal(state({ status: 'WAIT_CONFIRM', successCount: 3, unresolvedSourceCount: 0, confirmedAt: 'saved' }).allDone, false)
    assert.equal(state({ status: 'CONFIRMED', successCount: 3, unresolvedSourceCount: 0, confirmedAt: 'saved' }).allDone, true)
  })
})
