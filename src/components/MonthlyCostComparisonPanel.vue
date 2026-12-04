<template>
  <el-card shadow="never" class="comparison-panel" :class="{embedded}">
    <div class="categories" aria-label="报表分类">
      <el-radio-group :model-value="category" @update:model-value="changeCategory">
        <el-radio-button v-for="item in financeCategories" :key="item.key" :value="item.key" :label="item.key">{{ item.label }}</el-radio-button>
      </el-radio-group>
    </div>
    <el-form inline class="filters" @submit.prevent="query(true)">
      <el-form-item label="基准月份"><el-date-picker v-model="baseline" type="month" value-format="YYYY-MM" placeholder="选择基准月" @change="selectionEdited=true" /></el-form-item>
      <el-form-item label="对比月份"><el-date-picker v-model="comparison" type="month" value-format="YYYY-MM" placeholder="选择对比月" @change="selectionEdited=true" /></el-form-item>
      <el-form-item><el-input v-model.trim="productCode" clearable placeholder="料号" aria-label="料号" /></el-form-item>
      <el-form-item><el-input v-model.trim="oaNo" clearable placeholder="原报价 OA（可选）" aria-label="原报价 OA" /></el-form-item>
      <el-form-item><el-button type="primary" native-type="submit" :loading="loading">查询对比</el-button></el-form-item>
    </el-form>
    <div class="result-tools">
      <span v-if="result" class="count">共 {{ result.total }} 个{{ categoryLabel }}</span>
      <el-button v-if="category==='FINISHED'" @click="openMetrics">差异项目（{{ metrics.length }}项）</el-button>
      <el-button v-if="result && differences.length" link type="primary" @click="scrollToDifferences">跳到差异列 →</el-button>
      <el-button :disabled="!result?.ready || loading || exporting" @click="download(false)">导出当前分类</el-button>
      <el-button :disabled="!result?.ready || loading || exporting" @click="download(true)">导出整套三张表</el-button>
      <span v-if="exporting" role="status">正在生成 Excel…</span>
    </div>
    <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon />
    <el-alert v-if="exportError" :title="exportError" type="error" :closable="false" show-icon />
    <el-alert v-if="result && !result.ready" title="报表正在更新，页面会自动读取最新结果。" type="info" :closable="false" />
    <el-table ref="comparisonTable" v-loading="loading" :data="rows" border stripe row-key="material.code" :tree-props="{ children: 'tableChildren' }"
        height="min(61vh, 720px)" empty-text="所选月份和范围没有报表数据" :aria-label="categoryLabel+'成本对比'">
      <el-table-column v-for="(f,index) in fixed" :key="category+f.key" :label="f.label" :width="f.width" :fixed="index<2?'left':false">
        <template #default="{row}">
          <span class="cell-text">{{ fixedCell(row,f.key) }}</span>
          <el-popover v-if="f.key==='change' && notes.get(row.material.code)" trigger="click"
              placement="top" :width="240" :content="notes.get(row.material.code)">
            <template #reference>
              <el-button link type="primary" size="small" :aria-label="row.material.code+' 核算说明'">核算说明</el-button>
            </template>
          </el-popover>
        </template>
      </el-table-column>
      <el-table-column v-for="[side,month] in months" :key="side+month" :label="monthLabel(month)" align="center">
        <el-table-column v-for="f in monthColumns" :key="side+f.key" :label="f.label" :width="f.width" align="right">
          <template #default="{row}">{{ cell(row[side],f.key) }}</template>
        </el-table-column>
      </el-table-column>
      <el-table-column v-if="differences.length && months.length" :label="'差异 · '+months[1][1]+' 减 '+months[0][1]" align="center" label-class-name="difference-column">
        <el-table-column v-for="f in differences" :key="f.key+f.kind" :label="f.label" :width="f.width" align="right">
          <template #default="{row}">{{ differenceCell(row,f.key,f.kind) }}</template>
        </el-table-column>
      </el-table-column>
    </el-table>
    <el-pagination v-if="result && result.total>pageSize" :current-page="page" :page-size="pageSize" :total="result.total"
      layout="prev, pager, next, total" @current-change="changePage" />
    <el-dialog v-model="metricsOpen" title="选择成品差异项目" width="430px">
      <el-checkbox-group v-model="draftMetrics"><el-checkbox v-for="[key,label] in comparisonMetrics" :key="key" :value="key" :label="key">{{ label }}</el-checkbox></el-checkbox-group>
      <template #footer><el-button @click="metricsOpen=false">取消</el-button><el-button type="primary" @click="applyMetrics">应用</el-button></template>
    </el-dialog>
  </el-card>
