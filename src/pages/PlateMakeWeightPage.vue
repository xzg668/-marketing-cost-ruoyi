<template>
  <section class="plate-weights">
    <header>
      <h1>板换自制件重量数据</h1>
      <div>
        <el-button :icon="Download" :loading="downloading" @click="download">下载模板</el-button>
        <el-button type="primary" :icon="Upload" @click="importing = true">导入 Excel</el-button>
      </div>
    </header>

    <div ref="sheet" class="sheet" v-loading="loading">
      <form class="filters" @submit.prevent="search">
        <el-input v-model="keyword" clearable :prefix-icon="Search" aria-label="搜索自制件"
          placeholder="搜索零部件型号、零件料号、原材料料号等" @clear="reset" />
        <el-button type="primary" native-type="submit">查询</el-button>
        <el-button @click="reset">重置</el-button>
        <el-button :icon="Refresh" :disabled="loading" @click="load">刷新</el-button>
        <span v-if="!compact">重量单位为 kg，展开行可查看尺寸和体积。</span>
      </form>
      <el-alert v-if="error" type="error" :title="error" show-icon :closable="false" />
      <div v-if="compact" class="compact-list">
        <article v-for="row in rows" :key="row.id">
          <div class="part">
            <strong>{{ row.weight.input.partModel || row.weight.input.materialNo }}</strong>
            {{ row.weight.input.partName }}
          </div>
          <small>零件料号　{{ row.weight.input.partNo || '—' }}　加工类型　{{ row.weight.input.processType || '—' }}</small>
          <small>原材料　{{ row.weight.input.materialNo || '—' }}　{{ row.weight.input.materialSpec }}</small>
          <dl>
            <div v-for="mass in masses" :key="mass.key">
              <dt>{{ mass.label }}（kg）</dt>
              <dd :class="{ net: mass.key === 'netWeight' }">{{ row.weight[mass.key] }}</dd>
            </div>
          </dl>
          <small>{{ row.updatedByName }}　{{ dateTime(row.updatedAt) }}</small>
          <section class="tools">
            <el-button link type="primary" @click="editing = row">修改</el-button>
            <el-button link type="primary" @click="history = row">变更记录</el-button>
          </section>
          <details><summary>查看明细</summary><WeightDetails :weight="row.weight" /></details>
        </article>
        <el-empty v-if="!loading && !rows.length" :image-size="60" :description="emptyText" />
      </div>
      <el-table v-else row-key="id" :data="rows" max-height="max(300px, calc(100vh - 330px))">
        <el-table-column type="expand" width="34">
          <template #default="{ row }"><WeightDetails :weight="row.weight" /></template>
        </el-table-column>
        <el-table-column label="零部件型号 / 名称" min-width="122">
          <template #default="{ row }">
            <strong>{{ row.weight.input.partModel || '—' }}</strong>
            <small>{{ row.weight.input.partName || row.weight.input.category || '—' }}</small>
          </template>
        </el-table-column>
        <el-table-column label="零件料号 / 加工类型" min-width="135">
          <template #default="{ row }">
            {{ row.weight.input.partNo || '—' }}
            <small>{{ row.weight.input.processType || '—' }}</small>
          </template>
        </el-table-column>
        <el-table-column label="原材料料号 / 规格" min-width="125">
          <template #default="{ row }">
            {{ row.weight.input.materialNo || '—' }}
            <small>{{ row.weight.input.materialSpec || '—' }}</small>
          </template>
        </el-table-column>
        <el-table-column v-for="mass in masses" :key="mass.key" :label="mass.label" min-width="109" align="right">
          <template #default="{ row }"><span :class="{ net: mass.key === 'netWeight' }">{{ row.weight[mass.key] }}</span></template>
        </el-table-column>
        <el-table-column label="最近修改" min-width="104">
          <template #default="{ row }">
            {{ row.updatedByName }}
            <small>{{ dateTime(row.updatedAt) }}</small>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="121" align="center">
          <template #default="{ row }">
            <el-button link type="primary" @click="editing = row">修改</el-button>
            <el-button link type="primary" @click="history = row">变更记录</el-button>
          </template>
        </el-table-column>
        <template #empty>
          <el-empty :image-size="74" :description="emptyText" />
        </template>
      </el-table>
      <div v-if="compact" class="compact-pager">
        <span>共 {{ total }} 条</span>
        <el-pagination v-if="total > size" :page-size="size" :total="total" :current-page="page"
          :pager-count="5" layout="prev, pager, next" size="small" @current-change="goTo" />
      </div>
      <BasePagination v-else :current-page="page" :page-size="size" :total="total"
        @update:current-page="goTo" @update:page-size="resize" />
    </div>

    <WeightImport v-if="importing" @close="importing = false" @imported="onImported" />
    <WeightEditor v-if="editing" :entry="editing" @close="editing = null" @refresh="onEdited" />
    <WeightHistory v-if="history" :entry="history" @close="history = null" />
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Download, Refresh, Search, Upload } from '@element-plus/icons-vue'
import BasePagination from '../components/BasePagination.vue'
import WeightDetails from '../components/plate-weight/WeightDetails.vue'
import WeightEditor from '../components/plate-weight/WeightEditor.vue'
import WeightHistory from '../components/plate-weight/WeightHistory.vue'
import WeightImport from '../components/plate-weight/WeightImport.vue'
import { downloadWeightTemplate, fetchWeights } from '../api/plateMakeWeights'
import { dateTime, masses } from '../utils/plateMakeWeights'

