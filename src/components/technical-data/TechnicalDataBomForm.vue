<template>
  <section class="bom-form">
    <el-skeleton v-if="loading" :rows="4" animated />
    <el-alert v-else-if="sourceError" :title="sourceError" type="error" :closable="false"><el-button link type="primary" @click="loadSource">重新读取</el-button></el-alert>
    <TechnicalCompleteBomForm v-else-if="technicalPath" ref="completeForm" :product-id="productId" :state="bomState" :allowed="drawingEditable"
      :preview="!drawingEditable && !historical && !bomState?.bom"
      :preview-context="previewContext" :scrap-gaps="scrapGaps"
      @dirty="setDirty('complete', $event)" @busy="setBusy('complete', $event)" @saved="completeSaved" />
    <template v-else-if="historical && !drawingVersionId">
      <el-alert title="本次提交未包含图库明细，以下仅显示本次提交保存的制造件资料。" type="info" :closable="false" />
      <TechnicalDataManufacturingForm v-if="manufacturingVersionId" :product-id="productId" :version-id="manufacturingVersionId" />
    </template>
    <template v-else>
    <el-alert v-if="bomState?.source?.state === 'UNCONFIRMED'" :title="bomState.source.message" type="warning" :closable="false" />
    <section v-if="taskView && manufacturing" class="task-list" aria-label="技术待补">
      <h3 v-if="needsRelationCheck">核对制造件用料</h3>
      <h3 v-else-if="!showMakeParts || pendingNodes.length || completedInputs.length">技术待补 <span>{{ pendingNodes.length }} 项</span></h3>
      <p v-if="manufacturing.source?.unavailableReason" role="alert">{{ manufacturing.source.unavailableReason }}</p>
      <div v-else-if="needsRelationCheck" class="relation-review">
        <p role="status">{{ previousDrawingDraft ? '图库已更新，当前制造件无需另填原料。核实后将按当前关系保存，替换旧稿中的制造件用料。' : '当前制造件无需另填原料，请核对下级关系后保存。' }}</p>
        <el-button type="primary" :disabled="busy" @click="confirmRelations(false)">重新核实制造件关系</el-button>
      </div>
      <p v-else-if="!showMakeParts && !pendingNodes.length && !completedInputs.length && !blockingMessages.length" role="status">
        {{ relationRows.length ? '当前制造件已有下级用料，无需重复填写。' : '当前没有待技术填写的节点。' }}
      </p>
      <div v-if="pendingNodes.length" class="task-head" aria-hidden="true">
        <span>零件</span><span>图号</span><span>{{ pendingNodes.some(node => node.recipeComponents?.length) ? '形态 / 配方组分' : '形态属性' }}</span><span>待补内容</span>
      </div>
      <button v-for="node in pendingNodes" :key="node.sourceNodeId" type="button" class="task-row"
        :aria-expanded="String(node.sourceNodeId) === String(activeNodeId)" :disabled="busy" @click="toggle(node)">
        <strong>{{ node.name }}<small class="drawing-location">{{ locationLabel(node) }}</small></strong>
        <span>{{ node.drawingNo }}</span>
        <template v-if="node.recipeComponents?.length">
          <span><span v-for="part in node.recipeComponents" :key="part.model" class="recipe-line">{{ part.model }} · {{ part.materialNo || (part.candidates?.length ? '待选料号' : '按型号') }} · {{ drawingRecipePrice(manufacturing.priceRequirements, part.priceKey || part.materialNo, part.unit) }}</span></span>
          <b>{{ canFillManufacturing ? '填写组分用料' : '待补组分用料' }}</b>
        </template>
        <template v-else>
          <span v-if="node.state === 'SUPPLY_NEEDED'" class="shape-cell">未选择</span>
          <span v-else class="shape-cell" :title="node.catalogShape && '档案形态：' + node.catalogShape">{{ supplyLabels[node.effectiveShape || node.supplyMode] ? supplyLabels[node.effectiveShape || node.supplyMode] + '件' : node.effectiveShape === 'VIRTUAL' ? '虚拟件' : '待确认' }}</span>
          <b v-if="node.state === 'SUPPLY_NEEDED'">{{ canFillManufacturing ? '请选择供货方式' : '待技术选择供货方式' }}</b>
          <b v-else>待补用料</b>
        </template>
      </button>
      <p v-for="message in blockingMessages" :key="message" role="status">{{ message }}</p>
      <details v-if="previousDrawingDraft" class="completed-inputs">
        <summary>查看图库修正前保存的用料</summary>
        <p v-for="part in previousDrawingDraft.supplies" :key="part.sourceNodeId">
          {{ part.drawingNo }} · {{ part.itemNo }}<template v-if="part.quantityPerParent != null"> · 每份用量 {{ part.quantityPerParent }} {{ part.unit }}</template>
        </p>
        <p v-for="part in previousDrawingDraft.items" :key="part.itemKey">
          {{ part.evidence?.parentName }} {{ part.parentMaterialNo }} · {{ part.rawMaterialNo }} · 单件用量 {{ part.quantityPerParent }} {{ part.unit }}
        </p>
      </details>
      <details v-if="completedInputs.length" class="completed-inputs" :open="!pendingNodes.length">
        <summary>已确认用料（{{ completedInputs.length }}）</summary>
        <div class="completed-table" tabindex="0" role="region" aria-label="已确认用料">
          <table>
            <thead><tr><th scope="col">零件／图号</th><th scope="col">图库位置</th><th scope="col">BOM 用量</th><th scope="col">供货方式</th><th scope="col">用料料号</th><th scope="col">操作</th></tr></thead>
            <tbody>
              <tr v-for="row in completedRows" :key="row.node.sourceNodeId">
                <th scope="row">{{ row.node.name }}<small v-if="row.node.drawingNo">{{ row.node.drawingNo }}</small><small v-if="row.specification">{{ row.specification }}</small></th>
                <td>{{ row.parentName }}<small v-if="row.position">{{ row.position }}</small></td>
                <td>{{ row.quantity ?? '—' }} {{ row.unit }}</td>
                <td>{{ row.supply }}</td><td>{{ row.materialNo || '—' }}</td>
                <td><el-button link type="primary" :disabled="busy" :aria-expanded="String(row.node.sourceNodeId) === String(activeNodeId)"
                  @click="toggle(row.node)">{{ String(row.node.sourceNodeId) === String(activeNodeId) ? '收起' : manufacturingTrial ? '试填' : manufacturingEditable ? '修改' : '查看' }}</el-button></td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>
      <TechnicalMakePartDetails v-if="showMakeParts && !needsRelationCheck"
        :key="productId + ':' + manufacturing.expectedVersion" :product-id="productId"
        :disabled="busy || dirtyParts.drawing || dirtyParts.manufacturing" :version="manufacturing.expectedVersion"
        @busy="setBusy('usage', $event)" @dirty="setDirty('usage', $event)" @saved="saved" />
      <details v-if="relationRows.length" class="completed-inputs" :open="!showMakeParts && !pendingNodes.length && !completedInputs.length">
        <summary>{{ showMakeParts ? '原始 BOM 下级用料' : '当前制造件下级用料' }}（{{ relationRows.length }} 行）</summary>
        <div class="completed-table relation-table" tabindex="0" role="region" aria-label="当前制造件下级用料">
          <table>
            <thead><tr><th scope="col">直接母件 / 料号</th><th scope="col">下级物料 / 料号</th><th scope="col">用量</th><th scope="col">母件底数</th><th scope="col">图库位置</th></tr></thead>
            <tbody>
              <tr v-for="{ node, child, parentName, parentCode } in relationRows" :key="node.sourceNodeId + ':' + child.nodeKey">
                <th scope="row">{{ parentName }}<small>{{ parentCode }}</small></th>
                <td>{{ child.materialName }}<small>{{ child.materialCode }}</small></td>
                <td>{{ technicalBomQuantity(child.qtyPerParent) }} {{ child.unit }}</td>
                <td>{{ technicalBomQuantity(child.parentBaseQty ?? 1) }}</td>
                <td>{{ node.drawingNo }}<small>{{ locations.get(String(node.sourceNodeId))?.position }} · {{ child.sourceU9BomId ? 'U9' : '已确认 BOM' }}</small></td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>
      <div v-if="activeNodeId != null" ref="activeMaterial" class="task-editor">
        <TechnicalDataManufacturingForm ref="manufacturingForm" :key="activeNodeId" :product-id="productId"
          :initial-state="manufacturing" :source-node-id="activeNodeId" :editable="manufacturingEditable" :trial="manufacturingTrial" compact
          :price-editable="priceEditable" @dirty="setDirty('manufacturing', $event)" @busy="setBusy('manufacturing', $event)"
          @saved="saved" @open-price="emit('open-price')" />
      </div>
    </section>
    <section v-if="manufacturing?.historical && savedComponents.length" aria-label="已提交的采购用量">
      <h3>已提交的采购用量</h3>
      <p v-for="part in savedComponents" :key="part.sourceNodeId">
        {{ part.drawingNo }} · {{ part.catalogMatched ? part.itemNo : '按型号' }} · 实际用量 {{ part.quantityPerParent }} {{ part.unit }}
      </p>
    </section>
    <p v-if="focusUnavailable" role="status">所选节点的图库版本或待补状态已变化，请核对当前明细。</p>
    <TechnicalDataDrawingForm ref="drawingForm" :product-id="productId" :oa-no="oaNo"
      :manufacturing-nodes="manufacturing?.source?.nodes" :recipe-prices="manufacturing?.priceRequirements"
      :source-revision="!historical && !editingMaterial && !dirtyParts.complete ? sourceRevision : undefined"
      :hold-source-updates="editingMaterial" :editable="drawingEditable && !activeNodeId" :version-id="drawingVersionId" integrated
      :compact="taskView" :expanded-node-id="taskView ? null : activeNodeId" @loaded="drawingLoaded" @dirty="setDirty('drawing', $event)"
      @busy="setBusy('drawing', $event)" @saved="saved">
      <template #node-status="{ row }">
        <el-button v-if="expandable(row)" link type="primary" :disabled="busy" @click="toggle(row)">
          {{ nodeAction(row) }}
        </el-button>
        <span v-else>{{ nodeMessage(row) }}</span>
      </template>
      <template #manufacturing="{ row }">
        <div v-if="manufacturing" ref="activeMaterial" class="manufacturing-node">
          <TechnicalDataManufacturingForm ref="manufacturingForm" :key="row.sourceNodeId" :product-id="productId"
            :initial-state="manufacturing" :source-node-id="row.sourceNodeId" :editable="manufacturingEditable" :trial="manufacturingTrial" :version-id="manufacturingVersionId"
            :price-editable="priceEditable" @dirty="setDirty('manufacturing', $event)" @busy="setBusy('manufacturing', $event)"
            @saved="saved" @open-price="emit('open-price')" />
        </div>
      </template>
    </TechnicalDataDrawingForm>
    </template>
    <el-alert v-if="manufacturingError" :title="manufacturingError" type="warning" :closable="false" />
  </section>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { fetchTechnicalDataManufacturing, fetchTechnicalBom, saveTechnicalDataManufacturing } from '../../api/technicalDataTasks'
