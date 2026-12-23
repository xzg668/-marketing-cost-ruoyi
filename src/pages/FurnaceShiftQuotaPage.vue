<template>
  <section class="furnace-quotas">
    <header>
      <div>
        <h1>炉焊单班能耗定额</h1>
        <p>每年一条，各炉型共用。费用按整元显示，展开明细可查看原值。</p>
      </div>
      <div class="actions">
        <el-button :icon="Download" :loading="downloading" @click="download">下载模板</el-button>
        <el-button :icon="Upload" @click="importing = true">导入 Excel</el-button>
        <el-button :icon="Plus" type="primary" :disabled="loading" @click="editor = { entry: null }">新增年度</el-button>
      </div>
    </header>
    <div v-loading="loading" class="sheet">
      <div class="bar">
        <el-select v-model="year" aria-label="筛选年度" placeholder="全部年度" clearable style="width: 140px">
          <el-option v-for="{ quota } in rows" :key="quota.input.year" :label="quota.input.year + ' 年'" :value="quota.input.year" />
        </el-select>
        <el-button :icon="Refresh" @click="load">刷新</el-button>
        <span>共 {{ visible.length }} 条</span>
      </div>
      <el-alert v-if="error" type="error" :title="error" show-icon :closable="false" />
      <div class="scroll">
        <table v-if="visible.length">
          <thead><tr>
            <th>年度</th><th>每日班次</th><th>日耗用电<br>（度）</th><th>日电费<br>（元）</th>
            <th>液氨日用量<br>（千克）</th><th>日液氨费<br>（元）</th>
            <th class="shift">单班电费<br>（元/班）</th><th class="shift">单班液氨费<br>（元/班）</th>
            <th>最近修改</th><th>操作</th>
          </tr></thead>
          <tbody v-for="{ entry, input, quota } in visible" :key="input.year">
            <tr>
              <th>
                <button :aria-expanded="expanded === input.year" :aria-label="input.year + ' 年明细'" @click="expanded = expanded === input.year ? null : input.year">
                  <el-icon><ArrowDown v-if="expanded === input.year" /><ArrowRight v-else /></el-icon>{{ input.year }}
                </button>
              </th>
              <td data-label="每日班次">{{ input.shiftsPerDay }}</td>
              <td data-label="日耗用电（度）">{{ input.electricityKwhDay }}</td>
              <td data-label="日电费（元）">{{ wholeYuan(quota.electricityDay) }}</td>
              <td data-label="液氨日用量（千克）">{{ input.ammoniaKgDay }}</td>
              <td data-label="日液氨费（元）">{{ wholeYuan(quota.ammoniaDay) }}</td>
              <td class="shift" data-label="电费（元/班）">{{ wholeYuan(quota.electricityShift) }}</td>
              <td class="shift" data-label="液氨（元/班）">{{ wholeYuan(quota.ammoniaShift) }}</td>
              <td data-label="最近修改">{{ entry.updatedByName }}<small>{{ dateTime(entry.updatedAt) }}</small></td>
              <td>
                <el-button link type="primary" @click="editor = { entry }">修改</el-button>
                <el-button link type="primary" @click="history(input.year)">变更记录</el-button>
              </td>
            </tr>
            <tr v-if="expanded === input.year"><td colspan="10"><QuotaDetails :quota="quota" /></td></tr>
          </tbody>
        </table>
        <el-empty v-else-if="!loading && !error" :image-size="74" description="暂无定额，可新增年度或导入 Excel" />
      </div>
    </div>
    <QuotaEditor v-if="editor" :entry="editor.entry" :rows="rows" @close="editor = null" @saved="saved" />
    <QuotaImport v-if="importing" @close="importing = false" @saved="saved" />
    <el-drawer v-if="changes" :model-value="true" :title="changes.year + ' 年变更记录'" size="min(510px, 96vw)" @close="changes = null">
      <el-alert v-if="changes.error" :title="changes.error" type="error" :closable="false" />
      <div v-loading="changes.loading" style="min-height: 60px">
        <article v-for="(change, i) in changes.items" :key="i">
          <strong>{{ change.name }}　{{ dateTime(change.at) }}</strong>
          <p>{{ change.reason }}</p>
          <QuotaDetails :quota="change.after" :previous="change.before" />
        </article>
      </div>
    </el-drawer>
  </section>
