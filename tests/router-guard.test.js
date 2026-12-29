import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

const ROUTER_FILE = path.resolve(import.meta.dirname, '../src/router/index.js')
const routerContent = fs.readFileSync(ROUTER_FILE, 'utf-8')
const indexHtmlContent = fs.readFileSync(path.resolve(import.meta.dirname, '../index.html'), 'utf-8')

it('普通刷新登录入口能取回新页面，即使两版 HTML 的长度和时间戳相同', () => {
  const nginx = fs.readFileSync(path.resolve(import.meta.dirname, '../nginx.conf'), 'utf-8')
  const entry = nginx.match(/location = \/index\.html\s*\{([^}]+)\}/)[1]
  assert.match(entry, /\betag off;/)
  assert.match(entry, /\bif_modified_since off;/)
  assert.match(entry, /Cache-Control "no-store"/)
})

describe('按已授权路由选择登录首页', () => {
  const source = routerContent.slice(routerContent.indexOf('const QUOTE_REQUEST_LIST_PATH'), routerContent.indexOf('/**\n * 将 permissionStore'))
  const landing = (paths) => new Function('router', `${source}\nreturn resolveLandingPath()`)(
    { getRoutes: () => paths.map(path => ({ path })) },
  )
  const quote = '/ingest/quote-requests', task = '/collaboration/tasks', ratio = '/base/supplier-relation/supply-ratio'
  it('只有供货比例授权的财务账号直接进入供货比例页', () => assert.equal(landing([ratio]), ratio))
  it('报价员仍优先进入报价列表', () => assert.equal(landing([ratio, task, quote]), quote))
  it('无报价权限的协作人员仍优先进入工作台', () => assert.equal(landing([ratio, task]), task))
  it('没有业务授权时不扩大权限或跳转未注册页面', () => assert.equal(landing(['/login', '/404']), '/404'))
})

