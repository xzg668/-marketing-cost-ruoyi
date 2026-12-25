<template>
  <section class="drawing-bom-preview" v-loading="loading">
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <template v-else>
      <p>图库共 {{ state.totalCount || 0 }} 条明细。</p>
      <p v-if="state.bomPublished">实际参与计价的物料和用量请查看计价 BOM。</p>
      <div class="drawing-toolbar">
        <div>
          <DrawingRecipeUsage v-if="supplementEnabled" ref="recipeEditor" :state="state" :product-model="product?.sunlModel"
            @saved="recipeSaved" />
          <el-button v-if="pendingTechnicalCount" type="primary" @click="openSupplement()">补录 BOM（{{ pendingTechnicalCount }} 项）</el-button>
          <el-button plain @click="openResolution()">{{ !pendingElectronicDrawingItems(state).length ? '查看物料匹配' : '查看并确认物料匹配' }}</el-button>
        </div>
        <div>
          <el-button size="small" :disabled="!tree.length" @click="setExpanded(true)">展开全部</el-button>
          <el-button size="small" :disabled="!tree.length" @click="setExpanded(false)">收起全部</el-button>
        </div>
      </div>
      <div class="drawing-tree-panel">
        <el-tree ref="treeRef" class="drawing-tree" :data="tree" node-key="sourceSequence"
          :props="treeProps" :indent="0" default-expand-all highlight-current
          :expand-on-click-node="false" aria-label="图库 BOM" @node-click="openDetail">
          <template #default="{ data }">
            <div class="drawing-node" :class="{ 'product-root': data.isProductRoot, 'parent-node': data.children.length }">
              <span v-if="data.recipeComponents?.length" class="node-code">配方</span>
              <span v-else class="node-code" :title="data.isProductRoot || data.resolvedMaterialCode && !isTechnicalSupply(data) ? '料号' : '电子图库图号'">{{ data.isProductRoot ? productIdentity(data) : (isTechnicalSupply(data) ? (data.technicalItemNo || data.drawingCode) : data.resolvedMaterialCode || data.drawingCode || '未匹配料号') }}</span>
              <span class="node-name">{{ data.isProductRoot ? data.productName : data.sourceName }}</span>
              <span v-if="inlineDrawingNo(data)" class="node-drawing-no">图号：{{ inlineDrawingNo(data) }}</span>
              <span v-if="(data.quantityUnit || data.nodeOrigin !== 'DRAWING') && data.resolvedMaterialSpec" class="node-drawing-no">{{ data.resolvedMaterialSpec }}</span>
              <span v-if="data.recipeComponents?.length" class="node-qty">图纸 {{ data.quantity }} 份 · 按组分计价</span>
              <span v-else-if="data.isRecipeComponent && data.quantity == null" class="node-qty">待填用量 {{ data.resolvedUnit }}</span>
              <span v-else-if="!data.isProductRoot && data.quantity != null" class="node-qty"
                :title="quantityLabel(data)">{{ data.isRecipeComponent ? "每份" : "×" }} {{ technicalBomQuantity(data.quantity) }} {{ data.nodeOrigin !== 'DRAWING' ? data.resolvedUnit : (data.quantityUnit || '') }}<template v-if="data.nodeOrigin !== 'DRAWING' && data.parentBaseQty != null && Number(data.parentBaseQty) !== 1"> / 母件底数 {{ data.parentBaseQty }}</template></span>
              <span v-if="data.nodeOrigin === 'DRAWING' && !data.recipeComponents?.length && !data.quantityUnit && data.pricingUsage?.quantity != null"
                class="node-qty">
                <template v-if="Number(data.quantity) > 0 && Number(data.pricingUsage.quantity) !== Number(data.quantity)">
                  单件计价用量 {{ perPieceAmount(data.pricingUsage.quantity, data.quantity) }} {{ data.pricingUsage.unit }} ·
                </template>
                实际用量 {{ data.pricingUsage.quantity }} {{ data.pricingUsage.unit }}
              </span>
              <el-tag v-if="data.nodeOrigin === 'U9'" type="info" size="small">U9 子 BOM</el-tag>
              <el-tag v-if="data.nodeOrigin === 'TECH_RAW'" type="success" size="small">补录原料</el-tag>
              <el-tag v-if="data.quantityUnit && !data.isRecipeComponent" class="finance-correction-tag" type="warning" size="small">财务修正</el-tag>
              <el-tag v-if="!data.isProductRoot && data.resolvedMaterialNature" class="material-nature-tag"
                :type="materialNatureInfo(data.resolvedMaterialNature).type" size="small"
                :title="isTechnicalSupply(data) ? '技术补录供货方式' : `料品档案属性：${data.resolvedMaterialNature}`">
                {{ materialNatureInfo(data.resolvedMaterialNature).label }}{{ isTechnicalSupply(data) ? ' · ' + drawingSupplyStatus(state) : '' }}
              </el-tag>
              <el-button v-if="data.recipeComponents?.length && data.canModify && supplementEnabled"
                v-hasPermi="['ingest:quote:cost-run:execute']" link type="primary" size="small" @click.stop="recipeEditor.open()">
                {{ data.requiresAction ? '填写用量' : '修改用量' }}
              </el-button>
              <el-tag v-else-if="hasMultipleDrawingMaterials(data)" class="pending-material-tag" type="warning" size="small">存在多个料号</el-tag>
              <el-tag v-else-if="data.processingState === 'SUPPLY_NEEDED'" class="pending-material-tag" type="warning" size="small">待选供货方式</el-tag>
              <el-tag v-else-if="data.requiresAction" class="pending-material-tag" type="warning" size="small">待财务确认料号</el-tag>
              <el-tag v-else-if="['MISSING_RAW', 'ERROR', 'WAIT_FINANCE'].includes(data.processingState) && !(data.processingState === 'MISSING_RAW' && (isTechnicalSupply(data) || state.complete) && state.supplyStatus === 'WAIT_APPROVAL')"
                :type="drawingIssueKind(data.processingState, data.processingMessage) === 'SYSTEM' ? 'danger' : 'warning'"
                size="small" :title="data.processingMessage">{{ nodePreparationLabel(data) }}</el-tag>
              <span v-if="data.children.length" class="node-child-count">{{ data.children.length }} 个子项</span>
              <span v-if="data.processingState === 'DRAWING_READY' && !data.recipeComponents?.length && isDrawingParent(data)" class="node-child-count">按子件核算</span>
              <el-button v-else-if="canOpenSupplement(data)" link type="primary" size="small"
                @click.stop="openSupplement(data)">{{ (isTechnicalSupply(data) || data.processingState === 'MISSING_RAW' && state.complete) && ['WAIT_APPROVAL', 'ACCEPTED'].includes(state.supplyStatus) ? '查看补录' : '去 BOM 补录' }}</el-button>
              <el-button v-if="!data.isProductRoot && data.canModify && !data.recipeComponents?.length && !isDrawingParent(data) && (!canOpenSupplement(data) || data.processingState === 'SUPPLY_NEEDED')"
                v-hasPermi="['ingest:quote:cost-run:execute']" link type="primary" size="small"
                @click.stop="openResolution(data.sourceNodeId)">
                {{ data.requiresAction ? '确认料号 / 拆分' : data.resolvedMaterialCode ? '修正 BOM' : '选择料号 / 拆分' }}
              </el-button>
            </div>
          </template>
        </el-tree>
      </div>
    </template>
    <el-drawer v-model="detailVisible" title="图库 BOM 节点详情" size="min(520px, 100%)" append-to-body>
      <el-descriptions v-if="selectedNode" :column="1" border>
        <template v-if="selectedNode.isProductRoot">
          <el-descriptions-item label="产品料号">{{ selectedNode.materialNo || '未填写' }}</el-descriptions-item>
          <el-descriptions-item label="产品名称">{{ selectedNode.productName || '—' }}</el-descriptions-item>
          <el-descriptions-item label="三花型号">{{ selectedNode.sunlModel || '—' }}</el-descriptions-item>
          <el-descriptions-item label="客户图号">{{ selectedNode.customerDrawing || '—' }}</el-descriptions-item>
          <el-descriptions-item label="电子图库图号">{{ state.electronicDrawingNo || '—' }}</el-descriptions-item>
        </template>
        <template v-else>
          <el-descriptions-item label="物料来源">{{ selectedNode.nodeOrigin === 'TECH_RAW' ? '补录原料' : selectedNode.nodeOrigin === 'U9' ? 'U9 子 BOM' : '电子图库' }}</el-descriptions-item>
          <el-descriptions-item label="物料名称">{{ selectedNode.sourceName || '—' }}</el-descriptions-item>
          <el-descriptions-item label="图号">{{ selectedNode.drawingCode || '—' }}</el-descriptions-item>
          <el-descriptions-item :label="quantityLabel(selectedNode)">{{ selectedNode.quantity ?? '—' }} {{ selectedNode.nodeOrigin !== 'DRAWING' ? selectedNode.resolvedUnit : (selectedNode.quantityUnit || '') }}</el-descriptions-item>
          <template v-if="selectedNode.nodeOrigin === 'U9'">
            <el-descriptions-item label="母件底数">{{ selectedNode.parentBaseQty ?? 1 }}</el-descriptions-item>
            <el-descriptions-item label="规格">{{ selectedNode.resolvedMaterialSpec || '—' }}</el-descriptions-item>
            <el-descriptions-item label="BOM 用途／版本">{{ selectedNode.bomPurpose || '—' }} / {{ selectedNode.bomVersion || '—' }}</el-descriptions-item>
          </template>
          <el-descriptions-item v-if="isTechnicalSupply(selectedNode)" label="核算料号">{{ selectedNode.technicalItemNo || selectedNode.drawingCode }}</el-descriptions-item>
          <el-descriptions-item label="已匹配料号" v-else>{{ selectedNode.resolvedMaterialCode || '—' }}</el-descriptions-item>
          <el-descriptions-item label="已匹配物料" v-if="!isTechnicalSupply(selectedNode)">{{ selectedNode.resolvedMaterialName || '—' }}</el-descriptions-item>
          <el-descriptions-item :label="isTechnicalSupply(selectedNode) ? '技术补录供货方式' : '料品档案属性'">{{ materialNatureInfo(selectedNode.resolvedMaterialNature).label }}</el-descriptions-item>
          <el-descriptions-item label="当前处理情况">{{ hasMultipleDrawingMaterials(selectedNode) ? '存在多个料号，请确认本行采用的 U9 料号' : selectedNode.processingMessage || (selectedNode.requiresAction ? '待确认料号' : '—') }}</el-descriptions-item>
        </template>
      </el-descriptions>
      <el-button v-if="selectedNode?.recipeComponents?.length && selectedNode.canModify && supplementEnabled"
        v-hasPermi="['ingest:quote:cost-run:execute']" type="primary" class="detail-action"
        @click="detailVisible = false; recipeEditor.open()">填写配方用量</el-button>
      <el-button v-else-if="selectedNode?.canModify && !selectedNode.recipeComponents?.length" v-hasPermi="['ingest:quote:cost-run:execute']"
        class="detail-action" type="primary" @click="openResolution(selectedNode.sourceNodeId)">
        修正料号、用量或拆分材料
      </el-button>
    </el-drawer>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { perPieceAmount } from '../../utils/drawingPurchaseQuantity'
