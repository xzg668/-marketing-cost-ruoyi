<template>
  <section class="product-workbench" aria-label="产品补录资料">
    <header class="workbench-header">
      <div><h2>补录资料</h2><p v-if="task"><span>{{ task.oaNo }}</span><span>{{ task.accountingMonth }}</span></p></div>
      <el-button :disabled="busy" @click="close">返回列表</el-button>
    </header>
    <el-skeleton v-if="loading && !task" :rows="8" animated />
    <el-result v-else-if="!task" icon="warning" title="暂时无法查看补录任务"><template #extra><el-button @click="load">重新加载</el-button></template></el-result>
    <template v-else>
      <el-alert v-if="refreshError" :title="refreshError" type="warning" :closable="false" show-icon />
      <el-alert v-if="trialModule" title="当前由技术员办理。可以在这里试填，退出后丢弃试填内容。" type="info" :closable="false" />
      <el-alert v-else-if="readOnly && !financePackage" :title="submissionId ? '正在查看本次提交的资料' : adminDirect ? '正在查看办理人已保存的资料' : '已提交资料可查看，待补录板块可预览填写页。'" type="info" :closable="false" />
      <el-alert v-else-if="pendingVacuumApproval" title="本款真空炉用电需分派给技术员，领导审批后入表。管理员可保存草稿，不能直接提交生效。" type="info" :closable="false" />
      <el-alert v-else-if="directEntry" title="提交前可继续修改。提交后资料直接用于报价核算，无需 OA 审批。" type="info" :closable="false" />
      <main ref="editorViewport" class="product-editor" v-loading="loading">
        <template v-if="product">
          <div class="product-heading">
            <div class="product-identity">
              <h3>当前产品：{{ product.materialNo || product.sourceModel }}</h3>
              <p v-if="product.productName || product.materialNo && product.sourceModel">
                <span v-if="product.productName">{{ product.productName }}</span>
                <span v-if="product.materialNo && product.sourceModel">{{ product.sourceModel }}</span>
              </p>
            </div>
            <div class="product-tools">
              <el-button v-if="!readOnly && editableScope.some(code => ['DRAWING_BOM','MANUFACTURING','PACKAGE','SOLDER','PRICE'].includes(code) || code === 'AUXILIARY' && hasCompleteBom(product))" link type="primary" :disabled="busy || dirty" :loading="loading" @click="checkPrices">检查价格</el-button>
              <el-button link type="primary" :disabled="busy" @click="refresh">刷新资料</el-button>
            </div>
          </div>
          <TechnicalCmsProductChoice v-if="!readOnly && !submissionId && !product.materialNo && product.sourceModel"
            :key="product.id + '-' + product.rowVersion" :item-id="product.oaFormItemId" :month="task.accountingMonth"
            :disabled="busy || dirty || loading" @busy="formBusy" @saved="reloadCmsSources" />
          <el-alert v-for="person in workflow?.participants?.filter(person => person.returnReason && ['OPEN', 'RETURN_PENDING'].includes(person.status)) || []"
            :key="person.recipientId" :title="`${person.status === 'RETURN_PENDING' ? '退回待确认' : '退回意见'}：${person.returnReason}`" type="warning" :closable="false" show-icon />
          <el-alert v-if="sourceError" :title="sourceError" type="warning" :closable="false" show-icon />
          <p v-if="!visibleScope.length" class="scope">暂无待补内容</p>
          <div v-if="currentMissing.length && !inputPending && !checkingSources" class="current-source pending-links" aria-label="当前待填资料">
            当前待填
            <template v-for="code in currentMissing" :key="code">
              <el-button v-if="visibleEditableScope.includes(code) && code !== activeModule" link type="primary"
                :aria-label="'去填写' + moduleName(code)" :disabled="busy || loading"
                @click="selectModule(code)">{{ moduleName(code) }}</el-button>
              <span v-else>{{ moduleName(code) }}</span>
            </template>
          </div>
          <p v-if="priceWait && !inputPending && !checkingSources" class="price-wait" role="status">{{ priceWait }}</p>
          <nav class="module-nav" :aria-label="editable ? '切换补录模块' : '切换查看板块'">
            <button v-for="code in switchableModules" :key="code" type="button" :aria-pressed="activeModule === code"
              :class="{ required: tabNeedsInput(code) }" :disabled="busy || loading || !visibleScope.includes(code)" :title="code === 'PRICE' && priceWait ? priceWait : visibleScope.includes(code) ? moduleStatus(code) : '无需填写'" @click="selectModule(code)">{{ moduleName(code) }}</button>
          </nav>
          <div class="module-sheet">
            <header v-if="activeModule" class="module-heading">
              <div class="module-title">
                <h3>{{ moduleName(activeModule) }}</h3>
                <span class="module-status" :class="{ 'needs-input': tabNeedsInput(activeModule) }">{{ moduleStatus(activeModule) }}</span>
              </div>
              <span v-if="editable && !financePackage" class="module-step">第 {{ activeStep + 1 }} / {{ visibleEditableScope.length }} 项</span>
            </header>
            <div class="technical-module-body">
              <p v-if="inputPending || checkingSources" class="current-source" role="status">{{ checkingSources ? '正在核实资料…' : '当前填写待检查' }}</p>
              <p v-else-if="activeModule === 'PRICE' && pendingScrap" class="current-source" role="status">
                请先在 BOM 补录中确认原料 {{ pendingScrap.materialCode }} 是否有回收废料。确认后自动检查回收价，已填价格会保留。
              </p>
              <p v-else-if="currentModule?.message && !(formRef?.needsRelationCheck && currentModule.state === 'AVAILABLE') && !rawIssueInForm && (!formRef?.showsPackageCosts || ['ERROR', 'WAITING'].includes(currentModule.state)) && (!formRef?.autoSaveBom || currentModule.state === 'ERROR' || !currentCheck?.bom?.confirmed?.length)" class="current-source" aria-label="当前资料检查">{{ currentModule.message }}</p>
              <p v-if="editable && !coveredState && !formRef?.autoSaveBom && !formRef?.needsRelationCheck && !formRef?.showsPackageCosts && !formRef?.confirmPublic && moduleGuides[activeModule] && !(activeModule === 'PROFILE' && isJjbFeeProfile(product))" class="entry-guide">{{ compressorPriceOnly(product) ? '按一件整机填写固定不含税单价，生效后重新核算。' : moduleGuides[activeModule] }}</p>
              <el-table v-if="validation && !validation.valid" :data="validation.issues" size="small" border>
                <el-table-column label="板块" width="130"><template #default="{ row }">{{ moduleName(row.moduleType) }}</template></el-table-column>
                <el-table-column prop="lineNo" label="明细行" width="80" /><el-table-column prop="message" label="问题" />
                <el-table-column label="操作" width="90"><template #default="{ row }"><el-button link type="primary" @click="selectModule(row.moduleType)">去处理</el-button></template></el-table-column>
              </el-table>
              <TechnicalPriceSlips v-if="!productFeeScope && (!scope.includes('PRICE') || activeModule === 'PRICE')"
                ref="priceSlips" :product-id="product.id" :expected-version="product.rowVersion"
                :version-id="submissionId ? product.latestSubmittedVersionId : undefined"
                :active="activeModule === 'PRICE'" :read-only="readOnly || trialModule || !!submissionId"
                :disabled="busy || loading" />
              <el-alert v-if="cmsPower" title="CMS 辅料已含电费" description="无需补录真空炉用电或满炉数。其他资料按原流程提交。" type="success" :closable="false" show-icon />
              <el-alert v-else-if="coveredState" title="已有（来自BOM）" description="本模块材料及用量已随完整BOM提供，无需重复填写。已有待办仍按原流程提交。" type="success" :closable="false" show-icon />
              <component v-else-if="showForm" :is="formComponent" ref="formRef" :key="formKey" v-bind="formProps" @dirty="formDirty" @busy="formBusy" @input="invalidateInputs" @change.capture="queueInputCheck" @focusout="queueInputCheck" @click.capture="queueInputCheck" @saved="afterSave" @open-price="selectModule('PRICE')" />
              <TechnicalDataEntryPreview v-else-if="!slipsOnly && readOnly && !submissionId && previewModules.includes(activeModule)" :row="previewRow" :module-type="activeModule" />
              <el-empty v-else-if="!slipsOnly" :description="readOnly ? '本板块尚未提交，当前为待处理。' : '请选择本人需要补录的板块。'" />
            </div>
          </div>
          <details v-if="workflow && !submissionId" class="progress-details"><summary>查看办理进度</summary><TechnicalDataApprovalPanel :task="task" :workflow="workflow" @changed="load" /></details>
        </template>
      </main>
      <footer v-if="product && !slipsOnly && (editable || assignedDirectEntry)" class="product-actions">
        <span role="status" class="save-status" :class="{ unsaved: dirty }">{{ dirty ? '当前修改尚未保存' : formRef?.needsRelationCheck ? '待核实制造件关系' : formRef?.autoSaveBom ? (moduleDraftSaved ? 'BOM 已自动保存' : '引用或上传后自动保存') : coveredState ? '' : moduleDraftSaved ? '当前板块草稿已保存' : '当前板块尚未确认' }}</span>
        <div class="action-buttons">
          <el-button v-if="!assignedDirectEntry && activeStep > 0" :disabled="busy" @click="selectModule(visibleEditableScope[activeStep - 1])">上一步</el-button>
          <el-button v-if="financePackage" type="primary" :loading="busy" :disabled="loading || !dirty || !formRef?.canSave" @click="save(false)">保存</el-button>
          <el-button v-else-if="editable && (needsSave || returnedDraft) && !formRef?.needsRelationCheck && (!formRef?.autoSaveBom || dirty)" :loading="busy" :disabled="loading || !formRef?.canSave" @click="save(false, returnedDraft)">保存草稿</el-button>
          <el-button v-if="!assignedDirectEntry && !financePackage" :type="directEntry && confirmationReady ? 'default' : 'primary'" :loading="busy" :disabled="loading || needsSave && !formRef?.canSave" @click="save(true)">{{ nextActionLabel }}</el-button>
          <el-button v-if="directEntry && !pendingVacuumApproval" type="primary" :loading="confirming" :disabled="loading || busy || dirty || !assignedDirectEntry && !confirmationReady" @click="confirmSave">提交补录并生效</el-button>
        </div>
      </footer>
    </template>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { fetchTechnicalDataTask, openTechnicalMaterialGaps, fetchTechnicalDataWorkflow, fetchTechnicalDataDocument, validateTechnicalDataTask, saveAdminTechnicalDataForQuote, checkTechnicalDataBomPrices, previewTechnicalData } from '../../api/technicalDataTasks'
