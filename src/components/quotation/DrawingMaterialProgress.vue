<template>
  <section v-loading="loading" class="drawing-progress">
    <header>
      <h3>{{ title }}</h3>
      <div>
        <el-button link type="primary" :disabled="loading" @click="$emit('refresh')">重新检查</el-button>
        <slot />
      </div>
    </header>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <template v-else-if="result">
      <p>{{ scopeText }}</p>
      <el-table v-if="step === 'QUOTE_BOM'" :data="result.materials" border size="small" max-height="520" empty-text="当前还没有可确定的报价物料">
        <el-table-column label="料号" min-width="145"><template #default="{ row }">{{ drawingPriceLabel(row.materialCode, row.materialSpec, row.materialModel) }}</template></el-table-column>
        <el-table-column prop="materialName" label="名称" min-width="120" />
        <el-table-column prop="shapeAttr" label="形态属性" min-width="90" />
        <el-table-column prop="qtyPerTop" label="每产品用量" width="120" />
        <el-table-column prop="unit" label="单位" width="75" />
      </el-table>
      <template v-else-if="result.pricesChecked">
        <el-table v-if="priceRows.length" :data="priceRows" border size="small" max-height="520">
          <el-table-column label="用价物料" min-width="145"><template #default="{ row }">{{ drawingPriceLabel(row.input.materialCode, row.input.specification) }}</template></el-table-column>
          <el-table-column label="名称" min-width="110"><template #default="{ row }">{{ names.get(row.input.materialCode) || row.input.specification || '—' }}</template></el-table-column>
          <el-table-column label="用途" min-width="88"><template #default="{ row }">{{ purpose[row.input.purpose] || row.input.purpose }}</template></el-table-column>
          <el-table-column v-if="sources" label="取价来源" min-width="105"><template #default="{ row }">{{ monthlySource(row.sourceType) || '—' }}</template></el-table-column>
          <el-table-column v-if="sources" label="单价（元）" min-width="105" align="right"><template #default="{ row }">{{ row.unitPrice ?? '—' }}</template></el-table-column>
          <el-table-column prop="input.unit" label="单位" width="75" />
          <el-table-column v-if="sources" label="税口径" width="82"><template #default="{ row }">{{ tax[row.input.taxBasis] || '来源口径' }}</template></el-table-column>
          <el-table-column label="状态" min-width="115"><template #default="{ row }">{{ status[row.status] || '待核实' }}</template></el-table-column>
          <el-table-column v-if="sources" label="依据" min-width="170" show-overflow-tooltip prop="message" />
        </el-table>
        <p v-else-if="!loading && (sources || !result.supplierPriceReviews?.length)" role="status">{{ sources ? '当前尚无可查的用价物料。' : corrections.length ? '技术已提交联动公式，请财务核对上方明细。' : (errorCount ? '尚有物料取价失败，请重新检查。' : '当前已检查的物料没有待补价格。') }}</p>
        <el-button v-if="!sources && priceRows.length && canSupplement" class="entry" type="primary" plain @click="$emit('supplement')">去补录缺价</el-button>
        <p v-if="!sources && errorCount && priceRows.length">{{ errorCount }} 项取价失败，详见取价来源。</p>
        <p v-if="!sources && financeCount">另有 {{ financeCount }} 项需确认来源或供货比例，详见取价来源。</p>
        <p v-for="issue in result.issues" :key="issue" class="issue">{{ issue }}</p>
      </template>
    </template>
  </section>
</template>
<script setup>
import { computed } from 'vue'
import { drawingPriceLabel } from '../../utils/technicalDataPrice'
import { monthlySource } from '../../pages/monthlyMaterialPriceQuery'
const props = defineProps({ step: String, result: Object, loading: Boolean, error: String, canSupplement: Boolean, corrections: { type: Array, default: () => [] } })
defineEmits(['supplement', 'refresh'])
const sources = computed(() => props.step === 'PRICE_TYPE_CONFIRMATION')
const title = computed(() => props.step === 'QUOTE_BOM' ? '已确定的报价物料' : sources.value ? '已确定物料的取价来源' : '待补价格')
const purpose = { MATERIAL: '物料', SCRAP: '废料回收', PACKAGE: '包装', OUTSOURCE_PROCESS_FEE: '委外加工费' }
const tax = { INCLUDED: '含税', EXCLUDED: '不含税' }
const status = { AVAILABLE: '已有可用价', MISSING: '缺价', SHARED: '沿用已有补录', ASSIGNED: '原任务办理中',
  INPUT_COMPLETE: '已填写', WAIT_APPROVAL: '待审批', WAIT_FINANCE_RATIO: '待确认供货比例', WAIT_FINANCE_SOURCE: '待确认价格来源',
  WAIT_FINANCE_IMPORT: '待财务导入', ERROR: '检查异常' }
const names = computed(() => new Map((props.result?.materials || []).map(row => [row.materialCode, row.materialName])))
const demandsWithStatus = computed(() => {
  const pending = new Map(props.corrections.map(row => [row.itemKey, row.message]))
  return (props.result?.demands || []).map(row => pending.has(row.entryKey) && row.status !== 'AVAILABLE'
    ? { ...row, status: 'WAIT_FINANCE_IMPORT', requiresEntry: false, message: pending.get(row.entryKey) } : row)
})
const priceRows = computed(() => {
  const demands = demandsWithStatus.value
  return sources.value ? demands : [...new Map(demands.filter(row => row.requiresEntry).map(row => [row.entryKey, row])).values()]
})
const errorCount = computed(() => demandsWithStatus.value.filter(row => row.status === 'ERROR').length)
const financeCount = computed(() => new Set(demandsWithStatus.value.filter(row =>
  row.status === 'WAIT_FINANCE_SOURCE' || (row.status === 'WAIT_FINANCE_RATIO' && !props.result?.supplierPriceReviews?.length))
  .map(row => row.entryKey)).size)
const scopeText = computed(() => props.step === 'QUOTE_BOM'
  ? `当前可确定 ${props.result.materials.length} 条。正式明细生成前可在此查看。` : `按本单 ${props.result.month} 的已确定用料检查价格。`)
</script>
<style scoped>
.drawing-progress { min-height:110px; color:#344256; }
header { display:flex; justify-content:space-between; align-items:center; gap:12px; }
h3 { margin:0; font-size:18px; }
p { font-size:14px; line-height:1.5; color:#5c6776; }
.entry,.el-alert { margin-top:12px; }
.issue { color:#966218; }
</style>