</template>
<script setup>
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { ArrowDown, ArrowRight, Download, Upload, Plus, Refresh } from '@element-plus/icons-vue'
import { listQuotas, quotaChanges, downloadQuotaTemplate } from '../api/furnaceQuotas'
import { wholeYuan, dateTime } from '../utils/furnaceQuotas'
import QuotaDetails from '../components/furnace/QuotaDetails.vue'
import QuotaEditor from '../components/furnace/QuotaEditor.vue'
import QuotaImport from '../components/furnace/QuotaImport.vue'

const rows = ref([]), year = ref(''), error = ref(''), loading = ref(false), expanded = ref(null)
const importing = ref(false), downloading = ref(false), editor = ref(null), changes = ref(null)
const visible = computed(() => rows.value.filter(x => !year.value || x.quota.input.year === year.value)
  .map(entry => ({ entry, quota: entry.quota, input: entry.quota.input })))

async function load() {
  loading.value = true
  error.value = ''
  try { rows.value = await listQuotas() }
  catch (e) { rows.value = []; error.value = e.message }
  finally { loading.value = false }
}
function saved() {
  editor.value = null
  importing.value = false
  year.value = ''
  load()
}
async function download() {
  downloading.value = true
  try { await downloadQuotaTemplate() }
  catch (e) { ElMessage.error(e.message) }
  finally { downloading.value = false }
}
async function history(y) {
  changes.value = { year: y, loading: true }
  const view = changes.value
  try { view.items = await quotaChanges(y) }
  catch (e) { view.error = e.message }
  finally { view.loading = false }
}
onMounted(load)
</script>
<style scoped>
.furnace-quotas { padding: 18px; color: #233a4d; container-type: inline-size; }
header, .bar, .actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
header { justify-content: space-between; margin-bottom: 15px; }
h1 { font-size: 20px; margin: 0; line-height: 1.5; }
p { font-size: 13px; margin: 5px 0; color: #52697d; line-height: 1.6; overflow-wrap: anywhere; }
.actions .el-button { margin: 0; }
.sheet { background: white; border: 1px solid #dae5ec; border-radius: 5px; padding: 14px; }
.bar { margin-bottom: 14px; font-size: 13px; color: #607587; }
.bar span { margin-left: auto; }
.scroll { overflow: auto; }
table { border-collapse: collapse; width: 100%; font-size: 14px; line-height: 1.55; font-variant-numeric: tabular-nums; }
thead { background: #f2f6fa; color: #496075; }
th, td { border-bottom: 1px solid #dfe8ee; padding: 12px 9px; text-align: right; white-space: nowrap; }
th { font-weight: 500; }
th:first-child, td[colspan] { text-align: left; }
th:last-child, td:last-child:not([colspan]) { text-align: center; }
.shift { background: #eaf8f8; color: #076760; }
td.shift { font-weight: 600; font-size: 17px; }
td[colspan] { white-space: normal; padding: 0; }
button:not(.el-button) { display: inline-flex; gap: 5px; align-items: center; font-size: 15px; font-weight: 600; color: #22639d; border: 0; background: transparent; cursor: pointer; padding: 5px 0; }
small { display: block; color: #607587; }
article { margin-bottom: 20px; }
@container (max-width: 1040px) {
  .sheet { padding: 10px; }
  th, td { padding: 10px 5px; font-size: 13px; }
}
@container (max-width: 870px) {
  table, tbody, tr, td, th { display: block; }
  thead { display: none; }
  tbody { border-top: 1px solid #dae5ec; }
  tr:first-child { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  td, th { border: 0; text-align: left; white-space: normal; overflow-wrap: anywhere; }
  td[data-label]::before { content: attr(data-label); display: block; color: #52697d; font-size: 12px; font-weight: 400; }
  th, td:nth-child(2) { grid-column: span 2; }
  td:nth-child(2)::before { display: inline; margin-right: 8px; }
  td:last-child:not([colspan]) { align-self: center; text-align: right; }
  .actions .el-button { padding-inline: 9px; }
}
@media (max-width: 620px) { .furnace-quotas { padding: 8px; } }
</style>