import { compressorPriceOnly, isDrawingRawAlert, isJjbFeeProfile, TECHNICAL_DATA_MODULES, moduleName as originalModuleName, findModule, canEditTechnicalModule, nextTechnicalModule, needsGalleryDraftReview, needsBomPriceCheck, isCompleteBomCovered, hasConfirmedTechnicalInput } from '../../utils/technicalDataWorkbench'
import { currentTechnicalPresentation, startTechnicalSourceRefresh } from '../../utils/technicalDataCurrentSources'
import { showErrorOnce } from '../../utils/errorHandler'
import { matchesFeeTask } from '../../utils/quoteProductFeeEntry'
import { submitQuoteProductFees } from '../../api/quoteRequests'
import TechnicalCmsProductChoice from './TechnicalCmsProductChoice.vue'
import TechnicalDataApprovalPanel from './TechnicalDataApprovalPanel.vue'
import TechnicalDataEntryPreview from './TechnicalDataEntryPreview.vue'
import TechnicalDataProfileForm from './TechnicalDataProfileForm.vue'
import TechnicalDataBomForm from './TechnicalDataBomForm.vue'
import { BOM_MODULE_CODES, isBomModule, bomGroup, hasCompleteBom } from '../../utils/technicalBomWorkbench.js'
import TechnicalDataPackageForm from './TechnicalDataPackageForm.vue'
import TechnicalDataAuxiliaryForm from './TechnicalDataAuxiliaryForm.vue'
import TechnicalDataSolderForm from './TechnicalDataSolderForm.vue'
import TechnicalDataSalaryForm from './TechnicalDataSalaryForm.vue'
import TechnicalDataNetLossForm from './TechnicalDataNetLossForm.vue'
import TechnicalDataPriceForm from './TechnicalDataPriceForm.vue'
import TechnicalPriceSlips from './TechnicalPriceSlips.vue'