</template>
<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useUserStore } from '../store/modules/user'
import { fetchMonthlyFinanceReport, downloadMonthlyFinanceReport } from '../api/monthlyReprice'
import { comparisonMetrics } from '../utils/monthlyCostComparison'
import { financeCategories, fixedFields, monthFields, differenceFields, cell, differenceCell, fixedCell, financeRowNote, monthLabel } from '../utils/financeReport'
const props = defineProps({ embedded: Boolean, month: String, active: Boolean, batchKey: String })
const user = useUserStore()
const category = ref('FINISHED')
const baseline = ref(''), comparison = ref(''), productCode = ref(''), oaNo = ref('')
const metrics = ref(['MATERIAL', 'MANUFACTURE_COST']), draftMetrics = ref([]), metricsOpen = ref(false)
const result = ref(null), error = ref(''), loading = ref(false)
const page = ref(1), pageSize = 20, comparisonTable = ref(null)
const exporting = ref(false), exportError = ref(''), documentVisible = ref(false)
let selectionEdited = false, generation = 0, requestedBatchKey = ''
let savedSelection = null, downloadController, refreshTimer

const rows = computed(() => result.value?.rows || [])
const notes = computed(() => new Map(rows.value.map(row => [row.material.code, financeRowNote(row.issues)])))
const categoryLabel = computed(() => financeCategories.find(c => c.key === category.value)?.label)
const fixed = computed(() => fixedFields(category.value))
const monthColumns = computed(() => monthFields(category.value))
const differences = computed(() => differenceFields(category.value, metrics.value))
const months = computed(() => result.value
  ? [['baseline', result.value.baselineMonth], ['comparison', result.value.comparisonMonth]]
  : [])

function updateVisibility() {
  documentVisible.value = document.visibilityState !== 'hidden'
}
onMounted(() => {
  updateVisibility()
  document.addEventListener('visibilitychange', updateVisibility)
})
function openMetrics() {
  draftMetrics.value = [...metrics.value]
  metricsOpen.value = true
}
function applyMetrics() {
  metrics.value = [...draftMetrics.value]
  metricsOpen.value = false
}
function scrollToDifferences() {
  const table = comparisonTable.value
  const column = table?.$el.querySelector('th.difference-column')
  if (column) table.setScrollLeft(Math.max(0, column.offsetLeft - 325))
}
function changeCategory(value) {
  if (value === category.value) return
  category.value = value
  query(true)
}
function changePage(value) {
  if (!savedSelection || page.value === value) return
  page.value = value
  savedSelection = { ...savedSelection, page: value }
  query(false, true)
}
function stopTimer() {
  clearTimeout(refreshTimer)
  refreshTimer = null
}
function schedulePending() {
  stopTimer()
  if (result.value?.ready !== false || !documentVisible.value || !props.active || exporting.value) return
  refreshTimer = setTimeout(() => {
    if (!loading.value && savedSelection) query(false, true)
  }, 3000)
}

watch(() => props.month, month => {
  if (!month || selectionEdited) return
  const [year, number] = month.split('-').map(Number)
  comparison.value = month
  baseline.value = number === 1
    ? String(year - 1) + '-12'
    : String(year) + '-' + String(number - 1).padStart(2, '0')
  if (savedSelection && savedSelection.comparisonMonth !== month) savedSelection = null
}, { immediate: true })

