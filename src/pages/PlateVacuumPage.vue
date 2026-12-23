<template>
  <section class="vacuum">
    <header>
      <div>
        <h1>板换真空炉用电费用一览表</h1>
        <p>满炉数按型号跨年共用。单只耗电费用上浮 5% 后保留四位小数，计入材料费用。</p>
      </div>
      <div class="actions">
        <el-button :icon="Download" :loading="downloading" @click="download(true)">下载模板</el-button>
        <el-button :icon="Upload" :disabled="loading" @click="importing = true">导入 Excel</el-button>
        <el-button type="primary" :icon="Download" :disabled="loading || !result?.total" :loading="exporting"
          @click="download(false)">导出 Excel</el-button>
      </div>
    </header>
    <div class="sheet">
      <form class="filters" @submit.prevent="search">
        <label for="vacuum-year">年度</label>
        <el-date-picker id="vacuum-year" v-model="year" type="year" value-format="YYYY" format="YYYY 年"
          :clearable="false" :editable="false" style="width: 134px" @change="search" />
        <el-input v-model="keyword" aria-label="型号" placeholder="搜索型号" :prefix-icon="Search" clearable @clear="reset" />
        <el-button type="primary" native-type="submit">查询</el-button>
        <el-button @click="reset">重置</el-button>
        <el-button :icon="Refresh" :disabled="loading" @click="load">刷新</el-button>
      </form>
      <el-alert v-if="error" :title="error" type="error" show-icon :closable="false" />
      <el-alert v-else-if="result && !result.configured" type="warning" show-icon :closable="false">
        <template #title>
          {{ year }} 年尚未配置整炉耗电量和电费单价，需用电的型号暂无法计费。
          <router-link :to="{ path: '/base/plateVacuumConfig', query: { year } }">前往配置表</router-link>
        </template>
      </el-alert>
      <div v-loading="loading" class="results">
        <div v-if="rows.length" class="scroll">
          <table aria-label="板换真空炉用电费用">
            <thead>
              <tr>
                <th v-for="col in vacuumColumns" :key="col.key" :class="col.key">
                  {{ col.label }}<small v-if="col.unit">（{{ col.unit }}）</small>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in rows" :key="row.model">
                <td v-for="col in vacuumColumns" :key="col.key" :class="col.key"
                  :data-label="col.unit ? col.label + '（' + col.unit + '）' : col.label">{{ row[col.key] }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <el-empty v-else-if="!loading && !error" :image-size="74"
          :description="applied ? '未找到匹配的型号，请检查型号或重置查询' : '暂无型号，可下载模板填写后导入，或由技术补录并审批入表'" />
      </div>
      <BasePagination v-if="result" :current-page="page" :page-size="size" :total="result.total"
        @update:current-page="goTo" @update:page-size="resize" />
    </div>
    <VacuumImport v-if="importing" :year="year" @close="importing = false" @imported="imported" />
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Download, Refresh, Search, Upload } from '@element-plus/icons-vue'
import BasePagination from '../components/BasePagination.vue'
import VacuumImport from '../components/plate-vacuum/VacuumImport.vue'
import { downloadVacuumTemplate, exportVacuumEntries, listVacuumEntries } from '../api/plateVacuum'
import { businessYear } from '../utils/businessTime.js'
import { vacuumColumns, vacuumRow } from '../utils/plateVacuum'

const year = ref(String(businessYear())), keyword = ref(''), applied = ref('')
const page = ref(1), size = ref(20), result = ref(null), error = ref('')
const loading = ref(false), downloading = ref(false), exporting = ref(false), importing = ref(false)
const rows = computed(() => result.value?.rows.map((entry, index) =>
  vacuumRow(entry, (page.value - 1) * size.value + index + 1)) ?? [])

let sequence = 0
async function load() {
  const ticket = ++sequence
  loading.value = true
  error.value = ''
  result.value = null
  try {
    const data = await listVacuumEntries({ year: year.value, keyword: applied.value, page: page.value, size: size.value })
    if (ticket !== sequence) return
    result.value = data
  } catch (e) {
    if (ticket === sequence) error.value = e.message
  } finally {
    if (ticket === sequence) loading.value = false
  }
}

function goTo(next) { page.value = next; load() }
function resize(next) { size.value = next; goTo(1) }
function search() { applied.value = keyword.value.trim(); goTo(1) }
function reset() { keyword.value = ''; search() }
function imported() { importing.value = false; reset() }

async function download(template) {
  const busy = template ? downloading : exporting
  busy.value = true
  try {
    if (template) await downloadVacuumTemplate()
    else await exportVacuumEntries(year.value, applied.value)
  } catch (e) { ElMessage.error(e.message) }
  finally { busy.value = false }
}
onMounted(load)
</script>

<style scoped src="../components/plate-vacuum/page.css"></style>
<style scoped>
.filters { margin-bottom: 14px; }
.filters .el-input { width: min(300px, 100%); }
.results { min-height: 72px; }
a { color: #175f91; }
th small { display: block; }
.index { width: 4%; white-space: nowrap; }
.model { width: 22%; text-align: left; font-weight: 600; }
.quantity { width: 13%; }
th.unitKwh, th.cost { background: #e8f4fd; color: #2c6388; }
.amount { color: #076760; background: #eaf8f8; font-weight: 600; }
@container (max-width: 820px) {
  .index, .model, .quantity { width: auto; }
  .index { grid-area: 1 / 2; align-self: center; text-align: right; color: #52697d; }
  td.index::before { display: inline; margin-right: 5px; }
  .model { grid-area: 1 / 1; font-size: 15px; }
  td.model::before { display: none; }
  .filters .el-input { width: 100%; }
  .base-pagination { flex-wrap: wrap; }
  .base-pagination :deep(.el-pagination) { flex-wrap: wrap; }
}
@container (max-width: 440px) {
  .base-pagination { padding-inline: 2px; }
  .base-pagination :deep(.el-pagination) { --el-pagination-button-width: 24px; }
}
</style>
