<template>
  <cms-cost-page-shell
    class="material-scrap-ref-page"
    title="CMS 回收废料映射"
    description="多条映射可通过 Excel 导入。财务补录当月生效，后续月份优先采用 CMS。废料回收价仍在价格源管理维护。"
  >
    <template #actions>
      <div class="mapping-upload-actions">
        <WorkbookActions kind="cmsScrap" :definition="scrapMappingWorkbook" :show-template="canMaintain" :fetch-page="fetchCmsMaterialScrapRefsCurrent" :query="pagedParams()" page-key="current" size-key="size" />
        <el-upload v-if="canMaintain"
          :auto-upload="false"
          :show-file-list="false"
          accept=".xlsx,.xls"
          :on-change="handleUploadChange"
        >
          <el-button :icon="Upload">选择映射 Excel</el-button>
        </el-upload>
        <span
          v-if="uploadFileName"
          class="upload-file-name"
          :title="uploadFileName"
        >
          {{ uploadFileName }}
        </span>
        <el-button
          v-hasPermi="['cms:cost:import', 'cms:scrap-ref:import']"
          type="primary"
          :icon="DocumentChecked"
          :disabled="!uploadFile"
          :loading="importing"
          @click="submitImport"
        >
          导入映射
        </el-button>
      </div>
    </template>

    <section v-if="canMaintain" class="mapping-entry">
      <el-form :disabled="saving" @submit.prevent="saveMapping">
        <div class="entry-heading">
          <h2>补充废料映射</h2>
          <span>两个料号必填，其余选填。同月补填同一组料号时，留空保留原值。</span>
        </div>
        <div class="entry-row">
          <el-form-item label="原材料料号" required>
            <el-input v-model.trim="entry.materialCode" aria-label="待保存的原材料料号" maxlength="64" />
          </el-form-item>
          <el-form-item label="名称">
            <el-input v-model.trim="entry.materialName" aria-label="原材料名称" maxlength="180" placeholder="选填" />
          </el-form-item>
          <el-form-item label="规格">
            <el-input v-model.trim="entry.materialSpec" aria-label="原材料规格" maxlength="255" placeholder="选填" />
          </el-form-item>
          <el-form-item label="单位">
            <el-input v-model.trim="entry.materialUnit" aria-label="原材料单位" maxlength="32" placeholder="选填" />
          </el-form-item>
        </div>
        <div class="entry-row">
          <el-form-item label="回收料号" required>
            <el-input v-model.trim="entry.scrapCode" aria-label="待保存的回收料号" maxlength="64" />
          </el-form-item>
          <el-form-item label="名称">
            <el-input v-model.trim="entry.scrapName" aria-label="回收废料名称" maxlength="180" placeholder="选填" />
          </el-form-item>
          <el-form-item label="规格">
            <el-input v-model.trim="entry.scrapSpec" aria-label="回收废料规格" maxlength="255" placeholder="选填" />
          </el-form-item>
          <el-form-item label="单位">
            <el-input v-model.trim="entry.scrapUnit" aria-label="回收废料单位" maxlength="32" placeholder="选填" />
          </el-form-item>
        </div>
        <el-button class="entry-save" type="primary" native-type="submit" :disabled="saving || !entry.materialCode || !entry.scrapCode" :loading="saving">保存映射</el-button>
      </el-form>
    </section>
    <el-alert v-if="importFeedback" :title="importFeedback" :type="importWarning ? 'warning' : 'success'" :closable="false" show-icon />
    <section class="cms-query-panel">
      <el-form class="cms-query-form" :inline="true" :model="filters" label-width="84px">
        <el-form-item label="核算月份"><el-date-picker v-model="filters.periodMonth" type="month" value-format="YYYY-MM" placeholder="当前月份" clearable /></el-form-item>
        <el-form-item label="原材料料号">
          <el-input v-model="filters.materialCode" clearable placeholder="301050066" />
        </el-form-item>
        <el-form-item label="回收料号">
          <el-input v-model="filters.scrapCode" clearable placeholder="301990317" />
        </el-form-item>
        <el-form-item label="名称关键字">
          <el-input v-model="filters.keyword" clearable placeholder="材料或回收废料名称" />
        </el-form-item>
        <el-form-item class="cms-query-actions">
          <el-button type="primary" :icon="Search" @click="applyFilters">查询</el-button>
          <el-button :icon="RefreshRight" @click="resetFilters">重置</el-button>
        </el-form-item>
      </el-form>
    </section>

    <section class="mapping-table-header">
      <h2>当前有效映射</h2>
    </section>

    <el-table
      class="cms-mapping-table"
      :data="currentRows"
      stripe
      border
      v-loading="loading"
    >
      <el-table-column prop="materialCode" label="原材料料号" width="140" fixed />
      <el-table-column prop="materialName" label="原材料名称" min-width="160" show-overflow-tooltip />
      <el-table-column prop="materialSpec" label="原材料规格" min-width="150" show-overflow-tooltip />
      <el-table-column prop="materialUnit" label="原材料单位" width="100" />
      <el-table-column prop="scrapCode" label="CMS回收废料料号" width="160" />
      <el-table-column prop="scrapName" label="回收废料名称" min-width="180" show-overflow-tooltip />
      <el-table-column prop="scrapSpec" label="回收废料规格" min-width="150" show-overflow-tooltip />
      <el-table-column prop="scrapUnit" label="回收废料单位" width="110" />
      <el-table-column prop="effectiveMonth" label="生效月" width="104" />
      <el-table-column label="映射来源" width="110"><template #default="{ row }">{{ row.origin === 'FINANCE' ? '财务补录' : row.origin === 'CONFIRMED' ? (row.sourceType === 'TECHNICAL' ? '技术补录' : '一键确认') : 'CMS' }}</template></el-table-column>
      <el-table-column prop="cmsPostingPeriod" label="CMS期间" width="105" />
      <el-table-column prop="cmsEffectiveDate" label="生效日期" width="120" />
      <el-table-column prop="sourceDocNo" label="CMS单据" width="150" show-overflow-tooltip />
      <el-table-column prop="updatedAt" label="更新时间" width="170" />
      <template #empty>
        <el-empty description="暂无回收废料映射" />
      </template>
    </el-table>

    <BasePagination
      v-model:current-page="currentPage"
      v-model:page-size="pageSize"
      :total="currentTotal"
    />

  </cms-cost-page-shell>
