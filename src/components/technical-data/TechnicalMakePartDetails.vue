<template>
  <section class="make-detail" aria-label="自制件明细">
    <p v-if="loading" role="status">正在核对参与核算的用料…</p>
    <p v-else-if="readError" role="alert" class="warning">
      {{ readError }} <el-button link type="primary" @click="load">重新读取</el-button>
    </p>
    <p v-else-if="!lines.length">当前没有需要单独核算的自制件用料。</p>
    <template v-else>
      <header>
        <h3 v-if="pending.length" class="warning">自制件用料待补 · {{ pending.length }} 行</h3>
        <el-button v-if="pending.length < lines.length" link type="primary" :aria-expanded="expanded"
          @click="expanded = !expanded">{{ expanded ? (pending.length ? '只看待补用料' : '收起已有用料') : '查看并更正已有用料' }}</el-button>
        <span v-if="expanded">{{ parents }} 个自制件 · {{ lines.length }} 行用料</span>
      </header>
      <p v-if="expanded">已有用料无需重填。发现错误时，只修改对应的原料行。</p>
      <div v-if="visibleLines.length" class="usage-table" tabindex="0" role="region" aria-label="参与核算的用料">
        <table>
          <thead><tr>
            <th scope="col">自制件 / 料号</th><th scope="col">原材料 / 料号</th>
            <th scope="col" class="amount">毛重（kg）</th><th scope="col" class="amount">净重（g）</th>
            <th scope="col">回收废料 / 料号</th><th scope="col">操作</th>
          </tr></thead>
          <tbody>
            <tr v-for="row in visibleLines" :key="row.parentPath + row.originalMaterialNo" :class="{ corrected: row.corrected }">
              <th scope="row">{{ row.parentName }}<small>{{ row.parentMaterialNo }}</small></th>
              <td>
                {{ row.rawName || row.rawMaterialNo }}<small>{{ row.rawMaterialNo }}</small>
                <small v-if="row.rawModel || row.rawSpec" class="spec">{{ row.rawModel || row.rawSpec }}</small>
              </td>
              <td class="amount">{{ quantity(row.grossWeightKg) || '待补' }}</td>
              <td class="amount">{{ quantity(row.netWeightG) || '待补' }}</td>
              <td>
                <template v-if="row.noScrap">不需要</template>
                <template v-else-if="row.scraps.length === 1">
                  {{ row.scraps[0].name || '回收废料' }}<small>{{ row.scraps[0].materialNo }}</small>
                </template>
                <span v-else class="warning">{{ row.scraps.length ? '待选择' : '待核实' }}</span>
              </td>
              <td>
                <small v-if="usageGap(row)" class="warning">{{ usageGap(row) }}</small>
                <el-button type="primary" link :disabled="disabled" @click="open(row)">{{ needsInput(row) ? '补充' : '修改' }}</el-button>
                <small v-if="row.corrected" class="applied">已修改</small>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
    <el-dialog v-model="editing" title="修改自制件用料" append-to-body destroy-on-close
      width="min(720px, 94vw)" :close-on-click-modal="false" :close-on-press-escape="!saving"
      :show-close="!saving" @closed="closed">
      <div v-if="form" class="usage-form">
        <div class="part-context">
          <strong>{{ selected.parentName }}</strong>
          <span>{{ selected.parentMaterialNo }}</span><span v-if="selected.parentModel">{{ selected.parentModel }}</span>
        </div>
        <div class="material-heading">
          <b>原材料</b>
          <el-button type="primary" link :disabled="saving" @click="toggleSearch">{{ changing ? '取消更换' : '更换原材料' }}</el-button>
        </div>
        <div class="material-summary">
          <strong>{{ form.rawName }}</strong> <span>{{ form.rawMaterialNo }}</span>
          <span>{{ form.rawSpec }}</span><span v-if="form.unit">采购单位 {{ form.unit }}</span>
        </div>
        <div v-if="changing" class="picker">
          <div class="query">
            <el-input v-model="keyword" clearable aria-label="原材料料号或型号" placeholder="输入原材料料号、型号或图号"
              @input="resetSearch" @keyup.enter="search" />
            <el-button type="primary" :loading="searching" :disabled="!keyword.trim()" @click="search">查询</el-button>
          </div>
          <p v-if="lookupError" class="warning" role="alert">{{ lookupError }}</p>
          <button v-for="option in options" :key="option.materialNo" type="button" class="candidate" @click="chooseRaw(option)">
            <span><b>{{ option.name }}</b>　{{ option.materialNo }}　{{ option.model }}<small>{{ option.specification }}</small></span>
            <span>选用</span>
          </button>
        </div>
        <label class="model">原材料型号
          <el-input v-model="form.rawMaterialModel" aria-label="原材料型号" maxlength="128"
            placeholder="无型号可留空" :disabled="saving || changing" />
        </label>
        <div class="weights">
          <label>单件净长（mm）
            <el-input v-model.trim="form.netLengthMm" inputmode="decimal" aria-label="单件净长（mm）"
              placeholder="选填" :disabled="saving" />
          </label>
          <label>单件毛重
            <el-input v-model.trim="form.grossWeightKg" inputmode="decimal" aria-label="单件毛重" :disabled="saving">
              <template #append>kg</template>
            </el-input>
          </label>
          <label>单件净重
            <el-input v-model.trim="form.netWeightG" inputmode="decimal" aria-label="单件净重" :disabled="saving">
              <template #append>g</template>
            </el-input>
          </label>
        </div>
        <p>按这一项原料填写。一个自制件有多种原料时，各填各的净重。</p>
        <div class="recovery">
          <b>是否需要回收废料</b>
          <el-radio-group v-model="form.noScrap" :disabled="saving || changing" aria-label="是否需要回收废料" @change="cancelRecovery">
            <el-radio :value="false">需要</el-radio>
            <el-radio :value="true">不需要</el-radio>
          </el-radio-group>
        </div>
        <template v-if="!form.noScrap">
          <div class="material-summary">
            <template v-if="form.recovery">
              <strong>{{ form.recoveryName }}</strong>
              <span>{{ form.recovery.scrapMaterialNo || form.recovery.scrapText }}</span>
            </template>
            <span v-else class="warning">{{ form.choices.length ? '请选择对应的回收废料' : '未匹配到废料，请查询或手填' }}</span>
            <el-button v-if="!picking" link type="primary" :disabled="saving || changing"
              @click="picking = true">{{ form.recovery ? '更换废料' : '选择或手填废料' }}</el-button>
          </div>
          <div v-if="form.choices.length > 1 && !picking" class="choices">
            <el-button v-for="option in form.choices" :key="option.materialNo" size="small"
              :disabled="saving" @click="chooseScrap({ scrapMaterialNo: option.materialNo }, option.name)">
              {{ option.name }} · {{ option.materialNo }}
            </el-button>
          </div>
          <TechnicalScrapPicker v-if="picking" :product-id="productId" :busy="saving"
            @choose="(recovery, name) => chooseScrap(recovery, name, true)" @cancel="cancelRecovery" />
        </template>
        <p v-else>本行不计算废料回收金额，无需填废料料号。</p>
        <el-alert v-if="error" :title="error" type="error" :closable="false" />
      </div>
      <template #footer>
        <el-button :disabled="saving" @click="editing = false">取消</el-button>
        <el-button type="primary" :loading="saving" :disabled="changing || picking" @click="save">保存本行</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { fetchManufacturingMaterialOptions, fetchTechnicalMakeParts, saveTechnicalMakePart } from '../../api/technicalDataTasks'
