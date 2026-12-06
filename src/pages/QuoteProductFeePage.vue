<template>
  <section class="product-fee-page">
    <h1>{{ feeName || '新品费用' }}补录</h1>
    <p>{{ route.params.oaNo }} · 产品行 {{ route.params.itemId }} · 核算月 {{ route.query.pricingMonth }} · 元/件</p>
    <p v-if="loading" role="status">正在读取办理状态…</p>
    <el-alert v-if="error" :title="error" type="warning" :closable="false" />
    <TechnicalDataProductEditor v-if="editorOpen" :key="route.fullPath" :task-id="access.taskId"
      :product-fee-scope="feeScope" :admin-direct="access.adminDirect === true" @close="afterEditor" />
    <template v-else-if="access?.available">
      <p v-if="access.action === 'REQUEST'">开始后可在本产品的技术资料中填写四项单件费用。</p>
      <p v-else-if="access.action === 'DISPATCH'">请为当前产品的产品资料分派补录人。</p>
      <p v-else-if="access.action === 'EFFECTIVE'">产品资料已生效。重新核算本产品后，新成本版本将采用生效的费用。</p>
      <p v-else-if="access.action === 'VIEW'">{{ access.reason || '可在补录工作台查看本产品的办理进度。' }}</p>
      <div class="fee-actions">
        <el-button v-if="access.action === 'REQUEST'" type="primary" :loading="loading" @click="start">开始补录</el-button>
        <el-button v-if="access.action === 'EDIT' && access.taskId && access.productId" :disabled="loading" @click="editorClosed = false">继续填写</el-button>
        <el-button v-if="['DISPATCH','VIEW','EFFECTIVE','EDIT'].includes(access.action)" :disabled="loading"
          @click="router.push(feeTechnicalLocation(feeScope, access.action))">{{ access.action === 'DISPATCH' ? '分派当前产品' : access.action === 'VIEW' && access.taskId ? '查看原技术资料任务' : '查看产品办理进度' }}</el-button>
        <el-button v-if="access.action === 'EFFECTIVE' && access.canRecalculate" type="primary" :disabled="loading || returning"
          @click="recalculate">返回并核算本产品</el-button>
      </div>
    </template>
    <el-button v-if="!editorOpen && !loading && target" link @click="reload">刷新办理状态</el-button>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { fetchQuoteProductFees, requestQuoteProductFees } from '../api/quoteRequests'
import TechnicalDataProductEditor from '../components/technical-data/TechnicalDataProductEditor.vue'
import { useProductFeeEntry } from '../composables/useProductFeeEntry'
import { productFeeNames } from '../utils/jjbSheet'
import { useUserStore } from '../store/modules/user'
import { feeActorKey, feeEntryRoute, returnForFeeCosting, feeTechnicalLocation } from '../utils/quoteProductFeeEntry'

const route = useRoute(), router = useRouter()
const identity = computed(() => ({
  oaNo: route.params.oaNo, oaFormItemId: route.params.itemId,
  pricingMonth: route.query.pricingMonth, versionId: route.query.versionId,
}))
const feeName = computed(() => Object.hasOwn(productFeeNames, route.params.feeCode) ? productFeeNames[route.params.feeCode] : '')
const target = computed(() => feeEntryRoute(identity.value, route.params.feeCode))
const user = useUserStore(), returning = ref(false)
const { access, loading, error, start, reload } = useProductFeeEntry(target, fetchQuoteProductFees, requestQuoteProductFees)
const feeScope = computed(() => ({ ...identity.value, feeCode: route.params.feeCode, taskId: access.value?.taskId, productId: access.value?.productId }))
const editorClosed = ref(false)
const editorOpen = computed(() => !editorClosed.value && access.value?.available && access.value?.action === 'EDIT' && access.value.taskId && access.value.productId)
watch(target, () => { editorClosed.value = false }, { flush: 'sync' })
async function recalculate() {
  if (returning.value || loading.value || !access.value?.available || access.value.action !== 'EFFECTIVE' || !access.value.canRecalculate) return
  returning.value = true
  try { await returnForFeeCosting(router, identity.value, feeActorKey(user)) }
  finally { returning.value = false }
}
function afterEditor() {
  editorClosed.value = true
  reload()
}
</script>

<style scoped>
.product-fee-page { padding:20px 24px; color:#344256; }
.product-fee-page h1 { font-size:22px; margin:0 0 8px; }
.product-fee-page > p { color:#606266; }
.fee-actions { display:flex; flex-wrap:wrap; gap:8px; margin:16px 0; }
</style>
