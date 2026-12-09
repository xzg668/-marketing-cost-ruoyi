<template>
  <section class="product-workbench" aria-label="产品补录资料">
    <header class="workbench-header">
      <div><h2>补录资料</h2><p v-if="task">{{ task.oaNo }} · {{ task.accountingMonth }}</p></div>
      <el-button :disabled="busy" @click="close">返回列表</el-button>
    </header>
    <el-skeleton v-if="loading && !task" :rows="8" animated />
    <el-result v-else-if="!task" icon="warning" title="暂时无法查看补录任务"><template #extra><el-button @click="load">重新加载</el-button></template></el-result>
    <template v-else>
      <el-alert v-if="refreshError" :title="refreshError" type="warning" :closable="false" show-icon />
      <el-alert v-if="trialModule" title="当前由技术员办理。可以在这里试填，退出后丢弃试填内容。" type="info" :closable="false" />
      <el-alert v-else-if="readOnly" :title="submissionId ? '正在查看本次提交的资料' : adminDirect ? '正在查看办理人已保存的资料' : '已提交资料可查看，待补录板块可预览填写页。'" type="info" :closable="false" />
      <el-alert v-else-if="directEntry" title="保存草稿后仍可修改。提交后资料直接用于报价核算，无需 OA 审批。" type="info" :closable="false" />
        <main class="product-editor" v-loading="loading">
          <template v-if="product">
            <div class="product-heading"><h3>当前产品：{{ product.materialNo || product.sourceModel }}</h3><el-button v-if="!readOnly && editableScope.some(code => ['DRAWING_BOM','MANUFACTURING','PACKAGE','SOLDER','PRICE'].includes(code))" link type="primary" :disabled="busy || dirty" :loading="loading" @click="checkPrices">检查价格</el-button><el-button link type="primary" :disabled="busy" @click="refresh">刷新资料</el-button></div>
            <el-alert v-for="person in workflow?.participants?.filter(person => person.returnReason && ['OPEN', 'RETURN_PENDING'].includes(person.status)) || []"
              :key="person.recipientId" :title="`${person.status === 'RETURN_PENDING' ? '退回待确认' : '修改要求'}：${person.returnReason}`" type="warning" :closable="false" show-icon />
            <el-alert v-if="sourceError" :title="sourceError" type="warning" :closable="false" show-icon />
            <p v-if="!visibleScope.length" class="scope">暂无待补内容</p>
            <p v-if="currentMissing.length && !inputPending && !checkingSources" class="current-source" aria-label="当前待填资料">当前待填：{{ [...new Set(currentMissing.map(module => moduleName(module.type)))].join('、') }}</p>
            <p v-if="inputPending || checkingSources" class="current-source" role="status">{{ checkingSources ? '正在核实资料…' : '当前填写待检查' }}</p>
            <p v-else-if="currentModule" class="current-source" aria-label="当前资料检查">{{ currentModule.message }}</p>
            <div class="module-heading">
              <h3>{{ moduleName(activeModule) }} · {{ moduleStatus(activeModule) }}</h3>
              <span v-if="editable">第 {{ activeStep + 1 }} / {{ visibleEditableScope.length }} 项</span>
            </div>
            <nav class="module-nav" :aria-label="editable ? '切换补录模块' : '切换查看板块'">
              <button v-for="code in switchableModules" :key="code" type="button" :aria-pressed="activeModule === code"
                :class="{ required: tabNeedsInput(code) }" :disabled="busy || loading || !visibleScope.includes(code)" :title="visibleScope.includes(code) ? moduleStatus(code) : '无需填写'" @click="selectModule(code)">{{ moduleName(code) }}</button>
            </nav>
            <p v-if="editable && !coveredState && moduleGuides[activeModule] && !(activeModule === 'PROFILE' && isJjbFeeProfile(product))" class="entry-guide">{{ moduleGuides[activeModule] }}</p>
            <el-table v-if="validation && !validation.valid" :data="validation.issues" size="small" border>
              <el-table-column label="板块" width="130"><template #default="{ row }">{{ moduleName(row.moduleType) }}</template></el-table-column>
              <el-table-column prop="lineNo" label="明细行" width="80" /><el-table-column prop="message" label="问题" />
              <el-table-column label="操作" width="90"><template #default="{ row }"><el-button link type="primary" @click="selectModule(row.moduleType)">去处理</el-button></template></el-table-column>
            </el-table>
            <el-alert v-if="coveredState" title="已有（来自BOM）" description="本模块材料及用量已随完整BOM提供，无需重复填写。已有待办仍按原流程提交。" type="success" :closable="false" show-icon />
            <component v-else-if="showForm" :is="formComponent" ref="formRef" :key="formKey" v-bind="formProps" @dirty="formDirty" @busy="formBusy" @input="invalidateInputs" @change.capture="queueInputCheck" @focusout="queueInputCheck" @click.capture="queueInputCheck" @saved="afterSave" @open-price="selectModule('PRICE')" />
            <TechnicalDataEntryPreview v-else-if="readOnly && !submissionId && previewModules.includes(activeModule)" :row="previewRow" :module-type="activeModule" />
            <el-empty v-else :description="readOnly ? '本板块尚未提交，当前为待处理。' : '请选择本人需要补录的板块。'" />
            <details v-if="workflow && !submissionId" class="progress-details"><summary>查看办理进度</summary><TechnicalDataApprovalPanel :task="task" :workflow="workflow" @changed="load" /></details>
            <div v-if="editable" class="product-actions">
              <span>{{ dirty ? '当前修改尚未保存' : coveredState ? '' : moduleDraftSaved ? '当前板块草稿已保存' : '当前板块尚未确认' }}</span>
              <el-button v-if="activeStep > 0" :disabled="busy" @click="selectModule(visibleEditableScope[activeStep - 1])">上一步</el-button>
              <el-button v-if="needsSave" :loading="busy" :disabled="loading || !formRef?.canSave" @click="save(false)">保存草稿</el-button>
              <el-button :type="directEntry && confirmationReady ? 'default' : 'primary'" :loading="busy" :disabled="loading || needsSave && !formRef?.canSave" @click="save(true)">{{ nextActionLabel }}</el-button>
              <el-button v-if="directEntry" type="primary" :loading="confirming" :disabled="busy || dirty || !confirmationReady" @click="confirmSave">提交补录并生效</el-button>
            </div>
          </template>
        </main>
    </template>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { fetchTechnicalDataTask, openTechnicalMaterialGaps, fetchTechnicalDataWorkflow, fetchTechnicalDataDocument, validateTechnicalDataTask, saveAdminTechnicalDataForQuote, checkTechnicalDataBomPrices, previewTechnicalData } from '../../api/technicalDataTasks'
