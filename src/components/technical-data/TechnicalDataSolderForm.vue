<template>
  <section v-loading="loading" class="solder-form">
    <template v-if="workspace">
      <template v-if="!workspace.vacuumOnly">
        <div v-if="canEdit || previewData" class="solder-choice">
          <span>是否需要焊料</span>
          <el-radio-group v-model="needsSolder" aria-label="是否需要焊料" :disabled="busy">
            <el-radio-button value="YES">是</el-radio-button>
            <el-radio-button value="NO">否</el-radio-button>
          </el-radio-group>
        </div>
        <div v-if="needsSolder === 'NO'" class="zero-solder" role="status">
          <span>{{ inputKey === savedInput ? '已确认不需要焊料' : '不需要焊料' }}</span>
          <span>焊料费用 <strong>0</strong> 元</span>
        </div>
        <template v-else-if="needsSolder === 'YES'">
          <el-radio-group v-if="canEdit || previewData" v-model="mode" aria-label="焊料录入方式" :disabled="busy" class="modes">
            <el-radio-button value="REFERENCE">参考焊料</el-radio-button>
            <el-radio-button value="UPLOAD">上传焊料表</el-radio-button>
            <el-radio-button value="MANUAL">新增焊料</el-radio-button>
          </el-radio-group>
          <p v-else class="hint">{{ mode === 'MANUAL' ? '新增焊料' : mode === 'UPLOAD' ? '上传焊料表' : '参考焊料' }} · 只读</p>
          <TechnicalMaterialUpload v-if="canEdit && mode === 'UPLOAD'" type="SOLDER" :disabled="busy"
            :has-entries="Boolean(form.items.length)" :import-file="importFile">
            <template #instructions>按单件产品填写焊料用量，单位为公斤（kg）。</template>
          </TechnicalMaterialUpload>
          <template v-if="mode === 'REFERENCE'">
            <div v-if="canEdit || previewData" class="search-bar">
              <el-input v-model="keyword" placeholder="参考成品料号 / 型号" :disabled="!canEdit || busy" @keyup.enter="search" />
              <el-button :loading="searching" :disabled="!canEdit || busy" @click="search">查询焊料</el-button>
            </div>
            <el-table v-if="searched && canEdit" :data="references" border class="solder-references">
              <el-table-column label="成品料号" min-width="160"><template #default="{ row }">{{ row.evidence.materialNo }}</template></el-table-column>
              <el-table-column label="名称" min-width="150"><template #default="{ row }">{{ row.evidence.name || '—' }}</template></el-table-column>
              <el-table-column label="型号" min-width="160"><template #default="{ row }">{{ row.evidence.model || '—' }}</template></el-table-column>
              <el-table-column label="焊料明细" width="100"><template #default="{ row }">{{ row.items.length }} 条</template></el-table-column>
              <el-table-column label="操作" width="80"><template #default="{ row }"><el-button link type="primary" :disabled="!canEdit || busy" @click="selectReference(row)">选择</el-button></template></el-table-column>
              <template #empty><el-empty description="没有找到可参考的焊料，请更换成品或新增焊料" /></template>
            </el-table>
            <p v-if="form.reference" class="source-note">参考成品：{{ form.reference.materialNo }} {{ form.reference.name }} {{ form.reference.model }}</p>
          </template>
          <template v-if="mode && (previewData || mode === 'MANUAL' || form.reference || form.items.length)">
            <div class="detail-heading"><b>本次焊料明细</b><el-button v-if="(canEdit || previewData) && mode === 'MANUAL'" :disabled="!canEdit || busy || form.items.length >= 500" @click="addRow">＋ 新增焊料</el-button></div>
            <p v-if="mode !== 'UPLOAD'" class="hint">{{ mode === 'REFERENCE' ? '已带出参考成品的全部适用焊料，可修改用量或删除。' : '输入焊料料号，从料品档案自动带出名称和图号。' }}</p>
            <el-table :data="form.items" row-key="uiId" border class="solder-items">
              <el-table-column label="焊料料号 *" min-width="210"><template #default="{ row }">
                <el-input v-if="(canEdit || previewData) && mode === 'MANUAL'" :model-value="row.materialNo" aria-label="焊料料号" placeholder="如 311990182" :disabled="!canEdit || busy" @update:model-value="changeMaterial(row, $event)" />
                <span v-else>{{ row.materialNo }}</span><small>{{ row.name || '—' }}</small>
              </template></el-table-column>
              <el-table-column label="图号" min-width="205"><template #default="{ row }">
                <span class="drawing-number">{{ row.drawingNo || '—' }}</span>
                <small role="status" :class="{ error: ['ERROR', 'NOT_FOUND', 'NOT_SOLDER', 'UNIT_UNSUPPORTED'].includes(row.lookupStatus) }">{{ row.lookupMessage }}</small>
                <el-button v-if="canEdit && mode === 'MANUAL' && row.lookupStatus === 'ERROR'" link type="primary" :disabled="!canEdit || busy" @click="lookup(row)">重试</el-button>
              </template></el-table-column>
              <el-table-column label="用量 / 单件产品 *" min-width="210"><template #default="{ row, $index }">
                <input :value="row.quantityPerProduct" @input="row.quantityPerProduct = $event.target.value" :aria-label="`第${$index + 1}行焊料用量`" type="number" min="0" step="any" placeholder="如 0.0001" :disabled="!canEdit || busy || mode === 'UPLOAD'" />
                <small v-if="row.evidence?.sourceQuantityKg != null">参考用量：{{ solderQuantityText(row.evidence.sourceQuantityKg) }} kg</small>
              </template></el-table-column>
              <el-table-column label="计量单位" width="120"><template #default>公斤（kg）</template></el-table-column>
              <el-table-column v-if="canEdit && mode !== 'UPLOAD'" label="操作" width="80"><template #default="{ row }"><el-button link type="primary" :disabled="!canEdit || busy" @click="removeRow(row)">删除</el-button></template></el-table-column>
              <template #empty><el-empty description="请添加焊料明细" /></template>
            </el-table>
          </template>
          <p v-else-if="mode === 'REFERENCE'" class="hint">选择参考成品后带出焊料和用量。</p>
          <el-alert v-if="priceMessage" type="warning" :closable="false" :title="priceMessage" />
          <el-alert v-if="inputKey === savedInput && workspace.issues.length" type="warning" :closable="false" :title="workspace.issues.join('；')" />
        </template>
        <p v-else-if="!canEdit && !previewData" class="hint">尚未填写焊料资料。</p>
      </template>
      <!-- 兼容切换前已分派或提交、按原模块读取的旧版资料。 -->
      <TechnicalVacuumFields v-if="workspace.vacuumModel" :model-name="workspace.vacuumModel"
        v-model:choice="vacuum.choice" v-model:quantity="vacuum.quantity" :editable="canEdit" :disabled="!canEdit || busy"
        :retained="workspace.vacuumOnly && workspace.content?.entryMode && workspace.content.entryMode !== 'PLATE_VACUUM_ONLY' ? '焊料' : ''" />
    </template>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { fetchTechnicalDataSolder, fetchTechnicalDataSolderReferences, fetchTechnicalDataSolderMaterial, saveTechnicalDataSolder } from '../../api/technicalDataTasks'