import TechnicalDataDrawingForm from './TechnicalDataDrawingForm.vue'
import TechnicalDataManufacturingForm from './TechnicalDataManufacturingForm.vue'
import TechnicalMakePartDetails from './TechnicalMakePartDetails.vue'
import TechnicalCompleteBomForm from './TechnicalCompleteBomForm.vue'

import { technicalBomQuantity } from '../../utils/technicalBomQuantity'
import { allowsTechnicalBom, canConfirmDrawingRelations, drawingRelationRows, previousDrawingInputs, drawingRecipeChildIds, drawingRecipePrice, drawingLocations, pendingDrawingNodes, supplyLabels } from '../../utils/technicalBomWorkbench'

const props = defineProps({ productId: Number, oaNo: String, drawingEditable: Boolean, manufacturingEditable: Boolean, manufacturingTrial: Boolean, optionalMakeParts: Boolean,
  drawingVersionId: Number, manufacturingVersionId: Number, focusNodeId: String, focusVersion: String, historical: Boolean, priceEditable: Boolean, previewContext: Object, scrapGaps: Array, bomIssues: Array, sourceRevision: String })
const emit = defineEmits(['dirty', 'busy', 'saved', 'open-price'])
const drawingForm = ref(null), manufacturingForm = ref(null), activeNodeId = ref(null)
const completeForm = ref(null), bomState = ref(null), loading = ref(false), sourceError = ref('')
const technicalPath = computed(() => !!bomState.value?.bom || allowsTechnicalBom(bomState.value?.source))
const manufacturing = ref(null), manufacturingError = ref('')
const canFillManufacturing = computed(() => !props.historical && !manufacturing.value?.historical
  && (props.manufacturingEditable || props.manufacturingTrial))
