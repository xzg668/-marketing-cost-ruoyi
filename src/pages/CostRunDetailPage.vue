<template>
  <div class="cost-run-detail">
    <div class="tool-row">
      <el-button @click="goBack">返回</el-button>
      <el-button v-if="!trialMode" :disabled="!effectiveCostRunNo" @click="openTraceDrawer()">核算底稿</el-button>
      <el-button v-if="!trialMode" type="primary" :disabled="!sheet" :loading="exporting" @click="exportSheet">导出</el-button>
    </div>

    <el-alert v-if="loadError" :title="loadError" type="error" :closable="false" />
    <div v-loading="loading">
      <JjbSheet v-if="sheet" :sheet="sheet" :can-supplement-fees="sheet.identity.oaNo === route.params.oaNo && String(sheet.identity.oaFormItemId) === String(route.params.itemId)" @trace="openSheetTrace" @trial-mode="trialMode = $event" />
    </div>

    <CostRunTraceDrawer
      v-model="traceDrawerVisible"
      :cost-run-no="effectiveCostRunNo"
      :version-no="displayCostRunNo"
      :initial-trace="selectedTrace"
      :saved-sheet="sheet"
      @cost-saved="showSavedCost"
    />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { fetchCostRunDetail } from '../api/costRunDetail'
import { exportQuoteCostRunVersion } from '../api/quoteRequests'
import JjbSheet from '../components/JjbSheet.vue'
import CostRunTraceDrawer from '../components/CostRunTraceDrawer.vue'

const route = useRoute()
const router = useRouter()
const sheet = ref(null)
const loadError = ref('')
const loading = ref(false)
const exporting = ref(false)
const trialMode = ref(false)
const traceDrawerVisible = ref(false)
const selectedTrace = ref(null)
const effectiveCostRunNo = computed(() => sheet.value?.identity.costRunNo || '')
const displayCostRunNo = computed(() => sheet.value?.identity.versionNo || effectiveCostRunNo.value)
let detailRequest = 0
let pendingSavedSheet = null

async function loadDetail() {
  const request = ++detailRequest
  const saved = pendingSavedSheet
  pendingSavedSheet = null
  if (saved?.identity?.oaNo === route.params.oaNo && String(saved.identity.oaFormItemId) === String(route.params.itemId)
      && String(saved.identity.versionId) === String(route.query.versionId)) {
    sheet.value = saved
    traceDrawerVisible.value = false
    loadError.value = ''
    loading.value = false
    return
  }
  sheet.value = null
  traceDrawerVisible.value = false
  loading.value = true
  loadError.value = ''
  try {
    const oaNo = String(route.params.oaNo || '')
    const productCode = String(route.query.productCode || route.query.materialCode || '')
    if (!oaNo || !productCode) throw new Error('缺少 OA 单号或物料编码')
    const data = await fetchCostRunDetail(oaNo, productCode, {
      costRunNo: route.query.costRunNo || undefined,
      versionId: route.query.versionId || undefined,
      oaFormItemId: route.params.itemId || route.query.oaFormItemId || undefined,
    })
    if (request !== detailRequest) return
    if (!data?.sheet) throw new Error('成本版本读取模型缺失')
    sheet.value = data.sheet
  } catch (error) {
    if (request !== detailRequest) return
    loadError.value = error?.message || '成本版本加载失败'
    ElMessage.error(loadError.value)
  } finally {
    if (request === detailRequest) loading.value = false
  }
}

function openSheetTrace(row) {
  openTraceDrawer({ rowKey: row.key, partItemId: row.partItemIds?.[0], costItemId: row.costItemIds?.[0], costCode: row.code })
}
function openTraceDrawer(trace = null) {
  if (!effectiveCostRunNo.value) return
  selectedTrace.value = trace
  traceDrawerVisible.value = true
}
function showSavedCost(costing) {
  if (costing.oaNo !== route.params.oaNo || String(costing.oaFormItemId) !== String(route.params.itemId)) return
  pendingSavedSheet = costing.savedCostRun?.sheet || null
  router.replace({ query: { ...route.query, productCode: costing.productCode,
    versionId: costing.costVersionId, costRunNo: costing.costRunNo, versionNo: costing.versionNo } })
}
function goBack() { router.back() }
async function exportSheet() {
  const identity = sheet.value?.identity
  if (!identity || exporting.value) return
  exporting.value = true
  try {
    await exportQuoteCostRunVersion(identity.oaNo, identity.oaFormItemId, identity.versionId, { isCurrent: () => !trialMode.value && sheet.value?.identity === identity })
  } catch (error) {
    ElMessage.error(error?.message || '导出成本版本失败')
  } finally { exporting.value = false }
}
onBeforeUnmount(() => { detailRequest++; sheet.value = null })
watch(() => route.fullPath, loadDetail, { immediate: true })
</script>

<style scoped>
.cost-run-detail {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.tool-row {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-bottom: 8px;
}

</style>
