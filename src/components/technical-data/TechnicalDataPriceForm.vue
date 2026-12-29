<template>
  <section v-loading="loading && !!workspace" class="price-form" :aria-busy="loading">
    <el-skeleton v-if="loading && !workspace" :rows="4" animated aria-label="正在读取价格资料" />
    <template v-if="workspace">
      <div v-if="missingRows.length" class="missing-prices">
        <b>待补价格（{{ missingRows.length }} 项）</b>
        <ul aria-label="未填完整的价格资料">
          <li v-for="{ row, problems } in missingRows" :key="row.itemKey">
            <button type="button" @click="openMissingRow(row)">{{ titleForPrice(row) }}</button>
            <span>{{ problems.join('，') }}</span>
          </li>
        </ul>
      </div>
      <details class="price-rule">
        <summary>取价规则</summary>
        优先使用公共价。没有可用公共价时，使用已确认的补录价。其他报价还在填写或送审时，本单可独立补价。提交前会重新检查已生效的适用价格。
      </details>
      <el-alert v-if="workspace.requirements?.issues.length" type="warning" :closable="false" :title="workspace.requirements.issues.join('；')" />
      <p v-for="row in recovered" :key="row.itemKey" class="recovery-price">
        <b>{{ row.label }}</b>
        <span>已有回收价{{ row.unitPrice != null ? ' ' + row.unitPrice + ' 元/' + (row.unit === 'KG' ? '千克' : row.unit) : '' }}，无需补填</span>
      </p>
      <p v-for="row in resolvedDrafts" :key="row.itemKey" class="hint">
        {{ drawingPriceLabel(row.materialNo, row.specification, row.model) }} · 已有适用价格 {{ row.unitPrice }} 元/{{ row.unit }}，本次提交免填
      </p>
      <div class="price-layout">
      <aside class="price-materials" aria-label="本次取价物料">
        <b>{{ gapsOnly ? '本次补价明细' : '本次取价物料' }} · {{ visibleRows.length }} 项</b>
        <el-input v-if="visibleRows.length" v-model="materialKeyword" clearable placeholder="查找料号 / 名称" size="small" />
        <div ref="priceList" class="price-material-list">
        <button v-for="row in filteredRows" :key="row.itemKey" type="button" :class="{ active: selectedKey === row.itemKey }" @click="select(row)">
          <b>{{ labelForPrice(row) }}</b>
          <span v-if="row.name !== row.materialNo">{{ row.name || '未提供名称' }}</span>
          <small>{{ row.status === 'AVAILABLE' ? `已有价格 ${row.unitPrice}` : row.status === 'ERROR' ? row.message : ownerLabel(row) }}</small>
          <em v-if="drafts[row.itemKey] && ['MISSING', 'REVISION'].includes(row.status)">{{ PRICE_MODES[drafts[row.itemKey].entryMode] }}</em>
        </button>
        <el-empty v-if="!filteredRows.length" :description="visibleRows.length ? '没有匹配的料件' : gapsOnly ? '当前没有待补价格' : '本次没有价格记录'" :image-size="50" />
        </div>
      </aside>
      <div v-if="selected && draft" class="price-editor">
        <h3 ref="editorHeading" tabindex="-1">{{ titleForPrice(selected) }}</h3>
        <el-alert v-if="publication && selected.status !== 'AVAILABLE' && !(selected.status === 'REVISION' && publication.status === 'DRAFT')" :type="publication.status === 'AVAILABLE' ? 'success' : publication.status === 'DRAFT' ? 'info' : 'warning'" :closable="false" :title="publication.message" />
        <el-button v-if="canEdit && !trial && publication && ['FAILED','UNPUBLISHED'].includes(publication.status)" :disabled="busy" @click="recheck">重新检查补录价格</el-button>
        <p class="price-basis">不含税价格 · 每{{ selected.unit === 'KG' ? '千克' : selected.unit }}<span v-if="selected.organizationCode"> · 取价组织 {{ selected.organizationCode }}</span></p>
        <p v-if="selectedQuantities.length">每件成品{{ selectedQuantities.length > 1 ? '各处' : '' }}用量
          {{ selectedQuantities.map(qty => qty + ' ' + selected.unit).join('、') }}</p>
        <template v-if="selected.status === 'AVAILABLE'">
          <h3>已有不含税单价：{{ selected.unitPrice }} 元/{{ selected.unit }}</h3>
          <el-alert type="success" :closable="false" title="已有可用价格，本项无需补录" />
          <p class="hint">{{ selected.message }}</p>
        </template>
        <template v-else-if="['WAIT_FINANCE_RATIO','WAIT_FINANCE_SOURCE'].includes(selected.status)">
          <el-alert type="warning" :closable="false" :title="selected.status === 'WAIT_FINANCE_SOURCE' ? '待财务在取价来源确认加工费' : '已有价格资料，待财务补齐供货比率'" />
          <p class="hint">{{ selected.message }}</p>
        </template>
        <el-alert v-else-if="selected.status === 'ERROR'" type="error" :closable="false" :title="selected.message || '取价失败，请重新检查价格来源'" />
        <template v-else-if="['SHARED', 'ASSIGNED'].includes(selected.status)">
          <el-alert :type="selected.status === 'SHARED' ? 'success' : 'info'" :closable="false" :title="selected.status === 'SHARED' ? '已有资料，本项无需重复补录' : '原任务办理中，本项无需重复补录'" />
          <p>{{ selected.message }}</p>
          <p v-if="owner(selected)?.productMaterialNo">价格来源产品：{{ owner(selected).productMaterialNo }}</p>
          <el-button v-if="owner(selected)" link type="primary" @click="viewOriginal">查看原资料</el-button>
        </template>
        <template v-else>
        <el-alert v-if="selected.status === 'REVISION'" type="info" :closable="false" :title="selected.message" />
        <el-radio-group v-if="!fixedPriceOnly(selected)" :model-value="draft.entryMode" :disabled="(!itemEditable && !previewData) || busy" @change="changeMode">
          <el-radio-button v-for="(label, mode) in PRICE_MODES" :key="mode" :value="mode">{{ label }}</el-radio-button>
        </el-radio-group>
        <template v-if="draft.entryMode === 'FIXED'">
          <label>{{ selected.roles?.includes('SCRAP') ? '废料回收不含税单价' : '不含税单价' }}（元/{{ selected.unit }}）</label>
          <el-input v-model="draft.unitPrice" class="fixed-price" aria-label="固定不含税单价" :disabled="!itemEditable || busy" placeholder="大于 0" />
        </template>
        <template v-else>
          <div v-if="draft.entryMode === 'REFERENCE'" class="reference-selection">
            <el-button v-if="itemEditable" :disabled="busy" @click="referenceOpen = true">选择参考公式</el-button>
            <p v-if="draft.reference">参考：{{ draft.reference.materialNo }} {{ draft.reference.name }} · {{ draft.reference.month }} · {{ draft.reference.unit }}<br>原供应商：{{ draft.reference.supplierName || '未提供' }}（仅供核对）</p>
            <p v-else class="hint">请选择参考公式，本次参数可以修改。</p>
          </div>
          <label>联动公式</label>
          <el-input v-model="draft.formula" type="textarea" :rows="3" aria-label="联动公式" :disabled="!itemEditable || busy || draft.entryMode === 'REFERENCE'" />
          <p v-if="['MANUAL', 'REFERENCE'].includes(draft.entryMode)" class="hint">联动公式通过技术审批后，由报价员整理并导入联动表，再进行核算。</p>
          <div class="parameters">
            <div v-for="(label, key) in parameterLabels" :key="key"><label>{{ label }}</label><el-input v-model="draft.parameters[key]" :aria-label="label" :disabled="!itemEditable || busy" /></div>
            <div><label>重量单位</label><el-select v-model="draft.parameters.weightUnit" aria-label="重量单位" :disabled="!itemEditable || busy"><el-option v-for="unit in ['克','千克']" :key="unit" :value="unit" :label="unit" /></el-select></div>
            <div><label>费用单位</label><el-select v-model="draft.parameters.feeUnit" aria-label="费用单位" :disabled="!itemEditable || busy"><el-option v-for="unit in ['元/只','元/件','元/千克']" :key="unit" :value="unit" :label="unit" /></el-select></div>
          </div>
        </template>
        <label>取价说明</label><el-input v-model="draft.notes" aria-label="取价说明" type="textarea" :disabled="!itemEditable || busy" />
        </template>
      </div>
      </div>
      <el-alert v-if="otherIssues.length" type="warning" :closable="false" :title="otherIssues.join('；')" />
      <el-dialog v-model="referenceOpen" title="参考联动公式" width="1000px" append-to-body>
        <div class="search-bar"><el-select v-model="searchBy" aria-label="查询方式"><el-option value="CODE" label="料号" /><el-option value="MODEL" label="型号" /></el-select><el-input v-model="keyword" aria-label="参考查询条件" placeholder="输入料号或型号" @keyup.enter="search" /><el-button :loading="searching" @click="search">查询</el-button></div>
        <p v-if="isDrawingPurchase" class="hint">当前按{{ selected.unit }}计价。请选用相同单位的公式，需调整单位时请回到 BOM 补录核对用量。</p>
        <el-table :data="references" border><el-table-column prop="materialNo" label="料号" min-width="130" /><el-table-column prop="model" label="型号" min-width="130" /><el-table-column prop="supplierName" label="原供应商" min-width="140" /><el-table-column prop="month" label="月份" width="100" /><el-table-column prop="unit" label="计价单位" width="105" /><el-table-column label="公式" min-width="200"><template #default="{ row }">{{ row.formulaText || row.formula }}</template></el-table-column><el-table-column label="操作" width="75"><template #default="{ row }"><span v-if="isDrawingPurchase && !compatiblePurchaseUnit(selected.unit, row.unit)" class="hint">单位不符</span><el-button v-else link type="primary" @click="choose(row)">选择</el-button></template></el-table-column></el-table>
      </el-dialog>
    </template>
  </section>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { fetchTechnicalDataPrice, fetchTechnicalDataPriceReferences, saveTechnicalDataPrice, recheckTechnicalDataPrice } from '../../api/technicalDataTasks'
