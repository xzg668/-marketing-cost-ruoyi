<template>
  <section class="furnace" aria-label="炉焊退火费用">
    <div class="heading">
      <div class="choice">
        <h3>是否含炉焊退火费用</h3>
        <el-radio-group v-if="editable" :model-value="state.enabled" :disabled="blocked"
          class="modes" aria-label="是否含炉焊退火费用" @change="toggle">
          <el-radio-button :value="true">是</el-radio-button>
          <el-radio-button :value="false">否</el-radio-button>
        </el-radio-group>
        <span v-else>{{ state.enabled == null ? '未补录' : state.enabled ? '是' : '否' }}</span>
        <span v-if="division === 'VALVE'" class="division">四通阀不锈钢炉</span>
        <span v-if="isParts" class="division">部品事业部 · 每行选择炉型</span>
      </div>
      <div v-if="state.enabled" class="adopted" aria-live="polite">
        {{ trialSheet ? '已填节拍试算' : '炉焊退火合计' }} <strong>{{ sheet?.total ?? '—' }}</strong> 元/只
      </div>
    </div>
    <div v-if="state.enabled && division === 'UNKNOWN' && !sheet" role="alert" class="warning">
      请核对报价成品的料品档案，需能唯一确定部品或四通阀事业部。
    </div>
    <template v-else-if="state.enabled">
      <div class="toolbar">
        <div class="rate-note">
          <template v-if="sheet">
            <b>{{ sheet.year }} 年定额</b>
            <template v-if="sheet.rates">
              <span v-for="(rate, type) in sheet.rates" :key="type">{{ furnaceNames[type] }} · {{ rate.period }} 起
                液氨 {{ rate.ammoniaShift }}，电费 {{ rate.electricityShift }} 元/班，上浮 {{ upliftText(rate.uplift) }}</span>
            </template>
            <span v-else>液氨 {{ sheet.ammoniaShift }}，电费 {{ sheet.electricityShift }} 元/班</span>
            <el-button class="jump" link type="primary" @click="jump">{{ atCost ? '返回填写列' : '查看报价成本' }}</el-button>
          </template>
          <span v-else-if="matching" role="status">正在按物料清单匹配工艺…</span>
          <span v-else-if="calculating" role="status">正在计算炉焊费用…</span>
          <span v-else>{{ isParts ? '选择炉型并填写节拍' : '填写节拍' }}即可试算。保存前需补齐零部名称、规格和工序。</span>
        </div>
        <div class="actions">
          <template v-if="editable">
            <input ref="picker" hidden type="file" accept=".xlsx" aria-label="炉焊退火文件" @change="upload" />
            <el-button :icon="Download" :disabled="blocked" :loading="downloading === 'template'" @click="download('template')">下载填写模板</el-button>
            <el-button type="primary" :icon="Upload" :disabled="blocked" :loading="uploading" @click="picker.click()">{{ state.parts.length ? '重新上传' : '上传明细' }}</el-button>
          </template>
          <el-button v-if="state.parts.length" :icon="Download" :disabled="!state.sheet || blocked"
            :loading="downloading === 'detail'" @click="download('detail')">下载明细</el-button>
        </div>
      </div>
      <div v-if="error" class="warning" role="alert">{{ error }}</div>
      <div v-else-if="trialSheet" class="warning" role="status">当前只试算已填节拍的行。请补齐每行的零部名称、规格、工序{{ isParts ? '、炉型' : '' }}和节拍后再保存。</div>
      <div v-if="state.parts.length" ref="grid" class="grid-scroll" @scroll.passive="trackColumns" tabindex="0" aria-label="炉焊费用计算表，可横向滚动">
        <table aria-label="炉焊费用计算表">
          <colgroup><col v-for="(width,i) in widths" :key="i" :style="{ width: width + 'px' }" />
            <col v-if="editable" style="width:54px">
          </colgroup>
          <thead>
            <tr>
              <th :colspan="isParts ? 9 : 8" scope="colgroup">技术员提供</th>
              <th rowspan="3" class="rate">液氨<br>（元/班）</th>
              <th rowspan="3" class="rate">电费<br>（元/班）</th>
              <th colspan="6" scope="colgroup">炉焊材料成本（元/只）</th>
              <th v-if="editable" rowspan="3">操作</th>
            </tr>
            <tr>
              <th rowspan="2" class="part-name">零部名称</th><th rowspan="2">规格</th><th rowspan="2">工序</th>
              <th v-if="isParts" rowspan="2">炉型</th>
              <th rowspan="2">工艺网速<br>（Hz）</th>
              <th rowspan="2">每小时距离（cm）<small>28Hz：69cm/3分钟</small></th>
              <th rowspan="2" class="beat">节拍（S）</th>
              <th rowspan="2">有效工作<br>时间（h）</th>
              <th rowspan="2">班产（只）</th>
              <th colspan="3" scope="colgroup">材料费</th>
              <th colspan="3" scope="colgroup">报价成本</th>
            </tr>
            <tr>
              <th>液氨</th><th>电费</th><th>青铜焊膏</th><th>上浮前</th><th>上浮比例</th><th class="final">上浮后</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(part,i) in state.parts" :key="i">
              <td v-for="(label,key) in fields" :key="key" :class="{ 'part-name': key === 'name' }">
                <input v-if="editable" class="entry" :aria-label="label + ' 第' + (i+1) + '行'" :value="part[key]"
                  :disabled="blocked" maxlength="255" @input="edit(i, key, $event.target.value)" />
                <span v-else>{{ part[key] }}</span>
              </td>
              <td>
                <select v-if="editable" class="entry" :aria-label="'工序 第' + (i+1) + '行'" :disabled="blocked"
                  :value="part.process" @change="edit(i, 'process', $event.target.value)">
                  <option value="" disabled>请选择</option><option>炉焊</option><option>退火</option>
                </select>
                <span v-else>{{ part.process }}</span>
              </td>
              <td v-if="isParts">
                <select v-if="editable" class="entry" :aria-label="'炉型 第' + (i+1) + '行'" :disabled="blocked"
                  :value="part.furnaceType ?? ''" @change="edit(i, 'furnaceType', $event.target.value)">
                  <option value="" disabled>请选择</option>
                  <option value="PART_BRASS">黄铜炉</option><option value="PART_STAINLESS">不锈钢炉</option>
                </select>
                <span v-else>{{ furnaceNames[part.furnaceType] || '—' }}</span>
              </td>
              <td>{{ (line(i) && sheet?.speedHz) ?? '—' }}</td>
              <td>{{ (line(i) && sheet?.distanceCm) ?? '—' }}</td>
              <td class="beat">
                <input v-if="editable" :aria-label="'节拍 第' + (i+1) + '行'" :value="part.seconds" inputmode="decimal"
                  class="entry" :disabled="blocked" @input="edit(i, 'seconds', $event.target.value)" />
                <span v-else>{{ part.seconds }}</span>
              </td>
              <td>{{ (line(i) && sheet?.hours) ?? '—' }}</td>
              <td>{{ line(i)?.output ?? '—' }}</td>
              <td class="rate">{{ lineRate(i)?.ammoniaShift ?? '—' }}</td>
              <td class="rate">{{ lineRate(i)?.electricityShift ?? '—' }}</td>
              <td>{{ line(i)?.ammonia ?? '—' }}</td><td>{{ line(i)?.electricity ?? '—' }}</td>
              <td aria-label="青铜焊膏按零计算">0</td>
              <td>{{ line(i)?.before ?? '—' }}</td>
              <td>{{ upliftText(lineRate(i)?.uplift) }}</td>
              <td class="final">{{ line(i)?.after ?? '—' }}</td>
              <td v-if="editable"><el-button link type="danger" :aria-label="'删除第' + (i+1) + '行'" :disabled="blocked" @click="remove(i)">删除</el-button></td>
            </tr>
          </tbody>
          <tfoot><tr>
            <th :colspan="isParts ? 16 : 15" scope="row">{{ trialSheet ? '已填节拍试算' : '合计' }}</th><td class="final">{{ sheet?.total ?? '—' }}</td><td v-if="editable"></td>
          </tr></tfoot>
        </table>
      </div>
      <footer>
        <div class="minor-actions" v-if="editable">
          <el-button :icon="Plus" link type="primary" :disabled="blocked || state.parts.length >= 500" @click="add">新增一行</el-button>
          <el-button v-if="state.parts.length" link type="primary" :disabled="blocked || calculating" @click="schedule(state.parts, 0)">重新计算</el-button>
        </div>
        <span v-if="state.parts.length">青铜焊膏按 0 元计。上浮后逐行合计，在见机表辅料下方单列。</span>
        <span v-else-if="!matching">可手工新增或上传明细，每道工序填一行。</span>
      </footer>
    </template>
  </section>