import { fetchElectronicDrawingMaterialResolution } from '../../api/quoteRequests'
import DrawingRecipeUsage from './DrawingRecipeUsage.vue'
import { technicalBomQuantity } from '../../utils/technicalBomQuantity'
import { buildDrawingSourceTree, isTechnicalSupply, drawingSupplyStatus, pendingElectronicDrawingItems } from '../../utils/electronicDrawingMaterialResolution'
import { drawingIssueKind, hasMultipleDrawingMaterials } from '../../utils/drawingPreparation'
const props = defineProps({ oaNo: String, itemId: [String, Number], product: Object, month: String, revision: String,
  supplementEnabled: Boolean, resolutionState: Object, resolutionLoading: Boolean, resolutionError: String })
const emit = defineEmits(['saved'])
const recipeEditor = ref(null)
function recipeSaved(result) {
  state.value = result
  emit('saved')
}
const router = useRouter()
const state = ref({}), loading = ref(false), error = ref('')
const treeRef = ref(null), selectedNode = ref(null), detailVisible = ref(false)
const treeProps = { children: 'children', label: row => row.isProductRoot ? productIdentity(row) : row.sourceName }
let generation = 0
const tree = computed(() => buildDrawingSourceTree(state.value.items, props.product, state.value.bomPublished, state.value.supplyStatus))
watch(() => [props.itemId, props.month, props.revision, props.resolutionState, props.resolutionLoading, props.resolutionError], async () => {
  const current = ++generation
  if (props.resolutionState !== undefined) {
    state.value = props.resolutionState || {}; loading.value = props.resolutionLoading; error.value = props.resolutionError || ''
    detailVisible.value = false; selectedNode.value = null
    return
  }
  loading.value = true; error.value = ''; state.value = {}; detailVisible.value = false; selectedNode.value = null
  try {
    const result = await fetchElectronicDrawingMaterialResolution(props.itemId, props.month)
    if (current === generation) state.value = result || {}
  } catch (failure) {
    if (current === generation) error.value = failure?.message || '读取图库 BOM 失败，请刷新重试'
  } finally { if (current === generation) loading.value = false }
}, { immediate: true })
function productIdentity(product) {
  return product.materialNo || product.sunlModel || product.customerDrawing || '报价产品'
}
function nodePreparationLabel(node) {
  return { MANUFACTURING: '技术待补原料', CHILD_RELATION: '待补子件关系', MATERIAL_SHAPE: '待确认物料形态', SYSTEM: '资料读取异常' }[
    drawingIssueKind(node.processingState, node.processingMessage)] || '待完善资料'
}
function quantityLabel(node) {
  if (node.recipeComponents?.length) return '图纸份数'
  if (node.isRecipeComponent) return '每份用量'
  if (node.nodeOrigin === 'TECH_RAW') return '单件原料用量'
  if (node.nodeOrigin === 'U9') return 'U9 用量（按母件底数）'
  return node.quantityUnit ? '修正用量（相对父项）' : '图库数量（相对父项）'
}
function inlineDrawingNo(node) {
  if (node.isProductRoot) return state.value.electronicDrawingNo
  if (node.isRecipeComponent) return ''
  if (isTechnicalSupply(node)) return node.technicalItemNo && node.technicalItemNo !== node.drawingCode ? node.drawingCode : ''
  return node.resolvedMaterialCode && node.drawingCode !== '/' ? node.drawingCode : ''
}
function materialNatureInfo(nature) {
  if (nature === '制造件' || nature === '自制件') return { label: nature, type: 'primary' }
  if (nature === '采购件') return { label: nature, type: 'success' }
  if (nature === '委外加工件') return { label: nature, type: 'warning' }
  return { label: nature || '未获取', type: 'info' }
}
function setExpanded(expanded) {
  function visit(rows) {
    for (const row of rows) {
      const node = treeRef.value?.getNode(row.sourceSequence)
      if (node) node.expanded = expanded
      visit(row.children)
    }
  }
  visit(tree.value)
}
function isDrawingParent(node) {
  return !node.resolvedMaterialCode && !node.requiresAction && node.children.length > 0
}
const hasSupplementRoute = computed(() => router.getRoutes().some(route => route.path === '/collaboration/tasks'))
function canOpenSupplement(node) {
  return props.supplementEnabled && (node.processingState === 'SUPPLY_NEEDED' || node.processingState === 'MISSING_RAW' && !node.requiresAction || isTechnicalSupply(node))
    && node.sourceNodeId != null && hasSupplementRoute.value
}
const pendingTechnicalCount = computed(() => (state.value.items || []).filter(node =>
  canOpenSupplement(node) && ['SUPPLY_NEEDED', 'MISSING_RAW'].includes(node.processingState)
  && !['WAIT_APPROVAL', 'ACCEPTED'].includes(state.value.supplyStatus)).length)