import { isJjbFeeProfile, TECHNICAL_DATA_MODULES, moduleName as originalModuleName, findModule, canEditTechnicalModule, nextTechnicalModule, needsBomPriceCheck, isCompleteBomCovered } from '../../utils/technicalDataWorkbench'
import { currentTechnicalPresentation, startTechnicalSourceRefresh } from '../../utils/technicalDataCurrentSources'
import { showErrorOnce } from '../../utils/errorHandler'
import { matchesFeeTask } from '../../utils/quoteProductFeeEntry'
import { submitQuoteProductFees } from '../../api/quoteRequests'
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


const props = defineProps({ taskId: { type: [String, Number], required: true }, submissionId: String, adminDirect: Boolean, initialDrawingRevision: String, productFeeScope: Object })
const emit = defineEmits(['close'])
const route = useRoute()
const task = ref(null), workflow = ref(null), loading = ref(false), busy = ref(false), dirty = ref(false)
const activeModule = ref(''), revision = ref(0), formRef = ref(null), validation = ref(null)
const currentCheck = ref(null), sourceError = ref('')
const inputPending = ref(false), checkingSources = ref(false)
let sourceGeneration = 0, inputCheckTimer = null, lastInputKey = ''
const confirmationReady = ref(false), confirming = ref(false), refreshError = ref('')
let activePreview = null
let generation = 0
const directEntry = computed(() => props.adminDirect && task.value?.taskStatus === 'UNASSIGNED')
const adminDraftEntry = computed(() => workflow.value?.canAdminister && !directEntry.value && workflow.value.editableModules?.length > 0)
const readOnly = computed(() => Boolean(props.submissionId || workflow.value?.canViewSupplementOverview
  && !(directEntry.value && workflow.value?.editableModules?.length) && !adminDraftEntry.value))
