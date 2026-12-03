<template>
  <section class="supply-form">
    <header><strong>{{ row.name }}</strong><span>{{ row.drawingNo }}</span></header>
    <template v-if="editing">
      <div class="mode-field"><label>形态属性</label><el-radio-group v-model="mode" :disabled="saving || !!catalogMode" aria-label="供货方式" @change="changed">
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
      <span class="saved-mode">{{ row.mode ? supplyLabels[row.mode] : '待选择形态' }}<template v-if="row.itemNo && row.itemNo !== row.drawingNo"> · 核算料号 {{ row.itemNo }}</template></span>
      <el-button v-if="editable" link type="primary" :disabled="saving" @click="begin">修改形态</el-button>
    </template>
    <div v-if="(editing ? mode : row.mode) === 'PURCHASE'">按 {{ editing ? itemNo : row.itemNo || row.drawingNo }} 查采购价。
      <el-button v-if="priceEditable && !editing" link type="primary" @click="$emit('open-price')">去价格补录</el-button>
    </div>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue'
import { fetchDrawingMaterialOptions, saveDrawingSupply } from '../../api/technicalDataTasks'
import { supplyLabels } from '../../utils/technicalBomWorkbench'
import TechnicalMaterialLookup from './TechnicalMaterialLookup.vue'
const props = defineProps({ row: Object, productId: Number, state: Object, editable: Boolean, readRaw: Function, priceEditable: Boolean })
const emit = defineEmits(['dirty', 'mode', 'error', 'busy', 'saved', 'open-price'])
const modifying = ref(false), saving = ref(false), lookupField = ref(null)
const editing = computed(() => props.editable && (!props.row.mode || modifying.value))
const catalogMode = ref('')
const identityDetails = ref(null)
const mode = ref(props.row.mode || ''), itemNo = ref(props.row.itemNo || props.row.drawingNo || '')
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
  if (!editing.value || saving.value || !mode.value || !itemNo.value.trim()) return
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
defineExpose({ save, editing, canSave: computed(() => editing.value && !!mode.value && !!itemNo.value.trim() && !saving.value) })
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
