<template>
  <section class="supply-form">
    <header><strong>{{ row.name }}</strong><span>{{ partNumber(row.drawingNo) || row.specification }}</span></header>
    <template v-if="editing">
      <TechnicalPartSuggestions v-if="!trial && !partNumber(row.drawingNo)" :product-id="productId" :disabled="saving"
        :name="row.name" :material="row.specification" :current="itemNo" @choose="useSuggestion" />
      <div class="mode-field"><label>供货方式</label><el-radio-group v-model="mode" :disabled="saving || !!catalogMode" aria-label="供货方式" @change="changed">
        <el-radio-button v-for="(label, code) in supplyLabels" :key="code" :value="code">{{ label }}</el-radio-button>
      </el-radio-group></div>
      <details ref="identityDetails" class="identity"><summary>核算编号 {{ itemNo || row.drawingNo }}</summary>
      <label class="item-field">核算编号或名称
        <TechnicalMaterialLookup ref="lookupField" v-model="itemNo" label="本次核算编号或名称"
          :disabled="saving" :lookup="lookup" @result="optionChanged" @update:model-value="changed" />
      </label>
      </details>
      <el-button v-if="row.mode" class="choice-actions" link :disabled="saving" @click="cancel">取消修改</el-button>
    </template>
    <template v-else>
      <span class="saved-mode">{{ row.mode ? supplyLabels[row.mode] : '供货方式由技术员选择' }}<template v-if="row.itemNo && row.itemNo !== row.drawingNo"> · 核算料号 {{ row.itemNo }}</template></span>
      <el-button v-if="editable" link type="primary" :disabled="saving" @click="begin">修改供货方式</el-button>
    </template>
    <div v-if="editing && mode === 'PURCHASE'" class="purchase-basis" ref="basisPanel">
      <p v-if="automatic" class="usage-line">
        <strong>采用 U9 用量 · {{ automatic.materialNo }}</strong>
        <span>图库数量 {{ row.quantityPerParent }} × 单件计价用量 {{ automatic.perPiece }} {{ automatic.unit }}</span>
        <strong>实际用量 {{ automatic.actual }} {{ automatic.unit }}</strong>
      </p>
      <template v-else-if="catalogMode === 'PURCHASE'">
        按料品档案计价，优先采用对应 U9 父件的发料用量及单位。
      </template>
      <template v-else>
        <div class="mode-field"><label>计价方式</label>
          <el-radio-group v-model="basis" aria-label="计价方式" :disabled="saving" @change="changed">
            <el-radio-button value="PIECE">按件计价</el-radio-button>
            <el-radio-button value="MEASURED">按用量计价</el-radio-button>
          </el-radio-group>
        </div>
        <label v-if="basis === 'MEASURED'" class="mode-field">计价单位
          <el-select v-model="measure" class="unit-field" aria-label="计价单位" :disabled="saving" placeholder="请选择单位" @change="changeUnit">
            <el-option v-for="option in purchaseUnits" :key="option.value" :value="option.value" :label="option.label" />
          </el-select>
        </label>
        <label v-if="manual" class="mode-field">单件计价用量（{{ measure }}）
          <el-input v-model.trim="amount" class="unit-field" aria-label="单件计价用量" inputmode="decimal"
            placeholder="可填小数" :disabled="saving" @input="changed" />
        </label>
        <p v-if="basis && preview.error" role="alert">{{ preview.error }}</p>
        <p v-else-if="basis" class="usage-line" aria-live="polite">
          <span v-if="byWeight">图库单重 {{ row.sourceNetWeight }} {{ row.sourceNetWeightUnit }}</span>
          <span>图库数量 {{ row.quantityPerParent }} × 单件计价用量 {{ preview.perPiece }} {{ pricingUnit }}</span>
          <strong>实际用量 {{ preview.actual }} {{ pricingUnit }}</strong>
        </p>
        <p class="price-hint">有对应父件的 U9 用量时优先采用。单价单位应与计价单位一致，按件填写整件单价。</p>
      </template>
    </div>
    <p v-if="!editing && row.mode === 'PURCHASE' && automatic" class="usage-line">
      <span>采用 U9 {{ automatic.materialNo }} · 图库数量 {{ row.quantityPerParent }} × 单件计价用量 {{ automatic.perPiece }} {{ automatic.unit }}</span>
      <strong>实际用量 {{ automatic.actual }} {{ automatic.unit }}</strong>
    </p>
    <p v-else-if="!editing && saved?.mode === 'PURCHASE' && !saved.catalogMatched" class="usage-line">
      <template v-if="saved.quantityPerParent != null">
        <span v-if="!state.historical">图库数量 {{ row.quantityPerParent }} × 单件计价用量 {{ savedAmount }} {{ saved.unit }}</span>
        <strong>实际用量 {{ saved.quantityPerParent }} {{ saved.unit }}</strong>
      </template>
      <span v-else>补录按件计价，核算时优先采用对应父件的 U9 用量。</span>
    </p>
    <div v-if="row.mode === 'PURCHASE' && !editing && !state.historical" role="status">
      <template v-if="checkingPrice">正在检查采购价…</template>
      <template v-else-if="priceCheckFailed">
        采购价检查失败。
        <el-button link type="primary" @click="checkPurchasePrice">重新检查</el-button>
      </template>
      <template v-else-if="purchasePrice?.status === 'AVAILABLE'">已有采购价 {{ purchasePrice.unitPrice }} 元/{{ purchasePrice.unit }}，无需补价。</template>
      <template v-else-if="needsPrice">
        该采购件需要补价。
        <el-button v-if="priceEditable" link type="primary" @click="$emit('open-price')">去价格补录</el-button>
      </template>
      <template v-else-if="automatic && !purchasePrice">按 U9 料号和计价单位检查采购价。</template>
      <template v-else>{{ purchasePrice?.message || '采购价待核实' }}</template>
    </div>
  </section>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { fetchDrawingMaterialOptions, fetchTechnicalDataPrice, saveDrawingSupply } from '../../api/technicalDataTasks'
