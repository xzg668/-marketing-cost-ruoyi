<template>
  <el-button type="primary" plain size="small" :disabled="disabled || !available" @click="open">
    引用历史用量
  </el-button>
  <el-dialog v-model="visible" title="引用历史用量" width="min(880px, 95vw)" append-to-body destroy-on-close>
    <section class="usage-history">
      <p>按来源产品的每份用量带入两项，覆盖当前输入。请核对后保存，单价沿用本单。</p>
      <div class="tools">
        <el-input v-model="keyword" placeholder="搜索成品料号或型号" aria-label="搜索成品料号或型号"
          :disabled="loading" clearable />
        <span v-if="!error && !loading" role="status">共 {{ matches.length }} 组</span>
      </div>
      <div class="records" :aria-busy="loading">
        <table>
          <thead>
            <tr>
              <th scope="col">成品料号</th>
              <th scope="col">型号</th>
              <th scope="col">核算月</th>
              <th v-for="(part, i) in parts" :key="part.materialNo" scope="col" class="amount">
                {{ part.model }}<small>{{ part.materialNo }} · {{ units[i] }}</small>
              </th>
              <th scope="col" class="action">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading"><td colspan="6" class="notice">正在查询历史用量…</td></tr>
            <tr v-else-if="error">
              <td colspan="6" class="notice" role="alert">{{ error }} <el-button link type="primary" @click="open">重试</el-button></td>
            </tr>
            <tr v-else-if="!matches.length">
              <td colspan="6" class="notice">{{ keyword.trim() ? '没有匹配的成品料号或型号' : '未找到同时使用这两个料号的历史用量，可返回手动填写。' }}</td>
            </tr>
            <tr v-for="(choice, index) in matches" :key="index">
              <td>{{ choice.productCode || '—' }}</td>
              <td>{{ choice.productModel || '—' }}</td>
              <td>{{ choice.accountingMonth }}</td>
              <td v-for="part in parts" :key="part.materialNo" class="amount">{{ choice.quantities[part.materialNo] }}</td>
              <td class="action">
                <el-button type="primary" link :disabled="disabled" @click="apply(choice)">带入</el-button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <template #footer><el-button @click="visible = false">取消</el-button></template>
  </el-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { fetchRecipeUsageHistory } from '../../api/technicalDataTasks'

const props = defineProps({
  productId: Number, row: Object, state: Object, parts: Array, units: Array, disabled: Boolean,
})
const emit = defineEmits(['apply'])
const visible = ref(false), loading = ref(false), error = ref(''), keyword = ref(''), choices = ref([])
const available = computed(() => props.parts.every((part, index) => part.materialNo && props.units[index])
  && props.parts[0].materialNo !== props.parts[1].materialNo)
const matches = computed(() => {
  const term = keyword.value.trim().toLowerCase()
  return term ? choices.value.filter(choice => [choice.productCode, choice.productModel]
    .some(value => value?.toLowerCase().includes(term))) : choices.value
})
const params = computed(() => ({
  expectedVersion: props.state.expectedVersion,
  firstMaterial: props.parts[0].materialNo,
  secondMaterial: props.parts[1].materialNo,
  ...(props.row.hierarchy ? { hierarchy: props.row.hierarchy } : {
    sourceVersionId: props.state.source.sourceVersionId,
    sourceFingerprint: props.state.source.fingerprint,
    sourceNodeId: props.row.sourceNodeId,
  }),
}))
// 切换行、版本或选料后，旧请求不能覆盖当前的选择。
let request = 0
watch(() => JSON.stringify([props.productId, params.value, props.units]), () => {
  request++
  visible.value = false
})
async function open() {
  if (!available.value || props.disabled) return
  const current = ++request
  visible.value = true
  loading.value = true
  choices.value = []
  error.value = ''
  keyword.value = ''
  try {
    const rows = await fetchRecipeUsageHistory(props.productId, params.value)
    if (current === request) choices.value = rows
  } catch (e) {
    if (current === request) error.value = e.message || '历史用量查询失败，可返回手动填写。'
  } finally {
    if (current === request) loading.value = false
  }
}
function apply(choice) {
  emit('apply', choice)
  visible.value = false
}
</script>

<style scoped>
.usage-history p { margin: 0 0 14px; color: var(--el-text-color-regular); line-height: 1.6; }
.tools { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.tools .el-input { width: min(310px, 72%); }
.tools span { color: var(--el-text-color-secondary); white-space: nowrap; }
.records { overflow: auto; max-height: min(48vh, 440px); border: 1px solid var(--el-border-color-lighter); border-radius: 5px; }
.records table { border-spacing: 0; width: 100%; min-width: 690px; font-variant-numeric: tabular-nums; }
th, td { text-align: left; padding: 10px 12px; }
th { position: sticky; top: 0; z-index: 1; color: var(--el-text-color-primary); background: var(--el-fill-color-light); }
th small { display: block; margin-top: 4px; color: var(--el-text-color-regular); font-weight: normal; }
td { border-top: 1px solid var(--el-border-color-lighter); }
td:nth-child(-n+2), th.amount { overflow-wrap: anywhere; max-width: 190px; }
td:nth-child(3), td.amount, th small { white-space: nowrap; }
.amount { text-align: right; }
.action, .notice { text-align: center; }
.action { width: 46px; }
.notice { height: 86px; color: var(--el-text-color-regular); }
tbody tr:hover { background: var(--el-fill-color-lighter); }
</style>
