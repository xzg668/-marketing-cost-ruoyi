<template>
  <section class="supply-form">
    <header><strong>{{ row.name }}</strong><span>{{ row.drawingNo }}</span></header>
    <template v-if="editing">
      <div class="mode-field"><label>供货方式</label><el-radio-group v-model="mode" :disabled="saving || !!catalogMode" aria-label="供货方式" @change="changed">
        <el-radio-button v-for="(label, code) in supplyLabels" :key="code" :value="code">{{ label }}</el-radio-button>
      </el-radio-group></div>
      <details ref="identityDetails" class="identity"><summary>核算编号 {{ itemNo || row.drawingNo }}</summary>
      <label class="item-field">核算型号或料号
        <TechnicalMaterialLookup ref="lookupField" v-model="itemNo" label="本次核算型号或料号"
          :disabled="saving" :lookup="lookup" @result="optionChanged" @update:model-value="changed" />
      </label>
      </details>
      <el-button v-if="row.mode" class="choice-actions" link :disabled="saving" @click="cancel">取消修改</el-button>
    </template>
    <template v-else>
      <span class="saved-mode">{{ row.mode ? supplyLabels[row.mode] : '供货方式由技术员选择' }}<template v-if="row.itemNo && row.itemNo !== row.drawingNo"> · 核算料号 {{ row.itemNo }}</template></span>
      <el-button v-if="editable" link type="primary" :disabled="saving" @click="begin">修改供货方式</el-button>
    </template>
    <div v-if="editing && mode === 'PURCHASE'">{{ trial ? '技术员保存后检查采购价。' : '保存后检查采购价。' }}</div>
    <div v-else-if="row.mode === 'PURCHASE' && !editing && !state.historical" role="status">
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
      <template v-else>{{ purchasePrice?.message || '采购价待核实' }}</template>
    </div>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { fetchDrawingMaterialOptions, fetchTechnicalDataPrice, saveDrawingSupply } from '../../api/technicalDataTasks'
import { supplyLabels } from '../../utils/technicalBomWorkbench'
import TechnicalMaterialLookup from './TechnicalMaterialLookup.vue'
const props = defineProps({ row: Object, productId: Number, state: Object, editable: Boolean, trial: Boolean, readRaw: Function, priceEditable: Boolean })
const emit = defineEmits(['dirty', 'mode', 'error', 'busy', 'saved', 'open-price'])
const modifying = ref(false), saving = ref(false), lookupField = ref(null)
const editing = computed(() => props.editable && (!props.row.mode || modifying.value))
const catalogMode = ref('')
const identityDetails = ref(null)
const mode = ref(props.row.mode || ''), itemNo = ref(props.row.itemNo || props.row.drawingNo || '')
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
    const matches = workspace.requirements?.items?.filter(row => row.materialNo === parentMaterialNo) || []
    purchasePrice.value = matches.find(row => row.unit === supplyUnit) || (matches.length === 1 ? matches[0] : null)
  } catch {
    if (request === priceRequest) priceCheckFailed.value = true
  } finally {
    if (request === priceRequest) checkingPrice.value = false
  }
}
watch(() => [props.productId, props.row.mode, props.row.parentMaterialNo, props.row.supplyUnit, props.state.expectedVersion,
  props.state.historical, editing.value], checkPurchasePrice, { immediate: true })
onBeforeUnmount(() => { priceRequest++ })
function lookup(keyword) { return fetchDrawingMaterialOptions(props.productId, keyword) }
function optionChanged(result) {
  const nature = (result.option?.shapeAttr || '').toUpperCase()
  catalogMode.value = /采购|PURCHASE/.test(nature) ? 'PURCHASE' : /委外|OUTSOURCE/.test(nature) ? 'OUTSOURCE'
    : /制造|自制|MANUFACT/.test(nature) ? 'MANUFACTURE' : ''
  if (catalogMode.value && mode.value !== catalogMode.value) { mode.value = catalogMode.value; changed() }
}
function changed() { emit('mode', mode.value); emit('error', ''); emit('dirty', true) }
function begin() { modifying.value = true; changed() }
function cancel() {
  mode.value = props.row.mode; itemNo.value = props.row.itemNo || props.row.drawingNo || ''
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
    const raw = mode.value === 'PURCHASE' ? null : await props.readRaw(props.row.sourceNodeId)
    const response = await saveDrawingSupply(props.productId, {
      expectedVersion: props.state.expectedVersion, sourceVersionId: props.state.source.sourceVersionId,
      sourceFingerprint: props.state.source.fingerprint, sourceNodeId: props.row.sourceNodeId,
      mode: mode.value, itemNo: result.keyword, ...(raw ? { raw } : {}),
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