import { fixedPriceOnly, drawingPriceLabel, incompletePriceRows, otherPriceIssues, pricedRecoveries, PRICE_MODES, priceDraft, pricePayload, switchPriceDraft } from '../../utils/technicalDataPrice'
import { compatiblePurchaseUnit } from '../../utils/drawingPurchaseQuantity'
import { showErrorOnce } from '../../utils/errorHandler'

const props = defineProps({ productId: Number, editable: Boolean, trial: Boolean, versionId: Number, previewData: Object, priceInspection: Object })
const router = useRouter(), route = useRoute()
const emit = defineEmits(['dirty', 'busy', 'saved'])
const workspace = ref(null), drafts = ref({}), selectedKey = ref(''), original = ref('')
const modeDrafts = ref({})
const loading = ref(false), saving = ref(false), searching = ref(false), referenceOpen = ref(false)
const materialKeyword = ref('')
const priceList = ref(null), editorHeading = ref(null)
const gapsOnly = computed(() => !workspace.value?.historical)
const visibleRows = computed(() => gapsOnly.value ? rows.value.filter(row => ['MISSING', 'REVISION'].includes(row.status) && (!owner(row) || owner(row).productId === props.productId)) : rows.value)
const filteredRows = computed(() => visibleRows.value.filter(row => `${row.materialNo || ''} ${row.name || ''} ${row.model || ''} ${row.specification || ''}`.toLowerCase().includes(materialKeyword.value.trim().toLowerCase())))
const searchBy = ref('CODE'), keyword = ref(''), references = ref([])
const parameterLabels = { blankWeight: '下料重', netWeight: '净重', processFee: '加工费', agentFee: '代理费' }
const canEdit = computed(() => !props.previewData && (props.trial && workspace.value && !workspace.value.historical || props.editable && workspace.value?.editable))
const busy = computed(() => loading.value || saving.value || searching.value)
const rows = computed(() => workspace.value?.historical
  ? [...(workspace.value.content?.items || []).map(row => ({ ...row, status: 'RECORDED' })), ...(workspace.value.requirements?.items || [])]
  : workspace.value?.requirements?.items || [])
