<template>
  <template v-if="visibleChildren.length === 0">
    <el-menu-item
      v-if="!route.meta?.hidden"
      :index="fullPath"
      :aria-label="title"
      :class="{ 'furnace-child': basePath === furnaceDirectory }"
    >
      <span class="sidebar-menu-compact" aria-hidden="true">{{ label }}</span>
      <template #title>
        <span class="sidebar-menu-label" :title="title">{{ label }}</span>
      </template>
    </el-menu-item>
  </template>
  <!-- 收起导航时，将多级浮层放到滚动容器外，避免下一级被父菜单裁切。 -->
  <el-sub-menu
    v-else-if="!route.meta?.hidden"
    :index="fullPath"
    :class="{ 'furnace-directory': fullPath === furnaceDirectory }"
    :aria-label="title"
    :teleported="true"
    popper-class="sidebar-menu-popper"
  >
    <template #title>
      <span class="sidebar-menu-compact" aria-hidden="true">{{ title }}</span>
      <span class="sidebar-menu-label" :title="title">{{ title }}</span>
    </template>
    <sidebar-item
      v-for="child in visibleChildren"
      :key="child.path + '-' + (child.meta?.title || '')"
      :route="child"
      :base-path="fullPath"
    />
  </el-sub-menu>
</template>

<script setup>
import { computed } from 'vue'
import { resolveRoutePath } from '../utils/resolveRoutePath'
import { furnaceDirectory, menuDisplayTitle } from '../utils/furnaceMenu'

const props = defineProps({
  route: { type: Object, required: true },
  basePath: { type: String, default: '' },
})

const title = computed(() => props.route.meta?.title || props.route.path)
const fullPath = computed(() => resolveRoutePath(props.basePath, props.route.path))
const label = computed(() => menuDisplayTitle(props.basePath, title.value))

const visibleChildren = computed(() => {
  const kids = Array.isArray(props.route.children) ? props.route.children : []
  return kids.filter((c) => c && !c.meta?.hidden)
})
</script>
