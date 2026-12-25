<template>
  <el-dialog :model-value="true" title="导入年度定额" width="min(760px, 96vw)" top="7vh"
    :close-on-click-modal="false" :close-on-press-escape="!busy" :show-close="!busy" @close="emit('close')">
    <p>请上传「{{ furnaceNames[type] }}」的定额模板。同一生效年月更新原记录，其他月份和炉型保留。</p>
    <input ref="picker" type="file" accept=".xlsx" hidden @change="choose" />
    <el-button :disabled="busy" @click="picker.click()">{{ file ? '重新选择' : '选择 Excel 文件' }}</el-button>
    <span>{{ file?.name }}</span>
    <el-button v-if="error && file" link type="primary" :disabled="busy" @click="preview">重新预览</el-button>
    <el-alert v-if="error" :title="error" type="error" show-icon :closable="false" />
    <p v-if="checking">正在读取年度定额…</p>
    <section v-if="plan">
      <p v-if="!changes">全部年度与现有数据一致，无需导入。</p>
      <details v-for="row in plan.rows" :key="row.row">
        <summary>
          <strong>{{ quotaMonth(row.next) }}</strong>　{{ actions[row.action] }}　原表第 {{ row.row }} 行
          <span>电费 {{ row.next.electricityShift }} 元/班　液氨 {{ row.next.ammoniaShift }} 元/班　上浮 {{ row.next.upliftPercent }}%</span>
        </summary>
        <QuotaDetails :quota="row.next" :previous="row.action === 'UPDATE' ? row.previous.quota : null" />
      </details>
    </section>
    <template #footer>
      <el-button :disabled="busy" @click="emit('close')">关闭</el-button>
      <el-button type="primary" :disabled="!changes || checking" :loading="saving" @click="confirm">确认导入</el-button>
    </template>
  </el-dialog>
</template>
<script setup>
import { computed, ref, shallowRef } from 'vue'
import { ElMessage } from 'element-plus'
import { uploadQuotas } from '../../api/furnaceQuotas'
import { quotaMonth, furnaceNames } from '../../utils/furnaceQuotas'
import QuotaDetails from './QuotaDetails.vue'

const props = defineProps({ type: { type: String, required: true } })
const emit = defineEmits(['close', 'saved'])
const picker = ref(null), file = shallowRef(null), plan = shallowRef(null)
const checking = ref(false), saving = ref(false), error = ref('')
const busy = computed(() => checking.value || saving.value)
const changes = computed(() => plan.value?.rows.some(row => row.action !== 'UNCHANGED'))
const actions = { INSERT: '新增', UPDATE: '更新', UNCHANGED: '未变化' }
function choose(event) {
  const chosen = event.target.files[0]
  event.target.value = ''
  if (!chosen || busy.value) return
  file.value = chosen
  preview()
}
async function preview() {
  checking.value = true
  plan.value = null
  error.value = ''
  try { plan.value = await uploadQuotas(props.type, file.value) }
  catch (e) { error.value = e.message }
  finally { checking.value = false }
}
async function confirm() {
  if (busy.value || !changes.value) return
  saving.value = true
  try {
    const data = await uploadQuotas(props.type, file.value, plan.value.fingerprint)
    ElMessage.success('新增 ' + data.inserted + ' 条，更新 ' + data.updated + ' 条，未变化 ' + data.unchanged + ' 条')
    emit('saved')
  } catch (e) {
    error.value = e.message
    plan.value = null
  } finally { saving.value = false }
}
</script>
<style scoped>
p { margin: 0 0 14px; line-height: 1.7; }
span { margin-left: 10px; overflow-wrap: anywhere; }
section, .el-alert { margin-top: 16px; }
section { max-height: 55vh; overflow: auto; }
details { border-top: 1px solid #dae5ed; }
summary { cursor: pointer; padding: 12px 5px; line-height: 1.8; }
summary span { color: #096860; float: right; font-variant-numeric: tabular-nums; }
@media (max-width: 650px) { summary span { float: none; display: block; } }
</style>
