<template>
  <el-alert v-if="error" :title="error" type="error" show-icon :closable="false" />
  <section v-if="data?.hasProcesses" v-loading="loading" class="processes" aria-label="炉焊费用计算表">
    <header>
      <div>
        <h2>炉焊费用计算表</h2>
        <p>相同零件的同一工序只列一次，按所选月份试算。金额单位为元/只。</p>
      </div>
      <div class="controls">
        <el-button v-if="data.sheet" link type="primary" class="jump" @click="jump">{{ atCost ? '返回工艺列' : '查看报价成本' }}</el-button>
        <el-date-picker v-model="month" type="month" value-format="YYYY-MM" format="YYYY 年 MM 月"
          :clearable="false" aria-label="试算月份" style="width:156px" @change="search" />
        <el-input v-model="input" placeholder="零部名称、规格或工序" aria-label="零部名称、规格或工序" clearable
          style="width:210px" @clear="search" @keyup.enter="search">
          <template #append><el-button :icon="Search" aria-label="查询工艺" @click="search" /></template>
        </el-input>
        <el-button :icon="Download" :loading="downloading" :disabled="!data.sheet || loading" @click="download">导出明细</el-button>
      </div>
    </header>
    <el-alert v-if="data.missingQuota" :title="data.month + ' 暂无适用定额，请在上方维护或切换试算月份。'"
      type="warning" show-icon :closable="false" />
    <el-empty v-else-if="!data.sheet" :image-size="64" description="未找到符合条件的工艺" />
    <div v-else ref="grid" class="grid" @scroll.passive="track" role="region" aria-label="炉焊试算明细，可横向滚动" tabindex="0">
      <table aria-label="炉焊费用计算表">
        <colgroup><col v-for="(width, i) in widths" :key="i" :style="{ width: (width * 100 / tableWidth) + '%' }" /></colgroup>
        <thead>
          <tr>
            <th colspan="8">技术员提供</th><th rowspan="3">液氨<br>（元/班）</th><th rowspan="3">电费<br>（元/班）</th>
            <th colspan="6">炉焊材料成本（元/只）</th>
          </tr>
          <tr>
            <th rowspan="2" class="part-name">零部名称</th><th rowspan="2">规格</th><th rowspan="2">工序</th>
            <th rowspan="2">工艺网速<br>（Hz）</th><th rowspan="2">每小时距离（cm）<small>28Hz 时每 3 分钟 69cm</small></th>
            <th rowspan="2">节拍<br>（S）</th><th rowspan="2">有效工作<br>时间（h）</th><th rowspan="2">班产<br>（只）</th>
            <th colspan="3">材料费</th><th colspan="3">报价成本</th>
          </tr>
          <tr><th>液氨</th><th>电费</th><th>青铜<br>焊膏</th><th>上浮前</th><th>上浮<br>比例</th><th class="final">上浮后</th></tr>
        </thead>
        <tbody>
          <tr v-for="(line,i) in data.sheet.lines" :key="i">
            <td class="part-name">{{ line.part.name }}</td><td>{{ line.part.specification }}</td><td>{{ line.part.process }}</td>
            <td>{{ data.sheet.speedHz }}</td><td>{{ data.sheet.distanceCm }}</td><td>{{ line.part.seconds }}</td>
            <td>{{ data.sheet.hours }}</td><td>{{ line.output }}</td>
            <td>{{ data.sheet.rates[type].ammoniaShift }}</td><td>{{ data.sheet.rates[type].electricityShift }}</td>
            <td>{{ line.ammonia }}</td><td>{{ line.electricity }}</td><td>0</td><td>{{ line.before }}</td>
            <td>{{ upliftText(data.sheet.rates[type].uplift) }}</td><td class="final">{{ line.after }}</td>
          </tr>
          <tr class="subtotal"><th colspan="15"><span>{{ data.total > data.sheet.lines.length ? '本页合计' : '合计' }}</span></th><td class="final">{{ data.sheet.total }}</td></tr>
        </tbody>
      </table>
    </div>
    <footer v-if="data.total && !data.missingQuota">
      <span>共 {{ data.total }} 条工艺</span>
      <el-pagination v-if="data.total > 10" :total="data.total" :page-size="10" :current-page="page"
        layout="prev, pager, next" @current-change="load" />
    </footer>
  </section>
