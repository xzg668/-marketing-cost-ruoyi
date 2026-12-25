<template>
  <el-button v-if="available.length" v-hasPermi="['ingest:quote:cost-run:execute']"
    :type="pending ? 'primary' : 'default'" :disabled="disabled" @click="open()">
    {{ pending ? '填写配方用量' : '修改配方用量' }}
  </el-button>
  <el-dialog v-model="visible" title="配方用量" width="min(890px, 96vw)" append-to-body destroy-on-close
    :close-on-click-modal="false" :close-on-press-escape="!saving" :show-close="!saving">
    <div class="recipe-editor">
      <div class="reference-panel">
        <strong>{{ productModel || state.electronicDrawingNo }}</strong>
        <p>选择一款成品带入用量，也可以直接填写。保存后按本单价格核算。</p>
        <div class="reference-fields">
          <el-select v-if="groups.length > 1" v-model="referenceGroup" aria-label="引用范围"
            class="scope" :disabled="saving">
            <el-option v-if="canCombine" label="全部配方" value="all" />
            <el-option v-for="g in groups" :key="g.sourceNodeId" :value="g.sourceNodeId"
              :label="g.name + '（第 ' + g.rowNo + ' 行）'" />
          </el-select>
          <el-select v-model="selected" aria-label="参考成品" placeholder="搜索并选择参考成品料号或型号"
            filterable :disabled="saving || !params" :loading="loading" @change="choose">
            <el-option v-for="(choice, i) in choices" :key="i" :value="i"
              :label="[choice.productModel, choice.productCode, choice.accountingMonth].filter(Boolean).join(' · ')">
              <span>{{ choice.productModel || choice.productCode }} · {{ choice.accountingMonth }}</span>
              <span class="amounts">{{ amounts(choice) }}</span>
            </el-option>
          </el-select>
        </div>
        <p v-if="!params">选好对应采购料号后即可引用成品用量。没有档案的型号请手填单位和用量。</p>
        <p v-else-if="historyError" role="alert">{{ historyError }} <el-button link type="primary" @click="loadChoices">重试</el-button></p>
        <p v-else-if="!loading && !choices.length">没有同时使用这些料号的成品，可手动填写{{ referenceGroups.length > 1 ? '，也可以分开引用' : '' }}。</p>
        <p v-else-if="selected != null" class="applied" role="status">已带入 {{ referenceGroups.length * 2 }} 笔每份用量，可逐项修改。</p>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>图纸材料</th><th>组分型号</th><th>采购料号</th><th>每份用量</th><th>单位</th></tr></thead>
          <tbody v-for="group in groups" :key="group.sourceNodeId">
            <tr v-for="(part, index) in group.components" :key="part.model">
              <th v-if="index === 0" rowspan="2" scope="rowgroup">
                {{ group.name }}<small>第 {{ group.rowNo }} 行 · {{ group.portions }} 份</small>
              </th>
              <td>{{ part.model }}</td>
              <td>
                <el-select v-if="part.candidates.length > 1 || part.candidates.length && !part.materialNo"
                  v-model="part.materialNo" :aria-label="part.model + ' 料号'" placeholder="选择料号"
                  :disabled="saving" @change="changeMaterial(part)">
                  <el-option v-for="option in part.candidates" :key="option.materialNo" :value="option.materialNo"
                    :label="option.materialNo + ' ' + option.name + '（' + option.unit + '）'" />
                </el-select>
                <template v-else>{{ part.materialNo || '按型号计价' }}</template>
              </td>
              <td>
                <el-input v-model.trim="part.quantityPerParent" :aria-label="part.model + ' 每份用量'"
                  placeholder="输入用量" inputmode="decimal" :disabled="saving" />
              </td>
              <td>
                <template v-if="part.materialNo || part.candidates.length">{{ part.unit || '—' }}</template>
                <el-input v-else v-model.trim="part.unit" :aria-label="part.model + ' 单位'"
                  maxlength="32" placeholder="单位" :disabled="saving" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>只填每份的实际用量。系统会乘以图纸份数，配方比例不再参与计算。</p>
      <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon />
    </div>
    <template #footer>
      <el-button :disabled="saving" @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="saving" @click="save">保存用量</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { fetchDrawingRecipeHistory, saveDrawingRecipeUsage } from '../../api/quoteRequests'
