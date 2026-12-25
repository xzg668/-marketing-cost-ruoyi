<template>
  <section class="resolution-page" v-loading="loading">
    <header class="page-head">
      <div>
        <el-button class="back-button" link :icon="ArrowLeft" @click="returnToQuote()">{{ returnToCosting ? '返回产品 BOM' : '返回报价单' }}</el-button>
        <h1>{{ recipes.length ? '确认图库料号和配方用量' : '为电子图库物料选择 U9 料号' }}</h1>
        <p>{{ oaNo }} · 图号 {{ state.electronicDrawingNo || '-' }}</p>
      </div>
      <el-button :loading="loading" @click="loadState">刷新</el-button>
    </header>

    <el-alert v-if="loadError" :title="loadError" type="error" :closable="false" show-icon />
    <el-alert v-else-if="state.sourceVersionId" class="ready-summary" type="success" :closable="false" show-icon>
      <template #title>图库已读取，按实际核算范围确认 U9 料号</template>
      共 {{ state.totalCount || 0 }} 个物料，{{ state.autoMatchedCount || 0 }} 个已自动匹配，
      {{ state.manuallySelectedCount || 0 }} 个已保存；还剩 {{ pendingElectronicDrawingItems(state).length }} 个需要选择。
    </el-alert>

    <div v-if="recipes.length" class="recipe-summary">
      <div>
        <div v-for="row in recipes" :key="row.sourceNodeId">
          <strong>{{ row.sourceName }}</strong>
          <span v-for="part in row.recipeComponents" :key="part.model">
            {{ part.materialNo || part.model }} · {{ part.quantityPerParent ?? '待填用量' }} {{ part.unit }}
          </span>
        </div>
      </div>
      <DrawingRecipeUsage :state="state" :product-model="state.electronicDrawingNo"
        :disabled="saving || isCorrecting || !!selectedCount" @saved="recipeSaved" />
    </div>

    <div v-if="pendingItems.length" class="resolution-workspace">
      <aside class="pending-panel">
        <div class="panel-title">
          <div>
            <strong>{{ isCorrecting ? '本单 BOM 修正' : '待选择物料' }}</strong>
            <span v-if="!isCorrecting">{{ selectedCount }}/{{ pendingItems.length }} 已选</span>
          </div>
          <el-progress
            v-if="!isCorrecting"
            type="circle"
            :width="52"
            :stroke-width="5"
            :show-text="false"
            :percentage="pendingItems.length ? selectedCount / pendingItems.length * 100 : 100"
          />
        </div>

        <button
          v-for="(item, index) in pendingItems"
          :key="item.sourceNodeId"
          type="button"
          class="pending-item"
          :class="{ active: sameNode(item, activeItem), selected: selectionDraft[item.sourceNodeId] }"
          @click="selectItem(item)"
        >
          <span class="item-index">{{ index + 1 }}</span>
          <span class="item-main">
            <strong>{{ item.sourceName || '未命名物料' }}</strong>
            <small>{{ item.drawingCode || '无图号' }} · 数量 {{ formatQuantity(item.quantity) }}</small>
            <em v-if="selectionDraft[item.sourceNodeId]">
              已选 {{ selectionDraft[item.sourceNodeId].materialCode }}
            </em>
            <em v-else>{{ isCorrecting ? '填写修正后的材料、用量和单位' : hasMultipleDrawingMaterials(item) ? '存在多个料号' : '待选择' }}</em>
          </span>
          <span class="item-state">{{ selectionDraft[item.sourceNodeId] ? '✓' : '›' }}</span>
        </button>
      </aside>

      <main v-if="activeItem" class="selection-panel">
        <div class="source-card">
          <div class="source-card__heading">
            <div>
              <span>电子图库物料</span>
              <h2>{{ activeItem.sourceName || '未命名物料' }}</h2>
            </div>
            <el-tag effect="plain">BOM 第 {{ activeItem.sourceRowNo || '-' }} 行</el-tag>
          </div>
          <dl>
            <div><dt>图号</dt><dd>{{ activeItem.drawingCode || '-' }}</dd></div>
            <div><dt>材料/规格</dt><dd>{{ activeItem.sourceMaterial || '-' }}</dd></div>
            <div><dt>用量</dt><dd>{{ formatQuantity(activeItem.quantity) }}</dd></div>
          </dl>
        </div>

        <el-button v-if="activeItem.processingState === 'SUPPLY_NEEDED' && canOpenSupplement" type="primary" plain
          @click="supplement(activeItem)">{{ hasMultipleDrawingMaterials(activeItem) ? '存在多个料号，也可进入 BOM 补录' : '无对应 U9 料号，去 BOM 补录' }}</el-button>
        <div v-if="activeItem.canModify && !isCorrecting" class="correction-entry">
          <el-button @click="editMaterial(activeItem)">修正料号、用量或拆分材料</el-button>
        </div>

        <div v-if="isCorrecting" class="correction-card">
          <h3>修正后采用的材料</h3>
          <p>用量按每个父项填写，单位取自所选料品档案。原节点选为自制件时自动带入图库用量，新增并列材料请分别填写。</p>
          <el-table :data="correctionLines" border>
            <el-table-column label="料号 / 名称 / 属性" min-width="235">
              <template #default="{ row }">
                <strong>{{ row.materialCode || '尚未选料' }}</strong>
                <div>{{ row.materialName || '请在下方搜索料品档案' }}</div>
                <div>{{ optionDetail(row) }}</div>
              </template>
            </el-table-column>
            <el-table-column label="用量" width="170"><template #default="{ row, $index }">
              <el-input-number :model-value="correctionLineQuantity(row, activeItem)" @update:model-value="setCorrectionQuantity(row, $event)"
                :min="0" :precision="8" :controls="false"
                :aria-label="`第${$index + 1}条材料用量`" placeholder="填写用量" />
            </template></el-table-column>
            <el-table-column prop="unit" label="单位" width="70" />
            <el-table-column label="操作" width="160"><template #default="{ $index }">
              <el-button link type="primary" @click="selectCorrectionLine($index)">{{ activeLineIndex === $index ? '当前选料' : '选料 / 更换' }}</el-button>
              <el-button v-if="correctionLines.length > 1" link type="danger" @click="removeCorrectionLine($index)">移除</el-button>
            </template></el-table-column>
          </el-table>
          <el-button :disabled="correctionLines.length >= 30" @click="addCorrectionLine">添加并列材料</el-button>
          <el-input v-model="correctionReason" type="textarea" :rows="2" maxlength="500" show-word-limit
            aria-label="BOM修正原因" placeholder="填写核实后的修正原因" />
        </div>

        <div v-if="currentSelection && !isCorrecting" class="selected-card">
          <span>当前已选</span>
          <div>
            <strong>{{ currentSelection.materialName || '-' }}</strong>
            <b>{{ currentSelection.materialCode }}</b>
          </div>
          <small>{{ optionDetail(currentSelection) }}</small>
        </div>

        <div class="search-card">
          <div class="search-heading">
            <div><strong>搜索 U9 料品档案</strong><p>选择搜索方式，输入条件后主动查询。</p></div>
            <span>物料组织 {{ state.materialOrganizationCode || '-' }}</span>
          </div>
          <div class="search-controls">
            <el-radio-group v-model="searchType" @change="handleSearchTypeChange">
              <el-radio-button
                v-for="item in ELECTRONIC_DRAWING_SEARCH_TYPES"
                :key="item.value"
                :label="item.value"
              >{{ item.label }}</el-radio-button>
            </el-radio-group>
            <el-input
              v-model="keyword"
              clearable
              :placeholder="searchPlaceholder"
              @keyup.enter="searchOptions"
            >
              <template #append>
                <el-button :loading="searching" @click="searchOptions">搜索</el-button>
              </template>
            </el-input>
          </div>

          <div class="results-heading">
            <strong>搜索结果</strong>
            <span v-if="searchPerformed">找到 {{ options.length }} 个正常启用料品</span>
          </div>
          <el-empty
            v-if="!searchPerformed"
            :image-size="72"
            description="尚未搜索，请输入条件后查询 U9 料品档案"
          />
          <el-empty
            v-else-if="!options.length && !searching"
            :image-size="72"
            description="没有找到符合条件的正常启用料品，请更换条件再试"
          />
          <div v-else class="search-results">
            <button
              v-for="option in options"
              :key="option.materialCode"
              type="button"
              class="result-item"
              :class="{ selected: currentSelection?.materialCode === option.materialCode }"
              @click="chooseOption(option)"
            >
              <span class="result-main">
                <strong>{{ option.materialName || '-' }}</strong>
                <b>{{ option.materialCode }}</b>
                <small>{{ optionDetail(option) }}</small>
              </span>
              <span class="result-action">
                {{ currentSelection?.materialCode === option.materialCode ? '已选择' : '选择' }}
              </span>
            </button>
          </div>
        </div>
      </main>
    </div>

    <el-result
      v-else-if="!loading && !loadError && state.complete"
      icon="success"
      title="核算所需料号已确认"
      :sub-title="completionMessage"
    >
      <template #extra>
        <el-button v-if="!state.bomPublished" :loading="saving" @click="saveSelections(true)">重新检查 BOM</el-button>
        <el-button type="primary" @click="returnToQuote()">返回报价单</el-button>
      </template>
    </el-result>

    <el-collapse v-if="processedItems.length" class="processed-items">
      <el-collapse-item title="查看已处理物料与 U9 料号" name="processed">
        <el-table :data="processedItems" row-key="sourceNodeId" border size="small">
          <el-table-column prop="sourceName" label="物料" min-width="140" />
          <el-table-column prop="drawingCode" label="图库图号" min-width="150" />
          <el-table-column label="U9 料号" min-width="145"><template #default="{ row }">{{ isTechnicalSupply(row) ? [row.technicalItemNo || row.drawingCode, row.resolvedMaterialNature, drawingSupplyStatus(state)].filter(Boolean).join(' · ') : row.resolvedMaterialCode || '无 U9 料号' }}</template></el-table-column>
          <el-table-column prop="processingMessage" label="处理结果" min-width="230" />
          <el-table-column label="操作" width="110"><template #default="{ row }">
            <el-button v-if="canOpenSupplement && row.processingState === 'SUPPLY_NEEDED'" link type="primary"
              @click="supplement(row)">去 BOM 补录</el-button>
            <el-button v-if="row.canModify && !row.recipeComponents?.length" v-hasPermi="['ingest:quote:cost-run:execute']"
              link type="primary" @click="editMaterial(row)">修正 BOM</el-button>
          </template></el-table-column>
        </el-table>
      </el-collapse-item>
    </el-collapse>

    <footer v-if="isCorrecting" class="save-bar">
      <div><strong>修正为 {{ correctionLines.length }} 条材料</strong><span>保存后采用新版本，保留修正前记录。</span></div>
      <el-button type="primary" size="large" :loading="saving" :disabled="!correctionReady" @click="saveCorrection">保存 BOM 修正</el-button>
    </footer>
    <footer v-else-if="pendingItems.length" class="save-bar">
      <div>
        <strong>已选择 {{ selectedCount }} 个</strong>
        <span v-if="selectedCount < pendingItems.length">可以先保存已选项，稍后继续处理剩余物料。</span>
        <span v-else>保存后检查下级 BOM；补录资料完成审批和报价确认后才能核算。</span>
      </div>
      <el-button
        type="primary"
        size="large"
        :loading="saving"
        :disabled="!selectedCount"
        @click="saveSelections()"
      >
        {{ saveButtonText }}
      </el-button>
    </footer>
  </section>