const props = defineProps({ taskId: { type: [String, Number], required: true }, submissionId: String, adminDirect: Boolean, initialDrawingRevision: String, productFeeScope: Object })
const emit = defineEmits(['close'])
const route = useRoute()
const task = ref(null), workflow = ref(null), loading = ref(false), formPending = ref(false), dirty = ref(false)
const priceSlips = ref(null)
const activeModule = ref(''), revision = ref(0), formRef = ref(null), validation = ref(null)
const editorViewport = ref(null)
watch(activeModule, () => editorViewport.value?.scrollTo(0, 0), { flush: 'post' })
const currentCheck = ref(null), sourceError = ref('')
const inputPending = ref(false), checkingSources = ref(false)
let sourceGeneration = 0, inputCheckTimer = null, lastInputKey = ''
const confirmationReady = ref(false), confirming = ref(false), refreshError = ref('')
const busy = computed(() => formPending.value || confirming.value || !!priceSlips.value?.uploading)
let activePreview = null
let generation = 0
const assignedDirectEntry = computed(() => props.adminDirect && !props.submissionId
  && !props.productFeeScope && workflow.value?.canSubmitAssignedDirect)
const directEntry = computed(() => assignedDirectEntry.value || props.adminDirect && (
  task.value?.taskStatus === 'UNASSIGNED'
  || task.value?.sourceSystem === 'QUOTE_ADMIN_DIRECT' && ['PENDING', 'IN_PROGRESS'].includes(task.value.taskStatus)
    && workflow.value?.editableModules?.length > 0
))
const pendingVacuumApproval = computed(() => directEntry.value && product.value?.modules?.some(m =>
  m.required && m.requirementReasonCode?.startsWith('PLATE_VACUUM_') && !['SUBMITTED', 'APPROVED'].includes(m.moduleStatus)))
const adminDraftEntry = computed(() => workflow.value?.canAdminister && !directEntry.value && workflow.value.editableModules?.length > 0)
const readOnly = computed(() => Boolean(props.submissionId || workflow.value?.canViewSupplementOverview
  && !(directEntry.value && workflow.value?.editableModules?.length) && !adminDraftEntry.value))
const product = computed(() => task.value?.products[0])
const moduleGuides = {
  PROFILE: '先选产品属性。页面要求填写板片材质时，再选材质。',
  BOM: '按当前页面补明细。看到“技术待补”时，点开待处理零件，按提示选形态或填用料。',
  PACKAGE: '已有每件包装总额，选“直接填写”，无需填包装子件价格。按子件计价时，系统按每件用量和单价汇总包装费。',
  NET_LOSS: '选参考成品带入费率，或选“直接填写”并输入百分比。',
}
const previewModules = ['PROFILE', 'MANUFACTURING', 'PACKAGE', 'AUXILIARY', 'SOLDER', 'SALARY', 'NET_LOSS', 'PRICE']
const previewRow = computed(() => ({ oaNo: task.value.oaNo, accountingMonth: task.value.accountingMonth, product: product.value }))
// Source confirmation can reveal manufacturing after the original assignment.
// The original form and save endpoint verify current ownership again.
const discoveredManufacturing = computed(() => !readOnly.value && !props.submissionId
  && !findModule(product.value, 'MANUFACTURING')?.required
  && currentCheck.value?.modules?.some(row => row.type === 'MANUFACTURING' && row.editable
    && ['MISSING', 'INPUT_COMPLETE'].includes(row.state)))
const scope = computed(() => TECHNICAL_DATA_MODULES.map(module => module.code).filter(code =>
  code === 'MANUFACTURING' && discoveredManufacturing.value
  || props.adminDirect && (directEntry.value || readOnly.value) && !props.submissionId && currentCheck.value?.modules?.some(row => row.type === code && row.state === 'MISSING')
  || findModule(product.value, code)?.required && (readOnly.value || props.adminDirect && !directEntry.value || workflow.value?.assignedModules.includes(code))))
const editableScope = computed(() => readOnly.value ? [] : scope.value.filter(code =>
  code === 'MANUFACTURING' && discoveredManufacturing.value
  || canEditTechnicalModule(workflow.value, code, findModule(product.value, code)?.moduleStatus)))
const optionalMakeParts = computed(() => workflow.value?.canCorrectMakePartUsage
  && !readOnly.value && !props.submissionId && !props.productFeeScope)
// 批单只增加可查看的页签，不加入价格草稿、必填步骤或送审范围。
const visibleScope = computed(() => {
  const visible = [...scope.value]
  if (optionalMakeParts.value) visible.push('MANUFACTURING')
  if (priceSlips.value?.available && !visible.includes('PRICE')) visible.push('PRICE')
  return bomGroup(visible)
})
const slipsOnly = computed(() => activeModule.value === 'PRICE' && !scope.value.includes('PRICE'))
const visibleEditableScope = computed(() => bomGroup(editableScope.value))
const activeStep = computed(() => visibleEditableScope.value.indexOf(activeModule.value))
const nextModule = computed(() => visibleEditableScope.value[activeStep.value + 1])
// 公共来源恢复或预览通过，不代表本人已经保存本轮必办资料。价格已齐时仍保留财务结论。
const editorModules = computed(() => (currentCheck.value?.modules || []).map(current => {
  if (!current.editable || !editableScope.value.includes(current.type)) return current
  if (current.type === 'NET_LOSS' && formRef.value?.needsPublicConfirmation
    && (current.state === 'AVAILABLE' || current.reasonCode === 'SAVED_INPUT_INVALID')) {
    return { ...current, state: 'MISSING', reasonCode: 'SAVED_INPUT_NEEDS_SAVE', message: '请核对下方公共净损失率并保存' }
  }
  if (!(current.state === 'INPUT_COMPLETE' || current.state === 'AVAILABLE' && current.type !== 'PRICE')) return current
  const saved = findModule(product.value, current.type)
  if (!saved?.required || hasCmsPower(saved) || hasConfirmedTechnicalInput(saved)) return current
  return { ...current, state: 'MISSING', reasonCode: 'SAVED_INPUT_NEEDS_SAVE',
    message: `本次任务的${originalModuleName(current.type)}尚未保存，请核对后保存` }
}))
const currentMissing = computed(() => props.submissionId ? [] : bomGroup(editorModules.value
  .filter(module => module.state === 'MISSING' && (readOnly.value || editableScope.value.includes(module.type)))
  .map(module => module.type)))
