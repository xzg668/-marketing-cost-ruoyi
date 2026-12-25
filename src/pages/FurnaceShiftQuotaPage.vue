<template>
  <section v-if="furnace" class="furnace-quotas">
    <header>
      <div>
        <h1>炉焊单班能耗定额-{{ furnace.label }}</h1>
        <p>每年默认从 1 月生效。年中调价请新增生效月份，已保存的见机表保留原金额。</p>
      </div>
      <div class="actions">
        <el-button :icon="Download" :loading="downloading" @click="download">下载模板</el-button>
        <el-button :icon="Upload" @click="importing = true">导入定额</el-button>
        <el-button type="primary" :icon="Plus" :disabled="loading" @click="editor = { mode:'new' }">新增年度</el-button>
      </div>
    </header>
    <section v-loading="loading" class="sheet" aria-label="年度定额维护">
      <div class="bar">
        <h2>年度定额</h2>
        <el-select v-model="year" aria-label="筛选年度" placeholder="全部年度" clearable style="width:128px">
          <el-option v-for="y in years" :key="y" :label="y + ' 年'" :value="y" />
        </el-select>
        <el-button :icon="Refresh" @click="load()">刷新</el-button>
        <span v-if="period" class="period">{{ period }} 试算{{ active ? '采用 ' + quotaMonth(active) + ' 起的定额' : '暂无适用定额' }}</span>
      </div>
      <el-alert v-if="error" type="error" :title="error" show-icon :closable="false" />
      <div v-else class="scroll">
        <table v-if="visible.length" aria-label="年度单班定额">
          <thead><tr>
            <th>年度</th><th>生效月份</th><th>液氨（元/班）</th><th>电费（元/班）</th>
            <th>上浮比例</th><th>备注</th><th>最近修改</th><th>操作</th>
          </tr></thead>
          <tbody>
            <tr v-for="entry in visible" :key="quotaMonth(entry.quota)" :class="{ active: entry.quota === active }">
              <th scope="row">{{ entry.quota.year }}</th>
              <td>{{ entry.quota.effectiveMonth }} 月</td>
              <td class="money">{{ entry.quota.ammoniaShift }}</td><td class="money">{{ entry.quota.electricityShift }}</td>
              <td class="money">{{ entry.quota.upliftPercent }}%</td>
              <td class="remark">{{ entry.quota.remark || '—' }}</td>
              <td>{{ entry.updatedByName }}<small>{{ dateTime(entry.updatedAt) }}</small></td>
              <td class="operations">
                <el-button link type="primary" @click="editor = { mode:'edit', entry }">修改</el-button>
                <template v-if="firstOfYear(entry)">
                  <el-button link type="primary" :disabled="fullYear(entry.quota.year)" @click="editor = { mode:'adjust', entry }">年中调整</el-button>
                  <el-button link type="primary" @click="history(entry.quota.year)">变更记录</el-button>
                </template>
              </td>
            </tr>
          </tbody>
        </table>
        <el-empty v-else-if="!loading" :image-size="74" description="暂无定额，可新增年度或导入定额" />
      </div>
    </section>
    <QuotaProcesses v-if="!error" :key="furnace.type" :type="furnace.type" :refresh="refresh"
      :selected="selected" @period="period = selected = $event" />
    <QuotaEditor v-if="editor" :type="furnace.type" :mode="editor.mode" :entry="editor.entry" :rows="rows"
      @close="editor = null" @saved="saved" />
    <QuotaImport v-if="importing" :type="furnace.type" @close="importing = false" @saved="saved" />
    <el-drawer v-if="changes" :model-value="true" :title="furnace.label + ' · ' + changes.year + ' 年变更记录'"
      size="min(510px, 96vw)" @close="changes = null">
      <el-alert v-if="changes.error" :title="changes.error" type="error" :closable="false" />
      <div v-loading="changes.loading" style="min-height:60px">
        <article v-for="(change, i) in changes.items" :key="i">
          <strong>{{ quotaMonth(change.after) }} 起　{{ change.name }}</strong>
          <p>{{ dateTime(change.at) }}　{{ change.reason }}</p>
          <QuotaDetails :quota="change.after" :previous="change.before" />
        </article>
        <el-empty v-if="!changes.loading && !changes.error && !changes.items.length" description="暂无手工变更" />
      </div>
    </el-drawer>
  </section>