import { technicalBomQuantity as quantity } from '../../utils/technicalBomQuantity'
import { editUsage, needsInput, replaceRaw, usageChange, usageGap, usageProblem } from '../../utils/technicalMakePartUsage'
import TechnicalScrapPicker from './TechnicalScrapPicker.vue'

const props = defineProps({ productId: Number, version: Number, disabled: Boolean })
const emit = defineEmits(['busy', 'dirty', 'saved'])
const loading = ref(false), readError = ref(''), sheet = ref(null), expanded = ref(false)
const lines = computed(() => sheet.value?.lines || [])
const parents = computed(() => new Set(lines.value.map(row => row.parentPath)).size)
const pending = computed(() => lines.value.filter(needsInput))
const visibleLines = computed(() => expanded.value ? lines.value : pending.value)
const selected = ref(null), form = ref(null), editing = ref(false), saving = ref(false), error = ref('')
const keyword = ref(''), options = ref([]), changing = ref(false), picking = ref(false)
const searching = ref(false), lookupError = ref('')
let searchId = 0

async function load() {
  loading.value = true
  readError.value = ''
  try {
    const current = await fetchTechnicalMakeParts(props.productId)
    if (current.expectedVersion !== props.version) throw new Error('资料已变化，请刷新当前产品')
    sheet.value = current
  } catch (cause) { readError.value = cause?.message || '自制件用料读取失败' }
  finally { loading.value = false }
}
onMounted(load)
onBeforeUnmount(() => { searchId++ })