const pendingScrap = computed(() => !props.submissionId && currentCheck.value?.bom?.scrapGaps?.[0])
const priceWait = computed(() => {
  const checked = currentCheck.value
  if (props.submissionId || readOnly.value || !['UPLOAD', 'REFERENCE'].includes(checked?.bom?.source)) return ''
  return checked.modules?.find(module => module.type === 'PRICE' && module.state === 'WAITING')?.message || ''
})
const currentModule = computed(() => props.submissionId ? null : editorModules.value.find(module => module.type === (activeModule.value === 'BOM' ? 'DRAWING_BOM' : activeModule.value)))
const rawIssueInForm = computed(() => activeModule.value === 'BOM' && editableScope.value.includes('MANUFACTURING')
  && !hasCompleteBom(product.value) && product.value?.supplementContent?.manufacturing?.items?.some(row =>
    isDrawingRawAlert(currentModule.value?.message, row)))
const activeState = computed(() => findModule(product.value, activeModule.value))
const hasCmsPower = module => module?.requirementReasonCode === 'CMS_AUXILIARY_WITH_POWER'
const cmsPower = computed(() => hasCmsPower(activeState.value))
const coveredState = computed(() => cmsPower.value || isCompleteBomCovered(activeState.value) || activeModule.value === 'BOM'
  && scope.value.filter(isBomModule).length > 0 && scope.value.filter(isBomModule).every(code => isCompleteBomCovered(findModule(product.value, code))))
const returnedDraft = computed(() => activeState.value?.moduleStatus === 'RETURNED' && activeState.value.currentVersionId != null)
const moduleDraftSaved = computed(() => {
  if (formRef.value?.needsPublicConfirmation) return false
  const modules = (activeModule.value === 'BOM' ? editableScope.value.filter(isBomModule) : [activeModule.value])
    .map(code => findModule(product.value, code))
  // 退回时已恢复上次资料。未改动可逐步查看，是否可提交由工作台复核。
  if (!returnedDraft.value && currentModule.value?.reasonCode === 'SAVED_INPUT_INVALID') return false
  if (activeModule.value === 'PROFILE' && !returnedDraft.value && product.value?.profile?.plateMaterial?.sourceChanged) return false
  return modules.length > 0 && modules.every(hasConfirmedTechnicalInput)
})
const needsSave = computed(() => !coveredState.value && (dirty.value || formRef.value?.needsRelationCheck || !moduleDraftSaved.value))
const nextActionLabel = computed(() => {
  if (formRef.value?.needsRelationCheck) return nextModule.value ? '核实并下一步' : '核实并检查资料'
  if (formRef.value?.autoSaveBom && !dirty.value) return nextModule.value ? '下一步' : '检查资料'
  if (nextModule.value) return needsSave.value ? '保存并下一步' : '下一步'
  if (!needsSave.value) return '检查资料'
  return directEntry.value ? '保存并检查资料' : '保存并返回列表'
})
const financePackage = computed(() => readOnly.value && !props.submissionId && !workflow.value?.canAdminister
  && activeModule.value === 'PACKAGE' && workflow.value?.editableModules?.includes('PACKAGE'))
const editable = computed(() => financePackage.value || !readOnly.value && (activeModule.value === 'BOM' ? BOM_MODULE_CODES.some(code => editableScope.value.includes(code)) : canEditTechnicalModule(workflow.value, activeModule.value, activeState.value?.moduleStatus)))
const switchableModules = computed(() => compressorPriceOnly(product.value)
  ? ['PRICE'] : bomGroup(TECHNICAL_DATA_MODULES.map(module => module.code)))
function tabNeedsInput(code) {
  if (props.submissionId) return false
  return (code === 'BOM' ? BOM_MODULE_CODES : [code]).some(type => {
    const saved = findModule(product.value, type)
    if (!saved?.required || hasCmsPower(saved) || isCompleteBomCovered(saved) || ['FROZEN', 'SUBMITTED', 'APPROVED'].includes(saved.moduleStatus)) return false
    const current = editorModules.value.find(module => module.type === type)
    return current ? current.state === 'MISSING' : ['PENDING', 'EDITING', 'RETURNED'].includes(saved.moduleStatus)
  })
}
const assignedTrial = computed(() => props.adminDirect && workflow.value?.canAdminister
  && readOnly.value && !props.submissionId && task.value?.externalTaskStatus === 'PUBLISHED'
  && ['PENDING', 'IN_PROGRESS', 'PARTIALLY_RETURNED'].includes(task.value?.taskStatus))
function canTryModule(code) {
  const module = findModule(product.value, code)
  return assignedTrial.value && ['PENDING', 'EDITING', 'READY', 'RETURNED', 'NOT_REQUIRED'].includes(module?.moduleStatus)
    && !module?.sourceReference?.startsWith('TECH_SHARED:')
    && (module?.required || currentCheck.value?.modules?.some(row => row.type === code && row.state === 'MISSING'))
}
const manufacturingTrial = computed(() => canTryModule('MANUFACTURING'))
const trialModule = computed(() => activeModule.value === 'BOM' ? manufacturingTrial.value
  : ['PROFILE', 'AUXILIARY', 'SOLDER', 'PACKAGE', 'NET_LOSS', 'PRICE'].includes(activeModule.value) && canTryModule(activeModule.value))