const product = computed(() => task.value?.products[0])
const moduleGuides = {
  PROFILE: '先选产品属性。页面要求填写板片材质时，再选材质。',
  BOM: '按当前页面补明细。看到“技术待补”时，点开待处理零件，按提示选形态或填用料。',
  PACKAGE: '有相似成品时，可引用整套包装再核对用量，也可以自行录入。',
  AUXILIARY: '选择参考成品或上传辅料表，再核对每行的本次金额。',
  SOLDER: '可参考相似成品的焊料，也可新增焊料料号并填单件用量。',
  SALARY: '直接人工可参考已有料号或上传工时表，再核对辅助人员工资。',
  NET_LOSS: '选参考成品带入费率，或选“直接填写”并输入百分比。',
  PRICE: '先选待补价物料，再按它的取价方式填写单价或联动公式。',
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
const visibleScope = computed(() => bomGroup(scope.value))
const visibleEditableScope = computed(() => bomGroup(editableScope.value))
const activeStep = computed(() => visibleEditableScope.value.indexOf(activeModule.value))
const nextModule = computed(() => visibleEditableScope.value[activeStep.value + 1])
const currentMissing = computed(() => props.submissionId ? [] : currentCheck.value?.modules?.filter(module => module.state === 'MISSING' && (readOnly.value || editableScope.value.includes(module.type))) || [])
const currentModule = computed(() => props.submissionId ? null : currentCheck.value?.modules?.find(module => module.type === (activeModule.value === 'BOM' ? 'DRAWING_BOM' : activeModule.value)))
const activeState = computed(() => findModule(product.value, activeModule.value))
const coveredState = computed(() => isCompleteBomCovered(activeState.value) || activeModule.value === 'BOM'
  && scope.value.filter(isBomModule).length > 0 && scope.value.filter(isBomModule).every(code => isCompleteBomCovered(findModule(product.value, code))))
const moduleDraftSaved = computed(() => {
  const modules = (activeModule.value === 'BOM' ? editableScope.value.filter(isBomModule) : [activeModule.value])
    .map(code => findModule(product.value, code))
  // 已退回的原资料可随本轮已重新确认的板块一起提交。
  const canReuseReturned = directEntry.value || editableScope.value.some(code => findModule(product.value, code)?.moduleStatus === 'READY')
  return modules.length > 0 && modules.every(module => isCompleteBomCovered(module) || module?.currentVersionId != null
    && (['READY', 'EDITING'].includes(module.moduleStatus) || canReuseReturned && module.moduleStatus === 'RETURNED'))
})
const needsSave = computed(() => !coveredState.value && (dirty.value || !moduleDraftSaved.value))
const nextActionLabel = computed(() => {
  if (nextModule.value) return needsSave.value ? '保存并下一步' : '下一步'
  if (!needsSave.value) return '检查资料'
  return directEntry.value ? '保存并检查资料' : '保存并返回列表'
})
const editable = computed(() => !readOnly.value && (activeModule.value === 'BOM' ? BOM_MODULE_CODES.some(code => editableScope.value.includes(code)) : canEditTechnicalModule(workflow.value, activeModule.value, activeState.value?.moduleStatus)))
const switchableModules = bomGroup(TECHNICAL_DATA_MODULES.map(module => module.code))
function tabNeedsInput(code) {
  if (props.submissionId) return false
  return (code === 'BOM' ? BOM_MODULE_CODES : [code]).some(type => {
    const saved = findModule(product.value, type)
    if (!saved?.required || isCompleteBomCovered(saved) || ['FROZEN', 'SUBMITTED', 'APPROVED'].includes(saved.moduleStatus)) return false
    const current = currentCheck.value?.modules?.find(module => module.type === type)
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
const showForm = computed(() => !!formComponent.value && (activeModule.value === 'BOM' || !!activeState.value && (!readOnly.value || trialModule.value || activeState.value.currentVersionId != null)))
const forms = { PROFILE: TechnicalDataProfileForm, BOM: TechnicalDataBomForm, PACKAGE: TechnicalDataPackageForm, AUXILIARY: TechnicalDataAuxiliaryForm, SOLDER: TechnicalDataSolderForm, SALARY: TechnicalDataSalaryForm, NET_LOSS: TechnicalDataNetLossForm, PRICE: TechnicalDataPriceForm }
const formComponent = computed(() => forms[activeModule.value])
function viewVersion(module) {
  if (!readOnly.value) return undefined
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
    manufacturingTrial: manufacturingTrial.value,
    drawingVersionId: viewVersion(findModule(product.value, 'DRAWING_BOM')),
    manufacturingVersionId: viewVersion(findModule(product.value, 'MANUFACTURING')),
    historical: Boolean(props.submissionId), bomIssues: currentCheck.value?.bom?.issues, priceEditable: editableScope.value.includes('PRICE'),
    sourceRevision: props.submissionId ? undefined : currentCheck.value?.modules?.find(module => module.type === 'DRAWING_BOM')?.sourceRevision ?? props.initialDrawingRevision,
    previewContext: props.adminDirect && readOnly.value && !props.submissionId
      ? { itemId: product.value.oaFormItemId, accountingMonth: task.value.accountingMonth } : undefined }
  : { productId: product.value.id, editable: editable.value, trial: trialModule.value, oaNo: task.value.oaNo,
    ...(['PACKAGE', 'SOLDER', 'PRICE'].includes(activeModule.value) ? { priceInspection: {
      demands: currentCheck.value?.priceDemands || [], checking: checkingSources.value,
      pending: inputPending.value, error: sourceError.value } } : {}),
    ...(activeModule.value === 'MANUFACTURING' ? { priceEditable: editableScope.value.includes('PRICE') } : {}),
    versionId: viewVersion(activeState.value) })
const formKey = computed(() => `${props.taskId}:${activeModule.value}:${props.submissionId || ''}:${revision.value}`)

function moduleName(code) { return isBomModule(code) ? 'BOM补录' : originalModuleName(code) }
function moduleStatus(code) {
  const saved = findModule(product.value, code)
  if (!props.submissionId && !['FROZEN', 'SUBMITTED', 'APPROVED'].includes(saved?.moduleStatus) && (inputPending.value || checkingSources.value)) return '待检查'
  if (sourceError.value && !props.submissionId && !['FROZEN', 'SUBMITTED', 'APPROVED'].includes(saved?.moduleStatus)) return '检查失败'
  const current = !props.submissionId && !['FROZEN', 'SUBMITTED', 'APPROVED'].includes(saved?.moduleStatus) && currentCheck.value?.modules?.find(module => module.type === code)
  if (current) return currentTechnicalPresentation(current).label
  if (code === 'BOM') return BOM_MODULE_CODES.filter(type => scope.value.includes(type) && (type !== 'MANUFACTURING' || !hasCompleteBom(product.value))).map(type => `${type === 'DRAWING_BOM' ? '明细' : '图库制造件'}：${moduleStatus(type)}`).join(' · '); return ({ PENDING: '待处理', EDITING: '填写中', READY: '已补齐', FROZEN: '待确认', SUBMITTED: '已提交', APPROVED: '已提交', RETURNED: '待修改' })[findModule(product.value, code)?.moduleStatus] || '待处理' }
async function load(autoCheck = true, reconcileGaps = false) {
  const current = ++generation
  loading.value = true
  try {
    const [detail, state] = await Promise.all([fetchTechnicalDataTask(props.taskId), fetchTechnicalDataWorkflow(props.taskId)])
    if (current !== generation) return false
    if (props.productFeeScope && !matchesFeeTask(props.productFeeScope, detail)) {
      task.value = null
      throw new Error('费用补录任务与当前报价产品或核算月份不一致')
    }
    if (reconcileGaps && !props.productFeeScope && !props.submissionId && detail.externalTaskStatus === 'PUBLISHED'
        && state.editableModules?.length && detail.products[0]?.modules.some(module =>
          ['PROFILE', 'AUXILIARY', 'SOLDER'].includes(module.moduleType) && !module.required && !module.currentVersionId)) {
      const added = await openTechnicalMaterialGaps(detail.id)
      if (current !== generation) return false
      if (added.length) return load(autoCheck)
    }
    if (autoCheck !== false && !props.productFeeScope && !props.submissionId && needsBomPriceCheck(detail.products[0], state.editableModules)) {
      await checkTechnicalDataBomPrices(detail.products[0].id)
      return load(false)
    }
    let visibleTask = detail
    if (props.submissionId) {
      const snapshot = await fetchTechnicalDataDocument(detail.oaFormId, props.submissionId)
      visibleTask = snapshot.tasks.find(item => String(item.id) === String(props.taskId))
      if (!visibleTask) throw new Error('本次提交中没有该产品')
    }
    if (current !== generation) return false
    task.value = visibleTask; workflow.value = state; refreshError.value = ''
    confirmationReady.value = directEntry.value && editableScope.value.length > 0
      && editableScope.value.every(code => ['READY', 'RETURNED'].includes(findModule(product.value, code)?.moduleStatus))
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
  if ((!readOnly.value && editable.value || trialModule.value) && dirty.value && formRef.value?.getPreviewInputs) {
    const inputs = formRef.value.getPreviewInputs()
    if (Object.keys(inputs).length) Object.assign(body, { productId: product.value.id, expectedProductVersion: product.value.rowVersion, inputs })
  }
  return body
}
function invalidateInputs() {
  sourceGeneration++; inputPending.value = true; checkingSources.value = false; confirmationReady.value = false
}
function formDirty(value) { dirty.value = value; if (value) invalidateInputs() }
function formBusy(value) {
  busy.value = value
  if (value) { sourceGeneration++; checkingSources.value = false; confirmationReady.value = false }
  else queueInputCheck()
}
function queueInputCheck() {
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
  if (force === false && inputKey === lastInputKey && !sourceError.value) { inputPending.value = false; return }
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
async function refresh() {
  await sourceRefresh.check()
  if (!dirty.value && !busy.value && await load(false, true) !== false) {
    if (formRef.value?.refresh) await formRef.value.refresh()
    else revision.value++
  }
}
async function save(next) {
  if (!editable.value || loading.value || busy.value) return
  if (!needsSave.value) {
    if (next) await afterSave({ next })
    return
  }
  if (!formRef.value?.canSave) return
  sourceGeneration++
  checkingSources.value = false
  await formRef.value.save(next)
}
async function afterSave({ next = false, expectedVersion } = {}) {
  dirty.value = false
  const refreshed = await load(false)
  if (refreshed === false) return
  if (expectedVersion != null && expectedVersion !== product.value?.rowVersion) {
    confirmationReady.value = false
    await formRef.value?.refresh()
    ElMessage.warning('本轮资料已有更新，请核对后再检查')
    return
  }
  if (!task.value) return
  if (!next) { void refreshSources(); return }
  if (activeModule.value === 'BOM' && editableScope.value.some(code => isBomModule(code)
      && !['READY', 'SUBMITTED', 'APPROVED', 'FROZEN'].includes(findModule(product.value, code)?.moduleStatus))) {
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
  const savedGeneration = generation, savedTask = task.value.id, savedVersion = product.value?.rowVersion, savedModule = activeModule.value
  const stillCurrent = () => generation === savedGeneration && task.value?.id === savedTask && product.value?.rowVersion === savedVersion
    && activeModule.value === savedModule && !dirty.value
  await sourceRefresh.check()
  if (!stillCurrent()) return
  if (nextModule.value) { activeModule.value = nextModule.value; return }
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
    ElMessage.success('本产品已补齐，请在列表确认提交本单资料')
    emit('close')
  } catch (cause) { showErrorOnce(cause, '资料已保存，完整性检查失败，请重试') }
}
async function confirmSave() {
  if (!directEntry.value || !confirmationReady.value || dirty.value || busy.value || confirming.value || !task.value) return
  confirming.value = true; busy.value = true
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
  finally { confirming.value = false; busy.value = false }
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
.product-workbench { display:flex; flex-direction:column; height:calc(100vh - 80px); min-height:480px; background:#fff; color:#344256; }
.workbench-header,.product-heading,.product-actions { display:flex; align-items:center; justify-content:space-between; gap:16px; }
.workbench-header { padding:18px 24px; border-bottom:1px solid #e6eaf0; } h2,h3 { margin:0; } h2 { font-size:21px; } h3 { font-size:17px; }
.workbench-header p,.scope { font-size:13px; color:#748196; margin:10px 0 0; }
.product-editor { flex:1; min-height:0; overflow:auto; padding:24px; }
.module-heading { display:flex; align-items:center; gap:16px; margin:20px 0; }
.module-heading > span { color:#748196; font-size:13px; }
.module-nav { display:flex; flex-wrap:wrap; gap:6px; margin:-6px 0 18px; }
.module-nav button { font:inherit; font-size:14px; color:#384a60; cursor:pointer; background:white; border:1px solid #cbd5e1; border-radius:4px; padding:6px 12px; }
.module-nav button { background:#f2f4f7; color:#626b78; }
.module-nav button.required { background:#1672cc; color:white; border-color:#1672cc; }
.module-nav button[aria-pressed="true"] { box-shadow:inset 0 -3px 0 currentColor; }
.module-nav button:focus-visible { outline:2px solid #2764ac; outline-offset:2px; }
.module-nav button:disabled { opacity:.6; cursor:default; }
.entry-guide { margin:0 0 16px; color:#344256; line-height:1.55; }
.product-actions { position:sticky; bottom:-24px; z-index:2; justify-content:flex-end; background:#fff; border-top:1px solid #e6eaf0; margin-top:16px; padding:10px 0; }
@media(max-width:800px){.product-actions{bottom:-16px}} .product-actions span { margin-right:auto; color:#7c899c; font-size:12px; }
</style>

<style scoped>
.product-heading{flex-wrap:wrap}.product-heading h3{flex:1;min-width:200px;overflow-wrap:anywhere}.scope,.current-source{overflow-wrap:anywhere;line-height:1.6}.product-actions{flex-wrap:wrap}.product-actions .el-button{margin-left:0}@media(max-width:800px){.product-editor{padding:16px}.workbench-header{padding:14px 16px}.product-actions span{width:100%}.module-heading{flex-wrap:wrap}}
</style>