import { supplyLabels } from '../../utils/technicalBomWorkbench'
import { perPieceAmount, purchasePreview, purchaseUnits } from '../../utils/drawingPurchaseQuantity.js'
import { partDescription, partNumber } from '../../utils/drawingPartIdentity.js'
import TechnicalPartSuggestions from './TechnicalPartSuggestions.vue'
import TechnicalMaterialLookup from './TechnicalMaterialLookup.vue'
const props = defineProps({ row: Object, productId: Number, state: Object, editable: Boolean, trial: Boolean, readRaw: Function, priceEditable: Boolean })
const emit = defineEmits(['dirty', 'mode', 'error', 'busy', 'saved', 'open-price'])
const modifying = ref(false), saving = ref(false), lookupField = ref(null)
const editing = computed(() => props.editable && (!props.row.mode || modifying.value))
const catalogMode = ref('')
const identityDetails = ref(null), basisPanel = ref(null)
const initialId = computed(() => partNumber(props.row.itemNo) || partNumber(props.row.drawingNo)
  || partDescription(props.row.name, props.row.specification))
const mode = ref(props.row.mode || ''), itemNo = ref(initialId.value)
watch([editing, mode], async () => {
  await nextTick()
  basisPanel.value?.scrollIntoView({ block: 'nearest' })
})
const automatic = computed(() => {
  const input = props.state.source?.purchaseUsage?.[props.row.sourceNodeId]
  return input && [props.row.drawingNo, input.materialNo].includes(itemNo.value.trim()) ? input : null
})
const saved = computed(() => props.state.saved?.supplies?.find(s => String(s.sourceNodeId) === String(props.row.sourceNodeId)))
const savedAmount = computed(() => perPieceAmount(saved.value?.quantityPerParent, props.row.quantityPerParent))
const basis = ref(''), measure = ref(''), amount = ref('')
const pricingUnit = computed(() => basis.value === 'PIECE' ? '件' : measure.value)
const byWeight = computed(() => ['千克', '克'].includes(pricingUnit.value))
const manual = computed(() => basis.value === 'MEASURED' && !!measure.value && !byWeight.value)
const preview = computed(() => purchasePreview(props.row, pricingUnit.value, amount.value))
function resetPricing() {
  const input = saved.value
  const measured = input?.quantityPerParent != null && purchaseUnits.some(o => o.value === input.unit)
  basis.value = measured ? 'MEASURED' : input?.mode === 'PURCHASE' ? 'PIECE' : ''
  measure.value = measured ? input.unit : ''
  amount.value = measured && manual.value ? savedAmount.value : ''
}
watch(saved, resetPricing, { immediate: true })
function changeUnit() { amount.value = ''; changed() }
const purchasePrice = ref(null), checkingPrice = ref(false), priceCheckFailed = ref(false)
const needsPrice = computed(() => ['MISSING', 'REVISION'].includes(purchasePrice.value?.status))
let priceRequest = 0
async function checkPurchasePrice() {
  const request = ++priceRequest
  purchasePrice.value = null
  priceCheckFailed.value = false
  const { mode, parentMaterialNo, supplyUnit } = props.row
  checkingPrice.value = mode === 'PURCHASE' && !props.state.historical && !editing.value && Boolean(parentMaterialNo)
  if (!checkingPrice.value) return
  try {
    const workspace = await fetchTechnicalDataPrice(props.productId)
    if (request !== priceRequest) return
    const matches = workspace.requirements?.items?.filter(row => row.materialNo === (automatic.value?.materialNo || parentMaterialNo)) || []
    purchasePrice.value = matches.find(row => row.unit === (automatic.value?.unit || saved.value?.unit || supplyUnit))
  } catch {
    if (request === priceRequest) priceCheckFailed.value = true
  } finally {
    if (request === priceRequest) checkingPrice.value = false
  }
}
watch(() => [props.productId, props.row.mode, props.row.parentMaterialNo, props.row.supplyUnit, props.state.expectedVersion,
  props.state.historical, editing.value], checkPurchasePrice, { immediate: true })
