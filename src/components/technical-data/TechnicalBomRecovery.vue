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
      <div class="weights">
        <div>单件毛重（g）<b>{{ row.gross == null ? '待核实' : Number(row.gross) }}</b></div>
        <label>单件净重（g）
          <input v-if="editable" type="number" step="any" min="0" :max="row.gross" placeholder="填写净重"
            :aria-label="row.name + '单件净重'" :disabled="locked(row)" :value="net(row)"
            @input="editNet(row, $event.target.value)" @keydown.enter.prevent="saveWeight(row)" />
          <b v-else>{{ row.net == null ? '未提供' : Number(row.net) }}</b>
        </label>
        <small v-if="row.original != null && net(row) !== '' && Number(row.original) !== Number(net(row))">
          原净重 {{ Number(row.original) }} g
        </small>
        <small v-if="status(row)" :class="{ invalid: status(row).invalid }" role="status">{{ status(row).text }}</small>
        <div v-if="editing(row)" class="weight-actions">
          <el-button v-if="savedRecovery(row)" type="primary" size="small" :disabled="busy || status(row)?.invalid" @click="saveWeight(row)">保存净重</el-button>
          <span v-else>随回收选择保存</span>
          <el-button link type="primary" :disabled="busy" @click="cancelEdit">取消修改</el-button>
        </div>
      </div>
      <div class="choice">
        <div class="decision">
          <b>是否有回收废料</b>
          <TechnicalScrapDecision v-if="editable" :mode="active === row.hierarchy || row.scrap ? 'yes' : row.noScrap ? 'no' : ''"
            :disabled="locked(row)" @change="mode => selectMode(row, mode)" />
        </div>
        <div v-if="row.scrap" class="result">
          <span>{{ scrapLabel(row.scrap) }}</span>
          <el-button v-if="editable && active !== row.hierarchy" link type="primary" :disabled="locked(row)"
            @click="active = row.hierarchy">更换废料</el-button>
        </div>
        <span v-else-if="row.noScrap && active !== row.hierarchy" class="result">无废料，按下级采购用量计价</span>
        <span v-else>{{ active === row.hierarchy ? '请指定废料，系统将自动查价。' : '请按这道加工的实际情况选择。' }}</span>
      </div>
      <TechnicalScrapPicker v-if="active === row.hierarchy && editable" :product-id="productId"
        :hierarchy="row.hierarchy" :version="version" :initial-keyword="row.keyword" :busy="locked(row)"
        @cancel="active = ''" @choose="input => choose(row, input)" />
    </article>
  </section>
</template>

<script setup>
import { ref } from 'vue'
import TechnicalScrapDecision from './TechnicalScrapDecision.vue'
import TechnicalScrapPicker from './TechnicalScrapPicker.vue'
import { recoveryWeight, savedRecovery } from '../../utils/technicalBomRecovery.js'

const props = defineProps({
  productId: Number, version: Number, rows: Array, pending: Number, editable: Boolean, busy: Boolean
})
const emit = defineEmits(['choose', 'dirty'])
const active = ref('')
const draft = ref(null)
const editing = row => draft.value?.path === row.hierarchy
const locked = row => props.busy || (!!draft.value && !editing(row))
const net = row => editing(row) ? draft.value.value : row.net
const status = row => (row.scrap || row.noScrap || active.value === row.hierarchy || editing(row))
  ? recoveryWeight(row, net(row), row.noScrap && active.value !== row.hierarchy) : null
function editNet(row, value) {
  if (value !== '' && row.net != null && Number(value) === Number(row.net)) return cancelEdit()
  draft.value = { path: row.hierarchy, value }
  emit('dirty', true)
}
function cancelEdit() {
  draft.value = null
  emit('dirty', false)
}
function choice(row, decision) {
  if (!decision || locked(row) || recoveryWeight(row, net(row), decision.noScrap)?.invalid) return null
  return { hierarchy: row.hierarchy, rawMaterialNo: row.code, ...decision,
    ...(editing(row) && net(row) !== '' ? { netWeightG: net(row) } : {}) }
}
function choose(row, decision) {
  const data = choice(row, decision)
  if (data) emit('choose', data)
}
function currentChoice() {
  const row = props.rows.find(editing)
  return row && choice(row, savedRecovery(row))
}
function saveWeight(row) {
  if (editing(row)) choose(row, savedRecovery(row))
}
const section = ref(null)
function focusPending() {
  const row = section.value.querySelector('.weight-actions')?.closest('article')
    || section.value.querySelector('[data-pending="true"]')
  row?.focus({ preventScroll: true })
  row?.scrollIntoView({ block: 'center' })
}
defineExpose({ focusPending, currentChoice })
function scrapLabel(scrap) {
  return [...new Set([scrap.materialNo, scrap.name].filter(Boolean))].join(' · ')
}
function selectMode(row, mode) {
  if (mode === 'yes') active.value = row.hierarchy
  else {
    active.value = ''
    if (!row.noScrap || editing(row)) choose(row, { noScrap: true })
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
.recovery strong, .recovery b { color: #17364e; }
.recovery strong { font-size: 15px; }
.pending { color: #8f500d; }
.recovery article {
  display: grid;
  grid-template-columns: minmax(112px, .93fr) minmax(132px, 1.18fr) minmax(218px, 1.25fr) minmax(315px, 1.55fr);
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
.weights { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 10px; }
.weights b { display: block; margin-top: 5px; font-size: 15px; }
.weights input { display: block; box-sizing: border-box; width: 100%; min-width: 0; margin-top: 3px; padding: 5px 7px; border: 1px solid #a9bfce; border-radius: 4px; color: #17364e; font-size: 15px; }
.weights input:focus-visible { outline: 2px solid #12668b; }
.weights small, .weight-actions { grid-column: 1 / -1; font-size: 12px; }
.weights .invalid { color: #ad3e21; }
.weight-actions { display: flex; align-items: center; gap: 6px; }
.choice { border-left: 1px solid #dce6ed; padding-left: 20px; gap: 7px; }
.decision { justify-content: space-between; gap: 6px; }
.result { color: #0f6a65; }
.result .el-button { margin: 0; }
@container (max-width: 900px) {
  .recovery article { grid-template-columns: minmax(110px,1fr) minmax(134px,1fr) minmax(218px,1fr); }
  .choice { grid-column: 1 / -1; border-left: none; border-top: 1px solid #dce6ed; padding: 12px 0 0; }
  .decision { justify-content: flex-start; gap: 8px 16px; }
}
@container (max-width: 560px) {
  .recovery article { grid-template-columns: 1fr 1fr; gap: 10px; padding: 12px; }
  .weights { grid-column: 1 / -1; }
  .weights dd { margin: 0; }
}
</style>