const drawingRows = ref([])
const savedComponents = computed(() => (manufacturing.value?.saved?.supplies || []).filter(part => part.quantityPerParent != null))
const previousDrawingDraft = computed(() => previousDrawingInputs(manufacturing.value))
const relationRows = computed(() => drawingRelationRows(manufacturing.value?.source?.nodes))
const showMakeParts = computed(() => !props.historical && !props.manufacturingTrial && manufacturing.value?.bomComposed
  && !manufacturing.value.historical && !previousDrawingDraft.value && relationRows.value.length > 0
  && (props.optionalMakeParts || props.manufacturingEditable && manufacturing.value.editable && manufacturing.value.saved?.evidence))
const needsRelationCheck = computed(() => props.manufacturingEditable && activeNodeId.value == null
  && !dirtyParts.drawing && !dirtyParts.manufacturing && canConfirmDrawingRelations(manufacturing.value))
const dirtyParts = reactive({ drawing: false, manufacturing: false, complete: false, usage: false })
const editingMaterial = computed(() => dirtyParts.manufacturing || dirtyParts.usage)
const busyParts = reactive({ drawing: false, manufacturing: false, source: false, complete: false, entry: false, usage: false })
const busy = computed(() => Object.values(busyParts).some(Boolean))
const activeMaterial = ref(null)
const taskView = computed(() => !props.historical)
const pendingNodes = computed(() => pendingDrawingNodes(manufacturing.value))
const locations = computed(() => drawingLocations(manufacturing.value?.source?.nodes))
function locationLabel(node) {
  const location = locations.value.get(String(node.sourceNodeId))
  return [location?.path, location?.position].filter(Boolean).join(' · ')
}
const completedInputs = computed(() => {
  const saved = manufacturing.value?.saved
  const ids = new Set([...(saved?.items || []).map(row => String(row.parentSourceNodeId)),
    ...(saved?.supplies || []).map(row => String(row.sourceNodeId))])
  if (manufacturing.value?.historical) {
    return drawingRows.value.filter(row => ids.has(String(row.sourceNodeId)))
  }
  const pending = new Set(pendingNodes.value.map(row => String(row.sourceNodeId)))
  const children = drawingRecipeChildIds(manufacturing.value?.source?.nodes)
  return (manufacturing.value?.source?.nodes || []).filter(row => (row.recipeComponents?.length || row.supplyMode || ids.has(String(row.sourceNodeId)))
    && !children.has(String(row.sourceNodeId))
    && !pending.has(String(row.sourceNodeId)) && expandable(row))
})
const completedRows = computed(() => {
  const byId = new Map(drawingRows.value.map(row => [String(row.sourceNodeId), row]))
  const byKey = new Map(drawingRows.value.map(row => [row.itemKey, row]))
  const bySequence = new Map((manufacturing.value?.source?.nodes || []).map(row => [row.sourceSequence, row]))
  const saved = manufacturing.value?.saved
  const supplies = new Map((saved?.supplies || []).map(row => [String(row.sourceNodeId), row]))
  const raw = new Map()
  for (const row of saved?.items || []) {
    const id = String(row.parentSourceNodeId)
    if (!raw.has(id)) raw.set(id, new Set())
    if (row.rawMaterialNo) raw.get(id).add(row.rawMaterialNo)
  }
  return completedInputs.value.map(node => {
    const id = String(node.sourceNodeId)
    const drawing = byId.get(id)
    const supply = supplies.get(id)
    const direct = manufacturing.value?.source?.purchaseUsage?.[id]
    const parentKey = drawing?.parentItemKey || node.parentSourceSequence
    const parent = (drawing?.parentItemKey && byKey.get(drawing.parentItemKey))
      || (node.parentSourceSequence && bySequence.get(node.parentSourceSequence))
    const location = locations.value.get(id)
    return {
      node, parentName: location?.path || parent?.name || (parentKey ? '下级零件' : '顶层零件'),
      position: location?.position || drawing?.itemKey,
      specification: drawing?.specification, quantity: direct?.actual ?? supply?.quantityPerParent ?? drawing?.quantityPerParent ?? node.quantityPerParent,
      unit: direct?.unit || (supply?.quantityPerParent != null ? supply.unit : drawing?.unit || supply?.unit || ''),
      supply: supplyLabels[supply?.mode || node.supplyMode || node.effectiveShape] || (node.recipeComponents?.length ? '配方用料' : '—'),
      materialNo: [...(raw.get(id) || [])].join('、') || direct?.materialNo || supply?.itemNo || node.itemNo || drawing?.materialNo,
    }
  })
})
const blockingMessages = computed(() => {
  const messages = (manufacturing.value?.source?.nodes || [])
    .filter(node => ['WAIT_FINANCE', 'ERROR'].includes(node.state))
    .map(node => [node.drawingNo, node.name, node.message].filter(Boolean).join(' · '))
  return [...new Set([...messages, ...(props.bomIssues || []).map(issue => issue.message).filter(Boolean)])]
})
async function confirmRelations(next) {
  const current = manufacturing.value
  if (busy.value || !needsRelationCheck.value) return
  setBusy('manufacturing', true)
  try {
    const checked = await saveTechnicalDataManufacturing(props.productId, {
      expectedVersion: current.expectedVersion, sourceVersionId: current.source.sourceVersionId,
      sourceFingerprint: current.source.fingerprint, items: [],
    })
    await saved({ next: next && !checked.issues?.length, expectedVersion: checked.expectedVersion })
    if (checked.issues?.length) manufacturingError.value = checked.issues.join('；')
    else ElMessage.success('制造件关系已核实并保存')
  } catch (cause) { manufacturingError.value = cause?.message || '制造件关系核实失败，请刷新后重试' }
  finally { setBusy('manufacturing', false) }
}
const savedFocus = ref(null)
const focusUnavailable = computed(() => !!props.focusNodeId && !(savedFocus.value && String(manufacturing.value?.source?.sourceVersionId) === String(savedFocus.value.version)
  && expandable({ sourceNodeId: savedFocus.value.node })) && !!manufacturing.value && !props.historical
  && (!matchingFocus() || !expandable({ sourceNodeId: props.focusNodeId })))
