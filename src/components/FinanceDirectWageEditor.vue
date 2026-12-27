<template>
  <section v-if="visible" class="finance-wage" :class="{ 'sheet-entry': sheetVersion }">
    <button v-if="sheetVersion" class="wage-link" type="button" aria-label="去补录直接人工工资"
      @click="load">去补录</button>
    <button v-else-if="!open" type="button" @click="load">补录或临时修正工资</button>
    <component v-if="open" :is="sheetVersion ? ElDialog : 'div'" v-bind="dialogOptions">
      <form :class="{ 'sheet-form': sheetVersion }" @submit.prevent="save">
        <strong>{{ productCode }} · {{ year }} 年直接人工工资</strong>
        <p v-if="loading">正在读取工资…</p>
        <template v-else-if="state">
          <p v-if="state.cmsAmount != null">当前 CMS 工资<span v-if="sheetVersion && state.cmsPeriod">（{{ state.cmsPeriod }}）</span> {{ state.cmsAmountText ?? state.cmsAmount }} 元/件。</p>
          <p v-if="state.correction?.active">当前财务临时修正为 {{ state.correction.amountText ?? state.correction.amountYuan }} 元/件。</p>
          <p v-else-if="state.correction && state.cmsAmount != null">上次临时修正已结束，核算采用当前 CMS 工资。</p>
          <p v-if="correcting">修正适用于本事业部同料号、同年度的报价。CMS 新金额生效后，下次核算自动采用 CMS。</p>
          <p v-else-if="sheetVersion">缺少 CMS 直接工资时，同料号、同年度的报价共用此金额。</p>
          <label>金额（元/件）<input ref="amountInput" :value="amount" @input="amount = $event.target.value"
            type="number" min="0" max="999999999999.999999" step="0.000001" required :disabled="saving"></label>
          <label>{{ sheetVersion ? '说明（已自动填写，可修改）' : '说明' }}
            <textarea v-model="note" maxlength="500" required rows="2" :disabled="saving"></textarea>
          </label>
          <p v-if="sheetVersion" class="wage-hint">保存后请重新核算。此版本仍保留原金额。</p>
        </template>
        <p v-if="error" role="alert">{{ error }}</p>
        <div class="wage-actions">
          <button v-if="state" type="submit" :disabled="saving || !amount.toString().trim() || !note.trim()">
            {{ saving ? '保存中…' : correcting && !sheetVersion ? '保存临时修正' : '保存补录' }}
          </button>
          <button type="button" :disabled="saving" @click="close">关闭</button>
        </div>
      </form>
    </component>
    <p v-if="message" role="status">{{ message }}</p>
  </section>
</template>

<script setup>
import { computed, ref, watch, onBeforeUnmount, nextTick } from 'vue'
import { ElDialog, ElMessage } from 'element-plus'
import { request } from '../api/http'
import { useUserStore } from '../store/modules/user'

const props = defineProps({ itemId: [Number, String], productCode: String, month: String, sheetVersion: String })
const user = useUserStore()
const year = computed(() => Number(props.month?.slice(0, 4)))
const visible = computed(() => props.itemId && props.productCode && !/^(MODEL|DRAWING|SPEC)[:#]/.test(props.productCode)
  && year.value && user.roles.some(role => ['finance_reviewer', 'bu_staff', 'admin'].includes(role))
  && user.permissions.some(permission => ['*:*:*', 'ingest:quote:list'].includes(permission)))
const open = ref(false), loading = ref(false), saving = ref(false), state = ref(null)
const correcting = computed(() => state.value?.cmsAmount != null || state.value?.correction?.active === true)
const amount = ref(''), note = ref(''), error = ref(''), message = ref('')
const amountInput = ref(null)
// 表格内用弹窗，原工作台和底稿继续在原位编辑，共用同一份表单。
const dialogOptions = computed(() => props.sheetVersion ? {
  modelValue: true, title: '补录直接人工工资', width: 'min(460px, 94vw)', appendToBody: true,
  closeOnClickModal: false, closeOnPressEscape: !saving.value, showClose: !saving.value, onClose: close,
} : {})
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
    note.value = props.sheetVersion ? `从成本表 ${props.sheetVersion} 补录直接人工工资` : current?.note ?? ''
    if (props.sheetVersion) nextTick(() => amountInput.value?.select())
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
    if (props.sheetVersion) ElMessage.success('直接人工工资已保存，重新核算本产品后生效。此版本保留原金额。')
    else message.value = '直接人工工资已保存。点击“核算本产品”可生成采用最新工资的结果。'
  } catch (e) { if (id === sequence) error.value = e.message || '保存补录失败' }
  finally { if (id === sequence) saving.value = false }
}
watch(() => [props.itemId, props.productCode, props.month, props.sheetVersion, user.businessUnitType, user.userId, visible.value], close)
onBeforeUnmount(close)
</script>

<style scoped>
.finance-wage { margin: 10px 0; font-size: 14px; }
form { max-width: 32rem; padding: 12px; border: 1px solid #cbd9e6; border-radius: 4px; }
label { display: grid; gap: 4px; margin: 10px 0; }
button, input, textarea { padding: 6px 9px; border: 1px solid #a9bacc; border-radius: 4px; background: white; }
button { margin-right: 6px; color: #2465a2; cursor: pointer; }
[role=alert] { color: #a12828; }
.sheet-entry { display: inline; margin: 0; font: inherit; }
.wage-link { margin: 0; padding: 0 4px; border: 0; background: transparent; color: #1262a3; text-decoration: underline; font: inherit; }
.sheet-form { padding: 0; border: 0; line-height: 1.55; }
.sheet-form p { margin: 6px 0; }
.sheet-form label { margin: 14px 0; color: #303133; }
.sheet-form input, .sheet-form textarea { min-width: 0; font: inherit; resize: vertical; }
.sheet-form .wage-hint { color: #506078; }
.sheet-form .wage-actions { display: flex; justify-content: flex-end; align-items: center; gap: 10px; margin-top: 20px; }
.sheet-form button { padding: 7px 16px; margin: 0; font-size: 14px; }
.sheet-form button[type="submit"] { color: white; background: #1767bd; border-color: #1767bd; }
.sheet-form button:disabled { cursor: not-allowed; opacity: .55; }
@media print { .sheet-entry { display: none; } }
</style>