</template>

<script setup>
import WorkbookActions from '../components/WorkbookActions.vue'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  DocumentChecked,
  RefreshRight,
  Search,
  Upload,
} from '@element-plus/icons-vue'
import BasePagination from '../components/BasePagination.vue'
import CmsCostPageShell from '../components/CmsCostPageShell.vue'
import { useUserStore } from '../store/modules/user'
import { scrapMappingWorkbook } from '../utils/workbookCatalog'
import { getCmsCostUploadFile, getCmsCostUploadFileName, validateCmsCostFile } from '../api/cmsCost'
import {
  addCmsMaterialScrapRef,
  fetchCmsMaterialScrapRefsCurrent,
  importCmsMaterialScrapRefExcel,
  normalizeCmsMaterialScrapRefPage,
} from '../api/cmsMaterialScrapRef'

const route = useRoute()
const queryString = (key, fallback = '') => {
  const value = route.query?.[key]
  return Array.isArray(value) ? String(value[0] || fallback) : String(value || fallback)
}

const filters = reactive({
  materialCode: queryString('materialCode', ''),
  periodMonth: queryString('periodMonth', ''),
  scrapCode: '',
  keyword: '',
})
const user = useUserStore()
const canMaintain = computed(() => user.permissions.some(p => ['*:*:*', 'cms:cost:import', 'cms:scrap-ref:import'].includes(p)))
const entry = ref({ materialCode: filters.materialCode, scrapCode: '' })
const saving = ref(false)
const importFeedback = ref('')
const importWarning = ref(false)
const currentRows = ref([])
const currentTotal = ref(0)
const currentPage = ref(1)
const pageSize = ref(20)
const loading = ref(false)
const importing = ref(false)
const uploadFile = ref(null)
const uploadFileName = ref('')