import { emptySolder, solderRow, solderPayload, solderQuantityText } from '../../utils/technicalDataSolder'
import TechnicalVacuumFields from './TechnicalVacuumFields.vue'
import TechnicalMaterialUpload from './TechnicalMaterialUpload.vue'
import { readMaterialWorkbook } from '../../utils/technicalMaterialWorkbook.js'
import { showErrorOnce } from '../../utils/errorHandler'

const props = defineProps({ productId: Number, editable: Boolean, trial: Boolean, versionId: Number, previewData: Object, priceInspection: Object })
const emit = defineEmits(['dirty', 'busy', 'saved'])
const workspace = ref(null), needsSolder = ref(''), mode = ref(''), loading = ref(false), searching = ref(false), saving = ref(false)
const keyword = ref(''), searched = ref(false), references = ref([])
const buffers = reactive({ REFERENCE: emptySolder(), MANUAL: emptySolder(), UPLOAD: emptySolder() })
const savedInput = ref('')
const vacuum = reactive({ choice: '', quantity: '' })
const timers = new Map(), generations = new Map()
let disposed = false, loadGeneration = 0
const form = computed(() => buffers[mode.value] || buffers.REFERENCE)
const entryMode = computed(() => workspace.value?.vacuumOnly ? 'PLATE_VACUUM_ONLY'
  : needsSolder.value === 'NO' ? 'NONE' : needsSolder.value === 'YES' ? mode.value : '')
