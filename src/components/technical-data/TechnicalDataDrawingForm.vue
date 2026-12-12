<template>
  <div v-loading="loading && !!state" class="drawing-form" :aria-busy="loading">
    <el-skeleton v-if="loading && !state" :rows="4" animated aria-label="正在读取图库明细" />
    <el-alert v-if="loadError" :title="loadError" type="warning" :closable="false"><el-button link type="primary" :disabled="loading || busy" @click="load(true)">重新读取图库明细</el-button></el-alert>
    <template v-if="state">
      <template v-if="!compact || !state.acquired || state.sourceChanged || canEdit">
      <div v-if="!compact" class="drawing-status" aria-label="图库处理状态">
        <el-tag :type="state.acquired ? 'success' : 'warning'">{{ state.acquired ? '明细已取得' : '明细待检查' }}</el-tag>
        <el-tag :type="state.materialsMatched ? 'success' : 'info'">{{ state.materialsMatched ? '物料已匹配' : '物料待处理' }}</el-tag>
        <el-tag :type="state.bomPublished ? 'success' : 'info'">{{ state.bomPublished ? 'BOM 已就绪' : state.bomComposed ? 'BOM 已组好' : 'BOM 尚未就绪' }}</el-tag>
      </div>
      <el-alert v-if="state.message && (!compact || !state.acquired)" :title="state.message" :type="state.acquired ? 'success' : 'warning'" :closable="false" show-icon />
      <el-alert v-if="state.sourceChanged" :title="compact ? '图库来源已变化，请重新检查。' : '当前图库来源已有变化。下表保留本次保存或提交的明细，重新检查后才能采用新来源。'" type="warning" :closable="false" />
      <div v-if="canEdit" class="recheck-controls">
        <p>检查本产品的图库结果。有差异时由报价员在报价单打开编辑页确认；确认后的明细作为后续报价依据。</p>
        <el-select v-if="drawingOptions.length > 1" v-model="drawingNo" aria-label="本产品图号" placeholder="选择料品档案查到的图号" @change="changed">
          <el-option v-for="option in drawingOptions" :key="option.drawingNo" :value="option.drawingNo" :label="`${option.drawingNo} · ${option.materialNo || option.name || 'OA 提供'}`" />
        </el-select>
        <p v-else-if="drawingOptions.length">本次检查图号：<b>{{ drawingOptions[0].drawingNo }}</b></p>
        <el-alert v-else title="料品档案未查到本产品图号，请核实料号，或型号和规格。" type="warning" :closable="false" />
        <div class="recheck-actions">
          <el-checkbox v-model="maintained" :disabled="busy" @change="changed">确认检查本产品图库结果</el-checkbox>
        </div>
      </div>
      <div v-if="!compact && state.drawing?.nodes?.length" class="drawing-details">
        <p>图号 {{ state.drawing.evidence?.drawingNo || '—' }} · 核算月份 {{ state.accountingMonth }} · 取得时间 {{ state.drawing.evidence?.acquiredAt?.replace('T', ' ') || '—' }}</p>
        <el-table :data="rows" row-key="itemKey" :expand-row-keys="expandedKeys" border size="small" :class="{ 'integrated-bom': integrated }">
          <el-table-column v-if="integrated" type="expand" width="1"><template #default="{ row }"><slot v-if="String(row.sourceNodeId) === String(expandedNodeId)" name="manufacturing" :row="row" /></template></el-table-column>
          <el-table-column label="序号" width="70"><template #default="{ $index }">{{ $index + 1 }}</template></el-table-column>
          <el-table-column prop="drawingNo" label="图号" min-width="150" />
          <el-table-column prop="name" label="名称" min-width="135" />
          <el-table-column prop="sourceMaterial" label="材质" width="90" />
          <el-table-column prop="quantityPerParent" label="母件用量" width="95" />
          <el-table-column label="图库重量" width="110"><template #default="{ row }">{{ row.sourceWeight == null ? '未提供' : `${row.sourceWeight} ${row.sourceWeightUnit || '单位未注明'}` }}</template></el-table-column>
          <el-table-column label="U9 料号" min-width="160"><template #default="{ row }">
            <div v-if="row.recipeComponents?.length">
              <div v-for="part in row.recipeComponents" :key="part.model">
                {{ part.model }} · {{ part.materialNo || (part.candidates?.length ? '待选料号' : '按型号') }} · {{ drawingRecipePrice(recipePrices, part.priceKey || part.materialNo, part.unit) }}
              </div>
            </div>
            <el-tag v-else-if="row.matchStatus?.startsWith('TECH_')" size="small" type="info">技术已选{{ supplyLabels[row.matchStatus.slice(5)] }}</el-tag>
            <span v-else-if="row.currentMaterialNo">{{ row.currentMaterialNo }}</span>
            <el-tag v-else :type="['DRAWING_READY','EXCLUDED'].includes(row.processingState) ? 'info' : 'warning'" size="small">
              {{ hasMultipleDrawingMaterials(row) ? '存在多个料号' : materialStatus[row.processingState] || '待财务确认' }}
            </el-tag>
          </template></el-table-column>
          <el-table-column v-if="integrated" label="补录情况" min-width="155"><template #default="{ row }"><slot name="node-status" :row="row" /></template></el-table-column>
        </el-table>
        <p class="hint">图库重量保留来源单位；毛重填 kg，净长填毫米。可沿图库下级处理的节点无需匹配 U9；实际需要确认的料号由财务处理。</p>
        <el-button v-if="state.canResolveMaterials && !state.bomPublished && !state.sourceChanged" @click="resolveMaterials">{{ state.materialsMatched ? '查看 U9 料号与 BOM' : '财务确认 U9 料号' }}</el-button>
      </div>
      <el-empty v-else-if="!compact" description="尚未保存本产品的有效图库明细" :image-size="60" />
      </template>
    </template>
    <el-empty v-else-if="!loading" description="图库资料读取失败，请刷新重试" :image-size="60" />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useRouter } from 'vue-router'
