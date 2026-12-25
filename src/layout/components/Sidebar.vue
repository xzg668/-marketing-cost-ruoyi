<template>
  <nav ref="sidebar" class="sidebar" :class="{ collapsed: effectiveCollapsed }" aria-label="主导航">
    <div class="sidebar-logo">
      <span v-if="!effectiveCollapsed">产品成本核算</span>
      <span v-else>成本</span>
    </div>
    <el-scrollbar class="sidebar-scrollbar">
      <div v-if="displayRoutes.length === 0" class="sidebar-empty">
        <el-empty
          v-if="!effectiveCollapsed"
          description="当前账号无菜单权限"
          :image-size="60"
        />
      </div>
      <el-menu
        v-else
        class="sidebar-menu"
        :default-active="activeMenu"
        :router="true"
        :collapse="effectiveCollapsed"
        :collapse-transition="false"
        :unique-opened="false"
        @open="handleMenuOpen"
        @select="handleMenuSelect"
      >
        <sidebar-item
          v-for="route in displayRoutes"
          :key="route.path + '-' + (route.meta?.title || '')"
          :route="route"
          base-path=""
        />
      </el-menu>
    </el-scrollbar>
  </nav>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { usePermissionStore } from '../../store/modules/permission'
import { useAppStore } from '../../store/modules/app'
import SidebarItem from './SidebarItem.vue'
import { shouldRevealFurnace, revealFurnaceDirectory } from '../utils/furnaceMenu'
import '../styles/sidebar.css'

const sidebar = ref(null)
const route = useRoute()
const appStore = useAppStore()
const permissionStore = usePermissionStore()
const isNarrowViewport = ref(false)

const TEMPORARILY_HIDDEN_MENU_IDS = new Set([
  // 其他费用率对照表：暂时不展示侧边栏入口，后端 V176 同步隐藏菜单数据。
  312,
])
const TEMPORARILY_HIDDEN_MENU_TITLES = new Set(['其他费用率对照表'])
const TEMPORARILY_HIDDEN_MENU_PATHS = new Set(['other', '/base/other', 'base/other'])

function isTemporarilyHiddenMenu(route) {
  const title = String(route?.meta?.title || '').replace(/\s/g, '')
  return (
    TEMPORARILY_HIDDEN_MENU_IDS.has(route?.meta?.menuId) ||
    TEMPORARILY_HIDDEN_MENU_TITLES.has(title) ||
    TEMPORARILY_HIDDEN_MENU_PATHS.has(route?.path)
  )
}

function pruneHiddenMenus(route) {
  if (!route || isTemporarilyHiddenMenu(route)) {
    return null
  }
  const children = Array.isArray(route.children)
    ? route.children.map(pruneHiddenMenus).filter(Boolean)
    : undefined
  return children ? { ...route, children } : route
}

const displayRoutes = computed(() =>
  permissionStore.routes.map(pruneHiddenMenus).filter(Boolean)
)

const activeMenu = computed(() => route.meta?.activeMenu || route.path)
const effectiveCollapsed = computed(() => appStore.sidebarCollapsed || isNarrowViewport.value)

async function handleMenuOpen(index) {
  if (!shouldRevealFurnace(index, route.matched, effectiveCollapsed.value)) return
  await nextTick()
  if (sidebar.value) await revealFurnaceDirectory(sidebar.value)
}

function handleMenuSelect(_index, _indexPath, _item, routerResult) {
  if (!routerResult || typeof routerResult.catch !== 'function') return
  routerResult.catch((error) => {
    console.error('[sidebar] 菜单跳转失败', error)
    ElMessage.error('页面跳转失败，请刷新后重试')
  })
}

function syncViewport() {
  isNarrowViewport.value = window.innerWidth <= 768
}

onMounted(() => {
  syncViewport()
  window.addEventListener('resize', syncViewport)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', syncViewport)
})
</script>

<style scoped>
.sidebar {
  width: 220px;
  flex-shrink: 0;
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: #ffffff;
  border-right: 1px solid #e8edf4;
  box-sizing: border-box;
  transition: width 0.2s ease;
}

.sidebar.collapsed {
  width: 80px;
}

.sidebar-logo {
  height: 50px;
  flex-shrink: 0;
  line-height: 50px;
  padding: 0 12px;
  font-size: 16px;
  font-weight: 600;
  color: #1f2a37;
  border-bottom: 1px solid #ebeef5;
  overflow: hidden;
  white-space: nowrap;
  text-align: center;
}

.sidebar-scrollbar {
  flex: 1;
  min-height: 0;
}

.sidebar-empty {
  padding: 24px 12px;
  color: #9ca3af;
  text-align: center;
}
</style>