const inputKey = computed(() => JSON.stringify([
  ['REFERENCE', 'MANUAL', 'UPLOAD'].includes(entryMode.value) ? [entryMode.value, form.value] : [needsSolder.value],
  vacuum.choice, vacuum.choice === 'YES' ? vacuum.quantity : '',
]))
function payload() {
  return solderPayload(entryMode.value, form.value, workspace.value.expectedVersion, workspace.value.vacuumModel ? vacuum : undefined)
}
const canEdit = computed(() => !props.previewData && (props.trial && workspace.value && !workspace.value.historical || props.editable && workspace.value?.editable))
const busy = computed(() => loading.value || searching.value || saving.value)
const priceRequirements = computed(() => {
  if (needsSolder.value !== 'YES' || !mode.value) return []
  const inspection = props.priceInspection
  if (inspection === undefined) return workspace.value?.priceRequirements || []
  if (inspection.pending || inspection.checking || inspection.error) return []
  const codes = new Set(form.value.items.map(row => row.materialNo.trim()))
  return inspection.demands.filter(row => row.input.purpose === 'MATERIAL' && codes.has(row.input.materialCode))
    .map(row => ({ materialNo: row.input.materialCode, status: row.status === 'AVAILABLE' ? 'OK' : row.status, message: row.message }))
})
const priceMessage = computed(() => {
  if (needsSolder.value !== 'YES' || !mode.value) return ''
  const inspection = props.priceInspection
  if (inspection?.error) return '本次焊料取价查询失败，请重新检查'
  if (inspection?.checking) return '正在检查本次焊料价格…'
  if (inspection?.pending) return '本次焊料填写待检查'
  const requirements = priceRequirements.value
  const errors = requirements.filter(row => row.status === 'ERROR').map(row => row.materialNo)
  const missing = requirements.filter(row => inspection === undefined
    ? !['OK', 'ERROR'].includes(row.status) : row.status === 'MISSING').map(row => row.materialNo)
  const waiting = inspection === undefined ? [] : requirements.filter(row => !['OK', 'MISSING', 'ERROR'].includes(row.status)).map(row => row.message).filter(Boolean)
  return [...(errors.length ? [`取价查询失败，请重新检查：${[...new Set(errors)].join('、')}`] : []),
    ...(missing.length ? [`以下焊料暂无可用价格，需在价格模块处理：${[...new Set(missing)].join('、')}`] : []),
    ...new Set(waiting)].join('；')
})
watch(busy, value => emit('busy', value))
watch(inputKey, value => emit('dirty', value !== savedInput.value))
watch(entryMode, value => {
  if (value === 'MANUAL') buffers.MANUAL.items.filter(row => row.materialNo && row.lookupStatus === 'PENDING').forEach(row => lookup(row))
})