function matchingFocus() {
  return props.focusVersion && String(manufacturing.value?.source?.sourceVersionId) === props.focusVersion
}
let focusHandled = false
let generation = 0
let entryGeneration = 0
async function loadSource() {
  const current = ++entryGeneration
  if (props.historical && !props.drawingVersionId) { bomState.value = null; return }
  loading.value = true; setBusy('entry', true); sourceError.value = ''
  try { const state = await fetchTechnicalBom(props.productId, props.drawingVersionId); if (current === entryGeneration) bomState.value = state }
  catch (error) { if (current === entryGeneration) sourceError.value = error?.message || 'BOM来源读取失败，请重试' }
  finally { if (current === entryGeneration) { loading.value = false; setBusy('entry', false) } }
}
watch(() => [props.productId, props.drawingVersionId, props.historical], loadSource, { immediate: true })
function setDirty(part, value) { dirtyParts[part] = value; emit('dirty', Object.values(dirtyParts).some(Boolean)) }
function setBusy(part, value) { busyParts[part] = value; emit('busy', busy.value) }
async function drawingLoaded(state) {
  const current = ++generation
  drawingRows.value = state.drawing?.nodes || []
  manufacturing.value = null; manufacturingError.value = ''
  setBusy('source', false)
  if (!state.drawing?.nodes?.length || props.historical && !props.manufacturingVersionId) return
  setBusy('source', true)
  try {
    const result = await fetchTechnicalDataManufacturing(props.productId, props.manufacturingVersionId)
    if (current !== generation) return
    if (String(result.historical ? result.saved?.evidence?.drawingSourceVersionId : result.source?.sourceVersionId) !== String(state.drawing.sourceVersionId)) {
      manufacturingError.value = '制造件与当前展示的图库版本不一致，请刷新核实来源。'
      return
    }
    manufacturing.value = result
    if (activeNodeId.value != null && !expandable({ sourceNodeId: activeNodeId.value })) activeNodeId.value = null
    if (!focusHandled && !props.historical && !dirtyParts.drawing && !dirtyParts.manufacturing) {
      let target
      if (props.focusNodeId) {
        if (matchingFocus()) target = sourceNodes.value.get(props.focusNodeId)
        if (target && !expandable(target)) target = null
      } else if (taskView.value && pendingNodes.value.length === 1) {
        target = pendingNodes.value[0]
      }
      if (target) { activeNodeId.value = target.sourceNodeId; await scrollToMaterial() }
      focusHandled = true
    }
  } catch (error) { if (current === generation) manufacturingError.value = error?.message || '制造件状态读取失败，请刷新重试' }
  finally { if (current === generation) setBusy('source', false) }
}
const sourceNodes = computed(() => new Map((manufacturing.value?.source?.nodes || []).map(node => [String(node.sourceNodeId), node])))
function sourceNode(row) { return sourceNodes.value.get(String(row.sourceNodeId)) }
function expandable(row) {
  if (!manufacturing.value) return false
  if (manufacturing.value.historical) return manufacturing.value.saved?.items?.some(item => String(item.parentSourceNodeId) === String(row.sourceNodeId))
    || manufacturing.value.saved?.supplies?.some(item => String(item.sourceNodeId) === String(row.sourceNodeId))
  const node = sourceNode(row)
  return node && (node.recipeComponents?.length || node.supplyMode || ['MISSING_RAW', 'SUPPLY_NEEDED'].includes(node.state))
}
function nodeAction(row) {
  if (String(activeNodeId.value) === String(row.sourceNodeId)) return '收起明细'
  const node = sourceNode(row)
  if (node?.recipeComponents?.length) return props.manufacturingEditable ? '填写组分用料' : '查看组分用料'
  if (node?.state === 'SUPPLY_NEEDED') return props.manufacturingEditable ? '选择供货方式' : '查看供货方式'
  const mode = manufacturing.value?.historical
    ? manufacturing.value.saved?.supplies?.find(item => String(item.sourceNodeId) === String(row.sourceNodeId))?.mode : node?.supplyMode
  if (mode) return supplyLabels[mode] + (mode === 'PURCHASE' || !props.manufacturingEditable ? ' · 查看明细' : ' · 填写原材料')
  return props.manufacturingEditable ? '填写原材料' : '查看制造件明细'
}
function nodeMessage(row) {
  if (busyParts.source) return '检查中'
  const node = sourceNode(row)
  if (['U9_READY', 'DRAWING_READY'].includes(node?.state)) return '已有下级关系'
  if (node?.message) return node.message
  return ({ PURCHASE: '沿用采购资料', EXCLUDED: '无需补录', WAIT_FINANCE: '待财务确认', ERROR: '来源待核实' })[row.processingState] || '查看图库明细'
}
async function scrollToMaterial() {
  await nextTick()
  activeMaterial.value?.scrollIntoView({ block: 'nearest' })
}
async function toggle(row) {
  if (busy.value) return
  if (dirtyParts.drawing) { ElMessage.warning('请先保存图库检查，或刷新放弃当前修改'); return }
  if (dirtyParts.manufacturing && !props.manufacturingTrial) {
    try { await ElMessageBox.confirm('当前节点或图库修改尚未保存，是否放弃修改？', '未保存的资料', { confirmButtonText: '放弃修改', cancelButtonText: '继续填写', type: 'warning' }) }
    catch { return }
  }
  setDirty('manufacturing', false)
  activeNodeId.value = String(activeNodeId.value) === String(row.sourceNodeId) ? null : row.sourceNodeId
  if (taskView.value && activeNodeId.value != null) await scrollToMaterial()
}
async function saved(result) {
  setDirty('drawing', false); setDirty('manufacturing', false)
  if (result.supplyNodeId != null) {
    activeNodeId.value = result.supplyNodeId
    savedFocus.value = { node: result.supplyNodeId, version: result.sourceVersionId }
  }
  await drawingForm.value?.refresh()
  emit('saved', result)
}
function completeSaved(result) { bomState.value = result; setDirty('complete', false); emit('saved', result) }
const activeForm = computed(() => technicalPath.value ? completeForm.value : activeNodeId.value == null ? drawingForm.value : manufacturingForm.value)
defineExpose({
  autoSaveBom: technicalPath, needsRelationCheck,
  getPreviewInputs: () => activeForm.value?.getPreviewInputs?.() || {},
  save: next => needsRelationCheck.value ? confirmRelations(next) : activeForm.value?.save(next),
  canSave: computed(() => !busy.value && !dirtyParts.usage && (needsRelationCheck.value || activeForm.value?.canSave)),
})
onBeforeUnmount(() => { generation++; entryGeneration++ })
</script>

