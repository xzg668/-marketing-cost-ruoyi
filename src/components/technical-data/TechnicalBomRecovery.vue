<template>
  <section ref="section" class="recovery" aria-label="制造件用料明细">
    <header>
      <strong>制造件用料明细</strong>
      <span v-if="pending" class="pending">{{ pending }} 项待确认</span>
      <span v-else>已确认回收情况</span>
    </header>
    <article v-for="row in rows" :key="row.hierarchy" :data-pending="!row.noScrap && !row.scrap" tabindex="-1">
      <div class="identity">
        <b><span class="level">{{ row.hierarchy }}</span> {{ row.name }}</b>
        <span>{{ row.parentCode }}</span>
        <span>原材料加工</span>
      </div>
      <div class="material">
        <span>原材料</span>
        <b>{{ row.code }}</b>
        <span>{{ row.specification }}</span>
      </div>
      <dl class="weights">
        <div><dt>单件用量</dt><dd>{{ row.gross != null ? Number(row.gross) + ' g' : technicalBomQuantity(row.quantity) + ' ' + row.unit }}</dd></div>
        <div v-if="row.net != null"><dt>净重</dt><dd>{{ Number(row.net) }} g</dd></div>
      </dl>
      <div class="choice">
        <div class="decision">
          <b>是否有回收废料</b>
          <TechnicalScrapDecision v-if="editable" :mode="active === row.hierarchy || row.scrap ? 'yes' : row.noScrap ? 'no' : ''"
            :disabled="busy" @change="mode => selectMode(row, mode)" />
        </div>
        <div v-if="row.scrap" class="result">
          <span>{{ scrapLabel(row.scrap) }}</span>
          <el-button v-if="editable && active !== row.hierarchy" link type="primary" :disabled="busy"
            @click="active = row.hierarchy">更换废料</el-button>
        </div>
        <span v-else-if="row.noScrap && active !== row.hierarchy" class="result">无废料，按下级采购用量计价</span>
        <span v-else>{{ active === row.hierarchy ? '请指定废料，系统将自动查价。' : '请按这道加工的实际情况选择。' }}</span>
      </div>
      <TechnicalScrapPicker v-if="active === row.hierarchy && editable" :product-id="productId"
        :hierarchy="row.hierarchy" :version="version" :initial-keyword="row.keyword" :busy="busy"
        @cancel="active = ''" @choose="input => emit('choose', { hierarchy: row.hierarchy, rawMaterialNo: row.code, ...input })" />
    </article>
  </section>
</template>

<script setup>
import { ref } from 'vue'
import TechnicalScrapDecision from './TechnicalScrapDecision.vue'
import TechnicalScrapPicker from './TechnicalScrapPicker.vue'
import { technicalBomQuantity } from '../../utils/technicalBomQuantity.js'

defineProps({
  productId: Number, version: Number, rows: Array, pending: Number, editable: Boolean, busy: Boolean
})
const emit = defineEmits(['choose'])
const active = ref('')
const section = ref(null)
function focusPending() {
  const row = section.value.querySelector('[data-pending="true"]')
  row?.focus({ preventScroll: true })
  row?.scrollIntoView({ block: 'center' })
}
defineExpose({ focusPending })
function scrapLabel(scrap) {
  return [...new Set([scrap.materialNo, scrap.name].filter(Boolean))].join(' · ')
}
function selectMode(row, mode) {
  if (mode === 'yes') active.value = row.hierarchy
  else {
    active.value = ''
    if (!row.noScrap) emit('choose', { hierarchy: row.hierarchy, rawMaterialNo: row.code, noScrap: true })
  }
}
</script>

<style scoped>
.recovery {
  margin-top: 18px;
  scroll-margin: 14px;
  border: 1px solid #cddce6;
  border-radius: 5px;
  background: #fff;
  font-variant-numeric: tabular-nums;
  color: #4d6478;
  font-size: 13px;
  line-height: 1.5;
  container-type: inline-size;
}
.recovery header, .decision, .result { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 16px; }
.recovery header { padding: 10px 16px; background: #eef5f8; border-bottom: 1px solid #dce6ed; }
.recovery strong, .recovery b, .weights dd { color: #17364e; }
.recovery strong { font-size: 15px; }
.pending { color: #8f500d; }
.recovery article {
  display: grid;
  grid-template-columns: minmax(120px, .93fr) minmax(150px, 1.18fr) minmax(154px, 1fr) minmax(322px, 1.55fr);
  align-items: center;
  gap: 14px 22px;
  padding: 15px 16px;
  overflow-wrap: anywhere;
  scroll-margin-block: 12px;
}
.recovery article:focus-visible { outline: 2px solid #12668b; outline-offset: -2px; }
.recovery article + article { border-top: 1px solid #dce6ed; }
.identity, .material, .choice { display: grid; gap: 3px; min-width: 0; }
.identity b, .material b { font-size: 14px; }
.level { margin-right: 5px; color: #12668b; }
.weights { display: flex; gap: 20px; margin: 0; }
.weights dd { margin: 4px 0 0; font-size: 15px; font-weight: 600; }
.choice { border-left: 1px solid #dce6ed; padding-left: 20px; gap: 7px; }
.decision { justify-content: space-between; gap: 6px; }
.result { color: #0f6a65; }
.result .el-button { margin: 0; }
@container (max-width: 860px) {
  .recovery article { grid-template-columns: minmax(110px,1fr) minmax(134px,1fr) minmax(140px,1fr); }
  .choice { grid-column: 1 / -1; border-left: none; border-top: 1px solid #dce6ed; padding: 12px 0 0; }
  .decision { justify-content: flex-start; gap: 8px 16px; }
}
@container (max-width: 535px) {
  .recovery article { grid-template-columns: 1fr 1fr; gap: 10px; padding: 12px; }
  .weights { grid-column: 1 / -1; }
  .weights div { display: flex; gap: 8px; align-items: baseline; }
  .weights dd { margin: 0; }
}
</style>