import { fetchTechnicalDataDrawing, recheckTechnicalDataDrawing } from '../../api/technicalDataTasks'
import { hasMultipleDrawingMaterials } from '../../utils/drawingPreparation'
import { showErrorOnce } from '../../utils/errorHandler'

import { drawingRecipeChildIds, drawingRecipePrice, supplyLabels } from '../../utils/technicalBomWorkbench'

const props = defineProps({ productId: { type: Number, required: true }, editable: Boolean, versionId: Number, oaNo: String, integrated: Boolean, compact: Boolean, holdSourceUpdates: Boolean, expandedNodeId: [String, Number], sourceRevision: String, manufacturingNodes: Array, recipePrices: Array })
const materialStatus = { RECIPE_NEEDED: '待确认组分用量', SUPPLY_NEEDED: '可补供货方式', DRAWING_READY: '按子件核算', EXCLUDED: '无需匹配', WAIT_FINANCE: '待财务确认' }
const emit = defineEmits(['dirty', 'busy', 'saved', 'loaded'])
const router = useRouter()
const loading = ref(false)
const busy = ref(false)
const state = ref(null)
const maintained = ref(false)
const drawingNo = ref('')
const loadError = ref('')
let generation = 0
let lastSourceRevision = ''
const canEdit = computed(() => props.editable && state.value?.editable)
const drawingOptions = computed(() => [...new Map((state.value?.drawingOptions || []).map(option => [option.drawingNo, option])).values()])
const rows = computed(() => {
  const resolutions = new Map((state.value?.resolutions || []).map(row => [String(row.sourceNodeId), row]))
  const recipes = new Map((props.manufacturingNodes || []).filter(row => row.recipeComponents?.length)
    .map(row => [String(row.sourceNodeId), row.recipeComponents]))
  const children = drawingRecipeChildIds(props.manufacturingNodes)
  return (state.value?.drawing?.nodes || []).filter(row => !children.has(String(row.sourceNodeId))).map(row => ({ ...row,
    recipeComponents: recipes.get(String(row.sourceNodeId)), currentMaterialNo: resolutions.get(String(row.sourceNodeId))?.materialNo || row.materialNo,
    matchStatus: resolutions.get(String(row.sourceNodeId))?.matchStatus, processingState: resolutions.get(String(row.sourceNodeId))?.processingState }))
})
const expandedKeys = computed(() => rows.value.filter(row => props.expandedNodeId != null && String(row.sourceNodeId) === String(props.expandedNodeId)).map(row => row.itemKey))
function changed() { emit('dirty', maintained.value || Boolean(drawingNo.value && drawingOptions.value.length > 1)) }
async function load(preserveSelection = false) {
  const request = ++generation
  loading.value = true
  try {
    const result = await fetchTechnicalDataDrawing(props.productId, props.versionId)
    if (request !== generation) return
    if (preserveSelection && props.holdSourceUpdates) {
      lastSourceRevision = ''
      return
    }
    state.value = result
    loadError.value = ''
    emit('loaded', result)
    if (preserveSelection) return
    const selected = result.drawing?.evidence?.drawingNo
    drawingNo.value = drawingOptions.value.some(option => option.drawingNo === selected) ? selected
      : drawingOptions.value.length === 1 ? drawingOptions.value[0].drawingNo : ''
  } catch (error) { if (request === generation) { loadError.value = '图库明细读取失败，已显示内容及当前填写已保留，请重试'; showErrorOnce(error, '图库资料读取失败') } }
  finally { if (request === generation) loading.value = false }
}
async function recheck(next = false) {
  if (!canEdit.value || !maintained.value || busy.value) return
  busy.value = true
  emit('busy', true)
  try {
    state.value = await recheckTechnicalDataDrawing(props.productId, {
      expectedVersion: state.value.expectedVersion, maintained: maintained.value, drawingNo: drawingNo.value,
    })
    maintained.value = false
    emit('dirty', false)
    emit('saved', { next: next && state.value.acquired })
    if (state.value.acquired) ElMessage.success('图库明细已取得并保存，可以继续下一项')
    else ElMessage.warning(state.value.message || '本次未取得有效明细，请查看原因后重试')
  } catch (error) { showErrorOnce(error, '图库复查未完成') }
  finally { busy.value = false; emit('busy', false) }
}
function resolveMaterials() {
  router.push({ name: 'electronic-drawing-material-resolution', params: { oaNo: props.oaNo, itemId: state.value.workflowId, taskId: state.value.workflowId },
    query: { accountingMonth: state.value.accountingMonth } })
}
watch(() => [props.productId, props.versionId], () => { state.value = null; maintained.value = false; drawingNo.value = ''; lastSourceRevision = props.sourceRevision || ''; loadError.value = ''; load() }, { immediate: true })
watch(() => [props.sourceRevision, busy.value, Boolean(state.value)], ([revision, saving, loaded]) => {
  if (!revision || saving || !loaded || props.versionId || revision === lastSourceRevision) return
  lastSourceRevision = revision
  void load(true)
})
onBeforeUnmount(() => { generation++ })
defineExpose({ refresh: load, save: recheck, canSave: computed(() => canEdit.value && !loading.value && !busy.value && maintained.value && Boolean(drawingNo.value)) })
</script>

<style scoped>
.integrated-bom :deep(.el-table__expand-icon) { visibility: hidden; pointer-events: none; }
.drawing-status, .recheck-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 16px; }
.drawing-form .el-alert { margin-bottom: 12px; }
.recheck-controls { padding: 12px 16px; border: 1px solid #dfe5ee; border-radius: 5px; margin: 16px 0; }
.recheck-controls .el-select { width: 100%; margin-bottom: 12px; }
.drawing-details p, .recheck-controls p { line-height: 1.7; }
.hint { color: #778396; font-size: 13px; }
</style>