</template>

<script setup>
import DrawingRecipeUsage from '../components/quotation/DrawingRecipeUsage.vue'
import { hasMultipleDrawingMaterials } from '../utils/drawingPreparation'
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowLeft } from '@element-plus/icons-vue'
import {
  fetchElectronicDrawingMaterialResolution,
  saveElectronicDrawingMaterialResolutions,
  saveElectronicDrawingBomCorrection,
  searchElectronicDrawingMaterialOptions,
} from '../api/quoteRequests'
import {
  drawingSupplyStatus, isTechnicalSupply, ELECTRONIC_DRAWING_SEARCH_TYPES,
  buildElectronicDrawingResolutionRequest,
  correctionLineQuantity,
  isElectronicDrawingVersionConflict,
  nextUnselectedElectronicDrawingItem,
  pendingElectronicDrawingItems,
  sourceSearchKeyword,
} from '../utils/electronicDrawingMaterialResolution'

const route = useRoute()
const router = useRouter()
const oaNo = computed(() => String(route.params.oaNo || ''))
const itemId = computed(() => String(route.params.itemId || ''))
const taskId = computed(() => String(route.params.taskId || ''))
const returnToCosting = computed(() => route.query.returnTo === 'costing')
const loading = ref(false)
const loadError = ref('')
const searching = ref(false)
const saving = ref(false)
const state = ref({ items: [] })
const accountingMonth = computed(() => state.value.accountingMonth || String(route.query.accountingMonth || ''))
const canOpenSupplement = computed(() => router.getRoutes().some(route => route.path === '/collaboration/tasks'))
function supplement(row) {
  router.push({ path: '/collaboration/tasks', query: { oaNo: oaNo.value, oaFormItemId: itemId.value,
    accountingMonth: accountingMonth.value, sourceNodeId: String(row.sourceNodeId), drawingSupply: '1',
    drawingVersion: String(state.value.sourceVersionId) } })
}
const recipes = computed(() => state.value.items.filter(row => row.recipeComponents?.length && row.processingState !== 'EXCLUDED'))
function recipeSaved(result) {
  if (result.bomPublished) return returnToQuote('resolved')
  state.value = result
  selectItem(pendingItems.value[0])
}
const activeNodeId = ref('')
const selectionDraft = reactive({})
const searchType = ref('DRAWING_NO')
const keyword = ref('')
const options = ref([])
const searchPerformed = ref(false)
const editingNodeId = ref('')
const correctionLines = ref([])
const activeLineIndex = ref(0)
const correctionReason = ref('')
const isCorrecting = computed(() => Boolean(editingNodeId.value))
const correctionReady = computed(() => correctionReason.value.trim() && correctionLines.value.length
  && correctionLines.value.every(line => line.materialCode && Number(correctionLineQuantity(line, activeItem.value)) > 0 && line.unit))