const resolvedDrafts = computed(() => gapsOnly.value ? rows.value.filter(row => row.status === 'AVAILABLE'
  && workspace.value?.content?.items?.some(saved => saved.itemKey === row.itemKey)) : [])
const recovered = computed(() => gapsOnly.value
  ? pricedRecoveries(rows.value, props.priceInspection?.confirmed, resolvedDrafts.value) : [])
const selected = computed(() => visibleRows.value.find(row => row.itemKey === selectedKey.value))
const selectedQuantities = computed(() => {
  const item = selected.value, check = props.priceInspection
  if (!item?.materialNo || workspace.value?.historical || !check?.settlementRows || check.pending || check.checking || check.error) return []
  return check.settlementRows.filter(row => row.materialCode === item.materialNo
    && row.priceOrgCode === item.organizationCode && row.unit === item.unit && row.qtyPerTop != null)
    .map(row => row.qtyPerTop)
})
const draft = computed(() => drafts.value[selectedKey.value])
const publication = computed(() => workspace.value?.publications?.find(row => row.itemKey === selectedKey.value))
const owner = row => workspace.value?.owners?.find(value => value.itemKey ? value.itemKey === row.itemKey : !!row.materialNo && value.materialNo === row.materialNo)
const itemEditable = computed(() => canEdit.value && ['MISSING', 'REVISION'].includes(selected.value?.status) && (!owner(selected.value) || owner(selected.value).productId === props.productId))
const signature = computed(() => JSON.stringify(drafts.value))
const missingRows = computed(() => canEdit.value && gapsOnly.value
  ? incompletePriceRows(visibleRows.value, workspace.value.issuesByItemKey, props.priceInspection) : [])
