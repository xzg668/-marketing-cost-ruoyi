<template>
  <el-breadcrumb class="breadcrumb" separator="/">
    <el-breadcrumb-item
      v-for="(item, idx) in breadcrumbs"
      :key="item.path + idx"
      :to="idx < breadcrumbs.length - 1 && item.redirect !== 'noRedirect' ? { path: item.path } : undefined"
    >
      {{ item.title }}
    </el-breadcrumb-item>
  </el-breadcrumb>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { furnaceDirectory, menuDisplayTitle } from '../utils/furnaceMenu'

const route = useRoute()

/** 从 matched 列表剔除根 "/" 及无 meta.title 的占位节点 */
const breadcrumbs = computed(() => {
  const matched = route.matched || []
  return matched
    .filter((m) => m.meta && m.meta.title && m.path !== '/')
    .map((m, index, items) => ({
      path: m.path || '/',
      title: menuDisplayTitle(items[index - 1]?.path, m.meta.title),
      // 炉焊目录只用于分组，点击它没有独立页面。
      redirect: m.path === furnaceDirectory ? 'noRedirect' : m.redirect,
    }))
})
</script>

<style scoped>
.breadcrumb {
  display: inline-flex;
  align-items: center;
  height: 100%;
  font-size: 13px;
}
</style>
