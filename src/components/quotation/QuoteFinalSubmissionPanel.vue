<template>
  <section class="final-submission" aria-label="成本提交" :aria-busy="loading || sending">
    <div class="submission-summary">
      <strong v-if="requiresProductSelection(state)">已核算 {{ state.readyProducts }} / {{ totalProducts }}　已提交 {{ submittedCount }} / {{ totalProducts }}</strong>
      <strong v-else>已核算 {{ state?.readyProducts ?? '—' }} / {{ totalProducts }}</strong>
      <span v-if="message" class="submission-message" :class="{ 'is-warning': error || state?.canHandle && state?.error || state?.status === 'UNKNOWN' }" role="status">{{ message }}</span>
      <span v-if="state?.canHandle" class="submission-reminder">{{ COST_SUBMISSION_REMINDER }}</span>
    </div>
    <el-button v-if="canResubmit(state)" type="primary" :loading="sending" :disabled="loading || awaitingCost" @click="$emit('submit')">
      再次提交 OA
    </el-button>
    <el-tag v-else-if="state?.status === 'SUBMITTED' || state?.status === 'COMPLETED'" type="success">{{ buttonLabel }}</el-tag>
    <el-button v-else-if="state?.canHandle" type="primary" :loading="sending" :disabled="awaitingCost" @click="$emit('submit')">
      {{ buttonLabel }}
    </el-button>
    <el-tag v-else-if="state && !loading" type="info">仅查看</el-tag>
  </section>
</template>
<script setup>
import { computed } from 'vue'
import { awaitingNewCosts, canResubmit, COST_SUBMISSION_REMINDER, requiresProductSelection } from '../../composables/useQuoteFinalSubmission.js'
const props = defineProps({ state: Object, totalProducts: Number, loading: Boolean, sending: Boolean, error: String })
defineEmits(['submit'])
const submittedCount = computed(() => props.state?.costs.filter(row => row.submittedDivisions != null).length || 0)
const awaitingCost = computed(() => awaitingNewCosts(props.state))
const buttonLabel = computed(() => props.sending ? '正在提交…' : props.state?.status === 'SUBMITTED' ? '已提交 OA' : props.state?.status === 'COMPLETED' ? '流程已完成' : '确认成本并提交 OA')
const message = computed(() => {
  if (props.error) return props.error
  if (props.loading) return ''
  const state = props.state
  if (!state) return ''
  if (awaitingCost.value && (state.canHandle || canResubmit(state))) return '请先点「整单核算」，再勾选本人负责的产品提交 OA。'
  if (canResubmit(state) && state.repricing) {
    const previous = state.costs.some(row => row.submittedDivisions == null
      && state.repricing.previousItemIds.includes(row.itemId) && state.resubmittableItemIds.includes(row.itemId))
    return state.error || `请勾选本人负责的产品，按 ${state.periodMonth} 的成本提交。` + (previous ? '上期已交的产品需再次勾选。' : '')
  }
  if (canResubmit(state)) return state.status === 'PARTIAL'
    ? '可勾选本人已提交的产品和漏选的产品一起提交。已提交的沿用原成本。'
    : '可勾选本人已提交的产品，沿用原成本再次提交。'
  if (state.status === 'SUBMITTED' || state.status === 'COMPLETED') return ''
  if (state.error && (!state.canHandle || requiresProductSelection(state))) return state.error
  if (state.personalSelection && state.canHandle) return '请勾选本人负责的产品，逐行选择成本有效期'
  if (state.multiDivision && state.currentDivisions.length) return state.nextQuoters.length
    ? '提交后转交给' + state.nextQuoters.join('、') : '请核对剩余产品，提交后整单进入 OA 审批'
  if (state.status === 'PENDING') return '提交处理中，若长时间未返回，请核实 OA 结果'
  if (state.status === 'UNKNOWN') return state.error || 'OA 提交结果待确认，请核实原流程'
  if (state.status === 'REJECTED' || state.status === 'NOT_SENT') return state.error || '上次提交未成功，核对后可重新提交'
  if (state.status === 'RETURNED') return state.canConfirm
    ? '可确认现有成本并再次提交，也可重新核算'
    : state.error || '请完成缺失的成本后再提交'
  // 未核算的产品由进度和明细状态说明；全部核算后仍不能提交时保留具体原因。
  return state.readyProducts === props.totalProducts ? state.error || '' : ''
})
</script>
<style scoped>
.final-submission { position: sticky; bottom: 0; z-index: 10; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 12px 20px; margin-top: 12px; border: 1px solid #dfe6ee; border-radius: 6px; background: #fff; }
.submission-summary { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 16px; min-width: 0; font-size: 13px; color: #606266; }
.submission-summary strong { color: #303133; font-size: 14px; white-space: nowrap; }
.submission-message.is-warning, .submission-reminder { color: #995000; }
.submission-reminder { flex-basis: 100%; line-height: 1.5; }
.final-submission > .el-button { flex-shrink: 0; }
@media (max-width: 640px) { .final-submission { flex-wrap: wrap; gap: 12px; } }
</style>