function open(row) {
  selected.value = row
  form.value = editUsage(row)
  error.value = ''
  editing.value = true
  emit('dirty', true)
}
function closed() {
  changing.value = false
  picking.value = false
  resetSearch()
  emit('dirty', false)
}
function toggleSearch() {
  changing.value = !changing.value
  keyword.value = ''
  resetSearch()
  cancelRecovery()
}
function resetSearch() {
  searchId++
  lookupError.value = ''
  options.value = []
  searching.value = false
}
async function search() {
  const term = keyword.value.trim()
  if (!term || searching.value) return
  resetSearch()
  const current = searchId
  searching.value = true
  try {
    const found = await fetchManufacturingMaterialOptions(props.productId, term)
    if (current !== searchId) return
    options.value = found.filter(option => !option.manualRaw && ['采购件', '采购', 'PURCHASE'].includes(option.shapeAttr))
    if (!options.value.length) lookupError.value = '没有找到采购原料，请核实料号或型号'
  } catch (cause) {
    if (current === searchId) lookupError.value = cause?.message || '原材料查询失败，请重试'
  } finally { if (current === searchId) searching.value = false }
}
function chooseRaw(option) {
  replaceRaw(form.value, option)
  toggleSearch()
}
function chooseScrap(recovery, name, explicit = false) {
  form.value.explicitScrap = explicit
  form.value.recovery = recovery
  form.value.recoveryName = name || ''
  cancelRecovery()
}
function cancelRecovery() {
  picking.value = false
  error.value = ''
}
async function save() {
  if (saving.value) return
  error.value = usageProblem(form.value)
  if (error.value) return
  saving.value = true
  emit('busy', true)
  try {
    const result = await saveTechnicalMakePart(props.productId, usageChange(sheet.value, selected.value, form.value))
    editing.value = false
    emit('dirty', false)
    ElMessage.success('自制件用料已保存')
    emit('saved', { next: false, expectedVersion: result.expectedVersion })
  } catch (cause) { error.value = cause?.message || '用料未保存，请重试' }
  finally { saving.value = false; emit('busy', false) }
}
</script>

<style scoped>
.make-detail, .usage-form { color:#243b53; font-size:13px; font-variant-numeric:tabular-nums; }
.make-detail { margin:16px 0; }
header, .material-heading, .material-summary, .recovery, .part-context, .choices, .query {
  display:flex; align-items:center; gap:12px; flex-wrap:wrap;
}
header h3 { font-size:15px; margin:0; }
header span, p, small, .part-context span { color:#526d82; }
p { line-height:1.55; margin:6px 0 10px; }
.warning { color:#965300; }
.usage-table { overflow:auto; max-height:min(45vh,440px); border:1px solid #dce5ed; border-radius:4px; }
table { width:100%; border-spacing:0; min-width:830px; text-align:left; line-height:1.45; }
th,td { padding:8px 12px; border-bottom:1px solid #e2e9ef; overflow-wrap:anywhere; }
thead th { position:sticky; top:0; z-index:1; background:#f3f6fa; font-weight:600; white-space:nowrap; }
tbody th { font-weight:600; }
tbody tr:last-child > * { border-bottom:0; }
tbody tr:hover, .corrected { background:#f2f8fc; }
small { display:block; font-size:12px; font-weight:400; }
.spec { max-width:235px; }
.amount { text-align:right; white-space:nowrap; }
.applied { color:#166a94; }
.usage-form { display:grid; gap:12px; max-height:62vh; overflow:auto; padding:2px 6px; }
.part-context { padding:10px 12px; background:#f3f6fa; border-left:3px solid #166a94; }
.part-context strong { font-size:15px; }
.material-summary { line-height:1.6; overflow-wrap:anywhere; }
.material-summary :deep(.el-button) { margin-left:auto; }
.weights { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:14px; }
.weights label, .model { display:grid; gap:6px; font-weight:600; }
.usage-form p { margin:0; }
.recovery { border-top:1px solid #dce5ed; padding-top:10px; }
.picker { max-height:220px; overflow:auto; }
.query { flex-wrap:nowrap; }
.candidate { display:flex; align-items:center; justify-content:space-between; width:100%; padding:9px;
  background:white; border:0; border-bottom:1px solid #dce5ed; text-align:left; cursor:pointer; color:inherit; }
.candidate:hover { background:#f3f8fc; }
.candidate span:last-child { color:#166a94; white-space:nowrap; }
@media (max-width:520px) { .weights { grid-template-columns:1fr; gap:10px; } }
</style>