const otherIssues = computed(() => otherPriceIssues(workspace.value, canEdit.value && gapsOnly.value ? visibleRows.value : []))
let disposed = false, generation = 0, searchGeneration = 0
watch([searchBy, keyword], () => { searchGeneration++; searching.value = false; references.value = [] }, { flush: 'sync' })
watch(busy, value => emit('busy', value))
watch(signature, value => emit('dirty', value !== original.value))
function labelForPrice(row) {
  const label = drawingPriceLabel(row.materialNo, row.specification, row.model)
  return row.roles?.includes('SCRAP') ? '废料回收价 · ' + label : label
}
function titleForPrice(row) {
  const label = labelForPrice(row)
  return row.name && row.name !== row.materialNo ? label + ' · ' + row.name : label
}
const ownerLabel = row => row.status === 'MISSING' && row.roles?.includes('SCRAP') && missingRows.value.some(item => item.row.itemKey === row.itemKey)
  ? '请补录废料回收价' : row.status === 'MISSING' && row.message ? row.message : row.status === 'WAIT_FINANCE_SOURCE' ? '待财务确认加工费来源' : row.status === 'WAIT_FINANCE_RATIO' ? '待财务补齐供货比率' : row.status === 'SHARED' ? '已有资料' : row.status === 'ASSIGNED' ? '原任务办理中' : row.status === 'REVISION' ? '修改原补录来源' : row.status === 'RECORDED' ? '已提交资料' : owner(row) ? `${owner(row).assigneeName || '原技术员'}办理 · ${['SUBMITTED', 'APPROVED'].includes(owner(row).moduleStatus) ? '已提交，待可用性检查' : '等待原资料完成'}` : '需要补价'
function viewOriginal() {
  const source = selected.value && owner(selected.value)
  if (source) router.push({ query: { ...route.query, supplement: String(source.taskId), module: 'PRICE' } })
}

