import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import { menuDisplayTitle, shouldRevealFurnace, revealFurnaceDirectory } from '../src/layout/utils/furnaceMenu.js'

const ROOT = path.resolve(import.meta.dirname, '..')
const sidebarContent = fs.readFileSync(
  path.join(ROOT, 'src/layout/components/Sidebar.vue'),
  'utf-8',
)
const sidebarItemContent = fs.readFileSync(
  path.join(ROOT, 'src/layout/components/SidebarItem.vue'),
  'utf-8',
)

describe('侧边栏菜单导航', () => {
  it('由 Element Plus Router 模式统一执行路由跳转', () => {
    assert.match(sidebarContent, /:router="true"/)
    assert.doesNotMatch(sidebarItemContent, /@click="onClick"/)
    assert.doesNotMatch(sidebarItemContent, /useRouter/)
    assert.doesNotMatch(sidebarItemContent, /router\.push/)
  })

  it('折叠导航的多级浮层不受上一层滚动区域裁切', () => {
    assert.match(sidebarItemContent, /<el-sub-menu\b[^>]*:teleported="true"/)
  })

  it('导航异常时保留原页面并给出明确提示', () => {
    assert.match(sidebarContent, /@select="handleMenuSelect"/)
    assert.match(sidebarContent, /routerResult\.catch/)
    assert.match(sidebarContent, /页面跳转失败，请刷新后重试/)
  })
})

describe('炉焊目录的菜单文字', () => {
  const directory = '/base/furnace-quotas'
  const prefix = '炉焊单班能耗定额-'

  it('四个子项只显示炉型，保留完整标题供悬停和读屏使用', () => {
    for (const name of ['部品黄铜炉', '部品不锈钢炉', '四通阀不锈钢炉', '板换']) {
      assert.equal(menuDisplayTitle(directory, prefix + name), name)
    }
    assert.equal(menuDisplayTitle('/base/costing-config', '炉焊单班能耗定额'), '炉焊单班能耗定额')
    assert.match(sidebarItemContent, /:aria-label="title"/)
    assert.match(sidebarItemContent, /:title="title"/)
  })

  it('只去掉本目录的公共前缀，其他菜单和名称中的短横线不受影响', () => {
    assert.equal(menuDisplayTitle('/base/costing-config', prefix + '板换'), prefix + '板换')
    assert.equal(menuDisplayTitle(directory, '其他-用电'), '其他-用电')
    assert.equal(menuDisplayTitle(directory, prefix + '部品-试制炉'), '部品-试制炉')
    assert.equal(menuDisplayTitle(directory, prefix), prefix)
  })
})

describe('炉焊目录的可见位置', () => {
  const config = '/base/costing-config'
  const directory = '/base/furnace-quotas'
  const home = [{ path: '/ingest' }, { path: '/ingest/quote-requests' }]
  const parent = [{ path: '/base' }, { path: config }]

  it('主动展开核算基础配置和炉焊目录时显示对应的入口', () => {
    assert.equal(shouldRevealFurnace(config, home, false), true)
    assert.equal(shouldRevealFurnace(directory, home, false), true)
  })

  it('刷新任一炉型或板换时仍然展示同一组入口', () => {
    for (const item of ['part-brass', 'part-stainless', 'valve-stainless', 'plate']) {
      const route = item === 'plate' ? '/base/plateVacuumConfig' : directory + '/' + item
      const path = [...parent, { path: directory }, { path: route }]
      assert.equal(shouldRevealFurnace(config, path, false), false)
      assert.equal(shouldRevealFurnace(directory, path, false), true)
    }
  })

  it('其他配置页自动展开、其他目录和折叠浮层保留原来的位置', () => {
    assert.equal(shouldRevealFurnace(config, [...parent, { path: '/base/productProperty' }], false), false)
    assert.equal(shouldRevealFurnace('/price', home, false), false)
    assert.equal(shouldRevealFurnace(directory, home, true), false)
  })

  it('等目录展开后再滚动，快速关闭或无权限时跳过', async t => {
    const previous = globalThis.requestAnimationFrame
    globalThis.requestAnimationFrame = callback => callback()
    t.after(() => {
      if (previous) globalThis.requestAnimationFrame = previous
      else delete globalThis.requestAnimationFrame
    })
    const calls = []
    let visible = false
    const item = {
      getClientRects: () => visible ? [{}] : [],
      scrollIntoView: options => calls.push(options),
    }
    const sidebar = {
      getAnimations: () => [{ transitionProperty: 'max-height', finished: Promise.resolve() }],
      querySelector: () => item,
    }
    await revealFurnaceDirectory(sidebar)
    assert.equal(calls.length, 0)
    visible = true
    await revealFurnaceDirectory(sidebar)
    assert.deepEqual(calls, [{ block: 'nearest' }])
    sidebar.querySelector = () => null
    await revealFurnaceDirectory(sidebar)
    assert.equal(calls.length, 1)
  })
})