const sheet = ref(null), compact = ref(false)
const rows = ref([]), page = ref(1), size = ref(20), total = ref(0)
const keyword = ref(''), applied = ref(''), error = ref(''), loading = ref(false)
const editing = ref(null), history = ref(null), importing = ref(false), downloading = ref(false)
const emptyText = computed(() => error.value ? '数据加载失败，请刷新重试'
  : applied.value ? '没有符合条件的自制件' : '暂无重量数据，可下载模板填写后导入')
let sequence = 0

async function load() {
  const ticket = ++sequence
  loading.value = true
  error.value = ''
  try {
    const result = await fetchWeights({ keyword: applied.value, page: page.value, size: size.value })
    if (ticket !== sequence) return
    rows.value = result.records
    total.value = result.total
    if (!rows.value.length && page.value > 1) goTo(1)
  } catch (failure) {
    if (ticket !== sequence) return
    error.value = failure.message
    rows.value = []
    total.value = 0
  } finally {
    if (ticket === sequence) loading.value = false
  }
}

function goTo(value) { page.value = value; load() }
function resize(value) { size.value = value; goTo(1) }
function search() { applied.value = keyword.value.trim(); goTo(1) }
function reset() { keyword.value = ''; search() }
function onImported() { importing.value = false; reset() }
function onEdited() { editing.value = null; load() }
async function download() {
  downloading.value = true
  try { await downloadWeightTemplate() }
  catch (failure) { ElMessage.error(failure.message) }
  finally { downloading.value = false }
}

const observer = new ResizeObserver(([entry]) => {
  compact.value = entry.contentRect.width < 975
})
onMounted(() => {
  observer.observe(sheet.value)
  load()
})
onBeforeUnmount(() => { sequence++; observer.disconnect() })
</script>

<style scoped>
.plate-weights { padding: 18px; min-width: 0; color: #233a4d; }
header, .filters { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; }
header { justify-content: space-between; margin-bottom: 16px; }
h1 { margin: 0; font-size: 20px; line-height: 1.5; font-weight: 600; }
.sheet { background: #fff; border: 1px solid #dfe7ed; border-radius: 6px; padding: 0 18px 16px; min-width: 0; }
.filters { padding: 16px 0; gap: 10px; }
.filters .el-input { width: min(365px, 100%); }
.filters .el-button { margin-left: 0; }
.filters span { margin-left: auto; color: #586f80; font-size: 13px; }
.el-table { font-variant-numeric: tabular-nums; --el-table-header-bg-color: #f3f7fa; --el-table-header-text-color: #415a6c; --el-table-text-color: #253c4e; }
.el-table :deep(.cell) { padding-inline: 6px; overflow-wrap: anywhere; }
.el-table :deep(.el-table__row .cell) { padding-block: 3px; }
.el-table .el-button + .el-button { margin-left: 6px; }
strong { font-weight: 600; }
small { display: block; font-size: 12px; color: #586f80; margin-top: 2px; line-height: 1.5; }
.net { color: #0b7468; font-weight: 600; }
article { padding-block: 14px; border-top: 1px solid #dfe7ed; font-size: 14px; overflow-wrap: anywhere; }
.part strong { margin-right: 10px; }
dl { margin: 12px 0; display: grid; gap: 8px; font-variant-numeric: tabular-nums; }
dl div, .compact-pager { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: 4px; }
dt { color: #566c7b; font-size: 13px; }
dd { margin: 0; }
.tools { float: right; margin-top: 10px; }
summary { cursor: pointer; padding: 12px 0 6px; color: #2368a6; width: fit-content; }
.compact-pager { border-top: 1px solid #dfe7ed; font-size: 13px; padding-top: 12px; }
@media (min-width: 901px) and (max-width: 1366px) {
  .plate-weights, .sheet { padding-inline: 10px; }
  .el-table { font-size: 13px; }
}
@media (max-width: 900px) {
  .plate-weights { padding: 10px; }
  .sheet { padding: 0 10px 10px; }
  .filters .el-input { width: 100%; }
}
</style>