watch([() => props.batchKey, () => props.active, documentVisible, loading, exporting], () => {
  if (!props.embedded || !props.active || !documentVisible.value || loading.value || exporting.value) {
    stopTimer()
    return
  }
  const visibleMonth = savedSelection?.comparisonMonth ?? comparison.value
  if (props.batchKey && props.batchKey !== requestedBatchKey && visibleMonth === props.month) query(false, true)
  else schedulePending()
}, { immediate: true })

async function query(reset, refreshSaved = false) {
  const request = ++generation
  stopTimer()
  if (!refreshSaved) {
    downloadController?.abort()
    exporting.value = false
    exportError.value = ''
    result.value = null
  }
  if (reset) page.value = 1
  const selection = refreshSaved && savedSelection ? savedSelection : {
    baselineMonth: baseline.value, comparisonMonth: comparison.value, category: category.value,
    oaNo: oaNo.value || undefined, productCode: productCode.value || undefined, page: page.value, pageSize,
  }
  if (!selection.baselineMonth || !selection.comparisonMonth || selection.baselineMonth === selection.comparisonMonth) {
    error.value = '请选择两个不同的核算月份'
    result.value = null
    savedSelection = null
    loading.value = false
    return
  }
  if (selection.comparisonMonth === props.month) requestedBatchKey = props.batchKey
  loading.value = true
  try {
    const value = await fetchMonthlyFinanceReport(selection)
    if (request !== generation) return
    result.value = value
    error.value = ''
    savedSelection = selection
  } catch (e) {
    if (request !== generation) return
    error.value = e.message || '对比读取失败'
    if (!refreshSaved) {
      result.value = null
      savedSelection = null
    }
  } finally {
    if (request === generation) {
      loading.value = false
      schedulePending()
    }
  }
}
async function download(all = false) {
  if (!savedSelection || result.value?.ready === false || exporting.value || loading.value) return
  const { baselineMonth, comparisonMonth, category, oaNo, productCode } = savedSelection
  const selection = { baselineMonth, comparisonMonth, category, oaNo, productCode, metrics: [...metrics.value], all }
  downloadController?.abort()
  const controller = new AbortController()
  downloadController = controller
  const isCurrent = () => downloadController === controller && !controller.signal.aborted
  exporting.value = true
  exportError.value = ''
  try {
    await downloadMonthlyFinanceReport(selection, { signal: controller.signal, isCurrent })
  } catch (e) {
    if (isCurrent()) exportError.value = e.message ? '导出 Excel 失败，' + e.message : '导出 Excel 失败，请重试。'
  } finally {
    if (isCurrent()) exporting.value = false
  }
}
watch(() => user.businessUnitType, () => {
  generation++
  stopTimer()
  downloadController?.abort()
  requestedBatchKey = ''
  savedSelection = null
  result.value = null
  error.value = ''
  loading.value = false
  exporting.value = false
  exportError.value = ''
  metricsOpen.value = false
  page.value = 1
})
onUnmounted(() => {
  generation++
  stopTimer()
  downloadController?.abort()
  document.removeEventListener('visibilitychange', updateVisibility)
})
</script>
<style scoped>
.comparison-panel.embedded{border:0;box-shadow:none}
.comparison-panel.embedded :deep(.el-card__body){padding:0}
.categories{margin:4px 0 16px}
.filters{display:flex;align-items:center;flex-wrap:wrap;gap:8px 16px}
.filters :deep(.el-form-item){margin:0}
.filters :deep(.el-date-editor){width:140px}
.filters :deep(.el-input){max-width:195px}
.result-tools{display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin:14px 0}
.count{color:var(--el-text-color-secondary);font-size:14px}
.cell-text{white-space:pre-line;overflow-wrap:anywhere}
.el-pagination{justify-content:flex-end;margin-top:14px}
</style>