const pendingItems = computed(() => {
  const items = pendingElectronicDrawingItems(state.value)
  const editing = (state.value.items || []).find(item => String(item.sourceNodeId) === editingNodeId.value)
  return editing ? [editing] : items
})
const processedItems = computed(() => (state.value.items || []).filter(item => !item.requiresAction))
const activeItem = computed(() => pendingItems.value.find(
  (item) => String(item.sourceNodeId) === String(activeNodeId.value),
) || pendingItems.value[0] || null)
const currentSelection = computed(() => isCorrecting.value
  ? correctionLines.value[activeLineIndex.value]
  : selectionDraft[activeItem.value?.sourceNodeId] || (
  activeItem.value?.resolvedMaterialCode ? {
    materialCode: activeItem.value.resolvedMaterialCode,
    materialName: activeItem.value.resolvedMaterialName,
    materialSpec: activeItem.value.resolvedMaterialSpec,
    materialModel: activeItem.value.resolvedMaterialModel,
    materialNature: activeItem.value.resolvedMaterialNature,
  } : null))
const selectedCount = computed(() => pendingItems.value.filter(
  (item) => selectionDraft[item.sourceNodeId]?.materialCode,
).length)
const saveButtonText = computed(() => selectedCount.value === pendingItems.value.length
  ? `保存 ${selectedCount.value} 项并检查 BOM`
  : `保存已选 ${selectedCount.value} 项`)