onBeforeUnmount(() => { priceRequest++ })
function lookup(keyword) {
  if (!partNumber(props.row.drawingNo) && keyword === partDescription(props.row.name, props.row.specification)) return []
  return fetchDrawingMaterialOptions(props.productId, keyword)
}
function useSuggestion(option) {
  itemNo.value = option.materialNo
  optionChanged({ option })
  changed()
}
function optionChanged(result) {
  const nature = (result.option?.shapeAttr || '').toUpperCase()
  catalogMode.value = /采购|PURCHASE/.test(nature) ? 'PURCHASE' : /委外|OUTSOURCE/.test(nature) ? 'OUTSOURCE'
    : /制造|自制|MANUFACT/.test(nature) ? 'MANUFACTURE' : ''
  if (catalogMode.value && mode.value !== catalogMode.value) { mode.value = catalogMode.value; changed() }
}
function changed() { emit('mode', mode.value); emit('error', ''); emit('dirty', true) }
function begin() { modifying.value = true; changed() }
function cancel() {
  mode.value = props.row.mode; itemNo.value = initialId.value
  resetPricing()
  modifying.value = false; catalogMode.value = ''; emit('mode', null); emit('error', ''); emit('dirty', false)
}
async function save(next = false) {
  if (props.trial || !editing.value || saving.value || !mode.value || !itemNo.value.trim()) return
  saving.value = true; emit('error', ''); emit('busy', true)
  try {
    const selectedMode = mode.value
    const result = await lookupField.value.resolve()
    if (!['matched','manual'].includes(result?.status)) {
      identityDetails.value.open = true
      emit('error', result?.status === 'multiple' ? '请选择具体料号后保存。' : '请先完成料品查询。')
      return
    }
    if (mode.value !== selectedMode) {
      emit('error', '已按料品档案带出供货方式，请核对后保存。')
      return
    }
    const pricing = {}
    if (mode.value === 'PURCHASE' && !automatic.value && result.status === 'manual') {
      if (!basis.value || preview.value.error) {
        emit('error', !basis.value ? '请确认按件计价或按用量计价。' : preview.value.error)
        return
      }
      pricing.pricingUnit = pricingUnit.value
      if (manual.value) pricing.quantityPerPiece = amount.value
    }
    const raw = mode.value === 'PURCHASE' ? null : await props.readRaw(props.row.sourceNodeId)
    const response = await saveDrawingSupply(props.productId, {
      expectedVersion: props.state.expectedVersion, sourceVersionId: props.state.source.sourceVersionId,
      sourceFingerprint: props.state.source.fingerprint, sourceNodeId: props.row.sourceNodeId,
      mode: mode.value, itemNo: result.keyword, ...pricing, ...(raw ? { raw } : {}),
    })
    modifying.value = false; emit('dirty', false); emit('saved', response, next)
  } catch (cause) { emit('error', cause?.message || '保存失败，请重试。') }
  finally { saving.value = false; emit('busy', false) }
}
defineExpose({ save, editing, canSave: computed(() => !props.trial && editing.value && !!mode.value && !!itemNo.value.trim() && !saving.value) })
</script>

<style scoped>
.supply-form { display:flex; align-items:flex-start; flex-wrap:wrap; gap:10px 20px; margin:6px 0; }
.supply-form header { width:100%; display:flex; align-items:baseline; flex-wrap:wrap; gap:10px; }
.purchase-basis,.usage-line { width:100%; display:flex; align-items:flex-end; flex-wrap:wrap; gap:8px 18px; }
.purchase-basis { padding:12px; background:var(--el-fill-color-lighter); border-radius:6px; box-sizing:border-box; }
.unit-field { width:166px; }
.purchase-basis p,.usage-line { margin:0; font-size:13px; line-height:1.6; }
.purchase-basis .price-hint { width:100%; color:var(--el-text-color-secondary); }
.supply-form .usage-line strong { color:var(--el-color-primary); font-size:14px; }
.supply-form strong { color:var(--el-text-color-primary); font-size:16px; }
.supply-form header span { color:#647084; font-size:13px; }
.item-field,.mode-field { display:grid; gap:5px; font-size:13px; }
.item-field { width:min(240px,100%); }
.identity summary { padding:6px 0; cursor:pointer; color:#506575; font-size:13px; }
.choice-actions { padding-top:25px; }
@container (max-width:680px) {
  .item-field { width:100%; }
  .choice-actions { align-self:flex-end; padding:0; }
}
[role="alert"] { color:#ad3733; }
</style>