function commonParams() {
  return {
    materialCode: filters.materialCode.trim(),
    scrapCode: filters.scrapCode.trim(),
    keyword: filters.keyword.trim(),
    periodMonth: filters.periodMonth || undefined,
  }
}

function pagedParams(extra = {}) {
  return {
    ...commonParams(),
    ...extra,
    current: currentPage.value,
    size: pageSize.value,
  }
}

async function fetchRows() {
  loading.value = true
  try {
    const page = normalizeCmsMaterialScrapRefPage(await fetchCmsMaterialScrapRefsCurrent(pagedParams()))
    currentRows.value = page.list
    currentTotal.value = page.total
  } catch (error) {
    ElMessage.error(error.message || 'CMS 原材料对应回收废料查询失败')
  } finally {
    loading.value = false
  }
}

function applyFilters() {
  currentPage.value = 1
  fetchRows()
}

function resetFilters() {
  filters.periodMonth = ''
  filters.materialCode = ''
  filters.scrapCode = ''
  filters.keyword = ''
  applyFilters()
}

function handleUploadChange(file) {
  importFeedback.value = ''
  const raw = getCmsCostUploadFile(file)
  const validation = validateCmsCostFile(raw)
  if (!validation.valid) {
    ElMessage.warning(validation.message)
    uploadFile.value = null
    uploadFileName.value = ''
    return
  }
  uploadFile.value = raw
  uploadFileName.value = getCmsCostUploadFileName(raw)
}

async function saveMapping() {
  const { materialCode, scrapCode } = entry.value
  if (saving.value || !canMaintain.value || !materialCode || !scrapCode) return
  saving.value = true
  try {
    await addCmsMaterialScrapRef({ ...entry.value })
    Object.assign(filters, { materialCode, scrapCode, periodMonth: '', keyword: '' })
    entry.value = { materialCode: queryString('materialCode'), scrapCode: '' }
    currentPage.value = 1
    await fetchRows()
    ElMessage.success(`映射已保存：${materialCode} → ${scrapCode}`)
  } catch (error) {
    ElMessage.error(error.message || '映射保存失败')
  } finally {
    saving.value = false
  }
}

async function submitImport() {
  if (!uploadFile.value) {
    ElMessage.warning('请先选择原材料对应回收废料 Excel')
    return
  }
  importing.value = true
  try {
    const result = await importCmsMaterialScrapRefExcel({
      file: uploadFile.value,
    })
    const count = result.updatedMappingCount
    importWarning.value = !count || result.skippedRowCount > 0
    importFeedback.value = `读取 ${result.sourceRowCount} 行，生效 ${count} 条映射，跳过 ${result.skippedRowCount} 行。`
    if (result.skippedRowReasons?.length) importFeedback.value += result.skippedRowReasons.join('；')
    if (!count) return
    uploadFile.value = null
    uploadFileName.value = ''
    currentPage.value = 1
    fetchRows()
  } catch (error) {
    importWarning.value = true
    importFeedback.value = error.message || 'CMS 原材料对应回收废料导入失败'
  } finally {
    importing.value = false
  }
}

watch([currentPage, pageSize], fetchRows)
watch(
  () => route.query.materialCode,
  (value) => {
    const materialCode = Array.isArray(value) ? String(value[0] || '') : String(value || '')
    entry.value = { materialCode, scrapCode: '' }
    if (materialCode !== filters.materialCode || filters.scrapCode || filters.keyword) {
      filters.materialCode = materialCode
      filters.scrapCode = ''
      filters.keyword = ''
      currentPage.value = 1
      fetchRows()
    }
  }
)
onMounted(fetchRows)
</script>

<style scoped>
.material-scrap-ref-page :deep(.cms-cost-page__header) {
  align-items: center;
  gap: 24px;
  margin-bottom: 16px;
}

.material-scrap-ref-page :deep(.cms-cost-page__header > div:first-child) {
  min-width: 0;
}

.material-scrap-ref-page :deep(.cms-cost-page__header h1) {
  color: #1f2937;
  font-size: 24px;
  font-weight: 700;
  letter-spacing: 0;
}