const searchPlaceholder = computed(() => ({
  DRAWING_NO: '输入电子图库图号',
  MATERIAL_CODE: '输入 U9 料号',
  MATERIAL_NAME: '输入物料名称',
})[searchType.value])
const completionMessage = computed(() => state.value.bomPublished
  ? 'BOM 已就绪，可返回报价单继续检查和核算。'
  : state.value.bomComposed ? 'BOM 已组好，仍须完成补录审批及报价确认。'
    : '料号已确认，下级 BOM 尚未就绪，请在补录工作台查看需要继续补齐的资料。')

async function loadState() {
  loading.value = true
  loadError.value = ''
  try {
    const response = await fetchElectronicDrawingMaterialResolution(taskId.value, String(route.query.accountingMonth || ''))
    state.value = response || { items: [] }
    if (state.value.accountingMonth && route.query.accountingMonth !== state.value.accountingMonth) {
      await router.replace({ query: { ...route.query, accountingMonth: state.value.accountingMonth } })
    }
    if (state.value.bomPublished) {
      ElMessage.success('BOM 已就绪，可继续核算')
      returnToQuote('resolved')
      return
    }
    const requestedItem = state.value.items?.find(item =>
      String(item.sourceNodeId) === String(route.query.sourceNodeId || ''))
    if (requestedItem?.canModify && !requestedItem.recipeComponents?.length) {
      editMaterial(requestedItem)
      return
    }
    const stillActive = pendingItems.value.find(
      (item) => String(item.sourceNodeId) === String(activeNodeId.value),
    )
    selectItem(stillActive || pendingItems.value[0])
  } catch (error) {
    loadError.value = error?.message || '电子图库物料状态加载失败，请刷新重试'
    state.value = { items: [] }
    ElMessage.error(loadError.value)
  } finally {
    loading.value = false
  }
}

