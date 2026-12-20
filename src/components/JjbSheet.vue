<template>
  <section class="jjb-sheet" :data-version-id="sheet.identity.versionId">
    <div v-for="warning in sheet.warnings" :key="warning" class="jjb-warning" role="note">{{ warning }}</div>
    <div ref="viewport" class="jjb-scroll">
      <table ref="table" class="jjb-table" aria-label="产品成本计算一览表">
        <colgroup><col v-for="(column, index) in jjbColumns" :key="column[0]" :style="{ width: `${jjbColumnWidths[index] / totalWidth * 100}%` }" /></colgroup>
        <thead>
          <tr class="jjb-title"><th :colspan="jjbColumns.length"><h2>产品成本计算一览表</h2></th></tr>
          <tr v-for="(header, index) in headers" :key="index" class="jjb-header" :style="{ height: `${header.height}px` }">
            <td v-for="cell in header.cells" :key="cell.column" :colspan="cell.colspan" :class="{ 'header-label': cell.label }" :title="cell.value">{{ cell.value }}</td>
          </tr>
          <tr class="jjb-columns"><th v-for="column in jjbColumns" :key="column[0]" scope="col">{{ column[1] }}</th></tr>
        </thead>
        <tbody v-for="group in groups" :key="group.code" :data-section="group.code">
          <tr v-for="(row, index) in group.rows" :key="row.key" :data-row-key="row.key" :data-row-code="row.code" :data-kind="row.kind" :class="[`kind-${row.kind.toLowerCase()}`, { 'summary-row': row.code === 'MANUFACTURE_COST', 'multi-price-material': row.multiPriceSource }]">
            <td v-for="cell in sheetRowCells(row, group, index)" :key="cell.column" :colspan="cell.colspan" :rowspan="cell.rowspan" :data-column="cell.key" :class="{ numeric: numericColumns.has(cell.key), 'side-label': cell.label, 'changed-weight': cell.changedWeight }" :title="cell.title ?? (cell.key === 'amount' ? rowBasis(row) || cell.value : cell.value)">
              <button v-if="cell.key === 'code' && row.code && ['PART', 'HOUSEHOLD', 'EXPLANATION'].includes(row.kind)" class="jjb-trace-link" type="button" :aria-label="`查看 ${row.code} 的核算底稿`" @click="$emit('trace', row)">{{ cell.value }}</button>
              <button v-else-if="cell.key === 'amount' && row.amount != null" class="jjb-trace-link" type="button" @click="$emit('trace', row)">{{ savedMoney(row.amount) }}</button>
              <button v-else-if="cell.key === 'name' && row.multiPriceSource && canEditShape" class="jjb-trace-link" type="button"
                :aria-label="`修改 ${row.code} 的本次报价形态`" @click="$emit('edit-shape', row)">{{ cell.value }}</button>
              <button v-else-if="cell.productFeeCode && feeAccess" type="button" class="jjb-fee-link"
                :aria-label="`补录${row.name}（元/件）`" @click="openProductFee(cell.productFeeCode)">补录</button>
              <template v-else>{{ cell.value }}</template>
            </td>
          </tr>
        </tbody>
        <tbody class="jjb-totals">
          <tr v-for="total in totals" :key="total.key" :data-total="total.key">
            <th colspan="3" scope="row">{{ total.name }}</th><td></td><td></td><td></td>
            <td class="numeric" data-column="amount"><button class="jjb-trace-link total-link" type="button" :aria-label="`查看${total.name}的计算明细`" @click="$emit('trace', total)">{{ savedMoney(total.amount) || '历史未记录' }}</button></td>
            <td v-for="column in 9" :key="column">{{ column === 8 && total.amount == null ? '历史未记录' : '' }}</td>
          </tr>
          <tr class="jjb-note"><td :colspan="jjbColumns.length">成本版本：{{ sheet.identity.versionNo || sheet.identity.costRunNo }}；核算月份：{{ sheet.identity.pricingMonth }}。金额为元/件；产品属性系数已包含在保存金额中。{{ sheet.header.descriptionBasis }}</td></tr>
        </tbody>
      </table>
    </div>
    <FixedTableScrollbar :viewport="viewport" :content="table" />
  </section>
</template>
<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { fetchQuoteProductFees } from '../api/quoteRequests'
import { useProductFeeAccess } from '../composables/useProductFeeAccess'
import { feeEntryRoute } from '../utils/quoteProductFeeEntry'
import FixedTableScrollbar from './FixedTableScrollbar.vue'
import { jjbColumns, jjbColumnWidths, sheetHeaderRows, sheetGroups, sheetRowCells, savedMoney, rowBasis, sheetTotals } from '../utils/jjbSheet'
const props = defineProps({ sheet: { type: Object, required: true }, canEditShape: Boolean, canSupplementFees: Boolean })
const viewport = ref(null), table = ref(null)
defineEmits(['trace', 'edit-shape'])
const router = useRouter()
const feeAccess = useProductFeeAccess(() => props.canSupplementFees, () => props.sheet.identity, fetchQuoteProductFees)
function openProductFee(feeCode) {
  const target = feeEntryRoute(props.sheet.identity, feeCode)
  if (feeAccess.value && target) router.push(target)
}
const headers = computed(() => sheetHeaderRows(props.sheet))
const groups = computed(() => sheetGroups(props.sheet))
const totals = computed(() => sheetTotals(props.sheet))
const totalWidth = jjbColumnWidths.reduce((sum, width) => sum + width, 0)
const numericColumns = new Set(['unitPrice', 'quantity', 'amount', 'grossWeight', 'netWeight', 'rawUnitPrice', 'scrapUnitPrice', 'processingFee', 'coefficient'])
</script>
<style scoped>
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
@media print { .jjb-fee-link { display:none; } .jjb-sheet { padding:0; } .jjb-scroll { overflow:visible; } .jjb-table { min-width:0; font-size:8pt; } }
</style>
