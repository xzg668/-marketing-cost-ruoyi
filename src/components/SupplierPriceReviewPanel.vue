<template>
  <section v-if="reviews.length || pendingReviews.length" class="supplier-review">
    <div class="supplier-review__heading">
      <h3>供货比率确认</h3>
      <span v-if="repricing" role="status">选择已保存，正在重新取价…</span>
      <span v-if="refreshing">导入已完成，正在自动取价…</span>
      <el-button v-if="showBatch"
        :disabled="checkedRows.length < 2 || saving || repricing" @click="openBatch">批量确认</el-button>
      <el-button v-hasPermi="['ingest:quote:list']" type="primary" plain
        :loading="exporting" :disabled="readonly" @click="exportRatios">导出供货比率补齐表</el-button>
    </div>
    <p class="supplier-review__help">补齐表包含全部供应商及已有比率，型号未维护时留空。导入时请保留同一物料的全部供应商。</p>
    <el-alert v-if="confirmationNotice" :title="confirmationNotice" type="warning" show-icon :closable="false" />
    <el-button v-if="pendingReviews.length && !repricing && !readonly && canConfirm"
      type="primary" link @click="retryReprice">重试取价</el-button>
    <el-table :data="tableRows" border @selection-change="checkedRows = $event">
      <el-table-column v-if="showBatch" type="selection" width="45" :selectable="canSelect" />
      <el-table-column label="物料代码" min-width="145">
        <template #default="{ row }">{{ row.scope.materialCode }}</template>
      </el-table-column>
      <el-table-column prop="materialName" label="名称" min-width="125" show-overflow-tooltip />
      <el-table-column prop="specification" label="规格" min-width="145" show-overflow-tooltip />
      <el-table-column prop="model" label="型号" min-width="145" show-overflow-tooltip />
      <el-table-column prop="material" label="材质" min-width="120" show-overflow-tooltip />
      <el-table-column label="说明" min-width="235">
        <template #default="{ row }">{{ props.drawing ? '缺供货比率。' : '' }}{{ canChoose(row) ? row.candidates.length + ' 家供应商报价不同，请选择主供或导入比率' : row.message }}</template>
      </el-table-column>
      <el-table-column label="操作" width="225" fixed="right">
        <template #default="{ row }">
          <el-tag v-if="row.status === 'FALLBACK_HIGH'" type="warning" effect="plain">已确认按最高价取价</el-tag>
          <el-tag v-else-if="row.status === 'QUOTE_SELECT'" type="success" effect="plain">已保存供货比率</el-tag>
          <template v-else-if="row.status === 'WAIT_IMPORT'">
            <el-button link type="primary" :disabled="readonly || saving || repricing || refreshing" @click="openReview(row)">
              {{ canChoose(row) ? '选择供应商' : '查看供应商' }}
            </el-button>
            <el-button v-hasPermi="['base:supplier-supply-ratio:import']"
              link type="primary" :disabled="readonly || saving || repricing || refreshing" @click="beginImport(row)">导入供货比率</el-button>
          </template>
          <el-button v-else v-hasPermi="['ingest:quote:cost-run:execute']" link type="primary"
            :disabled="readonly || repricing" @click="openReview(row)">供货比率新增审核</el-button>
        </template>
      </el-table-column>
    </el-table>
    <p v-if="tableRows.some(row => row.status === 'FALLBACK_HIGH')" class="supplier-review__note">已确认按最高价取价，请关注成本偏高风险。</p>

    <el-dialog v-model="confirmVisible" :title="dialogTitle"
      :width="selected.some(isPurchaseReview) ? 'min(1120px, 96vw)' : 'min(740px, 94vw)'"
      :close-on-click-modal="false" :close-on-press-escape="!saving" :show-close="!saving">
      <div v-for="review in selected" :key="review.scopeKey">
        <p class="supplier-review__material">物料 {{ review.scope.materialCode }} · {{ review.scope.pricingDate }}</p>
        <p class="supplier-review__material">{{ review.materialName || '名称未维护' }} · 规格：{{ review.specification || '未维护' }} · 型号：{{ review.model || '未维护' }}</p>
        <p v-if="quickReview" class="supplier-review__guide">选一家作为主供，按该供应商的有效价格核算。其他供应商均分剩余比率，保留供货资格。</p>
        <el-table :data="review.candidates" border max-height="380" :class="{ 'supplier-review__pick': quickReview }"
          :row-class-name="candidateClass" @row-click="chooseRow">
          <el-table-column v-if="quickReview" label="主供" width="66" align="center">
            <template #default="{ row }">
              <input v-model="supplierCode" type="radio" :name="review.scopeKey" :value="row.price.supplierCode"
                :aria-label="'选择' + row.price.supplierName + ' ' + row.price.supplierCode" :disabled="saving" @click.stop />
            </template>
          </el-table-column>
          <el-table-column label="供应商" min-width="210">
            <template #default="{ row }">
              {{ row.price.supplierName || row.price.supplierCode }}
              <span v-if="quickReview" class="supplier-review__code">{{ row.price.supplierCode }}</span>
            </template>
          </el-table-column>
          <el-table-column v-if="isPurchaseReview(review)" label="价格类型" width="110">
            <template #default="{ row }">{{ purchasePriceType(row.price.sourceType) }}</template>
          </el-table-column>
          <el-table-column v-if="isPurchaseReview(review)" label="来源单据（source）" min-width="286">
            <template #default="{ row }"><span class="supplier-review__source">{{ row.price.source || '—' }}</span></template>
          </el-table-column>
          <el-table-column v-if="isPurchaseReview(review)" label="审批日期" width="122">
            <template #default="{ row }">{{ row.price.approvalDate || '—' }}</template>
          </el-table-column>
          <el-table-column label="有效价格" :width="isPurchaseReview(review) ? 110 : 190" align="right">
            <template #default="{ row }">{{ row.price.unitPrice }}</template>
          </el-table-column>
          <el-table-column :label="quickReview || highestCode(review) ? '预计供货比率' : '供货比率'" width="150" align="right">
            <template #default="{ row }">
              <el-tag v-if="highestCode(review) && highestCode(review) === row.price.supplierCode" size="small" type="success">主供</el-tag>
              {{ previewRatio(row, review) }}
            </template>
          </el-table-column>
        </el-table>
      </div>
      <div v-if="quickReview" class="supplier-review__summary">
        <p role="status"><template v-if="chosenPrice">本次取价 <strong>{{ chosenPrice.unitPrice }}</strong> · {{ chosenPrice.supplierName }}</template>
          <template v-else>请选择主供供应商，查看分配比率和本次取价。</template></p>
        <div>确认后写入本事业部供货比率表，标注「业务自行选择」。后续报价沿用，可在供货比率表中调整。</div>
      </div>
      <template v-else-if="selected.length && !selected.some(isPurchaseReview)">
        <p>{{ selected.length > 1 ? '对所选物料应用同一选择。是否有新增审核？' : '现有供货比率无法确定取价，是否有新增审核？' }}</p>
        <el-radio-group v-model="choice" class="supplier-review__choices">
          <el-radio :value="true">有，导入供货比率后自动取价</el-radio>
          <el-radio :value="false">无，按以上供应商的最高价取价</el-radio>
        </el-radio-group>
        <p v-if="selected.some(highestCode)" class="supplier-review__help">
          将本次最高价供应商设为主供，按表中预计比率写入本事业部的供货比率表。调整比率前，后续报价沿用该主供。
        </p>
        <p v-if="choice === false && selected.some(row => !highestCode(row))" class="supplier-review__help">
          未显示预计比率的物料仅确认本次最高价，保留原供货关系。
        </p>
      </template>
      <template #footer>
        <el-button :disabled="saving" @click="confirmVisible = false">取消</el-button>
        <el-button v-if="quickReview" type="primary" :disabled="!chosenPrice || repricing"
          :loading="saving" @click="confirm">确认并取价</el-button>
        <el-button v-else-if="!selected.some(isPurchaseReview)" type="primary"
          :disabled="choice === null || !canConfirm" :loading="saving" @click="confirm">确认</el-button>
      </template>
    </el-dialog>
    <SupplierSupplyRatioImportDialog :key="currentScope()" v-model="importVisible" close-on-success @imported="onImported" />
  </section>