function selectItem(item) {
  if (!item) return
  activeNodeId.value = String(item.sourceNodeId)
  searchType.value = 'DRAWING_NO'
  keyword.value = sourceSearchKeyword(item, searchType.value)
  options.value = []
  searchPerformed.value = false
}

function editMaterial(item) {
  if (!item.canModify || item.recipeComponents?.length) return
  editingNodeId.value = String(item.sourceNodeId)
  selectItem(item)
  searchType.value = 'MATERIAL_CODE'
  keyword.value = item.resolvedMaterialCode || ''
  correctionLines.value = [{
    materialCode: item.resolvedMaterialCode || '', materialName: item.resolvedMaterialName || '',
    materialNature: item.resolvedMaterialNature || '', materialSpec: item.resolvedMaterialSpec || '',
    useDrawingQuantity: true, unit: item.resolvedUnit || '',
  }]
  activeLineIndex.value = 0
  correctionReason.value = ''
}

function setCorrectionQuantity(line, quantity) {
  line.useDrawingQuantity = false
  line.quantity = quantity
}

function selectCorrectionLine(index) {
  activeLineIndex.value = index
  searchType.value = 'MATERIAL_CODE'
  keyword.value = correctionLines.value[index].materialCode || ''
  options.value = []
  searchPerformed.value = false
}
function addCorrectionLine() {
  correctionLines.value.push({ materialCode: '', quantity: null, unit: '' })
  selectCorrectionLine(correctionLines.value.length - 1)
}
function removeCorrectionLine(index) {
  correctionLines.value.splice(index, 1)
  selectCorrectionLine(Math.min(activeLineIndex.value, correctionLines.value.length - 1))
}

