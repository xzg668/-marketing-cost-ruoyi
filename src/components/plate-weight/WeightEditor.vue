<template>
  <el-dialog :model-value="true" title="修改自制件重量" width="min(840px, 95vw)" top="5vh"
    :close-on-click-modal="false" :close-on-press-escape="!saving" :show-close="!saving" @close="emit('close')">
    <el-form label-position="top" :disabled="saving" @submit.prevent="save">
      <p class="hint">按原材料料号识别，原材料料号为空时按零部件型号识别。加工类型和零件料号不参与判重。</p>
      <div class="part">
        <el-form-item v-for="field in partFields" :key="field.key" :label="field.label">
          <el-input v-model="form[field.key]" :aria-label="field.label" :maxlength="field.max" />
        </el-form-item>
      </div>
      <div class="measurements">
        <el-form-item v-for="field in dimensionFields" :key="field.key" :required="field.required"
          :label="field.unit ? field.label + '（' + field.unit + '）' : field.label">
          <el-input v-model="form[field.key]" :aria-label="field.label" inputmode="decimal" />
        </el-form-item>
      </div>
      <el-form-item label="备注">
        <el-input v-model="form.remark" aria-label="备注" maxlength="1000" />
      </el-form-item>
    </el-form>
    <section aria-live="polite">
      <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon />
      <div v-else class="results" v-loading="calculating">
        <div v-for="field in results" :key="field.key">
          {{ field.label }}（{{ field.unit }}）
          <strong>{{ result?.[field.key] ?? '—' }}</strong>
        </div>
      </div>
    </section>
    <template #footer>
      <el-button :disabled="saving" @click="emit('close')">取消</el-button>
      <el-button v-if="stale" type="primary" @click="emit('refresh')">刷新列表</el-button>
      <el-button v-else type="primary" :loading="saving" :disabled="!result || calculating || !changed" @click="save">保存修改</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { calculateWeight, editWeight } from '../../api/plateMakeWeights'
import { dimensionFields, partFields, results, weightDetails } from '../../utils/plateMakeWeights'

const props = defineProps({ entry: { type: Object, required: true } })
const emit = defineEmits(['close', 'refresh'])
const form = reactive({ ...props.entry.weight.input })
const result = ref(props.entry.weight)
const changed = computed(() => result.value && weightDetails(result.value, props.entry.weight).length > 0)
const calculating = ref(false), saving = ref(false), stale = ref(false), error = ref('')

watch(form, (_, __, onCleanup) => {
  if (stale.value) return
  let active = true
  calculating.value = true
  error.value = ''
  result.value = null
  const timer = setTimeout(async () => {
    try {
      const weight = await calculateWeight({ ...form })
      if (active) result.value = weight
    } catch (failure) {
      if (active) error.value = failure.message
    } finally {
      if (active) calculating.value = false
    }
  }, 300)
  onCleanup(() => { active = false; clearTimeout(timer) })
})

async function save() {
  if (saving.value || !changed.value || calculating.value || stale.value) return
  saving.value = true
  try {
    await editWeight(props.entry.id, props.entry.revision, result.value.input)
    ElMessage.success('重量数据已修改')
    emit('refresh')
  } catch (failure) {
    error.value = failure.message
    stale.value = failure.httpStatus === 409
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.hint { margin: 0 0 16px; color: #566c7b; }
.part, .measurements, .results { display: grid; gap: 0 16px; }
.part { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.measurements { grid-template-columns: repeat(4, minmax(0, 1fr)); padding-top: 16px; border-top: 1px solid #dfe7ed; }
.el-form-item { margin-bottom: 14px; min-width: 0; }
.results { padding: 14px 16px; background: #f1f8f7; border-left: 3px solid #168779; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; font-size: 12px; color: #476961; }
.results strong { display: block; margin-top: 6px; color: #164d48; font-size: 14px; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
@media (max-width: 720px) {
  .part, .measurements, .results { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