.material-scrap-ref-page :deep(.cms-cost-page__header p) {
  max-width: 820px;
  color: #5f6b7a;
  font-size: 14px;
  line-height: 1.65;
}

.material-scrap-ref-page :deep(.cms-cost-page__actions) {
  flex: 0 0 auto;
}

.material-scrap-ref-page :deep(.cms-cost-page__body) {
  border-color: #e3e8f0;
  border-radius: 8px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
}

.mapping-entry { container-type: inline-size; margin-bottom: 20px; }
.mapping-entry .el-form { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 12px 16px; }
.entry-heading { grid-column: 1 / -1; display: flex; align-items: baseline; gap: 6px 16px; flex-wrap: wrap; }
.entry-heading h2 { margin: 0; font-size: 16px; color: #1f2937; }
.entry-heading span { color: #5f6b7a; font-size: 13px; line-height: 1.5; }
.entry-row {
  grid-column: 1;
  display: grid;
  grid-template-columns: 1.15fr 1.1fr 1.25fr 0.65fr;
  gap: 12px 16px;
}
.entry-row .el-form-item { min-width: 0; margin: 0; }
.entry-row :deep(.el-form-item__label) { width: 44px; color: #344256; }
.entry-row .el-form-item:first-child :deep(.el-form-item__label) { width: 96px; }
.entry-save { grid-column: 2; grid-row: 3; }

@container (max-width: 940px) {
  .mapping-entry .el-form { grid-template-columns: minmax(0, 1fr); }
  .entry-row { grid-template-columns: 1fr 1fr; }
  .entry-row :deep(.el-form-item__label) { width: 96px; }
  .entry-save { grid-column: 1; grid-row: auto; justify-self: end; }
}
@container (max-width: 560px) {
  .entry-row { grid-template-columns: 1fr; gap: 8px; }
  .entry-row + .entry-row { padding-top: 12px; border-top: 1px solid #e5eaf3; }
  .entry-save { justify-self: stretch; }
}

.mapping-upload-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 10px;
}

.upload-file-name {
  display: block;
  min-width: 0;
  max-width: 220px;
  overflow: hidden;
  padding: 0 10px;
  border: 1px solid #dbe3ef;
  border-radius: 6px;
  background: #f8fafc;
  color: #526173;
  font-size: 13px;
  line-height: 30px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cms-query-panel {
  margin: -2px 0 14px;
  padding: 14px 14px 4px;
  border-bottom: 1px solid #e5eaf3;
  border-radius: 6px 6px 0 0;
  background: #f8fafc;
}

.cms-query-form :deep(.el-form-item) {
  margin-right: 20px;
  margin-bottom: 12px;
}

.cms-query-form :deep(.el-form-item__label) {
  color: #344256;
  font-weight: 600;
}

.cms-query-form :deep(.el-input) {
  width: 210px;
}

.cms-query-form :deep(.el-select) {
  width: 150px;
}

.cms-query-actions {
  margin-left: 0;
}

.mapping-table-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 14px 0 10px;
}

.mapping-table-header h2 {
  margin: 0;
  color: #1f2937;
  font-size: 15px;
  font-weight: 700;
}

.cms-mapping-table {
  width: 100%;
  overflow: hidden;
  border-radius: 6px;
}

.cms-mapping-table :deep(.el-table__header th) {
  background: #f8fafc;
  color: #596474;
  font-weight: 600;
}

.cms-mapping-table :deep(.el-table__cell) {
  padding: 8px 0;
}

.cms-mapping-table :deep(.el-empty) {
  padding: 28px 0;
}

@media (max-width: 768px) {
  .material-scrap-ref-page :deep(.cms-cost-page__header) {
    align-items: stretch;
    gap: 14px;
  }

  .mapping-upload-actions {
    justify-content: flex-start;
  }

  .upload-file-name {
    max-width: 100%;
  }

  .cms-query-form :deep(.el-input),
  .cms-query-form :deep(.el-select) {
    width: 100%;
  }
}
</style>