</template>

<script setup>
import { computed, ref, onBeforeUnmount, nextTick } from 'vue'
import { Download, Plus, Upload } from '@element-plus/icons-vue'
import { suggestFurnaceParts, uploadFurnaceCosts, previewFurnaceCosts, downloadFurnaceCosts, downloadFurnaceTemplate } from '../../api/technicalDataTasks'
import { furnaceNames } from '../../utils/furnaceQuotas'
import { blankFurnacePart, furnacePayload, furnaceState, furnaceRate, furnaceTrial, upliftText } from '../../utils/furnaceCosts'

const props = defineProps({ division: String, productId: Number, versionId: Number, editable: Boolean, disabled: Boolean, saved: Object })
const state = defineModel({ type: Object, required: true })
const emit = defineEmits(['busy'])
const picker = ref(), error = ref(''), downloading = ref(''), uploading = ref(false), calculating = ref(false)
const grid = ref(), atCost = ref(false)
function trackColumns() {
  const el = grid.value
  if (el) atCost.value = el.scrollLeft > (el.scrollWidth - el.clientWidth) / 2
}
function jump() {
  grid.value.scrollLeft = atCost.value ? 0 : grid.value.scrollWidth
}
const fields = { name: '零部名称', specification: '规格' }
const isParts = computed(() => state.value.sheet?.rates
  ? !state.value.sheet.rates.VALVE_STAINLESS : props.division === 'PARTS')
