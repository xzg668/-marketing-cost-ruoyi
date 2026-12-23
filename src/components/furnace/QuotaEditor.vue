<template>
  <el-dialog :model-value="true" :title="entry ? form.year + ' 年定额修改' : '新增年度定额'" top="5vh"
    width="min(800px, 96vw)" :close-on-click-modal="false" :close-on-press-escape="!saving" :show-close="!saving" @close="emit('close')">
    <div class="editor">
      <p>单价为不含税价。电费上调填正数，下调填负数，不调整填 0。</p>
      <el-form :model="form" label-position="top" :disabled="saving" @submit.prevent>
        <el-form-item v-for="field in quotaFields" :key="field.key" :label="field.label" :required="!field.optional" :class="field.key">
          <el-input v-model="form[field.key]" :aria-label="field.label" :disabled="!!entry && field.key === 'year'"
            :maxlength="field.key === 'remark' ? 500 : field.key === 'year' ? 4 : 64"
            :placeholder="field.optional ? '选填' : ''">
            <template v-if="field.unit" #append>{{ field.unit }}</template>
          </el-input>
        </el-form-item>
      </el-form>
      <div class="amounts">
        <div v-for="item in costs" :key="item.key">{{ item.label }}（元）
          <b :title="result?.[item.key]">{{ wholeYuan(result?.[item.key]) }}</b>
          <small v-if="result">{{ result[item.key] }}</small>
        </div>
      </div>
      <el-alert v-if="error" :title="error" type="error" show-icon :closable="false" />
    </div>
    <template #footer>
      <el-button :disabled="saving" @click="emit('close')">取消</el-button>
      <el-button type="primary" :loading="saving" @click="save">保存</el-button>
    </template>
  </el-dialog>
</template>
<script setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { quotaFields, costs, newQuota, wholeYuan } from '../../utils/furnaceQuotas'
import { calculateQuota, saveQuota } from '../../api/furnaceQuotas'
const props = defineProps({ entry: Object, rows: Array })
const emit = defineEmits(['close', 'saved'])
const form = ref(props.entry ? { ...props.entry.quota.input } : newQuota(props.rows))
const result = ref(props.entry?.quota), saving = ref(false), error = ref('')
let timer, sequence = 0
function cancelPreview() { clearTimeout(timer); sequence++ }
onBeforeUnmount(cancelPreview)
watch(form, () => {
  cancelPreview()
  result.value = null
  error.value = ''
  if (quotaFields.some(f => !f.optional && !form.value[f.key]?.trim())) return
  const ticket = sequence
  timer = setTimeout(async () => {
    try {
      const response = await calculateQuota({ ...form.value })
      if (ticket === sequence) result.value = response
    } catch (e) { if (ticket === sequence) error.value = e.message }
  }, 250)
}, { deep: true })
async function save() {
  if (saving.value) return
  cancelPreview()
  saving.value = true
  try {
    await saveQuota({ ...form.value }, props.entry?.revision)
    ElMessage.success(form.value.year + ' 年定额已保存')
    emit('saved')
  } catch (e) { error.value = e.message }
  finally { saving.value = false }
}
</script>
<style scoped>
.editor { max-height: 70vh; overflow: auto; padding: 0 5px; }
p { margin: 0 0 14px; color: #52697c; }
.el-form, .amounts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 15px; }
.el-form-item { margin-bottom: 12px; }
.el-form-item :deep(.el-form-item__label) { margin-bottom: 3px; }
.el-form-item :deep(.el-input-group__append) { padding: 0 10px; }
.decomposerKw { grid-column: span 2; }
.ammoniaPrice { grid-column: span 2; }
.remark { grid-column: 1 / -1; }
.amounts { grid-template-columns: repeat(4, minmax(0, 1fr)); padding: 14px; gap: 8px; background: #edf7f7; color: #415968; font-size: 13px; }
.amounts b, .amounts small { display: block; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.amounts b { color: #096860; font-size: 20px; margin-block: 4px; }
.el-alert { margin-top: 10px; }
@media (max-width: 640px) {
  .el-form, .amounts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .decomposerKw, .ammoniaPrice { grid-column: auto; }
}
</style>
