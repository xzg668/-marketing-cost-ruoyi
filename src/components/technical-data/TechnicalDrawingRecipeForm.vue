<template>
  <section class="recipe" :aria-label="row.name + '组分用料'">
    <div class="recipe-heading">
      <h4>{{ row.name }} · 组分用料</h4>
      <TechnicalRecipeHistory v-if="editable && !trial && productId && parts.length === 2"
        :product-id="productId" :parts="parts" :units="parts.map(unit)" :row="row" :state="state"
        :disabled="saving" @apply="applyHistory" />
    </div>
    <p>图纸原文 {{ row.specification }}</p>
    <div v-if="reference" class="reference" role="status">
      已引用 {{ reference }} 的用量，可直接保存或修改后保存。
    </div>
    <div v-for="part in parts" :key="part.model" class="part">
      <strong>{{ part.model }}</strong>
      <label>U9 料号
        <select v-if="editable && part.candidates.length > 1" v-model="part.materialNo" :disabled="saving" @change="changed">
          <option value="" disabled>选择对应料号</option>
          <option v-for="option in part.candidates" :key="option.materialNo" :value="option.materialNo">
            {{ option.materialNo }} {{ option.name }}
          </option>
        </select>
        <TechnicalMaterialLookup v-else-if="editable && !part.candidates.length && (upload || !part.originalCode)"
          :model-value="part.materialNo" :label="part.model + ' 对应料号'" :lookup="lookup" :disabled="saving"
          :show-manual-note="false" placeholder="无 U9 料号时按型号填写" @update:model-value="value => { part.materialNo = value; changed() }"
          @result="result => { part.enteredUnit = result.option?.unit || '' }" />
        <span v-else>{{ part.materialNo || '按型号' }}</span>
      </label>
      <label>每份配方用量
        <span class="quantity">
          <input v-if="editable" v-model="part.quantity" inputmode="decimal" :aria-label="part.model + ' 每份配方用量'"
            placeholder="实际用量" :disabled="saving" @input="changed" />
          <span v-else>{{ part.quantity || '待填写' }}</span>
          <input v-if="editable && !part.materialNo && !part.candidates.length" v-model="part.manualUnit"
            :aria-label="part.model + ' 采购单位'" maxlength="32" placeholder="采购单位" :disabled="saving" @input="changed" />
          <template v-else>{{ unit(part) }}</template>
        </span>
      </label>
      <span>{{ drawingRecipePrice(state.priceRequirements, part.materialNo || (!part.originalCode && part.priceKey), unit(part)) }}</span>
    </div>
  </section>
</template>

<script setup>
import { ref, watch } from 'vue'
import { fetchDrawingMaterialOptions, saveDrawingSupply } from '../../api/technicalDataTasks'
import { technicalBomQuantity } from '../../utils/technicalBomQuantity.js'
import { drawingRecipePrice } from '../../utils/technicalBomWorkbench'
import TechnicalMaterialLookup from './TechnicalMaterialLookup.vue'
import TechnicalRecipeHistory from './TechnicalRecipeHistory.vue'

const props = defineProps({ row: Object, state: Object, productId: Number, editable: Boolean, trial: Boolean, upload: Boolean })
const emit = defineEmits(['dirty', 'busy', 'error', 'saved', 'accept'])
const parts = ref([]), saving = ref(false), dirty = ref(false), reference = ref('')
watch(() => props.row.recipeComponents, components => {
  parts.value = components.map(part => ({
    model: part.model, materialNo: part.materialNo || '', originalCode: part.materialNo,
    originalUnit: part.unit, candidates: part.candidates || [], enteredUnit: '', priceKey: part.priceKey,
    manualUnit: part.materialNo ? '' : part.unit || '',
    quantity: technicalBomQuantity(part.quantityPerParent),
  }))
  dirty.value = false
  reference.value = ''
}, { immediate: true })
function unit(part) {
  if (!part.materialNo) return part.manualUnit.trim()
  return part.candidates.find(option => option.materialNo === part.materialNo)?.unit
    || (part.materialNo === part.originalCode ? part.originalUnit : part.enteredUnit) || ''
}
function lookup(keyword) { return fetchDrawingMaterialOptions(props.productId, keyword) }
function changed() { reference.value = ''; dirty.value = true; emit('error', ''); emit('dirty', true) }
function applyHistory(choice) {
  if (!props.editable || props.trial || saving.value) return
  const amounts = parts.value.map(part => choice.quantities[part.materialNo])
  if (amounts.some(value => !value)) return
  parts.value.forEach((part, index) => { part.quantity = amounts[index] })
  changed()
  reference.value = [choice.productCode, choice.productModel, choice.accountingMonth].filter(Boolean).join(' · ')
}
async function save(next = false) {
  if (props.trial || !props.editable || saving.value) return
  const components = parts.value.map(part => ({
    model: part.model, materialNo: part.materialNo.trim() || null, quantityPerParent: part.quantity.trim(),
    ...(!part.materialNo.trim() ? { unit: unit(part) } : {}),
  }))
  const incomplete = components.find((part, index) => (!part.materialNo && (parts.value[index].candidates.length || !part.unit))
    || !/^\d+(\.\d{1,8})?$/.test(part.quantityPerParent) || Number(part.quantityPerParent) <= 0)
  if (incomplete) {
    emit('error', `请核对 ${incomplete.model} 的料号或型号、采购单位及实际用量。用量须大于零，最多 8 位小数。`)
    return
  }
  emit('error', '')
  if (props.upload) {
    emit('accept', components)
    return
  }
  saving.value = true; emit('busy', true)
  try {
    const response = await saveDrawingSupply(props.productId, {
      expectedVersion: props.state.expectedVersion, sourceVersionId: props.state.source.sourceVersionId,
      sourceFingerprint: props.state.source.fingerprint, sourceNodeId: props.row.sourceNodeId, mode: 'RECIPE', components,
    })
    dirty.value = false; emit('dirty', false); emit('saved', response, next)
  } catch (error) { emit('error', error?.message || '组分用料保存失败，请重试') }
  finally { saving.value = false; emit('busy', false) }
}
defineExpose({ save, get editing() { return props.editable && (dirty.value || props.row.state === 'RECIPE_NEEDED') } })
</script>

<style scoped>
.recipe h4 { margin: 0; }
.recipe-heading { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
.reference { color: var(--el-color-primary); margin-bottom: 8px; overflow-wrap: anywhere; }
.recipe p { color: var(--el-text-color-secondary); overflow-wrap: anywhere; }
.part { display: grid; grid-template-columns: repeat(auto-fit, minmax(125px, 1fr)); align-items: center; gap: 8px 16px; padding: 10px 0; border-top: 1px solid var(--el-border-color-lighter); }
.part label { display: grid; gap: 4px; }
.quantity { display: flex; align-items: center; gap: 6px; white-space: nowrap; }
.quantity input { flex: 1 1 0; }
.quantity input, .part select { min-width: 0; width: 100%; box-sizing: border-box; font: inherit; border: 1px solid var(--el-border-color); border-radius: 4px; padding: 5px 8px; }
</style>