function openSupplement(node) {
  router.push({ path: '/collaboration/tasks', query: {
    oaNo: props.oaNo, oaFormItemId: String(props.itemId), accountingMonth: props.month,
    returnTab: 'PRODUCT_DETAIL', focusModule: 'BOM', drawingVersion: String(state.value.sourceVersionId || ''),
    ...(node ? { sourceNodeId: String(node.sourceNodeId), ...(node.processingState === 'SUPPLY_NEEDED' || isTechnicalSupply(node) ? { drawingSupply: '1' } : {}) } : {}),
  } })
}
function openDetail(node) {
  selectedNode.value = node
  detailVisible.value = true
}
function openResolution(sourceNodeId) {
  router.push({ name: 'electronic-drawing-material-resolution',
    params: { oaNo: props.oaNo, itemId: props.itemId, taskId: props.itemId },
    query: { accountingMonth: props.month, returnTo: 'costing', ...(sourceNodeId ? { sourceNodeId } : {}) } })
}
</script>

<style scoped>
.drawing-bom-preview p { color: #667085; line-height: 1.6; }
.drawing-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 16px; }
.drawing-tree-panel { max-height: calc(100vh - 360px); min-height: 240px; overflow: auto; padding: 12px; border: 1px solid #e4e9f1; border-radius: 8px; background: #fff; }
.drawing-node { display: flex; align-items: center; gap: 8px; padding: 5px 6px; line-height: 1.4; border-radius: 6px; }
.drawing-tree :deep(.el-tree-node__content) { height: auto; min-height: 32px; width: max-content; min-width: 100%; align-items: flex-start; box-sizing: border-box; padding-right: 10px; border-radius: 6px; }
.drawing-tree :deep(.el-tree-node__expand-icon) { flex-shrink: 0; margin-top: 8px; color: #8290a3; }
.drawing-tree :deep(.el-tree-node__children) { overflow: visible; margin-left: 11px; padding-left: 17px; border-left: 1px solid #d8e1ec; }
.drawing-tree :deep(.el-tree-node__children > .el-tree-node) { position: relative; }
.drawing-tree :deep(.el-tree-node__children > .el-tree-node::before) { position: absolute; z-index: 1; top: 16px; left: -17px; width: 15px; border-top: 1px solid #d8e1ec; content: ''; }
.drawing-tree :deep(.el-tree-node__children > .el-tree-node:last-child::after) { position: absolute; z-index: 0; top: 17px; bottom: 0; left: -18px; width: 2px; background: #fff; content: ''; }
.product-root { margin-bottom: 5px; padding: 7px 10px; border: 1px solid #dbe8f7; border-left: 3px solid #4d8fd8; border-radius: 7px; background: #f5f9fe; }
.node-code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; color: #303133; }
.node-name { font-size: 13px; color: #606266; }
.node-drawing-no { color: #667085; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
.parent-node .node-code, .parent-node .node-name { color: #26364a; font-weight: 600; }
.node-qty { font-size: 12px; color: #909399; }
.material-nature-tag { height: 22px; padding: 0 8px; border: 0; border-radius: 5px; font-weight: 500; }
.node-child-count { color: #8a97a8; font-size: 11px; }
.detail-action { margin-top: 16px; }
</style>