import { editableRecipeGroups, usageRequest, referenceParams, referenceChoices, applyUsage } from '../../utils/drawingRecipeUsage'

const props = defineProps({ state: { type: Object, required: true }, productModel: String, disabled: Boolean })
const emit = defineEmits(['saved'])
const available = computed(() => editableRecipeGroups(props.state))
const pending = computed(() => available.value.some(group => group.pending))
const visible = ref(false), loading = ref(false), saving = ref(false)
const groups = ref([]), choices = ref([]), selected = ref(null), referenceGroup = ref('all')
const error = ref(''), historyError = ref('')
const canCombine = computed(() => groups.value.length === 2 && !!referenceParams(props.state, groups.value))
const referenceGroups = computed(() => referenceGroup.value === 'all' ? groups.value
  : groups.value.filter(g => g.sourceNodeId === referenceGroup.value))
const params = computed(() => referenceParams(props.state, referenceGroups.value))
let generation = 0

function open() {
  if (!available.value.length || props.disabled) return
  groups.value = available.value.map(g => ({ ...g, components: g.components.map(part => ({ ...part })) }))
  referenceGroup.value = canCombine.value ? 'all' : groups.value[0].sourceNodeId
  error.value = ''
  visible.value = true
}
defineExpose({ open })

watch(() => [props.state.productTaskId, props.state.taskVersion, props.state.sourceVersionId,
  props.state.accountingMonth], (current, previous) => {
  if (current.some((v, i) => v !== previous[i])) visible.value = false
})
watch(() => visible.value && JSON.stringify(params.value), loadChoices)
async function loadChoices() {
  const current = ++generation
  selected.value = null
  historyError.value = ''
  choices.value = []
  loading.value = false
  if (!visible.value || !params.value) return
  loading.value = true
  try {
    const rows = await fetchDrawingRecipeHistory(props.state.productTaskId, params.value)
    if (current === generation) choices.value = referenceChoices(rows, props.productModel)
  } catch (cause) {
    if (current === generation) historyError.value = cause.message || '读取参考用量失败，可手动填写。'
  } finally {
    if (current === generation) loading.value = false
  }
}
function changeMaterial(part) {
  const option = part.candidates.find(row => row.materialNo === part.materialNo)
  part.unit = option.unit
  part.quantityPerParent = ''
  if (referenceGroup.value === 'all' && !canCombine.value) referenceGroup.value = groups.value[0].sourceNodeId
}
function amounts(choice) {
  return referenceGroups.value.flatMap(g => g.components.map(p => choice.quantities[p.materialNo])).join(' / ')
}
function choose(index) {
  error.value = ''
  try { applyUsage(referenceGroups.value, choices.value[index]) }
  catch (cause) { selected.value = null; error.value = cause.message }
}
async function save() {
  error.value = ''
  saving.value = true
  try {
    const body = usageRequest(props.state, groups.value)
    const result = await saveDrawingRecipeUsage(props.state.productTaskId, body, props.state.accountingMonth)
    visible.value = false
    ElMessage.success('配方用量已保存')
    emit('saved', result)
  } catch (cause) {
    error.value = cause.message || '用量保存失败，请重试'
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.recipe-editor { color: #32475c; font-size: 14px; }
.recipe-editor p { margin: 8px 0 0; line-height: 1.6; }
.reference-panel { padding: 15px 18px; background: #f1f7fb; border-radius: 6px; }
.reference-panel strong { font-size: 16px; color: #153650; }
.reference-fields { display: flex; gap: 12px; margin-top: 12px; }
.scope { flex: 0 0 190px; }
.amounts { margin-left: 20px; float: right; color: #526b81; font-variant-numeric: tabular-nums; font-size: 12px; }
.applied { color: #187154; }
.table-wrap { overflow-x: auto; margin: 16px 0 10px; }
table { border-collapse: collapse; width: 100%; min-width: 690px; table-layout: fixed; }
td, th { padding: 10px 12px; border: 1px solid #dce5ec; text-align: left; line-height: 1.5; }
thead, tbody th { background: #f7f9fb; }
th:last-child { width: 80px; }
small { display: block; font-size: 12px; color: #546d82; font-weight: normal; }
.el-alert { margin-top: 10px; }
@media (max-width: 660px) {
  .reference-fields { flex-direction: column; }
  .scope { flex-basis: auto; }
}
</style>
