<template>
  <div class="fixed-page price-source-page">
    <el-card shadow="never" class="filter-card">
      <div class="filter-header">
        <div class="filter-title">固定采购价</div>
        <el-button v-if="returnToWorkbenchVisible" @click="returnToWorkbench">
          返回核算工作台
        </el-button>
      </div>
      <el-alert
        title="SRM 固定采购价由系统同步"
        type="success"
        :closable="false"
        show-icon
        style="margin-bottom: 16px"
      >
        本页仅供查询。已采用的月价继续按保存依据复用。
      </el-alert>
      <!-- 固定采购价页面只展示 PURCHASE_FIXED，结算固定价后续独立页面维护。 -->
      <el-form :inline="true" label-width="auto" class="price-search-form" @submit.prevent="applyFilters">
        <el-form-item label="物料代码">
          <el-input v-model="filters.materialCode" placeholder="1008000300944" />
        </el-form-item>
        <el-form-item label="型号"><el-input v-model="filters.model" placeholder="输入型号，支持部分匹配" clearable @keyup.enter="applyFilters" @clear="applyFilters" /></el-form-item>
        <el-form-item label="供应商代码">
          <el-input v-model="filters.supplierCode" placeholder="1004" />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" @click="applyFilters">查询</el-button>
          <el-button @click="resetFilters">重置</el-button>
        </el-form-item>
      </el-form>
    </el-card>

    <el-card shadow="never" class="fixed-results-card">
      <div class="fixed-table-toolbar">
        <el-button size="small" class="fixed-fields-toggle" :aria-expanded="showMoreFields"
          aria-controls="fixed-price-table" @click="toggleMoreFields">
          {{ showMoreFields ? '收起更多字段' : '更多字段' }}
        </el-button>
      </div>
      <TableTopScrollbar :table="priceTable" active label="固定采购价" />
      <el-table id="fixed-price-table" ref="priceTable" class="fixed-price-table" :data="tableRows" stripe v-loading="loading">
        <!-- FPT-04：固定采购价页面只查 PURCHASE_FIXED。 -->
        <el-table-column prop="materialCode" label="物料代码" width="128" fixed="left" show-overflow-tooltip />
        <el-table-column prop="materialName" label="物料名称" min-width="92" show-overflow-tooltip />
        <el-table-column prop="specModel" label="规格型号" min-width="103" show-overflow-tooltip />
        <el-table-column prop="supplierName" label="供应商名称" min-width="194" show-overflow-tooltip />
        <el-table-column prop="fixedPrice" label="现不含税价格" width="108" align="right" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="fixed-unit-price">{{ row.fixedPrice ?? '—' }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="unit" label="单位" width="56" show-overflow-tooltip />
        <el-table-column prop="executionPeriodText" label="执行日期 / 有效期" min-width="201" show-overflow-tooltip>
          <template #default="{ row }">{{ fixedExecutionPeriod(row) }}</template>
        </el-table-column>
        <template v-if="showMoreFields">
          <el-table-column prop="sourceSystem" label="来源系统" width="100" show-overflow-tooltip />
          <el-table-column prop="sourceBatchNo" label="同步批次" width="128" show-overflow-tooltip />
          <el-table-column prop="currentSupplierName" label="现供方名称" min-width="160" show-overflow-tooltip />
          <el-table-column label="是否含税" width="80">
            <template #default="{ row }">{{ row.taxIncluded ? '含税' : '未税' }}</template>
          </el-table-column>
          <el-table-column prop="currentTaxIncludedPrice" label="现含税价格" width="110" align="right" show-overflow-tooltip />
          <el-table-column prop="blankWeight" label="下料重" width="100" show-overflow-tooltip />
          <el-table-column prop="netWeight" label="净重" width="100" show-overflow-tooltip />
          <el-table-column prop="srmDocNo" label="SRM单据编号" width="160" show-overflow-tooltip />
          <el-table-column prop="processNo" label="流程编号" width="180" show-overflow-tooltip />
          <el-table-column prop="processStatus" label="流程状态" width="100" show-overflow-tooltip />
          <el-table-column prop="externalRowId" label="记录 ID" width="180" show-overflow-tooltip />
          <el-table-column prop="remark" label="备注" min-width="240" show-overflow-tooltip />
          <el-table-column prop="updatedAt" label="更新时间" width="168" show-overflow-tooltip />
        </template>
        <template #empty>
          <el-empty description="暂无数据" />
        </template>
      </el-table>
      <BasePagination
        v-model:current-page="currentPage"
        v-model:page-size="pageSize"
        :total="total"
      />
    </el-card>
  </div>
</template>

<script setup>
import '../styles/priceSources.css'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import BasePagination from '../components/BasePagination.vue'
import TableTopScrollbar from '../components/TableTopScrollbar.vue'
import { fetchFixedItems } from '../api/priceFixedItems'

const route = useRoute()
const router = useRouter()
const loading = ref(false)
const priceTable = ref()
const showMoreFields = ref(false)

function toggleMoreFields() {
  showMoreFields.value = !showMoreFields.value
  if (!showMoreFields.value) priceTable.value?.setScrollLeft(0)
}

function fixedExecutionPeriod({ executionPeriodText, effectiveFrom, effectiveTo }) {
  if (executionPeriodText?.trim()) return executionPeriodText
  if (effectiveFrom && effectiveTo) return `${effectiveFrom} 至 ${effectiveTo}`
  if (effectiveFrom) return `${effectiveFrom} 起`
  if (effectiveTo) return `截至 ${effectiveTo}`
  return '—'
}

const FIXED_PURCHASE_SOURCE_TYPE = 'PURCHASE_FIXED'

const filters = ref({
  model: String(route.query.model || ''),
  materialCode: '',
  supplierCode: '',
})
const returnToWorkbenchVisible = computed(() => Boolean(route.query.returnTo))

const returnToWorkbench = () => {
  const target = String(route.query.returnTo || '')
  if (!target) return
  router.push(target)
}

const applyRouteContext = () => {
  const materialCode = String(route.query.materialCode || '').trim()
  if (materialCode) filters.value.materialCode = materialCode
}

const tableRows = ref([])
const total = ref(0)
const currentPage = ref(1)
const pageSize = ref(20)

const buildParams = () => ({
  model: filters.value.model?.trim(),
  sourceType: FIXED_PURCHASE_SOURCE_TYPE,
  materialCode: filters.value.materialCode.trim(),
  supplierCode: filters.value.supplierCode.trim(),
  page: currentPage.value,
  pageSize: pageSize.value,
})

let listRequest = 0
const fetchList = async () => {
  const request = ++listRequest
  loading.value = true
  try {
    const data = await fetchFixedItems(buildParams())
    if (request !== listRequest) return
    tableRows.value = data?.list || []
    total.value = data?.total || 0
  } catch (error) {
    if (request !== listRequest) return
    tableRows.value = []
    total.value = 0
    ElMessage.error(error?.message || '查询失败')
  } finally {
    if (request === listRequest) loading.value = false
  }
}

watch(currentPage, () => {
  fetchList()
})

watch(pageSize, () => {
  if (currentPage.value === 1) {
    fetchList()
  } else {
    currentPage.value = 1
  }
})

const applyFilters = () => {
  router.replace({ path: route.path, query: { ...route.query, materialCode: filters.value.materialCode?.trim() || undefined, model: filters.value.model?.trim() || undefined } })
  if (currentPage.value === 1) {
    fetchList()
  } else {
    currentPage.value = 1
  }
}

const resetFilters = () => {
  filters.value = {
    model: '',
    materialCode: '',
    supplierCode: '',
  }
  applyFilters()
}

onMounted(() => {
  applyRouteContext()
  fetchList()
})
</script>

<style scoped>
.fixed-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.filter-card {
  padding-bottom: 6px;
}

.filter-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.filter-title {
  font-size: 14px;
  font-weight: 600;
  color: #1f2a37;
}

.fixed-page > .fixed-results-card :deep(.el-card__body) { padding-top: 12px; }
.fixed-table-toolbar { display: flex; justify-content: flex-end; margin-bottom: 8px; }
.fixed-results-card .fixed-table-toolbar .fixed-fields-toggle { min-height: 28px; padding-inline: 10px; }
.fixed-fields-toggle[aria-expanded="true"] {
  color: var(--el-color-primary);
  border-color: var(--el-color-primary-light-5);
  background: var(--el-color-primary-light-9);
}
.fixed-results-card .fixed-price-table :deep(td.el-table__cell) { padding-block: 8px; }
.fixed-results-card .fixed-price-table :deep(.cell) { padding-inline: 10px; }
.fixed-unit-price { font-weight: 600; }

</style>
