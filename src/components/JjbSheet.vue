<template>
  <section class="jjb-sheet" :class="{ 'is-trial': inTrial }" :data-version-id="sheet.identity.versionId">
    <JjbTrialBar v-if="trial.available" :trial="trial" @locate="locateTrialInput" />
    <p v-if="trial.printNotice" class="trial-print-notice">{{ trial.printNotice }}</p>
    <div v-for="warning in sheet.warnings" :key="warning" class="jjb-warning" role="note">{{ warning }}</div>
    <div ref="viewport" class="jjb-scroll">
      <table ref="table" class="jjb-table" aria-label="产品成本计算一览表">
        <colgroup><col v-for="(column, index) in jjbColumns" :key="column[0]" :style="{ width: `${jjbColumnWidths[index] / totalWidth * 100}%` }" /></colgroup>
        <thead>
          <tr class="jjb-title"><th :colspan="jjbColumns.length"><h2>产品成本计算一览表{{ inTrial ? '（财务试算版）' : '' }}</h2></th></tr>
          <tr v-for="(header, index) in headers" :key="index" class="jjb-header" :style="{ height: `${header.height}px` }">
            <td v-for="cell in header.cells" :key="cell.column" :colspan="cell.colspan" :class="{ 'header-label': cell.label }" :title="cell.value">{{ cell.value }}</td>
          </tr>
          <tr class="jjb-columns"><th v-for="column in jjbColumns" :key="column[0]" scope="col">{{ column[1] }}</th></tr>
        </thead>
        <tbody v-for="group in groups" :key="group.code" :data-section="group.code">
          <tr v-for="(row, index) in group.rows" :key="row.key" :data-row-key="row.key" :data-row-code="row.code" :data-kind="row.kind" :class="[`kind-${row.kind.toLowerCase()}`, { 'summary-row': row.code === 'MANUFACTURE_COST', 'multi-price-material': row.multiPriceSource }]">
            <td v-for="cell in sheetRowCells(row, group, index)" :key="cell.column" :colspan="cell.colspan" :rowspan="cell.rowspan" :data-column="cell.key" :class="{ numeric: numericColumns.has(cell.key), 'side-label': cell.label, 'changed-weight': cell.changedWeight }" :title="cell.title ?? (cell.key === 'amount' ? rowBasis(row) || cell.value : cell.value)">
              <label v-if="inTrial && cell.column === 3 && trialRateField(row)" class="trial-rate">
                <input :aria-label="row.code === 'LOSS' ? '净损失率' : row.name + '率'" inputmode="decimal"
                  :value="trial.draft[trialRateField(row)]" autocomplete="off"
                  @input="trial.edit(trialRateField(row), $event.target.value.trim())" @keydown.enter.prevent="trial.calculate" />
                <span>%</span>
              </label>
              <select v-else-if="inTrial && row.kind === 'PROPERTY' && cell.column === 2" aria-label="产品属性"
                class="trial-property" :value="trial.draft.productProperty" @change="trial.edit('productProperty', $event.target.value)">
                <option v-if="!attributes.includes(sheet.header.productProperty)" :value="sheet.header.productProperty ?? ''">{{ sheet.header.productProperty || '沿用原属性' }}</option>
                <option v-for="item in attributes" :key="item" :value="item">{{ item }}</option>
              </select>
              <template v-else-if="inTrial && cell.column === 2 && row.code === 'SALES_EXP' && row.remark?.includes('（OEM）')">{{ cell.value }}（OEM）</template>
              <template v-else-if="inTrial && group.code === 'THREE_EXPENSES' && row.kind === 'SUBTOTAL' && cell.column === 3">{{ rowBasis(row) }}</template>
              <template v-else-if="inTrial">{{ cell.key === 'amount' ? savedMoney(row.amount) : cell.value }}</template>
              <button v-else-if="cell.key === 'code' && row.code && ['PART', 'HOUSEHOLD', 'EXPLANATION'].includes(row.kind)" class="jjb-trace-link" type="button" :aria-label="`查看 ${row.code} 的核算底稿`" @click="$emit('trace', row)">{{ cell.value }}</button>
              <button v-else-if="cell.key === 'amount' && row.amount != null" class="jjb-trace-link" type="button" @click="$emit('trace', row)">{{ savedMoney(row.amount) }}</button>
              <button v-else-if="cell.key === 'name' && row.multiPriceSource && canEditShape" class="jjb-trace-link" type="button"
                :aria-label="`修改 ${row.code} 的本次报价形态`" @click="$emit('edit-shape', row)">{{ cell.value }}</button>
              <button v-else-if="cell.productFeeCode && feeAccess" type="button" class="jjb-fee-link"
                :aria-label="`补录${row.name}（元/件）`" @click="openProductFee(cell.productFeeCode)">补录</button>
              <FinanceDirectWageEditor v-else-if="cell.directWage && wageVersion" :key="sheet.identity.versionId"
                :item-id="sheet.identity.oaFormItemId" :product-code="sheet.identity.productCode"
                :month="sheet.identity.pricingMonth" :sheet-version="wageVersion" />
              <template v-else>{{ cell.value }}</template>
            </td>
          </tr>
        </tbody>
        <tbody class="jjb-totals">
          <tr v-for="total in totals" :key="total.key" :data-total="total.key">
            <th colspan="3" scope="row">{{ total.name }}</th><td></td><td></td><td></td>
            <td class="numeric" data-column="amount"><template v-if="inTrial">{{ savedMoney(total.amount) }}</template><button v-else class="jjb-trace-link total-link" type="button" :aria-label="`查看${total.name}的计算明细`" @click="$emit('trace', total)">{{ savedMoney(total.amount) || '历史未记录' }}</button></td>
            <td v-for="column in 9" :key="column">{{ column === 8 && total.amount == null ? '历史未记录' : '' }}</td>
          </tr>
          <tr class="jjb-note"><td :colspan="jjbColumns.length">成本版本：{{ sheet.identity.versionNo || sheet.identity.costRunNo }}；核算月份：{{ sheet.identity.pricingMonth }}。金额为元/件；<template v-if="inTrial">财务试算仅供分析，单价和用量沿用上述版本，未修改正式成本。</template><template v-else>产品属性系数已包含在保存金额中。{{ sheet.header.descriptionBasis }}</template></td></tr>
        </tbody>
      </table>
    </div>
    <FixedTableScrollbar :viewport="viewport" :content="table" />
  </section>