const showForm = computed(() => !slipsOnly.value && !!formComponent.value && (activeModule.value === 'BOM' || !!activeState.value && (!readOnly.value || trialModule.value || financePackage.value || activeState.value.currentVersionId != null)))
const forms = { PROFILE: TechnicalDataProfileForm, BOM: TechnicalDataBomForm, PACKAGE: TechnicalDataPackageForm, AUXILIARY: TechnicalDataAuxiliaryForm, SOLDER: TechnicalDataSolderForm, SALARY: TechnicalDataSalaryForm, NET_LOSS: TechnicalDataNetLossForm, PRICE: TechnicalDataPriceForm }
const formComponent = computed(() => forms[activeModule.value])
function viewVersion(module) {
  if (!readOnly.value || financePackage.value && module?.moduleType === 'PACKAGE') return undefined
  if (props.adminDirect && !props.submissionId && ['PENDING', 'EDITING', 'READY', 'RETURNED'].includes(module?.moduleStatus)) return undefined
  return module?.currentVersionId
}
const formProps = computed(() => activeModule.value === 'PROFILE' ? { product: product.value, taskId: props.taskId, editable: editable.value, trial: trialModule.value, focusFeeCode: props.productFeeScope?.feeCode }
  : activeModule.value === 'BOM' ? { productId: product.value.id, oaNo: task.value.oaNo,
    focusNodeId: !props.submissionId && route.query.oaNo === task.value.oaNo
      && String(product.value.oaFormItemId) === route.query.oaFormItemId
      && route.query.accountingMonth === task.value.accountingMonth ? route.query.sourceNodeId : undefined,
    focusVersion: route.query.drawingVersion,
    drawingEditable: editableScope.value.includes('DRAWING_BOM'), manufacturingEditable: editableScope.value.includes('MANUFACTURING'),
    manufacturingTrial: manufacturingTrial.value, optionalMakeParts: optionalMakeParts.value,
    drawingVersionId: viewVersion(findModule(product.value, 'DRAWING_BOM')),
    manufacturingVersionId: viewVersion(findModule(product.value, 'MANUFACTURING')),
    scrapGaps: props.submissionId ? [] : currentCheck.value?.bom?.scrapGaps,
    historical: Boolean(props.submissionId), bomIssues: currentCheck.value?.bom?.issues, priceEditable: editableScope.value.includes('PRICE'),
    sourceRevision: props.submissionId ? undefined : currentCheck.value?.modules?.find(module => module.type === 'DRAWING_BOM')?.sourceRevision ?? props.initialDrawingRevision,
    previewContext: props.adminDirect && readOnly.value && !props.submissionId
      ? { itemId: product.value.oaFormItemId, accountingMonth: task.value.accountingMonth } : undefined }
  : { productId: product.value.id, editable: editable.value, trial: trialModule.value, oaNo: task.value.oaNo,
    ...(activeModule.value === 'PACKAGE' ? { quoteItemId: product.value.oaFormItemId, month: task.value.accountingMonth, product: product.value.materialNo || product.value.sourceModel, financeAdjustment: financePackage.value } : {}),
    ...(['PACKAGE', 'SOLDER', 'PRICE'].includes(activeModule.value) ? { priceInspection: {
      demands: currentCheck.value?.priceDemands || [], checking: checkingSources.value,
      confirmed: activeModule.value === 'PRICE' && !props.submissionId ? currentCheck.value?.bom?.confirmed : undefined,
      settlementRows: activeModule.value === 'PRICE' && currentCheck.value?.bom?.source === 'REFERENCE'
        ? currentCheck.value.bom.settlementRows : undefined,
      pending: inputPending.value, error: sourceError.value } } : {}),
    ...(activeModule.value === 'MANUFACTURING' ? { priceEditable: editableScope.value.includes('PRICE') } : {}),
    versionId: viewVersion(activeState.value) })
const formKey = computed(() => `${props.taskId}:${activeModule.value}:${props.submissionId || ''}:${revision.value}`)

function moduleName(code) { return isBomModule(code) ? 'BOM补录' : originalModuleName(code) }
function moduleStatus(code) {
  if (code === 'PRICE' && !scope.value.includes('PRICE') && priceSlips.value?.available) return '价格批单'
  if (code === 'BOM' && optionalMakeParts.value) return '已有用料，可按需修改'
  if (code === 'BOM' && formRef.value?.needsRelationCheck) return '制造件关系待核实'
  const saved = findModule(product.value, code)
  if (!props.submissionId && !['FROZEN', 'SUBMITTED', 'APPROVED'].includes(saved?.moduleStatus) && (inputPending.value || checkingSources.value)) return '待检查'
  if (sourceError.value && !props.submissionId && !['FROZEN', 'SUBMITTED', 'APPROVED'].includes(saved?.moduleStatus)) return '检查失败'
  const current = !props.submissionId && !['FROZEN', 'SUBMITTED', 'APPROVED'].includes(saved?.moduleStatus) && editorModules.value.find(module => module.type === code)
  if (code === 'PRICE' && pendingScrap.value && ['AVAILABLE', 'INPUT_COMPLETE'].includes(current?.state)) return '待确认回收废料'
  if (code === 'BOM' && pendingScrap.value) return '回收废料待确认'
  if (current?.reasonCode === 'BOM_SCRAP_REQUIRED') return '回收废料待确认'
  if (current) return currentTechnicalPresentation(current).label
  if (code === 'BOM') return BOM_MODULE_CODES.filter(type => scope.value.includes(type) && (type !== 'MANUFACTURING' || !hasCompleteBom(product.value))).map(type => `${type === 'DRAWING_BOM' ? '明细' : '图库制造件'}：${moduleStatus(type)}`).join(' · '); return ({ PENDING: '待处理', EDITING: '填写中', READY: '已补齐', FROZEN: '待确认', SUBMITTED: '已提交', APPROVED: '已提交', RETURNED: '已退回' })[findModule(product.value, code)?.moduleStatus] || '待处理' }