</template>
<script setup>
import { computed, watch, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Download, Upload, Plus, Refresh } from '@element-plus/icons-vue'
import { listQuotas, quotaChanges, downloadQuotaTemplate } from '../api/furnaceQuotas'
import { furnaceForPath, dateTime, quotaMonth, applicableQuota } from '../utils/furnaceQuotas'
import QuotaDetails from '../components/furnace/QuotaDetails.vue'
import QuotaEditor from '../components/furnace/QuotaEditor.vue'
import QuotaImport from '../components/furnace/QuotaImport.vue'
import QuotaProcesses from '../components/furnace/QuotaProcesses.vue'

const route = useRoute()
const furnace = computed(() => furnaceForPath(route.path))
const rows = ref([]), year = ref(''), error = ref(''), loading = ref(false)
const period = ref(''), selected = ref(''), refresh = ref(0)
const importing = ref(false), downloading = ref(false), editor = ref(null), changes = ref(null)
const years = computed(() => [...new Set(rows.value.map(r => r.quota.year))])
const visible = computed(() => rows.value.filter(x => !year.value || x.quota.year === year.value))
const active = computed(() => applicableQuota(rows.value, period.value))
const firstOfYear = entry => rows.value.find(x => x.quota.year === entry.quota.year) === entry
const fullYear = y => rows.value.filter(x => x.quota.year === y && x.quota.effectiveMonth > 1).length >= 11

let requestId = 0
async function load(initial = false) {
  const id = ++requestId
  loading.value = true
  error.value = ''
  try {
    const result = await listQuotas(furnace.value.type)
    if (id !== requestId) return
    rows.value = result
    if (!initial) refresh.value++
  } catch (e) {
    if (id === requestId) { rows.value = []; error.value = e.message }
  } finally { if (id === requestId) loading.value = false }
}
watch(furnace, value => {
  requestId++
  importing.value = false
  editor.value = changes.value = null
  year.value = period.value = selected.value = ''
  rows.value = []
  if (value) load(true)
}, { immediate: true })
function saved(month) {
  editor.value = null
  importing.value = false
  year.value = ''
  selected.value = month || period.value
  load()
}
async function download() {
  downloading.value = true
  try { await downloadQuotaTemplate(furnace.value.type) }
  catch (e) { ElMessage.error(e.message) }
  finally { downloading.value = false }
}
async function history(y) {
  changes.value = { year:y, loading:true, items:[] }
  const view = changes.value
  try { view.items = await quotaChanges(furnace.value.type, y) }
  catch (e) { view.error = e.message }
  finally { view.loading = false }
}
</script>
<style scoped>
.furnace-quotas { padding:18px; color:#233a4d; min-width:0; container-type:inline-size }
header,.actions,.bar { display:flex; align-items:center; flex-wrap:wrap; gap:10px }
header { justify-content:space-between; margin-bottom:18px }
.actions :deep(.el-button + .el-button) { margin:0 }
h1,h2 { margin:0; font-weight:600; color:#213f55 }
h1 { font-size:21px; line-height:1.5 }
h2 { font-size:16px; margin-right:6px }
p,small,.period { color:#597184; font-size:13px; line-height:1.6 }
p { margin:5px 0 0 }
.sheet:not(.el-alert) { background:#fff; padding:18px; border:1px solid #dae4ed; border-radius:8px; margin-bottom:16px; min-width:0 }
.bar { margin-bottom:14px }
.period { margin-left:auto }
.scroll { overflow:auto }
table { width:100%; border-spacing:0; white-space:nowrap; font-variant-numeric:tabular-nums; font-size:14px }
th,td { text-align:left; padding:13px 12px; border-bottom:1px solid #e2eaf0 }
thead th { font-weight:500; color:#456076; background:#f2f6fa }
th:nth-child(n+3):nth-child(-n+5),.money { text-align:right }
.money { font-weight:600; font-size:16px; color:#264257 }
.active .money { background:#ecf9f7; color:#096860 }
.active th { box-shadow:inset 3px 0 0 #138778; padding-left:12px }
.remark { min-width:100px; max-width:230px; white-space:normal; overflow-wrap:anywhere; color:#5d7181; font-size:13px }
small { display:block; font-size:12px }
.operations { min-width:196px }
article { padding-bottom:14px; margin-bottom:16px; border-bottom:1px solid #dce5ec }
@container(max-width:900px) {
  .sheet:not(.el-alert) { padding:12px }
  .period { margin-left:0 }
  th,td { padding:10px 8px }
}
@media(max-width:620px) { .furnace-quotas { padding:8px } h1 { font-size:18px } }
</style>