</template>
<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { accountToken } from '../utils/accountSession.js'
import { exportJjbTrial, fetchQuoteProductFees, previewJjbTrial } from '../api/quoteRequests'
import { trialRateField, useJjbTrial } from '../composables/useJjbTrial'
import JjbTrialBar from './JjbTrialBar.vue'
import { useProductFeeAccess } from '../composables/useProductFeeAccess'
import { feeEntryRoute, feeEntryScope } from '../utils/quoteProductFeeEntry'
import FinanceDirectWageEditor from './FinanceDirectWageEditor.vue'
import FixedTableScrollbar from './FixedTableScrollbar.vue'
import { jjbColumns, jjbColumnWidths, sheetHeaderRows, sheetGroups, sheetRowCells, savedMoney, rowBasis, sheetTotals } from '../utils/jjbSheet'
const props = defineProps({ sheet: { type: Object, required: true }, canEditShape: Boolean, canSupplementFees: Boolean })
const viewport = ref(null), table = ref(null)
const emit = defineEmits(['trace', 'edit-shape', 'trial-mode'])
const attributes = ['标准品', '非标品', '定制品']
const trial = reactive(useJjbTrial(() => props.sheet, {
  preview: previewJjbTrial, download: exportJjbTrial, account: accountToken,
}))
const inTrial = computed(() => trial.active)
watch(inTrial, enabled => emit('trial-mode', enabled), { flush: 'sync' })
onBeforeUnmount(() => { if (inTrial.value) emit('trial-mode', false) })
function locateTrialInput() {
  const input = viewport.value?.querySelector('.trial-rate input')
  input?.scrollIntoView({ block: 'center', inline: 'nearest' })
  input?.focus({ preventScroll: true })
}
const router = useRouter()
const feeAccess = useProductFeeAccess(() => props.canSupplementFees, () => props.sheet.identity, fetchQuoteProductFees)
// 报价及版本须与当前页面一致，工资权限由工资编辑器独立判断。
const wageVersion = computed(() => {
  const id = props.sheet.identity
  if (!props.canSupplementFees || !feeEntryScope(id) || !['SUCCESS', 'CONFIRMED'].includes(id.status)) return ''
  return id.versionNo || id.costRunNo
})
function openProductFee(feeCode) {
  const target = feeEntryRoute(props.sheet.identity, feeCode)
  if (feeAccess.value && target) router.push(target)
}
const headers = computed(() => sheetHeaderRows(trial.display))
const groups = computed(() => sheetGroups(trial.display))
const totals = computed(() => sheetTotals(trial.display))
const totalWidth = jjbColumnWidths.reduce((sum, width) => sum + width, 0)
const numericColumns = new Set(['unitPrice', 'quantity', 'amount', 'grossWeight', 'netWeight', 'rawUnitPrice', 'scrapUnitPrice', 'processingFee', 'coefficient'])
</script>
<style scoped>
/* 让试算栏跟随页面滚动，同时保留页签和工作区原有的内容裁切。 */
:global(.el-tabs__content:has(.jjb-sheet.is-trial)),
:global(.workspace-band:has(.jjb-sheet.is-trial)) { overflow:clip; }
.jjb-sheet { background:#fff; color:#000; padding:8px; }
.jjb-scroll { overflow:auto; }
.jjb-table { border-collapse:collapse; table-layout:fixed; width:100%; min-width:1630px; border:2px solid #000; font:12px SimSun,"Songti SC",serif; }
.jjb-table th,.jjb-table td { border:1px solid #000; padding:2px 3px; height:24px; box-sizing:border-box; text-align:center; vertical-align:middle; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.jjb-title th { height:57px; border:0; }
.jjb-title h2 { margin:0; font-size:24px; font-weight:700; letter-spacing:2px; }
.jjb-header td { white-space:pre-line; overflow-wrap:anywhere; }
.header-label { font-weight:700; }
.jjb-columns th { height:43px; white-space:pre-line; background:#fff; font-weight:700; }
.jjb-table .numeric { font-variant-numeric:tabular-nums; }
.jjb-table td[data-column="grossWeight"] { white-space:normal; overflow-wrap:anywhere; }
.jjb-table td[data-column="netWeight"] { white-space:pre-line; overflow-wrap:anywhere; text-overflow:clip; line-height:16px; }
.jjb-table td.changed-weight { background:#fff7e6; color:#834307; }
.jjb-table td[data-column="processingFee"] { white-space:normal; overflow-wrap:anywhere; line-height:16px; }
.jjb-table td[data-column="drawingNo"] { white-space:pre-wrap; overflow-wrap:anywhere; text-overflow:clip; line-height:18px; }
.jjb-table .side-label { font-weight:700; white-space:normal; }
.kind-subtotal td,.kind-property td,.summary-row td { font-weight:700; }
.summary-row .side-label { font-weight:900; }
tr[data-row-code="MATERIAL"] td[data-column="amount"] { font-weight:700; }
.kind-explanation td { height:40px; }
.jjb-table td[data-column="code"],.jjb-table td[data-column="name"] { white-space:pre-line; line-height:16px; }
.jjb-totals th,.jjb-totals .numeric { font-weight:700; }
.jjb-totals tr[data-total="TOTAL_2"] { border-bottom:2px solid #000; font-size:13px; }
.jjb-trace-link { border:0; padding:0; background:none; color:inherit; font:inherit; cursor:pointer; }
.total-link { color:#1262a3; text-decoration:underline; }
.jjb-trace-link:hover { text-decoration:underline; }
.multi-price-material td { background: #fff4d6; }
.jjb-table .jjb-note td { white-space:normal; text-align:left; height:38px; font-size:11px; }
.jjb-warning { background:#fff6e1; padding:8px 12px; margin-bottom:10px; font:13px sans-serif; }
.jjb-fee-link { border:0; background:transparent; color:#1262a3; text-decoration:underline; font:inherit; cursor:pointer; }
.trial-rate,.trial-property { width:100%; height:22px; box-sizing:border-box; background:#fff2b8; color:#372c06; border:1px solid #d6b955; border-radius:2px; font:13px Arial,"Microsoft YaHei",sans-serif; }
.trial-rate { display:flex; align-items:center; padding:0 4px; gap:2px; }
.trial-rate input { width:100%; min-width:0; text-align:right; background:transparent; border:none; outline:none; padding:0; color:inherit; font:inherit; }
.trial-property { text-align:center; cursor:pointer; }
.trial-rate:focus-within,.trial-property:focus-visible { outline:2px solid #1262a3; outline-offset:0; }
.trial-print-notice { display:none; }
@media print {
  .jjb-fee-link { display:none; }
  .trial-print-notice { display:block; font-size:12pt; font-weight:bold; }
  .trial-print-notice ~ .jjb-warning, .trial-print-notice ~ .jjb-scroll { display:none; }
  .jjb-sheet { padding:0; }
  .jjb-scroll { overflow:visible; }
  .jjb-table { min-width:0; font-size:8pt; }
}
</style>