async function load(autoCheck = true, reconcileGaps = false, fresh = false) {
  const current = ++generation
  loading.value = true
  try {
    const [detail, state] = await Promise.all([
      fetchTechnicalDataTask(props.taskId, { fresh }), fetchTechnicalDataWorkflow(props.taskId, { fresh }),
    ])
    if (current !== generation) return false
    if (props.productFeeScope && !matchesFeeTask(props.productFeeScope, detail)) {
      task.value = null
      throw new Error('费用补录任务与当前报价产品或核算月份不一致')
    }
    const financeOnly = state.canViewSupplementOverview && !state.canAdminister && state.editableModules?.includes('PACKAGE')
    if (reconcileGaps && !financeOnly && !props.productFeeScope && !props.submissionId && detail.externalTaskStatus === 'PUBLISHED'
        && state.editableModules?.length && (needsGalleryDraftReview(detail.products[0], state.editableModules)
        || detail.products[0]?.modules.some(module =>
          module.moduleType === 'AUXILIARY' && state.editableModules.includes('AUXILIARY')
          || !module.currentVersionId && !module.assigneeUserId && (
            !module.required && ['PROFILE', 'AUXILIARY', 'SOLDER'].includes(module.moduleType)
            || module.requirementReasonCode?.startsWith('SHARED_MODULE_')
            || ['PRICE_SHARED_SAVED', 'PRICE_WAIT_ORIGINAL_OWNER'].includes(module.requirementReasonCode)
            || module.required && module.moduleStatus === 'PENDING' && module.sourceAvailability === 'MISSING')))) {
      // Older APIs can read the assigned task without supporting this optional follow-up.
      const added = await openTechnicalMaterialGaps(detail.id).catch(cause => {
        if (cause?.httpStatus === 404) return []
        throw cause
      })
      if (current !== generation) return false
      // 原待办补齐缺项后重新读取，避免复用列表在更新前发出的详情请求。
      if (added.length) return load(autoCheck, false, true)
    }
    if (autoCheck !== false && !financeOnly && !props.productFeeScope && !props.submissionId && needsBomPriceCheck(detail.products[0], state.editableModules)) {
      try {
        await checkTechnicalDataBomPrices(detail.products[0].id)
        if (current !== generation) return false
        return load(false, false, true)
      } catch (cause) {
        if (current !== generation) return false
        showErrorOnce(cause, '自动查价失败，已填资料保留，可继续修改后点“检查价格”')
      }
    }
    let visibleTask = detail
    if (props.submissionId) {
      const snapshot = await fetchTechnicalDataDocument(detail.oaFormId, props.submissionId)
      visibleTask = snapshot.tasks.find(item => String(item.id) === String(props.taskId))
      if (!visibleTask) throw new Error('本次提交中没有该产品')
    }
    if (current !== generation) return false
    task.value = visibleTask; workflow.value = state; refreshError.value = ''
    // 通过链接重开时，列表权限可能晚于草稿返回。此处只记录草稿状态，提交仍核实 directEntry。
    confirmationReady.value = (directEntry.value || visibleTask.taskStatus === 'UNASSIGNED') && editableScope.value.length > 0
      && editableScope.value.every(code => hasConfirmedTechnicalInput(findModule(product.value, code)))
    if (financeOnly && !props.submissionId && !activeModule.value && !route.query.module) activeModule.value = 'PACKAGE'
    if (!visibleScope.value.includes(activeModule.value)) {
      const requested = props.productFeeScope ? 'PROFILE' : isBomModule(route.query.module) ? 'BOM' : route.query.module
      const first = nextTechnicalModule(product.value, state, null, editableScope.value) || editableScope.value[0] || scope.value[0]
      activeModule.value = visibleScope.value.includes(requested) ? requested : isBomModule(first) ? 'BOM' : first
    }
  } catch (cause) {
    if (current === generation) {
      confirmationReady.value = false
      refreshError.value = task.value ? '当前资料已保留，状态刷新失败，请重试' : ''
      showErrorOnce(cause, '任务加载失败')
    }
    return false
  } finally { if (current === generation) loading.value = false }
}
async function checkPrices() {
  if (busy.value || dirty.value || !product.value) return
  loading.value = true
  try {
    const result = await checkTechnicalDataBomPrices(product.value.id)
    validation.value = null
    confirmationReady.value = false
    await load(false); revision.value++
    if (result.issues?.length) ElMessage.warning(result.issues.join('；'))
    else if (result.missing) { ElMessage.info('检查完成，请查看价格板块中尚未补齐的项目'); activeModule.value = 'PRICE' }
    else ElMessage.success('检查完成，已有价格无需重复填写')
  } catch (cause) { showErrorOnce(cause, '价格检查失败，已填资料保留') }
  finally { loading.value = false }
}
async function mayLeave() {
  if (busy.value) { ElMessage.warning('正在保存，请稍候'); return false }
  if (!dirty.value) return true
  if (activeModule.value === 'BOM' && manufacturingTrial.value) {
    dirty.value = false
    return true
  }
  try {
    await ElMessageBox.confirm('当前修改尚未保存，是否放弃这些修改？', '未保存的资料', { confirmButtonText: '放弃修改', cancelButtonText: '继续填写', type: 'warning' })
    dirty.value = false; return true
  } catch { return false }
}
async function selectModule(code) {
  code = isBomModule(code) ? 'BOM' : code
  const discarding = dirty.value
  if (code === activeModule.value || !await mayLeave()) return
  if (discarding) { sourceGeneration++; lastInputKey = '' }
  activeModule.value = code
  validation.value = null
  queueInputCheck()
}
function currentPreviewRequest() {
  const body = { accountingMonth: task.value.accountingMonth }
  if ((financePackage.value || !readOnly.value && editable.value || trialModule.value) && dirty.value && formRef.value?.getPreviewInputs) {
    const inputs = formRef.value.getPreviewInputs()
    if (Object.keys(inputs).length) Object.assign(body, { productId: product.value.id, expectedProductVersion: product.value.rowVersion, inputs })
  }
  return body
}
function invalidateInputs() {
  sourceGeneration++; inputPending.value = true; checkingSources.value = false; confirmationReady.value = false
  if (activeModule.value === 'PACKAGE') queueInputCheck()
}
function formDirty(value) { dirty.value = value; if (value) invalidateInputs() }
function formBusy(value) {
  formPending.value = value
  if (!value) { queueInputCheck(); return }
  // 切换模块取数和下载原表也会上报忙碌。没有新输入或在途检查时保留上次结果。
  if (!dirty.value && !inputPending.value && !checkingSources.value) return
  sourceGeneration++
  checkingSources.value = false
  confirmationReady.value = false
}
function queueInputCheck() {
  // 保存后产品已换版，等待复核时不再展示旧版的待填和查价提示。
  if (currentCheck.value?.identity?.productVersion < product.value?.rowVersion) inputPending.value = true
  clearTimeout(inputCheckTimer)
  inputCheckTimer = setTimeout(() => {
    if (!busy.value && product.value && !props.submissionId) void refreshSources(false)
  }, 300)
}
async function refreshSources(force = true) {
  if (!product.value || props.submissionId || busy.value) return
  const identity = `${props.taskId}:${product.value.oaFormItemId}:${task.value.accountingMonth}:${product.value.rowVersion}`
  let body
  try { body = currentPreviewRequest() }
  catch (cause) {
    sourceGeneration++; sourceError.value = `当前填写待检查：${cause.message}`; inputPending.value = true; checkingSources.value = false; confirmationReady.value = false
    return
  }
  const inputKey = `${identity}:${JSON.stringify(body)}`
  if (activePreview?.key === inputKey && activePreview.generation === sourceGeneration) return force === false ? undefined : activePreview.promise
  if (force === false && currentCheck.value && inputKey === lastInputKey && !sourceError.value) { inputPending.value = false; return }
  const request = ++sourceGeneration
  checkingSources.value = true
  try {
    const promise = previewTechnicalData(product.value.oaFormItemId, body)
    activePreview = { key: inputKey, generation: request, promise: promise.catch(() => {}) }
    const checked = await promise
    if (request !== sourceGeneration || identity !== `${props.taskId}:${product.value?.oaFormItemId}:${task.value?.accountingMonth}:${product.value?.rowVersion}` || busy.value) return
    currentCheck.value = checked
    sourceError.value = ''; inputPending.value = false; lastInputKey = inputKey
    if (checked.technicalReadiness !== 'READY') confirmationReady.value = false
  } catch (cause) {
    if (request === sourceGeneration) { currentCheck.value = null; inputPending.value = false; sourceError.value = '当前来源检查失败，已填资料保留，请刷新重试'; confirmationReady.value = false }
  } finally {
    if (activePreview?.generation === request) activePreview = null
    if (request === sourceGeneration) checkingSources.value = false
  }
}
watch(currentCheck, (checked, previous) => {
  const requested = route.query.module
  if (checked && !previous && props.adminDirect && readOnly.value && visibleScope.value.includes(requested)) activeModule.value = requested
})
const sourceRefresh = startTechnicalSourceRefresh(refreshSources, () => !!product.value && !props.submissionId && !busy.value)
async function reloadCmsSources() {
  validation.value = null
  if (await load(false, false, true) !== false) {
    revision.value++
    await refreshSources()
  }
}
async function refresh() {
  priceSlips.value?.refresh()
  if (!dirty.value && !busy.value && await load(false, true) !== false) {
    if (formRef.value?.refresh) await formRef.value.refresh()
    else revision.value++
  }
  await sourceRefresh.check()
}
async function save(next, saveReturned = false) {
  if (!editable.value || loading.value || busy.value) return
  if (!needsSave.value && !saveReturned) {
    if (next) await afterSave({ next })
    return
  }
  if (!formRef.value?.canSave) return
  sourceGeneration++
  checkingSources.value = false
  await formRef.value.save(next)
}
async function afterSave({ next = false, expectedVersion, bom } = {}) {
  dirty.value = false
  const refreshed = await load(false, false, !!bom)
  if (refreshed === false) return
  if (expectedVersion != null && expectedVersion !== product.value?.rowVersion) {
    confirmationReady.value = false
    await formRef.value?.refresh()
    ElMessage.warning('本轮资料已有更新，请核对后再检查')
    return
  }
  if (!task.value) return
  if (!next) { void refreshSources(); return }
  if (activeModule.value === 'BOM' && editableScope.value.filter(isBomModule)
      .some(code => !hasConfirmedTechnicalInput(findModule(product.value, code)))) {
    void refreshSources()
    ElMessage.info('BOM资料已保存，请继续处理本模块中尚未补齐的节点')
    return
  }
  if (nextModule.value) {
    activeModule.value = nextModule.value
    validation.value = null
    lastInputKey = ''
    queueInputCheck()
    return
  }
  if (!props.submissionId && !props.productFeeScope && !readOnly.value
      && needsBomPriceCheck(product.value, editableScope.value)) {
    const productId = product.value.id
    loading.value = true
    try {
      const result = await checkTechnicalDataBomPrices(productId)
      if (product.value?.id !== productId || dirty.value || await load(false, false, true) === false) return
      revision.value++
      if (!result.checked || result.issues?.length) {
        ElMessage.warning(result.issues?.join('；') || '价格核对未通过，请检查价格后再提交')
        return
      }
      if (result.missing) {
        if (editableScope.value.includes('PRICE')) activeModule.value = 'PRICE'
        ElMessage.warning('还有 ' + result.missing + ' 项需要补价，请补齐后再提交')
        return
      }
    } catch (cause) {
      showErrorOnce(cause, '价格核对失败，已填资料保留，请重新检查价格')
      return
    } finally { loading.value = false }
  }
  const savedGeneration = generation, savedTask = task.value.id, savedVersion = product.value?.rowVersion, savedModule = activeModule.value
  const stillCurrent = () => generation === savedGeneration && task.value?.id === savedTask && product.value?.rowVersion === savedVersion
    && activeModule.value === savedModule && !dirty.value
  await sourceRefresh.check()
  if (!stillCurrent()) return
  if (nextModule.value) { activeModule.value = nextModule.value; return }
  const unfinished = editableScope.value.find(code => {
    const row = findModule(product.value, code)
    if (!row?.required) return false
    if (!hasConfirmedTechnicalInput(row)) return true
    return row.moduleStatus === 'READY' && !isCompleteBomCovered(row)
      && currentCheck.value?.modules?.some(item => item.type === code && item.reasonCode === 'SAVED_INPUT_INVALID')
  })
  if (unfinished) {
    activeModule.value = isBomModule(unfinished) ? 'BOM' : unfinished
    confirmationReady.value = false
    validation.value = null
    lastInputKey = ''
    queueInputCheck()
    ElMessage.warning('请先核对并保存' + moduleName(activeModule.value))
    return
  }
  try {
    if (directEntry.value) {
      const result = await validateTechnicalDataTask(savedTask)
      if (!stillCurrent()) return
      validation.value = result
      confirmationReady.value = validation.value.valid
      if (confirmationReady.value) ElMessage.success('草稿已保存，请核对后点击“提交补录并生效”')
      return
    }
    if (adminDraftEntry.value) {
      ElMessage.success(`${moduleName(activeModule.value)}资料已保存，仍由原任务提交审批`)
      emit('close')
      return
    }
    const result = await validateTechnicalDataTask(savedTask)
    if (!stillCurrent()) return
    validation.value = result
    if (!validation.value.valid) return
    ElMessage.success('本产品已补齐，请在列表查看你的补录进度')
    emit('close')
  } catch (cause) { showErrorOnce(cause, '资料已保存，完整性检查失败，请重试') }
}
async function confirmSave() {
  if (!directEntry.value || !assignedDirectEntry.value && !confirmationReady.value
      || loading.value || dirty.value || busy.value || confirming.value || !task.value) return
  confirming.value = true
  try {
    const fee = props.productFeeScope
    const result = fee
      ? await submitQuoteProductFees(fee.oaNo, fee.oaFormItemId,
        { pricingMonth: fee.pricingMonth, versionId: fee.versionId }, product.value.rowVersion)
      : await saveAdminTechnicalDataForQuote(task.value.id, product.value.rowVersion)
    validation.value = result.validation
    if (!result.effectiveVersionId) { confirmationReady.value = false; return }
    ElMessage.success('补录已提交生效，可用于报价核算')
    emit('close')
  } catch (cause) { showErrorOnce(cause, '提交补录失败，已保存的草稿仍保留') }
  finally { confirming.value = false }
}
async function close() { if (await mayLeave()) emit('close') }
function beforeUnload(event) { if (dirty.value || busy.value) { event.preventDefault(); event.returnValue = '' } }
window.addEventListener('beforeunload', beforeUnload)
onBeforeRouteLeave(mayLeave)
onBeforeRouteUpdate(mayLeave)
onBeforeUnmount(() => { clearTimeout(inputCheckTimer); sourceGeneration++; sourceRefresh.stop(); generation++; window.removeEventListener('beforeunload', beforeUnload) })
watch(() => [props.taskId, props.submissionId], async () => { clearTimeout(inputCheckTimer); lastInputKey = ''; inputPending.value = false; checkingSources.value = false; sourceGeneration++; currentCheck.value = null; sourceError.value = ''; task.value = null; workflow.value = null; activeModule.value = ''; dirty.value = false; await load(false, true); await sourceRefresh.check() }, { immediate: true })
</script>