<style scoped>
.bom-form { container-type:inline-size; }
.task-list { max-width:1040px; margin:12px 0 0; color:#26394a; }
.task-list h3 { font-size:16px; margin:0 0 8px; }
.task-list h3 span,.task-row span { font-size:13px; color:#536779; font-weight:400; }
.task-head,.task-row { display:grid; grid-template-columns:minmax(80px,1fr) minmax(110px,1.4fr) minmax(80px,.85fr) minmax(72px,.8fr); }
.task-head { gap:8px; padding:6px 12px; border-bottom:1px solid #d5dfe8; background:#f5f7fa; color:#626f7d; font-size:12px; }
.task-row { width:100%; text-align:left; align-items:baseline; gap:8px; border:0; border-bottom:1px solid #dde4eb; padding:9px 12px; color:inherit; background:white; cursor:pointer; font:inherit; }
.drawing-location { display:block; margin-top:3px; font-size:12px; font-weight:400; color:#536779; overflow-wrap:anywhere; }
.task-row b { color:#225987; font-size:13px; }
.recipe-line { display:block; overflow-wrap:anywhere; }
.task-row .shape-cell { color:#34475a; }
.task-row:hover,.task-row[aria-expanded=true] { background:#edf4fa; }
.task-row:focus-visible { outline:2px solid #225987; outline-offset:-2px; }
.relation-review { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; background:#edf6fc; padding:12px; border-radius:6px; }
.relation-review p { margin:0; font-size:14px; line-height:1.6; }
.relation-table { max-height:380px; }
.relation-table thead { position:sticky; top:0; }
.relation-table td { font-variant-numeric:tabular-nums; }
.completed-inputs { margin-top:12px; font-size:13px; }
.completed-inputs summary { cursor:pointer; color:#536779; }
.completed-table { margin-top:8px; overflow-x:auto; }
.completed-table table { width:100%; min-width:640px; border-collapse:collapse; text-align:left; }
.completed-table th,.completed-table td { padding:8px 10px; border-bottom:1px solid #dde4eb; vertical-align:middle; }
.completed-table thead { background:#f5f7fa; }
.completed-table small { display:block; margin-top:3px; color:#536779; font-weight:400; }
.task-editor { margin-top:10px; padding:12px 14px; border:1px solid #d4e0eb; border-radius:6px; background:#fff; }
@container (max-width:510px) {
  .task-head,.task-row { grid-template-columns:minmax(0,1.25fr) minmax(64px,.8fr) minmax(64px,.8fr); gap:4px 8px; }
  .task-head span:nth-child(2) { display:none; }
  .task-row span:nth-child(2) { grid-area:2/1/3/4; font-size:12px; }
  .task-editor { padding:12px; }
}
.manufacturing-node { box-sizing:border-box; width:min(100%,100cqw); padding:12px 20px; background:#fff; }
@container (max-width:680px) { .manufacturing-node { padding:8px; } }
</style>
