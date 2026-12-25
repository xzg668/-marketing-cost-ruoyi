<template>
  <el-dialog :model-value="true" :title="title + ' · ' + furnaceNames[type]" width="min(530px, 96vw)"
    :close-on-click-modal="false" :close-on-press-escape="!saving" :show-close="!saving" @close="emit('close')">
    <el-form :model="form" label-position="top" :disabled="saving" @submit.prevent="save">
      <div class="pair">
        <el-form-item label="年度" required>
          <el-input v-model.trim="form.year" :disabled="mode !== 'new'" aria-label="年度" maxlength="4" inputmode="numeric" />
        </el-form-item>
        <el-form-item label="生效月份" required>
          <el-select v-model="form.effectiveMonth" :disabled="mode === 'edit'" aria-label="生效月份">
            <el-option v-for="month in 12" :key="month" :value="month" :label="month + ' 月'" :disabled="used.includes(month)" />
          </el-select>
        </el-form-item>
      </div>
      <p v-if="mode === 'adjust'">从所选月份执行新定额，之前月份保留原价。</p>
      <p v-else-if="mode === 'edit'">修改本期原值会影响该期间的重新核算。年中调价请用“年中调整”。</p>
      <div class="pair">
        <el-form-item v-for="field in charges" :key="field.key" :label="field.name" required>
          <el-input v-model.trim="form[field.key]" inputmode="decimal" :aria-label="field.name" maxlength="24" placeholder="请输入">
            <template #append>元/班</template>
          </el-input>
        </el-form-item>
      </div>
      <el-form-item label="上浮比例" required>
        <el-input v-model.trim="form.upliftPercent" aria-label="上浮比例" inputmode="decimal" maxlength="14" placeholder="例如 5">
          <template #append>%</template>
        </el-input>
      </el-form-item>
      <el-form-item label="备注">
        <el-input v-model="form.remark" aria-label="备注" type="textarea" :rows="2" placeholder="可填写调整原因" maxlength="500" />
      </el-form-item>
      <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon />
    </el-form>
    <template #footer>
      <el-button :disabled="saving" @click="emit('close')">取消</el-button>
      <el-button type="primary" :loading="saving" @click="save">保存</el-button>
    </template>
  </el-dialog>
</template>
<script setup>
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { saveQuota } from '../../api/furnaceQuotas'
import { newQuota, furnaceNames, quotaMonth } from '../../utils/furnaceQuotas'

const props = defineProps({ type: String, rows: Array, entry: Object, mode: String })
const emit = defineEmits(['close', 'saved'])
const title = { new: '新增年度定额', adjust: '年中调整', edit: '修改定额' }[props.mode]
const charges = [{ key:'ammoniaShift', name:'液氨' }, { key:'electricityShift', name:'电费' }]
const form = ref(props.entry ? { ...props.entry.quota } : newQuota(props.rows, props.type))
const error = ref(''), saving = ref(false)
const used = computed(() => props.rows.map(r => r.quota)
  .filter(q => q.year === form.value.year).map(q => q.effectiveMonth))
if (props.mode === 'adjust') {
  form.value.remark = ''
  form.value.effectiveMonth = Array.from({ length: 11 }, (_, i) => i + 2).find(m => !used.value.includes(m))
}

async function save() {
  if (saving.value) return
  const data = form.value
  if (!/^[1-9]\d{3}$/.test(data.year)) return error.value = '请输入四位年度'
  if (!data.effectiveMonth) return error.value = '请选择生效月份'
  if (props.mode === 'new' && used.value.length) return error.value = '本年度已有定额，请选择修改或年中调整'
  if (props.mode !== 'edit' && used.value.includes(data.effectiveMonth)) return error.value = '此生效月份已有定额'
  for (const field of [...charges, { key:'upliftPercent', name:'上浮比例' }]) {
    if (!/^(?:\d+(?:\.\d{0,6})?|\.\d{1,6})$/.test(data[field.key] ?? '')) {
      error.value = field.name + '请填写非负数，最多 6 位小数'
      return
    }
  }
  saving.value = true
  try {
    await saveQuota(data, props.mode === 'edit' ? props.entry.revision : null)
    ElMessage.success(quotaMonth(data) + ' 起的定额已保存')
    emit('saved', quotaMonth(data))
  } catch (e) { error.value = e.message }
  finally { saving.value = false }
}
</script>
<style scoped>
.pair { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px }
p { color:#576e81; margin:0 0 18px; line-height:1.6 }
@media (max-width:480px) { .pair { grid-template-columns:1fr; gap:0 } }
</style>