function restore(data, initial = false) {
  workspace.value = data
  const decision = data.content?.vacuum
  vacuum.choice = decision == null ? '' : decision.required ? 'YES' : 'NO'
  vacuum.quantity = String(decision?.quantity ?? '')
  const savedMode = data.content?.entryMode === 'NONE' ? 'NONE'
    : ['MANUAL', 'REFERENCE', 'UPLOAD'].includes(data.content?.entryMode) ? data.content.entryMode
      : data.content?.items?.length ? 'REFERENCE' : ''
  if (initial || savedMode === 'NONE') {
    buffers.UPLOAD = emptySolder(); buffers.REFERENCE = emptySolder(); buffers.MANUAL = { reference: null, items: [solderRow()] }
    references.value = []; searched.value = false; keyword.value = ''
  }
  needsSolder.value = savedMode === 'NONE' ? 'NO' : savedMode ? 'YES' : ''
  mode.value = needsSolder.value === 'YES' ? savedMode : ''
  if (mode.value) {
    buffers[savedMode] = { reference: data.content.reference ?? null, items: data.content.items.map(solderRow) }
  }
  savedInput.value = inputKey.value
  emit('dirty', false)
}
watch(() => [props.productId, props.versionId, props.previewData], async () => {
  const generation = ++loadGeneration
  loading.value = true
  try { const data = props.previewData || await fetchTechnicalDataSolder(props.productId, props.versionId); if (!disposed && generation === loadGeneration) restore(data, true) }
  catch (error) { if (!disposed && generation === loadGeneration) showErrorOnce(error, '焊料资料加载失败') }
  finally { if (!disposed && generation === loadGeneration) loading.value = false }
}, { immediate: true })

async function search() {
  if (!canEdit.value || entryMode.value !== 'REFERENCE') return
  if (!keyword.value.trim()) return ElMessage.warning('请输入参考成品料号或型号')
  searching.value = true; references.value = []; searched.value = true
  try { references.value = await fetchTechnicalDataSolderReferences(props.productId, keyword.value.trim()) }
  catch (error) { showErrorOnce(error, '焊料参考查询失败') }
  finally { searching.value = false }
}
function selectReference(source) {
  if (buffers.REFERENCE.reference?.fingerprint !== source.evidence.fingerprint) {
    buffers.REFERENCE = { reference: source.evidence, items: source.items.map(solderRow) }
  }
  searched.value = false
}
function addRow() { buffers.MANUAL.items.push(solderRow()) }
function removeRow(row) {
  clearTimeout(timers.get(row.uiId)); timers.delete(row.uiId); generations.delete(row.uiId)
  form.value.items.splice(form.value.items.indexOf(row), 1)
}
function changeMaterial(row, value) {
  clearTimeout(timers.get(row.uiId))
  generations.set(row.uiId, (generations.get(row.uiId) || 0) + 1)
  Object.assign(row, { materialNo: value, name: '', drawingNo: '', evidence: null, materialFingerprint: null,
    lookupStatus: value.trim() ? 'PENDING' : 'EMPTY', lookupMessage: value.trim() ? '正在查询料品档案…' : '输入料号后自动带出' })
  if (value.trim()) timers.set(row.uiId, setTimeout(() => lookup(row), 220))
}
async function lookup(row) {
  clearTimeout(timers.get(row.uiId)); timers.delete(row.uiId)
  const code = row.materialNo.trim(), productId = props.productId
  if (!code || entryMode.value !== 'MANUAL') return
  const generation = (generations.get(row.uiId) || 0) + 1
  generations.set(row.uiId, generation)
  row.lookupStatus = 'PENDING'; row.lookupMessage = '正在查询料品档案…'
  const current = () => !disposed && productId === props.productId && entryMode.value === 'MANUAL'
    && buffers.MANUAL.items.includes(row) && row.materialNo.trim() === code && generations.get(row.uiId) === generation
  try {
    const result = await fetchTechnicalDataSolderMaterial(productId, code)
    if (!current()) return
    const valid = ['FOUND', 'NO_DRAWING'].includes(result.status)
    Object.assign(row, { lookupStatus: result.status, lookupMessage: result.message,
      name: result.material?.name || '', drawingNo: valid ? result.material?.drawingNo || '' : '',
      materialFingerprint: valid ? result.material.fingerprint : null,
      evidence: valid ? { material: result.material, bom: null, sourceQuantityKg: null } : null })
    if (valid) row.materialNo = result.material.materialNo
  } catch {
    if (current()) Object.assign(row, { lookupStatus: 'ERROR', lookupMessage: '料品档案查询失败，请重试', drawingNo: '', materialFingerprint: null, evidence: null })
  }
}
async function importFile(file) {
  if (!canEdit.value || entryMode.value !== 'UPLOAD' || busy.value) return
  const productId = props.productId, original = workspace.value
  saving.value = true
  try {
    const imported = await readMaterialWorkbook('SOLDER', file, code => fetchTechnicalDataSolderMaterial(productId, code))
    if (disposed || productId !== props.productId || workspace.value !== original || !canEdit.value) throw new Error('产品已切换，请重新导入')
    buffers.UPLOAD = imported
    ElMessage.success(`已读取 ${imported.items.length} 条焊料明细，核对后请保存`)
  } finally { saving.value = false }
}
async function save(next) {
  if (props.trial) return
  if (!canEdit.value || busy.value || !entryMode.value) return
  saving.value = true
  try {
    if (entryMode.value === 'MANUAL') await Promise.all(form.value.items.filter(row => row.lookupStatus === 'PENDING').map(lookup))
    const data = await saveTechnicalDataSolder(props.productId, payload())
    restore(data)
    ElMessage.success(data.issues.length ? '草稿已保存，请补齐焊料用量后提交'
      : data.vacuumOnly ? '板换真空炉用电已保存' : data.vacuumModel ? '焊料和真空炉用电已保存' : '焊料资料已保存')
    emit('saved', { next: next && !data.issues.length })
  } catch (error) { showErrorOnce(error, '焊料保存失败，本次输入已保留') }
  finally { saving.value = false }
}
onBeforeUnmount(() => { disposed = true; timers.forEach(clearTimeout); timers.clear(); generations.clear() })