async function saveCorrection() {
  if (!correctionReady.value || saving.value) return
  saving.value = true
  try {
    await saveElectronicDrawingBomCorrection(taskId.value, {
      expectedTaskVersion: state.value.taskVersion, expectedSourceVersionId: state.value.sourceVersionId,
      sourceNodeId: activeItem.value.sourceNodeId, reason: correctionReason.value.trim(),
      lines: correctionLines.value.map(line => ({
        materialCode: line.materialCode, quantity: correctionLineQuantity(line, activeItem.value), unit: line.unit,
      })),
    }, accountingMonth.value)
    ElMessage.success('BOM 修正已保存，已切换到修正版')
    await router.replace({ path: `/ingest/quote-requests/${encodeURIComponent(oaNo.value)}/items/${encodeURIComponent(itemId.value)}/costing`,
      query: { accountingMonth: accountingMonth.value } })
  } catch (error) {
    if (isElectronicDrawingVersionConflict(error)) {
      editingNodeId.value = ''
      await loadState()
      ElMessage.warning('BOM 版本已变化，请核对最新状态后重新修正')
    } else ElMessage.error(error?.message || '修正保存失败，当前填写已保留')
  } finally { saving.value = false }
}

function handleSearchTypeChange(value) {
  keyword.value = sourceSearchKeyword(activeItem.value, value)
  options.value = []
  searchPerformed.value = false
}

async function searchOptions() {
  const query = keyword.value.trim()
  if (!query) return ElMessage.warning('请输入搜索条件')
  searching.value = true
  options.value = []
  searchPerformed.value = true
  try {
    const response = await searchElectronicDrawingMaterialOptions(taskId.value, {
      sourceVersionId: state.value.sourceVersionId,
      accountingMonth: accountingMonth.value,
      searchType: searchType.value,
      keyword: query,
      limit: 30,
    })
    options.value = response?.options || []
  } catch (error) {
    searchPerformed.value = false
    ElMessage.error(error?.message || 'U9 料品档案搜索失败，请重试')
  } finally {
    searching.value = false
  }
}

function chooseOption(option) {
  if (!activeItem.value || !option?.materialCode) return
  if (isCorrecting.value) {
    Object.assign(correctionLines.value[activeLineIndex.value], option)
    return
  }
  selectionDraft[activeItem.value.sourceNodeId] = option
  const next = nextUnselectedElectronicDrawingItem(
    pendingItems.value,
    selectionDraft,
    activeItem.value.sourceNodeId,
  )
  if (next && String(next.sourceNodeId) !== String(activeItem.value.sourceNodeId)) selectItem(next)
}

async function saveSelections(recheck = false) {
  const request = buildElectronicDrawingResolutionRequest(state.value, selectionDraft)
  if (!request.selections.length && !(recheck && state.value.complete)) {
    return ElMessage.warning('请至少选择一个 U9 料号')
  }
  saving.value = true
  try {
    const response = await saveElectronicDrawingMaterialResolutions(taskId.value, request, accountingMonth.value)
    request.selections.forEach((item) => delete selectionDraft[item.sourceNodeId])
    editingNodeId.value = ''
    state.value = response || { items: [] }
    if (state.value.complete) {
      ElMessage.success(completionMessage.value)
      if (state.value.bomPublished) returnToQuote('resolved')
      return
    }
    ElMessage.success(`已保存 ${request.selections.length} 项，还剩 ${pendingItems.value.length} 项`)
    selectItem(pendingItems.value[0])
  } catch (error) {
    if (isElectronicDrawingVersionConflict(error)) {
      Object.keys(selectionDraft).forEach((key) => delete selectionDraft[key])
      await loadState()
      ElMessage.warning('任务状态已变化，页面已恢复最新待处理物料，请重新选择')
    } else {
      ElMessage.error(error?.message || '保存失败；当前选择已保留，可以直接重试')
    }
  } finally {
    saving.value = false
  }
}

