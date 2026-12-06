<template>
  <section v-if="visible" class="finance-wage">
    <button v-if="!open" type="button" @click="load">补录或临时修正工资</button>
    <form v-else @submit.prevent="save">
      <strong>{{ productCode }} · {{ year }} 年直接人工工资</strong>
      <p v-if="loading">正在读取工资…</p>
      <template v-else-if="state">
        <p v-if="state.cmsAmount != null">当前 CMS 工资 {{ state.cmsAmountText ?? state.cmsAmount }} 元/件。</p>
        <p v-if="state.correction?.active">当前财务临时修正为 {{ state.correction.amountText ?? state.correction.amountYuan }} 元/件。</p>
        <p v-else-if="state.correction && state.cmsAmount != null">上次临时修正已结束，核算采用当前 CMS 工资。</p>
        <p v-if="correcting">修正适用于本事业部同料号、同年度的报价。CMS 新金额生效后，下次核算自动采用 CMS。</p>
        <label>金额（元/件）<input :value="amount" @input="amount = $event.target.value" type="number" min="0" max="999999999999.999999" step="0.000001" required :disabled="saving"></label>
        <label>说明<textarea v-model="note" maxlength="500" required rows="2" :disabled="saving"></textarea></label>
        <button type="submit" :disabled="saving || !amount.toString().trim() || !note.trim()">{{ saving ? '保存中…' : correcting ? '保存临时修正' : '保存补录' }}</button>
      </template>
      <button type="button" :disabled="saving" @click="close">关闭</button>
      <p v-if="error" role="alert">{{ error }}</p>
    </form>
    <p v-if="message" role="status">{{ message }}</p>
  </section>
</template>
<script setup>
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { request } from '../api/http'
import { useUserStore } from '../store/modules/user'
const props = defineProps({ itemId: [Number,String], productCode: String, month: String })
const user = useUserStore()
const year = computed(() => Number(props.month?.slice(0, 4)))
const visible = computed(() => props.itemId && props.productCode && !/^(MODEL|DRAWING|SPEC)[:#]/.test(props.productCode)
  && year.value && user.roles.some(role => ['finance_reviewer', 'bu_staff', 'admin'].includes(role)))
const open = ref(false), loading = ref(false), saving = ref(false), state = ref(null)
const correcting = computed(() => state.value?.cmsAmount != null || state.value?.correction?.active === true)
const amount = ref(''), note = ref(''), error = ref(''), message = ref('')
let sequence = 0
function close() { sequence++; open.value = false; loading.value = false; saving.value = false; state.value = null; error.value = ''; message.value = '' }
function call(options = {}) {
  return request(`/api/v1/quote-items/${encodeURIComponent(props.itemId)}/finance-direct-wage`, {
    params: { productCode: props.productCode, year: year.value }, suppressErrorToast: true, ...options,
  })
}
async function load() {
  close()
  const id = sequence
  open.value = true; loading.value = true
  try {
    const result = await call()
    if (id !== sequence) return
    state.value = result
    const current = correcting.value ? (result.correction?.active ? result.correction : null) : result.entry
    amount.value = current?.amountText ?? current?.amountYuan ?? ''
    note.value = current?.note ?? ''
  } catch (e) { if (id === sequence) error.value = e.message || '读取工资失败' }
  finally { if (id === sequence) loading.value = false }
}
async function save() {
  if (saving.value || !state.value) return
  const id = sequence
  saving.value = true; error.value = ''
  try {
    const source = state.value
    const body = { amount: String(amount.value), note: note.value.trim(), expectedRevision: source.entry?.revision ?? 0 }
    if (correcting.value) {
      body.expectedRevision = source.correction?.revision ?? 0
      body.expectedCmsAmount = source.cmsAmountText ?? source.cmsAmount
      body.expectedCmsChangeId = source.cmsChangeId
    }
    await call({ method: 'POST', body })
    if (id !== sequence) return
    close()
    message.value = '直接人工工资已保存。点击“核算本产品”可生成采用最新工资的结果。'
  } catch (e) { if (id === sequence) error.value = e.message || '保存补录失败' }
  finally { if (id === sequence) saving.value = false }
}
watch(() => [props.itemId, props.productCode, props.month, user.businessUnitType, user.userId], close)
onBeforeUnmount(close)
</script>
<style scoped>
.finance-wage { margin: 10px 0; font-size: 14px; }
form { max-width: 32rem; padding: 12px; border: 1px solid #cbd9e6; border-radius: 4px; }
label { display: grid; gap: 4px; margin: 10px 0; }
button, input, textarea { padding: 6px 9px; border: 1px solid #a9bacc; border-radius: 4px; background: white; }
button { margin-right: 6px; color: #2465a2; cursor: pointer; }
[role=alert] { color: #a12828; }
</style>