function restore(data, keepDrafts = false) {
  const previous = drafts.value, buffers = modeDrafts.value
  workspace.value = data
  modeDrafts.value = {}
  const saved = Object.fromEntries((data.content?.items || []).map(row => [row.itemKey, row]))
  drafts.value = Object.fromEntries(rows.value.map(row => [row.itemKey, priceDraft(saved[row.itemKey], row)]))
  if (!visibleRows.value.some(row => row.itemKey === selectedKey.value)) selectedKey.value = visibleRows.value.find(row => ['MISSING', 'REVISION'].includes(row.status))?.itemKey || visibleRows.value[0]?.itemKey || ''
  original.value = signature.value
  if (keepDrafts) {
    for (const row of rows.value) if (previous[row.itemKey]) {
      if (fixedPriceOnly(row) && previous[row.itemKey].entryMode !== 'FIXED') continue
      drafts.value[row.itemKey] = previous[row.itemKey]
      if (buffers[row.itemKey]) modeDrafts.value[row.itemKey] = buffers[row.itemKey]
    }
  }
  emit('dirty', signature.value !== original.value)
}
watch(() => [props.productId, props.versionId, props.previewData], async ([id, , preview]) => {
  const current = ++generation
  searchGeneration++
  loading.value = true
  workspace.value = null; referenceOpen.value = false; references.value = []; searching.value = false
  try {
    const data = preview || await fetchTechnicalDataPrice(id, props.versionId)
    if (!disposed && generation === current) restore(data)
  }
  catch (error) { if (!disposed && generation === current) showErrorOnce(error, '价格资料加载失败') }
  finally { if (!disposed && generation === current) loading.value = false }
}, { immediate: true })
function select(row) { selectedKey.value = row.itemKey }
async function openMissingRow(row) {
  materialKeyword.value = ''
  select(row)
  await nextTick()
  priceList.value?.querySelector('button.active')?.scrollIntoView({ block: 'nearest' })
  editorHeading.value?.focus({ preventScroll: true })
  editorHeading.value?.scrollIntoView({ block: 'nearest' })
}
function changeMode(mode) {
  const buffers = modeDrafts.value[selectedKey.value] ||= {}
  drafts.value[selectedKey.value] = switchPriceDraft(draft.value, mode, buffers)
}
async function search() {
  if (!keyword.value.trim()) return ElMessage.warning('请输入料号或型号')
  const current = ++searchGeneration
  searching.value = true; references.value = []
  try { const data = await fetchTechnicalDataPriceReferences(props.productId, searchBy.value, keyword.value.trim()); if (!disposed && searchGeneration === current) references.value = data }
  catch (error) { if (!disposed && searchGeneration === current) showErrorOnce(error, '参考公式查询失败') }
  finally { if (!disposed && searchGeneration === current) searching.value = false }
}
const isDrawingPurchase = computed(() => selected.value?.materialNo?.startsWith('DRAW-P'))
function choose(reference) {
  if (!itemEditable.value) return
  drafts.value[selectedKey.value] = priceDraft({ entryMode: 'REFERENCE', formula: reference.formula, parameters: reference.parameters, reference, notes: draft.value.notes })
  referenceOpen.value = false
}
async function save(next) {
  if (props.trial) return
  if (!canEdit.value) return
  if (next && workspace.value?.moduleStatus === 'READY' && !workspace.value.issues?.length
      && signature.value === original.value && workspace.value.content?.items?.length) {
    emit('saved', { next: true, expectedVersion: workspace.value.expectedVersion })
    return
  }
  const current = generation
  saving.value = true
  try {
    const payload = pricePayload(drafts.value, visibleRows.value, workspace.value.expectedVersion, workspace.value.requirements.fingerprint)
    const data = await saveTechnicalDataPrice(props.productId, payload)
    if (disposed || generation !== current) return
    restore(data); ElMessage.success(data.issues.length ? '草稿已保存，请补齐缺价项后提交' : '价格已保存')
    emit('saved', { next: next && !data.issues.length })
  } catch (error) { showErrorOnce(error, '价格保存失败，本次输入已保留') }
  finally { saving.value = false }
}
async function recheck() {
  if (props.trial) return
  if (!canEdit.value) return
  saving.value = true
  const current = generation
  try { const data = await recheckTechnicalDataPrice(props.productId); if (!disposed && generation === current) restore(data, true) }
  catch (error) { if (!disposed && generation === current) showErrorOnce(error, '补录价格检查失败') }
  finally { if (!disposed && generation === current) saving.value = false }
}
async function refresh() {
  if (props.previewData) return
  const current = ++generation
  loading.value = true
  try {
    const data = await fetchTechnicalDataPrice(props.productId, props.versionId)
    if (!disposed && generation === current) restore(data, true)
  } catch (error) { if (!disposed && generation === current) showErrorOnce(error, '价格资料刷新失败，已填内容保留') }
  finally { if (!disposed && generation === current) loading.value = false }
}
onBeforeUnmount(() => { disposed = true; generation++; searchGeneration++ })