<style scoped>
.product-workbench {
  --workbench-ink: #17334b;
  --workbench-muted: #52677b;
  --workbench-line: #dbe4ec;
  --workbench-surface: #f4f7fa;
  --workbench-accent: #176895;
  display: flex;
  flex-direction: column;
  height: calc(100dvh - 80px);
  min-height: 360px;
  min-width: 0;
  background: var(--workbench-surface);
  color: var(--workbench-ink);
}
.workbench-header, .product-heading, .module-heading, .product-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px 20px;
}
.workbench-header {
  padding: 16px 24px;
  background: #fff;
  box-shadow: inset 0 3px var(--workbench-accent);
  border-bottom: 1px solid var(--workbench-line);
}
.workbench-header h2 { margin: 0; font-size: 22px; line-height: 1.35; }
.workbench-header p, .product-identity p {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
  margin: 4px 0 0;
  color: var(--workbench-muted);
  font-size: 13px;
  overflow-wrap: anywhere;
}
.workbench-header > div, .product-identity { min-width: 0; }
.workbench-header > .el-button { flex-shrink: 0; }
.product-editor { flex: 1; min-height: 0; min-width: 0; overflow: auto; padding: 16px 24px; }
.product-heading { flex-wrap: wrap; padding: 2px 0 12px; }
.product-heading h3, .module-title h3 { margin: 0; font-size: 17px; line-height: 1.5; overflow-wrap: anywhere; }
.product-tools, .action-buttons { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.product-tools .el-button + .el-button, .action-buttons .el-button + .el-button { margin-left: 0; }
.product-editor > .el-alert { margin-bottom: 10px; }
.pending-links { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 12px; }
.pending-links .el-button { margin: 0; }
.scope, .current-source, .entry-guide {
  margin: 0 0 12px;
  color: var(--workbench-muted);
  font-size: 13px;
  line-height: 1.65;
  overflow-wrap: anywhere;
}
.module-nav { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 8px; }
.module-nav button {
  border: 1px solid var(--workbench-line);
  border-radius: 5px;
  background: #fff;
  color: var(--workbench-ink);
  cursor: pointer;
  font: inherit;
  font-size: 13px;
  min-height: 34px;
  padding: 5px 12px;
}
.module-nav button.required::before {
  content: '';
  display: inline-block;
  width: 6px;
  height: 6px;
  margin: 0 6px 2px 0;
  border-radius: 50%;
  background: #af6618;
}
.module-nav button[aria-pressed='true'] {
  color: #fff;
  border-color: var(--workbench-accent);
  background: var(--workbench-accent);
}
.module-nav button[aria-pressed='true'].required::before { background: #ffda9f; }
.module-nav button:hover:not(:disabled):not([aria-pressed='true']) { border-color: var(--workbench-accent); }
.module-nav button:focus-visible, .progress-details summary:focus-visible {
  outline: 2px solid var(--workbench-accent);
  outline-offset: 2px;
}
.module-nav button:disabled:not([aria-pressed='true']) { opacity: .6; cursor: default; }
.module-sheet { min-width: 0; border: 1px solid var(--workbench-line); border-radius: 6px; background: #fff; }
.module-heading { padding: 12px 16px; flex-wrap: wrap; border-bottom: 1px solid var(--workbench-line); }
.module-title { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 10px; }
.module-status {
  padding: 2px 8px;
  border-radius: 4px;
  background: #eaf1f6;
  color: #36586e;
  font-size: 12px;
  line-height: 1.65;
}
.module-status.needs-input { background: #fff2df; color: #87551f; }
.module-step { color: var(--workbench-muted); font-size: 13px; font-variant-numeric: tabular-nums; }
.technical-module-body { padding: 16px; }
.progress-details { margin: 12px 0 0; }
.progress-details summary { width: fit-content; cursor: pointer; color: var(--workbench-muted); font-size: 13px; }
.product-actions {
  flex-wrap: wrap;
  border-top: 1px solid var(--workbench-line);
  background: #fff;
  padding: 10px 24px;
}
.save-status { color: var(--workbench-muted); font-size: 13px; }
.save-status.unsaved { color: #87551f; }
.action-buttons { margin-left: auto; }
.action-buttons .el-button--primary {
  --el-button-bg-color: var(--workbench-accent);
  --el-button-border-color: var(--workbench-accent);
  --el-button-hover-bg-color: #11577f;
  --el-button-hover-border-color: #11577f;
}
@media (max-width: 720px) {
  .workbench-header, .product-editor, .product-actions { padding-left: 12px; padding-right: 12px; }
  .module-heading, .technical-module-body { padding: 12px; }
  .module-nav button { padding-left: 8px; padding-right: 8px; }
}
.price-wait { color:#805018;font-size:13px;margin:4px 0 10px;line-height:1.5; }
</style>
