import { test } from 'node:test'
import assert from 'node:assert/strict'
import { accountToken, saveAccountToken, clearAccountToken, openAccountTab } from '../src/utils/accountSession.js'
import { OA_SESSION_KEY, requestToken } from '../src/utils/oaSession.js'

function tab() {
  const data = new Map()
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
    clear: () => data.clear(),
  }
}

test('两个标签分别登录，核对资料、分派、刷新和退出均使用当前标签的账号', () => {
  const staff = tab(), admin = tab()
  saveAccountToken('staff', staff)
  saveAccountToken('admin', admin)
  for (const page of ['/collaboration/tasks', '/ingest/quote-requests/017', '/']) {
    assert.equal(requestToken(page, staff), 'staff')
    assert.equal(requestToken(page, admin), 'admin')
  }
  clearAccountToken(admin)
  assert.equal(requestToken('/collaboration/tasks', admin), '')
  assert.equal(accountToken(staff), 'staff')
  saveAccountToken('another', admin)
  clearAccountToken(staff)
  assert.equal(accountToken(admin), 'another')
  assert.equal(requestToken('/collaboration/tasks', staff), '')
})

test('从当前页打开核算时只带当前普通登录，地址无凭证，新窗口无法控制原页', () => {
  const child = { opener: {}, sessionStorage: tab(), location: { replace: link => { child.url = link } } }
  const source = { sessionStorage: tab(), location: new URL('https://test.invalid/collaboration/tasks'), open: () => child }
  saveAccountToken('staff', source.sessionStorage)
  child.sessionStorage.setItem(OA_SESSION_KEY, 'other')
  openAccountTab('/ingest/quote-requests/017/items/322/costing', source)
  assert.equal(child.opener, null)
  assert.equal(child.url, 'https://test.invalid/ingest/quote-requests/017/items/322/costing')
  assert.equal(accountToken(child.sessionStorage), 'staff')
  assert.equal(child.sessionStorage.getItem(OA_SESSION_KEY), null)
  clearAccountToken(child.sessionStorage)
  assert.equal(accountToken(source.sessionStorage), 'staff')
  source.open = () => assert.fail('禁止把当前登录传给站外页面')
  openAccountTab('//another.invalid/', source)
})