// The workbench owns the shared footer; validation and saving stay in this form.
defineExpose({ refresh, getPreviewInputs: () => ({ prices: pricePayload(drafts.value, visibleRows.value, workspace.value.expectedVersion, workspace.value.requirements.fingerprint) }), save, canSave: computed(() => !props.trial && canEdit.value && !busy.value) })
</script>

<style scoped>
.price-form { color:#17364e; font-variant-numeric:tabular-nums; }
.missing-prices { display:flex; align-items:baseline; gap:5px 16px; flex-wrap:wrap; color:#8f500d; background:#fff9ef; border-left:3px solid #c07316; padding:8px 12px; font-size:13px; line-height:1.6; }
.missing-prices ul { display:grid; gap:5px; max-height:142px; overflow:auto; margin:0; padding:0; list-style:none; }
.missing-prices li { display:flex; flex-wrap:wrap; align-items:baseline; gap:3px 12px; overflow-wrap:anywhere; }
.missing-prices button { padding:0; border:0; background:none; color:#12668b; font:inherit; text-align:left; text-decoration:underline; text-underline-offset:3px; cursor:pointer; }
.recovery-price { display:flex; gap:4px 18px; align-items:baseline; flex-wrap:wrap; margin:10px 0; color:#0f6a65; line-height:1.55; font-size:13px; }
.recovery-price b { overflow-wrap:anywhere; }
.price-rule { color:#4d6478; font-size:13px; line-height:1.7; margin:8px 0; }
.price-rule summary { color:#12668b; cursor:pointer; width:fit-content; }
.hint, .price-basis { color:#4d6478; font-size:13px; line-height:1.7; }
.price-editor { padding:0 0 0 22px; min-width:0; }
.price-editor h3 { margin:0; font-size:16px; line-height:1.5; overflow-wrap:anywhere; }
.price-editor label { display:block; margin:16px 0 8px; }
.price-editor .fixed-price { max-width:360px; display:flex; }
.price-editor :deep(.el-radio-group) { --el-color-primary:#12668b; }
.parameters { display:grid; grid-template-columns:repeat(3,minmax(120px,1fr)); gap:0 20px; }
.search-bar { display:flex; gap:12px; margin-bottom:16px; }
.search-bar .el-select { width:120px; flex-shrink:0; }
.el-alert { margin:12px 0; }
.reference-selection { margin-top:16px; }
.price-layout { display:grid; grid-template-columns:minmax(244px,26%) minmax(0,1fr); margin-top:14px; }
.price-materials { border-right:1px solid #dce6ed; padding-right:18px; min-width:0; }
.price-materials > .el-input { margin:12px 0 8px; }
.price-material-list { max-height:440px; overflow:auto; }
.price-material-list > button {
  display:flex; flex-direction:column; gap:4px; width:100%; padding:10px 12px;
  background:#fff; border:0; border-bottom:1px solid #dce6ed; border-left:3px solid transparent;
  text-align:left; color:#37556c; cursor:pointer; line-height:1.5; overflow-wrap:anywhere; font-size:13px;
}
.price-material-list > button:hover { background:#f5f8fa; }
.price-material-list > button.active { background:#edf6fa; border-left-color:#12668b; color:#17364e; }
.price-material-list small { color:#546c80; font-size:12px; }
.price-material-list em { font-style:normal; color:#12668b; font-size:12px; }
.price-form button:focus-visible { outline:2px solid #12668b; outline-offset:-2px; }
@media(max-width:800px) {
  .price-layout { grid-template-columns:1fr; }
  .price-materials { border-right:0; padding:0; }
  .price-material-list { max-height:200px; }
  .price-editor { padding:18px 0; }
  .parameters { grid-template-columns:1fr 1fr; }
}
</style>