</template>

<script setup>
import { computed, onUnmounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { generateQuotePricePrepare, selectQuoteSupplier, saveSupplierPriceReviews, repriceSavedSupplierReviews, fetchPendingSupplierReprice, exportQuoteSupplierRatios, fetchQuotePricePrepare } from '../api/quoteRequests'
import { formatPercent, supplierRatioPercentInput } from '../utils/supplierSupplyRatio'
import SupplierSupplyRatioImportDialog from './SupplierSupplyRatioImportDialog.vue'

const props = defineProps({
  oaNo: { type: String, required: true },
  itemId: { type: [String, Number], required: true },
  periodMonth: { type: String, required: true },
  reviews: { type: Array, default: () => [] },
  gapMaterials: { type: Array, default: () => [] },
  materials: { type: Array, default: () => [] },
  readonly: Boolean,
  canConfirm: Boolean,
  prepareNo: { type: String, default: '' },
  drawing: Object,
})
const emit = defineEmits(['updated', 'refresh-gaps'])
const selected = ref([])
const checkedRows = ref([])
const choice = ref(null)
const supplierCode = ref(null)
const confirmVisible = ref(false)
const importVisible = ref(false)
const saving = ref(false)
const repricing = ref(false)
const pendingReviews = ref([])
const refreshing = ref(false)
const exporting = ref(false)
const confirmedReviews = ref([])
const confirmationNotice = ref('')
const tableRows = computed(() => {
  const materials = new Map(props.materials.map(material => [material.scopeKey, material]))
  const attributes = new Map((props.gapMaterials || []).filter(row => row.financeMaterial).map(row =>
    [JSON.stringify([row.gapMaterialCode || row.materialCode, row.financeMaterial.organization]), row.financeMaterial.material]))
  return props.reviews.map(review => {
    const confirmed = confirmedReviews.value.find(saved => saved.scopeKey === review.scopeKey
      && saved.fingerprint === review.fingerprint && saved.decision !== review.status)
    const org = { '210': 'COMMERCIAL', '220': 'PLATE' }[review.scope?.orgCode]
    return { ...review, material: attributes.get(JSON.stringify([review.scope?.materialCode, org])), ...materials.get(review.scopeKey), ...(confirmed ? {
      status: confirmed.decision,
      message: confirmed.decision === 'QUOTE_SELECT' ? '供货比率已保存（业务自行选择）'
        : confirmed.decision === 'FALLBACK_HIGH' ? '已确认按最高价取价' : '已确认新增审核，等待导入供货比率',
    } : {}) }
  })
})
const showBatch = computed(() => props.canConfirm && !props.readonly &&
  tableRows.value.filter(row => !isPurchaseReview(row) && row.status !== 'FALLBACK_HIGH').length > 1)
const quickReview = computed(() => selected.value.length === 1 && canChoose(selected.value[0]) ? selected.value[0] : null)
const chosenPrice = computed(() => quickReview.value?.candidates.find(row => row.price.supplierCode === supplierCode.value)?.price)
const dialogTitle = computed(() => quickReview.value ? '选择主供供应商'
  : selected.value.some(isPurchaseReview) ? '查看供应商' : '供货比率新增审核')
let exportController
let timer
let disposed = false
let importStartedAt = 0
let importContext
let confirmationGeneration = 0
let priceRevision = 0
const currentScope = () => JSON.stringify([props.oaNo, String(props.itemId), props.periodMonth])

async function exportRatios() {
  const scope = JSON.stringify([props.oaNo, String(props.itemId), props.periodMonth])
  exportController?.abort()
  const controller = new AbortController()
  exportController = controller
  exporting.value = true
  const isCurrent = () => !disposed && !props.readonly
    && scope === JSON.stringify([props.oaNo, String(props.itemId), props.periodMonth])
  try {
    await exportQuoteSupplierRatios(props.oaNo, props.itemId, props.periodMonth, {
      signal: controller.signal, isCurrent, drawing: props.drawing,
    })
  } catch (error) {
    if (!controller.signal.aborted && isCurrent()) ElMessage.error(error.message || '导出失败，请重试')
  } finally {
    if (exportController === controller) exporting.value = false
  }
}

function isPurchaseReview(row) {
  return row.scope?.priceType === 'SRM_PURCHASE'
}

function purchasePriceType(type) {
  return ({ FIXED: '固定采购价', TIER: '阶梯价', ORDER: '订单价' })[type] || '—'
}

function canChoose(row) {
  return props.canConfirm && !props.readonly && isPurchaseReview(row)
    && row.status === 'WAIT_IMPORT' && !!row.quickRatios
}

function chooseRow(row) {
  if (quickReview.value && !saving.value) supplierCode.value = row.price.supplierCode
}

function candidateClass({ row }) {
  return quickReview.value && row.price.supplierCode === supplierCode.value ? 'is-primary-supplier' : ''
}

function highestCode(review) {
  return choice.value === false && review?.quickRatios?.highestSupplierCode
}

function previewRatio(row, review) {
  const primary = chosenPrice.value ? supplierCode.value : highestCode(review)
  if (!primary) return formatPercent(row.supplyRatio)
  const shares = (quickReview.value || review).quickRatios
  return supplierRatioPercentInput(row.price.supplierCode === primary ? shares.selected : shares.other) + '%'
}

function canSelect(row) {
  return !isPurchaseReview(row) && row.status !== 'FALLBACK_HIGH' && !saving.value && !repricing.value
}

function openReview(row) {
  if (props.readonly || saving.value || repricing.value) return
  selected.value = [row]
  supplierCode.value = null
  choice.value = null
  confirmVisible.value = true
}

function openBatch() {
  const rows = checkedRows.value.filter(canSelect)
  if (props.readonly || !props.canConfirm || rows.length < 2) return
  if (new Set(rows.map(row => row.scope.pricingDate)).size !== 1) {
    ElMessage.warning('请选择同一取价日期的物料')
    return
  }
  selected.value = rows
  supplierCode.value = null
  choice.value = null
  confirmVisible.value = true
}

function confirmationContext() {
  const scope = currentScope()
  const generation = confirmationGeneration
  return {
    oaNo: props.oaNo,
    itemId: props.itemId,
    periodMonth: props.periodMonth,
    isCurrent: () => !disposed && generation === confirmationGeneration && scope === currentScope(),
  }
}

function showSaved(saved) {
  const keys = new Set(saved.map(row => row.scopeKey))
  confirmedReviews.value = [...confirmedReviews.value.filter(row => !keys.has(row.scopeKey)), ...saved]
}

async function confirm() {
  if (props.readonly || !props.canConfirm || saving.value || repricing.value
    || !selected.value.length) return
  const quick = quickReview.value
  if (quick ? !chosenPrice.value : selected.value.some(isPurchaseReview) || choice.value === null) return
  if (quick && !tableRows.value.some(row => row.scopeKey === quick.scopeKey
    && row.fingerprint === quick.fingerprint && canChoose(row))) {
    ElMessage.warning('供货候选已变化，请重新打开选择供应商')
    confirmVisible.value = false
    return
  }
  const context = confirmationContext()
  const hasNewApproval = !quick && choice.value
  priceRevision++
  saving.value = true
  let saved
  try {
    const reference = review => ({
      periodMonth: context.periodMonth,
      scopeKey: review.scopeKey,
      fingerprint: review.fingerprint,
      pricingDate: review.scope.pricingDate,
      ...(props.drawing ? { drawing: props.drawing } : {}),
    })
    saved = quick
      ? [await selectQuoteSupplier(context.oaNo, context.itemId, { ...reference(quick), supplierCode: supplierCode.value })]
      : await saveSupplierPriceReviews(context.oaNo, context.itemId, selected.value.map(review => ({
        ...reference(review), hasNewApproval,
      })))
    if (!Array.isArray(saved) || !saved.length || saved.some(row => !row?.decisionId)) {
      throw new Error('确认结果暂未取得，请刷新后核对已保存的选择')
    }
  } catch (error) {
    if (context.isCurrent()) ElMessage.error(error.message || '确认失败，请重试')
    return
  } finally {
    if (context.isCurrent()) saving.value = false
  }
  if (context.isCurrent()) {
    showSaved(saved)
    checkedRows.value = []
    confirmVisible.value = false
  }
  if (props.drawing) {
    // 预览阶段只重查已确定用料，正式生成物料后仍走原来的取价流程。
    if (context.isCurrent()) {
      if (hasNewApproval) beginImport()
      else emit('refresh-gaps')
    }
    return
  }
  await reprice(saved, context, hasNewApproval, selected.value.some(highestCode))
}

async function reprice(saved, context, openImport = false, assignedHighest = false) {
  if (context.isCurrent() && (props.readonly || !props.canConfirm)) return
  if (context.isCurrent()) {
    priceRevision++
    pendingReviews.value = saved
    repricing.value = true
    confirmationNotice.value = ''
  }
  try {
    const result = await repriceSavedSupplierReviews(context.oaNo, context.itemId, saved.map(row => row.decisionId))
    if (!context.isCurrent()) return
    pendingReviews.value = []
    if (result?.workbench) {
      if (result.repriceStatus === 'COMPLETED') emit('updated', result.workbench)
      else emit('updated', result.workbench, false)
    }
    if (openImport && !props.readonly) beginImport()
  } catch (error) {
    if (context.isCurrent()) {
      const highest = saved.some(row => row.decision === 'FALLBACK_HIGH')
      const notice = assignedHighest ? '最高价选择已保存，主供已写入供货比率表，重新取价未完成。' : '选择已保存，重新取价未完成。'
      confirmationNotice.value = notice + (error.message || '')
      if (highest && !props.readonly && props.canConfirm) emit('refresh-gaps')
      if (openImport && !props.readonly) beginImport()
    }
  } finally {
    if (context.isCurrent()) repricing.value = false
  }
}

function retryReprice() {
  if (props.readonly || !props.canConfirm || repricing.value || !pendingReviews.value.length) return
  return reprice(pendingReviews.value, confirmationContext())
}

async function restorePendingReprice() {
  if (props.drawing) return
  const context = confirmationContext()
  if (props.readonly || !props.canConfirm || saving.value || repricing.value || pendingReviews.value.length
    || !context.oaNo || !context.itemId || !context.periodMonth) return
  let saved
  try {
    saved = await fetchPendingSupplierReprice(context.oaNo, context.itemId, context.periodMonth)
  } catch {
    return
  }
  if (!context.isCurrent() || props.readonly || !props.canConfirm || saving.value || repricing.value || pendingReviews.value.length
    || !saved?.length) return
  showSaved(saved)
  await reprice(saved, context)
}

function beginImport(row) {
  importContext = { ...confirmationContext(), purchase: !!row && isPurchaseReview(row) }
  importVisible.value = true
}

async function onImported() {
  const context = importContext
  if (!context?.isCurrent() || props.readonly) return
  if (props.drawing) {
    emit('refresh-gaps')
    return
  }
  if (!context.purchase) {
    // 原新增审核已登记等待记录，由导入完成事件重新取价。
    refreshing.value = true
    importStartedAt = Date.now()
    schedulePoll(500)
    return
  }
  if (!props.canConfirm) {
    ElMessage.success('供货比率已导入，请由报价员重新核算')
    return
  }
  // 采购缺口可直接导入，未必有等待记录或已保存的取价批次。
  priceRevision++
  refreshing.value = true
  confirmationNotice.value = ''
  try {
    const result = await generateQuotePricePrepare(context.oaNo, context.itemId, { periodMonth: context.periodMonth })
    if (context.isCurrent() && !props.readonly && props.canConfirm) emit('updated', result)
  } catch (error) {
    if (context.isCurrent()) {
      confirmationNotice.value = '供货比率已导入，取价未完成。' + (error.message || '请点击「核算本产品」重试')
    }
  } finally {
    if (context.isCurrent()) refreshing.value = false
  }
}

function schedulePoll(delay = 3000) {
  clearTimeout(timer)
  if (!props.drawing && !disposed && !props.readonly && tableRows.value.some(row => row.status === 'WAIT_IMPORT')) {
    timer = setTimeout(poll, delay)
  }
}

async function poll() {
  const context = confirmationContext()
  const revision = priceRevision
  try {
    if (saving.value || repricing.value || confirmVisible.value || importVisible.value
      || (refreshing.value && importContext?.purchase)) return
    const result = await fetchQuotePricePrepare(context.oaNo, context.itemId, { periodMonth: context.periodMonth })
    if (!context.isCurrent() || props.readonly || revision !== priceRevision
      || confirmVisible.value || importVisible.value) return
    const scenarioPrepareNo = result.oaScenario?.batch?.prepareNo || ''
    // 无保存批次时，轮询只读到了工作台摘要，不能替换本次实时查价明细。
    if (!scenarioPrepareNo && !result.readiness?.prepareNo) return
    const changed = scenarioPrepareNo !== props.prepareNo
      || JSON.stringify(result.supplierPriceReviews || []) !== JSON.stringify(props.reviews)
    if (changed) {
      emit('updated', result)
      if (refreshing.value) {
        refreshing.value = false
        const waiting = result.supplierPriceReviews?.some(row => row.status === 'WAIT_IMPORT')
        if (waiting) ElMessage.warning('供货比率仍不足，请补充未填写的供应商比率')
        else ElMessage.success('已自动取价，工作台已更新')
      }
    }
  } catch (error) {
    if (context.isCurrent() && refreshing.value) {
      refreshing.value = false
      ElMessage.error(error.message || '自动取价结果暂未获取，请稍后查看')
    }
  } finally {
    if (context.isCurrent()) {
      if (refreshing.value && !importContext?.purchase && Date.now() - importStartedAt > 60000) {
        refreshing.value = false
        ElMessage.warning('导入已成功，自动取价尚未完成，请稍后查看工作台')
      }
      schedulePoll()
    }
  }
}

watch(currentScope, () => {
  confirmationGeneration++
  confirmedReviews.value = []
  confirmationNotice.value = ''
  selected.value = []
  supplierCode.value = null
  refreshing.value = false
  checkedRows.value = []
  pendingReviews.value = []
  repricing.value = false
  confirmVisible.value = false
  importVisible.value = false
  importContext = null
  saving.value = false
})
watch(() => [currentScope(), props.readonly, props.canConfirm], restorePendingReprice, { immediate: true })
watch(() => props.reviews, () => schedulePoll(), { immediate: true })
onUnmounted(() => { disposed = true; clearTimeout(timer); exportController?.abort() })
</script>

<style scoped>
.supplier-review { margin: 16px 0; }
.supplier-review__heading { display: flex; align-items: center; gap: 20px; margin-bottom: 10px; }
.supplier-review__heading h3 { margin: 0; font-size: 15px; font-weight: 600; }
.supplier-review__heading span, .supplier-review__material { color: #606266; font-size: 13px; }
.supplier-review__guide { margin: 14px 0 10px; line-height: 1.6; }
.supplier-review__pick :deep(.el-table__row) { cursor: pointer; }
.supplier-review__pick :deep(.is-primary-supplier) { --el-table-tr-bg-color: var(--el-color-primary-light-9); color: var(--el-color-primary-dark-2); }
.supplier-review__pick input { width: 17px; height: 17px; margin: 0; vertical-align: middle; accent-color: var(--el-color-primary); cursor: pointer; }
.supplier-review__source { word-break: normal; overflow-wrap: anywhere; user-select: text; font-variant-numeric: tabular-nums; }
.supplier-review__code { display: block; color: #606266; font-size: 12px; line-height: 18px; }
.supplier-review__summary { margin-top: 14px; font-size: 13px; line-height: 1.6; }
.supplier-review__summary p { margin: 0 0 4px; font-size: 14px; color: #303133; }
.supplier-review__summary strong { font-size: 16px; color: var(--el-color-primary-dark-2); }
.supplier-review__choices { display: flex; flex-direction: column; align-items: flex-start; }
.supplier-review__note { color: #a66a14; font-size: 13px; margin: 10px 0 0; }
.supplier-review__help { color: #606266; font-size: 13px; line-height: 1.6; }
</style>