</template>
<script setup>
import { ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { Download, Search } from '@element-plus/icons-vue'
import { listFurnaceProcesses, downloadFurnaceProcesses } from '../../api/furnaceQuotas'
import { upliftText } from '../../utils/furnaceCosts'

const props = defineProps({ type: String, refresh: Number, selected: String })
const emit = defineEmits(['period'])
const data = ref(), loading = ref(false), error = ref(''), month = ref(''), page = ref(1)
const input = ref(''), keyword = ref(''), downloading = ref(false)
const widths = [104,106,56,64,106,58,69,68,65,65,61,61,60,62,61,68]
const tableWidth = widths.reduce((sum,n) => sum+n, 0)
const grid = ref(), atCost = ref(false)
function track() {
  atCost.value = grid.value.scrollLeft > (grid.value.scrollWidth - grid.value.clientWidth) / 2
}
function jump() {
  grid.value.scrollLeft = atCost.value ? 0 : grid.value.scrollWidth
}
let requestId = 0
async function load(number) {
  const id = ++requestId
  loading.value = true
  error.value = ''
  try {
    const result = await listFurnaceProcesses(props.type, month.value, keyword.value, number)
    if (id !== requestId) return
    page.value = number
    data.value = result
    month.value = result.month
    emit('period', result.month)
  } catch (e) {
    if (id === requestId) { data.value = null; error.value = e.message }
  } finally { if (id === requestId) loading.value = false }
}
function search() { keyword.value = input.value.trim(); load(1) }
watch(() => props.refresh, () => {
  if (props.selected) month.value = props.selected
  load(1)
}, { immediate: true })
async function download() {
  downloading.value = true
  try { await downloadFurnaceProcesses(props.type, data.value.month, keyword.value) }
  catch (e) { ElMessage.error(e.message) }
  finally { downloading.value = false }
}
</script>
<style scoped>
.processes { min-width:0; background:#fff; padding:18px; border:1px solid #dae4ed; border-radius:8px }
.jump { display:none }
@container (max-width:1169px) { .jump { display:inline-flex } }
header,.controls,footer { display:flex; align-items:center; gap:10px; flex-wrap:wrap }
header { justify-content:space-between; margin-bottom:16px }
h2 { font-size:16px; margin:0; color:#213f55 }
p,footer { margin:6px 0 0; font-size:13px; color:#597184 }
footer { justify-content:flex-end; margin-top:12px }
.grid { overflow:auto; max-height:55vh; border:1px solid #d8e3eb; border-radius:5px }
table { min-width:1134px; width:100%; table-layout:fixed; text-align:center; font-size:12px; font-variant-numeric:tabular-nums; border-spacing:0 }
th,td { padding:9px 3px; background:white; border-right:1px solid #dbe5ec; border-bottom:1px solid #dbe5ec; overflow-wrap:anywhere; box-sizing:border-box }
thead { position:sticky; top:0; z-index:4 }
th { font-weight:600; line-height:1.5; background:#f0f5f9; color:#345169 }
small { display:block; font-size:11px; font-weight:400; color:#5b7487 }
.part-name { position:sticky; left:0; z-index:1; text-align:left; padding-left:10px; box-shadow:2px 0 3px #1833440a }
.final { color:#00655e; background:#edf9f7; font-weight:600; border-left:1px solid #cbe6e1 }
tbody tr:hover td:not(.final) { background:#f8fbfd }
.subtotal th { text-align:left; background:#f5f8fb }
.subtotal span { position:sticky; left:10px }
.subtotal td { background:#daf3ef }
@media(max-width:760px) { .processes { padding:10px } .controls { gap:8px } }
</style>