// The workbench owns the shared footer; validation and saving stay in this form.
defineExpose({
  getPreviewInputs: () => entryMode.value ? { solder: payload() } : {},
  save,
  canSave: computed(() => !props.trial && canEdit.value && !busy.value && Boolean(entryMode.value) && (entryMode.value !== 'UPLOAD' || form.value.items.length > 0)),
})
</script>

<style scoped>
.solder-form { max-width:1040px; color:#26394a; container-type:inline-size; }
.solder-choice { display:flex; flex-wrap:wrap; align-items:center; gap:8px 14px; padding:0 0 12px; font-weight:600; }
.solder-choice :deep(.el-radio-button__inner) { min-width:58px; }
.solder-choice :deep(.el-radio-button.is-active .el-radio-button__inner),
.modes :deep(.el-radio-button.is-active .el-radio-button__inner) {
  color:#184f77; background:#e8f2fa; border-color:#83b3d6; box-shadow:-1px 0 0 #83b3d6;
}
.zero-solder { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px 14px;
  padding:10px 12px; background:#f2f7fa; border-left:2px solid #6897b7; }
.zero-solder strong { font-variant-numeric:tabular-nums; }
.modes { margin:2px 0 12px; }
.search-bar { display:flex; gap:8px; max-width:540px; margin-bottom:12px; }
.source-note { padding:8px 10px; background:#f3f6fa; border-radius:4px; }
.detail-heading { display:flex; justify-content:space-between; gap:10px; align-items:center; margin:12px 0 6px; }
.hint,small { font-size:13px; color:#596a7d; line-height:1.5; }
small { display:block; margin-top:4px; }
.error { color:#a62f2b; }
.solder-items input { width:100%; box-sizing:border-box; padding:7px; font:inherit; border:1px solid #cbd3df; border-radius:4px; }
.solder-items input:disabled { background:#f5f7fa; color:#576173; }
.el-alert { margin-top:10px; }
@container (max-width:360px) { .search-bar { flex-wrap:wrap; } }
</style>