describe('路由配置检查', () => {

  it('应用声明内嵌图标，避免浏览器默认请求不存在的 favicon.ico', () => {
    assert.match(indexHtmlContent, /rel="icon"/)
    assert.match(indexHtmlContent, /data:image\/svg\+xml/)
  })

  it('导入 LoginPage 组件', () => {
    assert.match(routerContent, /import\s+LoginPage\s+from/)
  })

  it('定义 /login 路由', () => {
    assert.match(routerContent, /path:\s*['"]\/login['"]/)
  })

  it('/login 路由标记为 public', () => {
    assert.match(routerContent, /public:\s*true/)
  })

  it('使用 LoginPage 组件', () => {
    assert.match(routerContent, /component:\s*LoginPage/)
  })

  it('定义 beforeEach 全局前置守卫', () => {
    assert.match(routerContent, /router\.beforeEach/)
  })

  it('守卫中检查 token', () => {
    assert.match(routerContent, /const token = userStore\.token\b/)
    assert.doesNotMatch(routerContent, /localStorage\.getItem\(['"]token['"]\)/)
  })

  it('无 token 时跳转到 /login', () => {
    assert.match(routerContent, /path:\s*['"]\/login['"]/)
  })

  it('跳转登录页时携带 redirect 参数', () => {
    assert.match(routerContent, /redirect/)
  })

  it('已登录用户访问 /login 时重定向到首页', () => {
    // 检查存在 token && 目标是 /login 时 next('/') 的逻辑
    assert.match(routerContent, /\/login/)
    assert.match(routerContent, /next\(['"]\/['"]\)/)
  })

  it('权限路由加载完成后再决定首页，避免先重定向到尚未注册的报价单列表', () => {
    assert.doesNotMatch(
      routerContent,
      /path:\s*['"]\/['"][\s\S]{0,100}redirect:\s*['"]\/ingest\/quote-requests['"]/
    )
    assert.match(routerContent, /if \(to\.path === '\/'\)/)
    assert.match(routerContent, /resolveLandingPath\(\)/)
    assert.match(routerContent, /QUOTE_REQUEST_LIST_PATH/)
    assert.match(routerContent, /TECHNICAL_TASK_LIST_PATH/)
  })
})

describe('Navbar 退出登录检查', () => {
  // 退出登录入口从老的 src/layouts/MainLayout.vue 迁到新 Layout 体系下的 Navbar 组件
  const navbarFile = path.resolve(import.meta.dirname, '../src/layout/components/Navbar.vue')
  const navbarContent = fs.readFileSync(navbarFile, 'utf-8')

  it('右上角显示账号菜单，隐藏业务单元标签', () => {
    const rightSide = navbarContent.split('<div class="navbar-right">')[1].split('<script setup>')[0]
    assert.match(rightSide, /class="user-name"/)
    assert.doesNotMatch(rightSide, /unit-tag|businessUnitLabel|businessUnitType|商用部品|家用部品/)
  })

  it('包含退出登录按钮', () => {
    assert.match(navbarContent, /退出登录/)
  })

  it('退出时清除 token', () => {
    // 允许直接 sessionStorage.removeItem 或走 userStore.logout() 抽象（内部清 token）
    assert.ok(
      /sessionStorage\.removeItem\(['"]token['"]\)/.test(navbarContent) ||
        /userStore\.logout\(\)/.test(navbarContent),
      'Navbar 退出时应清除 token（直接或通过 userStore.logout）'
    )
  })

  it('退出后跳转到 /login', () => {
    assert.match(navbarContent, /router\.push\(['"]\/login['"]\)/)
  })
})

describe('LoginPage 登录页检查', () => {
  const loginFile = path.resolve(import.meta.dirname, '../src/pages/LoginPage.vue')
  const loginContent = fs.readFileSync(loginFile, 'utf-8')

  it('LoginPage.vue 文件存在', () => {
    assert.ok(fs.existsSync(loginFile))
  })

  it('使用 Element Plus 表单组件', () => {
    assert.match(loginContent, /el-form/)
    assert.match(loginContent, /el-input/)
    assert.match(loginContent, /el-button/)
  })

  it('包含用户名输入框', () => {
    assert.match(loginContent, /username/)
  })

  it('包含密码输入框（show-password）', () => {
    assert.match(loginContent, /password/)
    assert.match(loginContent, /show-password/)
  })

  it('只需用户名和密码，登录时固定使用商用业务单元', () => {
    assert.doesNotMatch(loginContent, /prop="businessUnitType"|fetchDictDataByType/)
    assert.match(loginContent, /userStore\.login\(\{[^}]*businessUnitType:\s*'COMMERCIAL'/)
  })

  it('导入 auth API 的 login 方法', () => {
    // 允许直接 import login from '.../auth' 或通过 useUserStore 间接调用
    assert.ok(
      /import[\s\S]*login[\s\S]*from[\s\S]*auth/.test(loginContent) ||
        /import\s*\{\s*useUserStore\s*\}\s*from/.test(loginContent),
      'LoginPage 应导入 auth.login 或 useUserStore 以发起登录'
    )
  })

  it('登录成功后保存 token 到 sessionStorage', () => {
    // 允许直接 sessionStorage.setItem 或通过 userStore.login()（store 内部写 token）
    assert.ok(
      /sessionStorage\.setItem\(['"]token['"]/.test(loginContent) ||
        /userStore\.login\(/.test(loginContent),
      'LoginPage 登录成功应写入 token（直接或通过 userStore.login）'
    )
  })

  it('登录失败显示错误提示', () => {
    assert.match(loginContent, /ElMessage\.error/)
  })

  it('包含 el-card 容器', () => {
    assert.match(loginContent, /el-card/)
  })

  it('包含 User 和 Lock 图标', () => {
    assert.match(loginContent, /User/)
    assert.match(loginContent, /Lock/)
  })
})