const widths = computed(() => [148,128,96,...(isParts.value ? [106] : []),76,134,88,84,100,78,78,78,78,74,78,76,84])
const trialSheet = ref(null)
const sheet = computed(() => state.value.sheet ?? trialSheet.value)
const line = i => sheet.value?.lines[i]
const lineRate = i => line(i) ? furnaceRate(sheet.value, line(i).part) : null
const matching = ref(false)
const blocked = computed(() => props.disabled || uploading.value || matching.value)
// 每次进入当前产品只在首次主动选“是”时带出，删除、切换和试算都不能恢复被删的行。
let suggested = !!state.value.parts.length
let sequence = 0, timer
function cancel() {
  sequence++
  clearTimeout(timer)
  calculating.value = false
}
onBeforeUnmount(cancel)

async function toggle(enabled) {
  cancel()
  error.value = ''
  atCost.value = false
  trialSheet.value = null
  state.value = { ...state.value, enabled }
  if (!enabled || props.division === 'UNKNOWN') return
  if (state.value.parts.length) {
    if (!state.value.sheet) schedule(state.value.parts)
    return
  }
  if (suggested) return
  const token = sequence
  matching.value = true
  emit('busy', true)
  try {
    const parts = await suggestFurnaceParts(props.productId)
    if (sequence !== token) return
    suggested = true
    if (parts.length) schedule(parts, 0)
  } catch (e) {
    if (sequence === token) error.value = (e.message || '工艺匹配失败') + '。可手工新增或重新选择后重试。'
  } finally {
    matching.value = false
    emit('busy', false)
  }
}
function schedule(parts, delay = 220) {
  cancel()
  error.value = ''
  state.value = { enabled: true, parts, sheet: null }
  trialSheet.value = null
  const { rows, indexes, complete } = furnaceTrial(parts, isParts.value)
  if (!rows.length) {
    if (!delay) error.value = '请填写每行的零部名称、规格、工序' + (isParts.value ? '、炉型' : '') + '和节拍'
    return
  }
  const token = sequence
  calculating.value = true
  timer = setTimeout(async () => {
    try {
      const result = await previewFurnaceCosts(props.productId, rows)
      if (sequence !== token) return
      if (complete) state.value = { enabled: true, parts, sheet: result }
      else {
        const lines = []
        indexes.forEach((row, index) => { lines[row] = result.lines[index] })
        trialSheet.value = { ...result, lines }
      }
    } catch (e) {
      if (sequence === token) error.value = e.message || '计算失败，请核对填写内容'
    } finally {
      if (sequence === token) calculating.value = false
    }
  }, delay)
}
function edit(index, key, value) {
  const parts = [...state.value.parts]
  parts[index] = { ...parts[index], [key]: value }
  schedule(parts)
}
async function add(event) {
  const root = event.currentTarget.closest('.furnace')
  schedule([...state.value.parts, blankFurnacePart()])
  await nextTick()
  if (grid.value) grid.value.scrollLeft = 0
  root?.querySelector('tbody tr:last-child .entry')?.focus()
}
function remove(index) {
  const remaining = state.value.parts.filter((_, i) => i !== index)
  if (remaining.length) return schedule(remaining, 0)
  cancel()
  error.value = ''
  trialSheet.value = null
  // 删除最后一条即明确本次没有炉焊，保存时提交“否”，防止沿用历史费用。
  state.value = furnaceState(null, true)
}
async function upload(event) {
  const file = event.target.files[0]
  event.target.value = ''
  if (!file || blocked.value) return
  cancel()
  const token = sequence
  uploading.value = true
  emit('busy', true)
  error.value = ''
  try {
    const result = await uploadFurnaceCosts(props.productId, file)
    if (sequence === token) {
      trialSheet.value = null
      state.value = furnaceState(result)
      await nextTick()
      if (grid.value) grid.value.scrollLeft = 0
    }
  } catch (e) {
    if (sequence === token) error.value = (e.message || '上传失败') + '。本次文件未导入，原明细保留。'
  } finally {
    if (sequence === token) { uploading.value = false; emit('busy', false) }
  }
}
async function download(kind) {
  downloading.value = kind
  error.value = ''
  try {
    if (kind === 'template') return await downloadFurnaceTemplate(props.productId)
    const saved = sheet.value === props.saved
    await downloadFurnaceCosts(props.productId, sheet.value.year, saved ? props.versionId : null,
      saved ? null : furnacePayload(state.value))
  } catch (e) { error.value = e.message || '炉焊文件下载失败' }
  finally { downloading.value = '' }
}
</script>