function returnToQuote(electronicDrawing) {
  router.replace({
    path: returnToCosting.value && !electronicDrawing
      ? `/ingest/quote-requests/${encodeURIComponent(oaNo.value)}/items/${encodeURIComponent(itemId.value)}/costing`
      : `/ingest/quote-requests/${encodeURIComponent(oaNo.value)}`,
    query: {
      itemId: itemId.value,
      ...(electronicDrawing ? { electronicDrawing } : {}),
    },
  })
}

function sameNode(left, right) {
  return String(left?.sourceNodeId) === String(right?.sourceNodeId)
}

function formatQuantity(value) {
  const number = Number(value)
  return Number.isFinite(number) ? number.toLocaleString('zh-CN', { maximumFractionDigits: 8 }) : '-'
}

function optionDetail(option) {
  return [option?.materialSpec, option?.materialModel, option?.drawingNo,
    option?.materialNature === '制造件' ? '自制件' : option?.materialNature]
    .filter(Boolean)
    .join(' · ') || '暂无更多档案信息'
}

onMounted(loadState)
</script>

<style scoped>
.recipe-summary { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px; padding: 16px; background: white; border: 1px solid #dbe5ee; border-radius: 8px; line-height: 1.9; }
.recipe-summary strong { display: inline-block; min-width: 64px; }
.recipe-summary span { margin-left: 16px; white-space: nowrap; }

.resolution-page {
  min-height: calc(100vh - 116px);
  padding-bottom: 86px;
  color: #1f2937;
}
.page-head, .ready-summary, .resolution-workspace, .save-bar { max-width: 1440px; margin-right: auto; margin-left: auto; }
.page-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 24px; margin-bottom: 16px; }
.page-head h1 { margin: 8px 0 5px; color: #172033; font-size: 25px; }
.page-head p { margin: 0; color: #78849a; font-size: 14px; }
.back-button { padding: 0; color: #5d6b82; }
.ready-summary { box-sizing: border-box; margin-bottom: 18px; border: 1px solid #b7e59c; background: #f2faec; }
.resolution-workspace { display: grid; grid-template-columns: 320px minmax(0, 1fr); gap: 18px; align-items: start; }
.pending-panel, .selection-panel { box-sizing: border-box; border: 1px solid #e1e7ef; border-radius: 10px; background: #fff; box-shadow: 0 2px 8px rgb(31 41 55 / 4%); }
.pending-panel { overflow: hidden; }
.panel-title { display: flex; align-items: center; justify-content: space-between; padding: 18px; border-bottom: 1px solid #e8edf3; background: #f8fafc; }
.panel-title > div { display: flex; flex-direction: column; gap: 5px; }
.panel-title strong { font-size: 17px; }
.panel-title span { color: #7a8799; font-size: 12px; }
.pending-item { display: flex; width: 100%; align-items: center; gap: 12px; padding: 16px; border: 0; border-bottom: 1px solid #edf1f5; background: #fff; color: inherit; cursor: pointer; text-align: left; }
.pending-item:last-child { border-bottom: 0; }
.pending-item:hover { background: #f7faff; }
.pending-item.active { box-shadow: inset 3px 0 #409eff; background: #eef6ff; }
.pending-item.selected:not(.active) { background: #f5fbf1; }
.item-index { display: flex; width: 28px; height: 28px; flex: 0 0 auto; align-items: center; justify-content: center; border-radius: 50%; background: #edf2f7; color: #526174; font-weight: 700; }
.pending-item.active .item-index { background: #409eff; color: #fff; }
.pending-item.selected .item-index { background: #67c23a; color: #fff; }
.item-main { display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 5px; }
.item-main strong, .item-main small, .item-main em { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.item-main small { color: #7a8799; }
.item-main em { color: #409eff; font-size: 12px; font-style: normal; }
.pending-item.selected .item-main em { color: #529b2e; }
.item-state { color: #9aa5b5; font-size: 22px; }
.pending-item.selected .item-state { color: #67c23a; }
.selection-panel { padding: 22px; }
.source-card { padding: 18px 20px; border: 1px solid #dce5ef; border-radius: 8px; background: #fafbfd; }
.correction-card, .correction-entry { margin: 16px 0; }
.correction-card p { color: #667085; }
.correction-card .el-input-number { width: 140px; }
.correction-card > .el-button, .correction-card > .el-textarea { margin-top: 12px; }
.source-card__heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.source-card__heading span, .selected-card > span { color: #7b8799; font-size: 13px; font-weight: 600; }
.source-card h2 { margin: 7px 0 0; color: #202939; font-size: 21px; }
.source-card dl { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; margin: 18px 0 0; }
.source-card dl div { min-width: 0; }
.source-card dt { margin-bottom: 5px; color: #8a95a6; font-size: 12px; }
.source-card dd { overflow: hidden; margin: 0; color: #3f4b5d; text-overflow: ellipsis; white-space: nowrap; }
.selected-card { display: grid; grid-template-columns: 90px 1fr auto; gap: 16px; align-items: center; margin-top: 14px; padding: 14px 18px; border: 1px solid #b9ddff; border-radius: 8px; background: #eff7ff; }
.selected-card div { display: flex; flex-direction: column; gap: 4px; }
.selected-card b { color: #1677d2; }
.selected-card small { max-width: 420px; color: #68768a; text-align: right; }
.search-card { margin-top: 18px; }
.search-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.search-heading strong { font-size: 18px; }
.search-heading p { margin: 5px 0 0; color: #8490a2; font-size: 13px; }
.search-heading > span { color: #7b8799; font-size: 12px; }
.search-controls { display: grid; grid-template-columns: auto minmax(280px, 1fr); gap: 12px; margin-top: 16px; }
.results-heading { display: flex; align-items: center; justify-content: space-between; margin: 24px 0 10px; padding-bottom: 10px; border-bottom: 1px solid #e7ecf2; }
.results-heading span { color: #8490a2; font-size: 12px; }
.search-results { display: flex; max-height: 440px; flex-direction: column; gap: 10px; overflow-y: auto; }
.result-item { display: flex; width: 100%; align-items: center; justify-content: space-between; gap: 18px; padding: 15px 17px; border: 1px solid #e1e7ef; border-radius: 8px; background: #fff; color: inherit; cursor: pointer; text-align: left; }
.result-item:hover, .result-item.selected { border-color: #409eff; background: #f2f8ff; }
.result-main { display: grid; min-width: 0; grid-template-columns: minmax(140px, 1fr) 150px minmax(180px, 2fr); gap: 15px; align-items: center; }
.result-main b { color: #1677d2; }
.result-main small { overflow: hidden; color: #718096; text-overflow: ellipsis; white-space: nowrap; }
.result-action { flex: 0 0 auto; color: #409eff; font-weight: 600; }
.save-bar { position: fixed; z-index: 8; right: 24px; bottom: 18px; left: 224px; display: flex; box-sizing: border-box; align-items: center; justify-content: space-between; gap: 24px; padding: 14px 20px; border: 1px solid #dce5ef; border-radius: 10px; background: rgb(255 255 255 / 96%); box-shadow: 0 6px 24px rgb(31 41 55 / 12%); }
.save-bar div { display: flex; flex-direction: column; gap: 4px; }
.save-bar span { color: #7b8799; font-size: 13px; }
@media (max-width: 1100px) {
  .resolution-workspace { grid-template-columns: 260px minmax(0, 1fr); }
  .search-controls { grid-template-columns: 1fr; }
  .result-main { grid-template-columns: 1fr; gap: 4px; }
  .save-bar { left: 24px; }
}
</style>