<style scoped>
.furnace { container-type:inline-size; --rule:var(--technical-line,#dbe4ec); margin:22px 0 12px; padding-top:16px; border-top:1px solid var(--rule); color:var(--technical-ink,#17334b); min-width:0 }
.heading,.choice,.toolbar,.rate-note,.actions,footer,.minor-actions { display:flex; align-items:center; flex-wrap:wrap; gap:10px }
.heading,.toolbar,footer { justify-content:space-between }
h3 { margin:0; font-size:15px; font-weight:600 }
.choice .modes { margin:0 }
.division { font-size:13px; color:#52697d }
.adopted { font-size:13px; font-variant-numeric:tabular-nums }
.adopted strong { font-size:18px; margin-inline:6px; color:#096860 }
.toolbar { margin:12px 0 0; padding:12px; background:#f4f8fb; border:1px solid var(--rule); border-radius:5px 5px 0 0 }
.rate-note,footer { font-size:13px; color:#586579; line-height:1.6 }
.rate-note b { color:#176895 }
.rate-note span + span { padding-left:10px; border-left:1px solid #c5d6e1 }
.actions { gap:8px }
.actions :deep(.el-button + .el-button),.minor-actions :deep(.el-button + .el-button) { margin:0 }
footer { padding:9px 12px; border:1px solid var(--rule); border-top:0; border-radius:0 0 5px 5px }
.warning { padding:10px 12px; font-size:13px; background:#fff6e9; color:#8a4809; overflow-wrap:anywhere }
.grid-scroll { max-width:100%; max-height:min(54vh,560px); overflow:auto; overscroll-behavior:contain; border-left:1px solid var(--rule); border-right:1px solid var(--rule); scroll-padding-inline:148px 86px }
table { width:100%; min-width:1500px; table-layout:fixed; border-collapse:separate; border-spacing:0; font-size:13px; text-align:center; font-variant-numeric:tabular-nums }
td,th { padding:7px 5px; background:white; border-right:1px solid var(--rule); border-bottom:1px solid var(--rule); overflow-wrap:anywhere; box-sizing:border-box }
th { background:var(--technical-header,#edf3f7); color:#36546b; font-weight:600; line-height:1.5 }
thead { position:sticky; top:0; z-index:3 }
thead tr:first-child th { background:#e5eef4 }
thead small { display:block; font-size:11px; font-weight:400 }
tfoot { position:sticky; bottom:0; z-index:2; font-weight:600 }
tfoot th { text-align:left; padding-left:14px }
tbody tr:hover td:not(.final) { background:#f4f8fb }
td.rate { background:#eef7fc; color:#1f5c7e }
td.beat .entry { background:#fff9e8; border-color:#e7ca81 }
.final { background:#e6f6f3; color:#096860; font-weight:650; box-shadow:-1px 0 var(--rule) }
.part-name { position:sticky; left:0; z-index:1; box-shadow:1px 0 var(--rule) }
.entry { display:block; width:100%; min-width:0; box-sizing:border-box; height:32px; padding:4px 6px; border:1px solid #bdccd8; border-radius:4px; font:inherit; color:inherit; background:#fff }
.beat input { text-align:right }
.entry:focus-visible,.grid-scroll:focus-visible { outline:2px solid #176895; outline-offset:-2px }
@container (min-width:1680px) { .jump { display:none } }
@container (max-width:720px) {
  .part-name { position:static }
  .grid-scroll { scroll-padding-left:0 }
  .toolbar,footer { padding:9px }
  .actions { gap:6px }
  .actions :deep(.el-button) { padding-inline:8px }
}
</style>
