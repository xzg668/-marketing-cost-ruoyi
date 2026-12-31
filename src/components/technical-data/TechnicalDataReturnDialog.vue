<template>
  <el-dialog :model-value="modelValue" title="退回补录资料" width="min(980px, 96vw)" top="6vh"
    :close-on-click-modal="false" :before-close="close" @update:model-value="$emit('update:modelValue', $event)">
    <div v-loading="loading" class="return-body">
      <div v-if="candidates.length" class="document-line">
        <span>{{ candidates[0].oaNo }}</span>
        <strong v-if="owner && !selectedRows.length">追加给 {{ owner.assigneeName }}（{{ owner.employeeNo }}）</strong>
        <strong v-for="person in selectedOwners" :key="person.employeeNo">{{ person.assigneeName }}（{{ person.employeeNo }}）{{ person.count }} 款</strong>
      </div>
      <el-alert v-if="result" :title="returnMessage(result)" :type="result.status === 'SUCCESS' ? 'success' : 'warning'" :closable="false" show-icon />
      <el-alert v-if="restoredBatch" type="info" :closable="false" show-icon
        title="已恢复上次未完成的退回。继续办理会处理原批次的所有产品，请核对下方清单。" />
      <el-alert v-if="selectionIssue" :title="selectionIssue" type="warning" :closable="false" />
      <div v-if="candidates.length > 1 && selectedRows.length && !locked" class="reason">
        <label for="common-return-reason">统一退回原因</label>
        <el-input id="common-return-reason" v-model="commonReason" type="textarea" :rows="2" maxlength="500"
          :disabled="busy" placeholder="相同原因只需填写一次，个别产品可在下方单独说明" />
      </div>
      <div class="section-title">
        <strong>需要退回修改的产品</strong>
        <el-button v-if="options.length && selectedRows.length && !locked" link type="primary"
          :disabled="busy" @click="clearOriginals">只追加产品</el-button>
      </div>
      <el-table :data="candidates" border max-height="292" empty-text="暂无可退回的产品">
        <el-table-column label="产品" min-width="165">
          <template #default="{ row }">
            <el-checkbox v-model="row.selected" :disabled="busy || locked || !row.modules.length">{{ row.productNo }}</el-checkbox>
          </template>
        </el-table-column>
        <el-table-column label="补录资料 / 原负责人" min-width="230">
          <template #default="{ row }">
            <span v-if="!row.modules.length">当前没有可退回的已提交资料</span>
            <div v-else v-for="person in groupReturnModules(row.modules)" :key="person.employeeNo">
              <strong>{{ person.assigneeName }}</strong> · {{ person.labels.join('、') }}
            </div>
          </template>
        </el-table-column>
        <el-table-column v-if="candidates.length !== 1" label="本款退回原因" min-width="230">
          <template #default="{ row }">
            <el-input v-model="row.reason" type="textarea" :rows="2" maxlength="500"
              :placeholder="commonReason.trim() ? '沿用统一退回原因' : '可单独填写本款原因'"
              :aria-label="row.productNo + '退回原因'" :disabled="busy || reasonLocked || !row.selected || !row.modules.length" />
          </template>
        </el-table-column>
      </el-table>
      <p v-if="optionsLoading" role="status">正在查找本单可追加的产品…</p>
      <p v-else-if="optionError" role="alert">{{ initialAdditions.length ? '追加产品加载失败，请重新加载后核对全部产品。' : '追加产品加载失败，仍可退回原产品。' }}
        <el-button link type="primary" :disabled="busy" @click="loadOptions(generation)">重新加载</el-button>
      </p>
      <template v-if="options.length">
        <div class="section-title">
          <strong>追加补录产品<span class="muted">（选填）</span></strong>
          <el-input v-if="options.length > 6" v-model="search" clearable size="small" class="search"
            placeholder="筛选料号、型号或名称" aria-label="筛选追加产品" />
        </div>
        <p v-if="selectedRows.length && owners.length > 1">追加时请只勾选同一位技术员负责的产品。</p>
        <template v-else>
          <el-select v-if="owners.length > 1" v-model="ownerNumber" :disabled="busy || locked" aria-label="追加给本单原技术员"
            placeholder="选择本单原技术员" class="choose-owner">
            <el-option v-for="person in owners" :key="person.employeeNo" :value="person.employeeNo"
              :label="person.assigneeName + '（' + person.employeeNo + '）'" />
          </el-select>
          <el-table :data="filteredOptions" border max-height="225" row-key="itemId" empty-text="未找到相符的产品">
            <el-table-column label="产品" min-width="165">
              <template #default="{ row }">
                <el-checkbox v-model="row.selected" :disabled="busy || locked || !owner">{{ row.productNo }}</el-checkbox>
              </template>
            </el-table-column>
            <el-table-column label="名称 / 型号" min-width="185">
              <template #default="{ row }">{{ [row.name, row.model !== row.productNo && row.model].filter(Boolean).join(' · ') || '—' }}</template>
            </el-table-column>
            <el-table-column label="待补资料" min-width="175">
              <template #default="{ row }">{{ row.modules.map(moduleName).join('、') }}</template>
            </el-table-column>
          </el-table>
        </template>
      </template>
      <div v-if="candidates.length === 1" class="reason">
        <label for="return-reason">退回原因</label>
        <el-input id="return-reason" v-model="candidates[0].reason" type="textarea" :rows="2" maxlength="500"
          :disabled="busy || reasonLocked" placeholder="请说明需要修改或补录的内容" />
      </div>
      <div v-if="selectedAdditions.length && (candidates.length !== 1 || separateReason)" class="reason">
        <label for="addition-reason">追加原因</label>
        <el-input id="addition-reason" v-model="additionReason" type="textarea" :rows="2" maxlength="500"
          :disabled="busy || reasonLocked" placeholder="请说明需要补录的内容" />
      </div>
      <p v-if="waitingForSelection">尚未核齐本次勾选的产品，不会单独退回原产品。</p>
      <p v-else-if="!selectedAdditions.length">勾选产品的全部补录资料将退回原负责人，已填内容保留。未勾选的产品不受影响。</p>
      <p v-else-if="!selectedRows.length">技术员从原链接填写新增产品，原产品保持已提交。</p>
      <p v-else>技术员从原链接补录。原资料保留，未修改的内容可直接沿用。</p>
    </div>
    <template #footer>
      <el-alert v-if="candidates.length && !locked" type="warning" :closable="false" show-icon
        title="本轮只能退回一次，请一次选齐需要修改或追加的产品，核对原负责人后再确认。" />
      <span v-if="candidates.length" class="selection-summary" role="status">
        退回修改 {{ selectedRows.length }} 款<span v-if="options.length">，追加补录 {{ selectedAdditions.length }} 款</span>
      </span>
      <el-button :disabled="busy" @click="close">关闭</el-button>
      <el-button v-if="pending || pendingReturn(result)" :loading="busy" @click="refresh">刷新退回结果</el-button>
      <el-button v-if="result?.canRetry" type="danger" :loading="busy" :disabled="loading" @click="retry">继续退回</el-button>
      <el-button v-if="canRestart" type="danger" :disabled="busy || loading" @click="restart">重新发起退回</el-button>
      <el-button v-else-if="canConfirmPeople" type="danger" :loading="busy" :disabled="loading" @click="confirmPeople">核实OA后继续退回</el-button>
      <el-button v-else-if="result?.status !== 'SUCCESS'" type="danger" :loading="busy" :disabled="loading || locked || waitingForSelection || (!selectedRows.length && !selectedAdditions.length)"
        @click="submit">{{ result && ['REJECTED', 'NOT_SENT'].includes(result.status) ? '重新确认退回' : '确认退回' }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { createUuid } from '../../utils/uuid.js'
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useUserStore } from '../../store/modules/user'
import { previewTechnicalDataReturn, submitTechnicalDataReturn, fetchTechnicalDataReturn, retryTechnicalDataReturn, confirmTechnicalDataReturnPeople, fetchTechnicalDataProducts, checkTechnicalDataSources } from '../../api/technicalDataTasks'
import { buildReturnRequest, buildReturnReasons, canReviseReturnReason, pendingReturn, returnMessage, returnOwners, groupReturnModules, loadReturnProducts } from '../../utils/technicalDataReturn'
import { canDispatchCheckedRow, canDispatchWorkbenchRow, moduleName } from '../../utils/technicalDataWorkbench'
import { showErrorOnce } from '../../utils/errorHandler'

const props = defineProps({
  modelValue: Boolean,
  taskIds: { type: Array, default: () => [] },
  initialAdditions: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:modelValue', 'changed'])
const user = useUserStore()
const candidates = ref([]), result = ref(null), pending = ref(null), busy = ref(false), loading = ref(false)
const options = ref([]), additionReason = ref(''), ownerNumber = ref(''), search = ref(''), optionError = ref(false)
const optionsLoading = ref(false), separateReason = ref(false)
const selectionIssue = ref('')
const commonReason = ref('')
const restoredBatch = ref(false)
const waitingForSelection = computed(() => !!selectionIssue.value || (props.initialAdditions.length > 0
  && (optionsLoading.value || optionError.value)))
const selectedRows = computed(() => candidates.value.filter(row => row.selected))
const rowsWithReasons = computed(() => candidates.value.map(row => ({
  ...row, reason: row.reason.trim() || commonReason.value.trim(),
})))
const selectedAdditions = computed(() => options.value.filter(row => row.selected))
const owners = computed(() => returnOwners(candidates.value))
const selectedOwners = computed(() => !selectedRows.value.length ? [] : owners.value.map(person => ({
  ...person, count: selectedRows.value.filter(row => row.modules.some(m => m.employeeNo === person.employeeNo)).length,
})))
const owner = computed(() => owners.value.length === 1 ? owners.value[0]
  : !selectedRows.value.length && owners.value.find(person => person.employeeNo === ownerNumber.value))
const reason = computed(() => candidates.value.length === 1 && !separateReason.value ? candidates.value[0].reason : additionReason.value)
const filteredOptions = computed(() => {
  const term = search.value.trim().toLowerCase()
  return options.value.filter(row => !term || [row.productNo, row.name, row.model].join(' ').toLowerCase().includes(term))
})
const storageKey = computed(() => `technical-return:${user.userId}:${user.businessUnitType}:${[...props.taskIds].sort().join(',')}`)
const locked = computed(() => Boolean(pending.value) || pendingReturn(result.value) || result.value?.status === 'SUCCESS')
const reasonLocked = computed(() => locked.value && !canReviseReturnReason(result.value, user.userId))
const canRestart = computed(() => result.value?.status === 'RETURN_FAILED')
const canConfirmPeople = computed(() => result.value?.status === 'UNKNOWN' && result.value?.step === 'PEOPLE'
  && Number(result.value?.actorId) === Number(user.userId))
let generation = 0

function storePending(value) {
  pending.value = value
  if (value) sessionStorage.setItem(storageKey.value, JSON.stringify(value))
  else sessionStorage.removeItem(storageKey.value)
}

function restart() {
  if (busy.value || loading.value || !canRestart.value) return
  if (restoredBatch.value && !result.value?.added?.length) {
    for (const row of candidates.value) row.selected = row.modules.length > 0 && props.taskIds.includes(row.taskId)
  }
  storePending(null); result.value = null; restoredBatch.value = false
  if (options.value.some(row => row.taskId)) {
    // 明确失败后，原批次的新增行仍由本次退回占用。允许重新选范围或沿用原选择。
    loadOptions(generation)
  }
}

function clearOriginals() {
  if (busy.value || locked.value) return
  ownerNumber.value = owner.value?.employeeNo || ''
  for (const row of candidates.value) row.selected = false
}

// 混选只能落在这批原提交上。未完成的请求从原产品恢复，不能用本轮勾选替换或自动重发。
function checkOriginalSelection(rows) {
  if (pending.value || rows.some(row => pendingReturn(row.lastReturn))) {
    return '原产品有未完成的退回，请勾选原产品，点「退回选中资料」核实原批次。'
  }
  const first = props.initialAdditions[0]
  if (rows.length !== props.taskIds.length || props.taskIds.some(id => !rows.some(row => row.taskId === id))
    || rows.some(row => !row.modules.length || row.oaNo !== first.oaNo || row.accountingMonth !== first.accountingMonth)
    || props.initialAdditions.some(row => row.oaNo !== first.oaNo || row.accountingMonth !== first.accountingMonth)) {
    return '原产品的退回范围已变化，请关闭并刷新工作台后重新勾选。'
  }
  if (returnOwners(rows).length !== 1) return '追加须有一位原技术员，请核对原提交并按原技术员分别勾选。'
  return ''
}

async function loadOptions(request) {
  optionError.value = false
  if (!candidates.value[0]?.accountingMonth) return
  optionsLoading.value = true
  try {
    const rows = await loadReturnProducts(candidates.value, fetchTechnicalDataProducts, canDispatchWorkbenchRow,
      () => request === generation && !locked.value)
    if (request !== generation || locked.value) return
    const initial = new Set(props.initialAdditions.map(row => row.itemId))
    const missing = props.initialAdditions.filter(item => !rows.some(row => row.itemId === item.itemId))
    if (missing.length) {
      selectionIssue.value = `${missing.map(item => item.productNo).join('、')} 已不在可追加清单中，请刷新工作台后重新勾选。`
      return
    }
    const previous = new Map(options.value.map(row => [row.itemId, row]))
    const retained = options.value.filter(row => row.taskId && !rows.some(item => item.itemId === row.itemId))
    const available = rows.map(row => ({ ...row, selected: previous.get(row.itemId)?.selected ?? initial.has(row.itemId) }))
    if (initial.size) available.sort((a, b) => Number(b.selected) - Number(a.selected))
    options.value = [...retained, ...available]
  } catch {
    if (request === generation) optionError.value = true
  } finally { if (request === generation) optionsLoading.value = false }
}

function restoreAdded(batch) {
  if (!batch?.added?.length) return
  options.value = batch.added.map(row => ({ ...row, selected: true }))
  const first = batch.added[0]
  additionReason.value = first.reason
  for (const row of candidates.value) {
    const saved = pending.value?.targets?.find(target => target.taskId === row.taskId)
    row.selected = Boolean(saved || (row.returnReason && row.lastReturn?.batchId === batch.batchId))
    if (saved && !row.returnReason) row.reason = saved.reason
    const original = row.modules.find(module => module.recipientId === first.anchorRecipientId)
    if (original) ownerNumber.value = original.employeeNo
  }
  if (candidates.value.length === 1) {
    const row = candidates.value[0]
    separateReason.value = row.selected && row.reason !== first.reason
    if (!separateReason.value) row.reason = first.reason
  }
}

async function load() {
  const request = ++generation
  commonReason.value = ''; restoredBatch.value = false
  busy.value = false; loading.value = true; result.value = null; candidates.value = []; pending.value = null
  options.value = []; additionReason.value = ''; ownerNumber.value = ''; search.value = ''; optionError.value = false
  optionsLoading.value = false; separateReason.value = false; selectionIssue.value = ''
  try {
    try { pending.value = JSON.parse(sessionStorage.getItem(storageKey.value) || 'null') } catch { sessionStorage.removeItem(storageKey.value) }
    const rows = await previewTechnicalDataReturn(props.taskIds)
    if (request !== generation) return
    candidates.value = rows.map(row => ({ ...row, selected: row.modules.length > 0, reason: row.returnReason || '' }))
    if (props.initialAdditions.length) {
      selectionIssue.value = checkOriginalSelection(candidates.value)
      if (selectionIssue.value) {
        pending.value = null
        return
      }
    }
    const unfinished = rows.find(row => pendingReturn(row.lastReturn))?.lastReturn
    if (!unfinished && !pending.value && !props.initialAdditions.length && !completePreview(rows)) return
    if (unfinished) {
      result.value = unfinished
      restoredBatch.value = true
      for (const row of candidates.value) row.selected = row.selected && row.lastReturn?.batchId === unfinished.batchId
      restoreAdded(unfinished)
    }
    // 等待补录清单时，原有退回仍可独立办理。
    if (!unfinished && !pending.value) loadOptions(request)
    if (pending.value) {
      for (const row of candidates.value) {
        const saved = pending.value.targets.find(target => Number(target.taskId) === Number(row.taskId))
        row.selected = Boolean(saved)
        if (saved) row.reason = saved.reason
      }
      await refresh()
    }
  } catch (error) {
    if (request !== generation) return
    if (props.initialAdditions.length) selectionIssue.value = '未能核对原产品，请关闭后重新打开。'
    showErrorOnce(error, '退回资料加载失败')
  }
  finally { if (request === generation) loading.value = false }
}

// 原选择里有一款失效时，禁止默认只退回剩下的产品。已在办理的批次仍按原范围恢复。
function completePreview(rows) {
  const eligible = new Set(rows.filter(row => row.modules.length).map(row => row.taskId))
  if (rows.length === props.taskIds.length && props.taskIds.every(id => eligible.has(id))) return true
  selectionIssue.value = '所选产品的可退回范围已变化，请关闭并刷新工作台后重新勾选。'
  return false
}

async function accept(value) {
  result.value = value
  if (pendingReturn(value) && commonReason.value) {
    for (const row of selectedRows.value) if (!row.reason.trim()) row.reason = commonReason.value.trim()
    commonReason.value = ''
  }
  if (value.added?.length) {
    if (!selectedAdditions.value.length) restoreAdded(value)
    else for (const added of value.added) {
      const option = options.value.find(row => row.itemId === added.itemId)
      if (option) option.taskId = added.taskId
    }
  }
  if (['SUCCESS', 'REJECTED', 'NOT_SENT', 'RETURN_FAILED', 'REJECT_READY'].includes(value.status)) storePending(null)
  if (['REJECTED', 'NOT_SENT'].includes(value.status)) {
    const current = generation
    const rows = await previewTechnicalDataReturn(props.taskIds)
    if (current !== generation) return
    completePreview(rows)
    candidates.value = rows.map(row => {
      const previous = candidates.value.find(item => item.taskId === row.taskId)
      return { ...row, reason: previous?.reason || '', selected: Boolean(previous?.selected && row.modules.length) }
    })
    options.value = options.value.map(row => ({ ...row, taskId: null }))
    if (!options.value.length) loadOptions(current)
  }
  emit('changed')
  if (value.status === 'SUCCESS') {
    ElMessage.success(selectedAdditions.value.length ? '退回成功，新增产品已放入原技术员的补录清单' : '退回成功，已开放对应资料修改')
    emit('update:modelValue', false)
  }
}

async function submit() {
  if (busy.value || loading.value || locked.value || waitingForSelection.value) return
  busy.value = true
  const current = generation
  try {
    const selected = selectedAdditions.value
    const payload = buildReturnRequest(rowsWithReasons.value, createUuid(), selected.length
      ? { owner: owner.value, products: selected, reason: reason.value } : null)
    for (const product of selected) {
      const check = await checkTechnicalDataSources(product.itemId, candidates.value[0].accountingMonth)
      if (current !== generation) return
      if (!check.fingerprint || !canDispatchCheckedRow({ check }))
        throw new Error('产品 ' + product.productNo + ' 的补录缺口已变化，请刷新后核实')
      payload.addition.checkFingerprints[product.itemId] = check.fingerprint
    }
    storePending(payload)
    const value = await submitTechnicalDataReturn(payload)
    if (current === generation) await accept(value)
  }
  catch (error) {
    if (current !== generation) return
    if (!pending.value) return ElMessage.warning(error.message || '请重新核实本次退回产品')
    // 明确本地校验失败未发送；网络失败保留原编号，查询时只重放原操作。
    if (Number(error?.resultCode) >= 400 && Number(error?.resultCode) < 500) storePending(null)
    showErrorOnce(error, '退回结果尚未确认，请刷新本次结果')
  } finally { if (current === generation) busy.value = false }
}

async function refresh() {
  if (busy.value) return
  busy.value = true
  const current = generation
  try {
    const value = result.value?.batchId ? await fetchTechnicalDataReturn(result.value.batchId)
      : pending.value ? await submitTechnicalDataReturn(pending.value) : null
    if (value && current === generation) await accept(value)
  } catch (error) { if (current === generation) showErrorOnce(error, '退回结果查询失败') }
  finally { if (current === generation) busy.value = false }
}
async function retry() {
  if (busy.value || !result.value?.canRetry) return
  let reasons
  try { reasons = buildReturnReasons(rowsWithReasons.value, result.value.added, reason.value) }
  catch (error) { return ElMessage.warning(error.message) }
  busy.value = true
  const current = generation
  const batch = result.value
  try {
    const value = await retryTechnicalDataReturn(batch.batchId, batch.attempt, reasons)
    if (current === generation) await accept(value)
  } catch (error) {
    if (current === generation) {
      // 回执丢失时先读取服务端进度，不能再根据旧页面判断仍可重试。
      const validationFailed = Number(error?.resultCode) >= 400 && Number(error?.resultCode) < 500
      if (!validationFailed) result.value = { ...batch, canRetry: false, status: 'UNKNOWN' }
      showErrorOnce(error, validationFailed ? '请检查退回原因后重试' : '退回结果尚未确认，请刷新本次结果')
    }
  } finally { if (current === generation) busy.value = false }
}
function close() { if (!busy.value) { generation++; emit('update:modelValue', false) } }
async function confirmPeople() {
  if (busy.value || !canConfirmPeople.value) return
  const current = generation, batch = result.value
  let note
  try {
    const answer = await ElMessageBox.prompt('请先在OA核实本次指定技术员已更新成功。填写核实依据后，只发送流程退回这一步。未确认成功时请取消。',
      '确认人员更新成功', { confirmButtonText: '已核实，继续退回', cancelButtonText: '取消',
        inputPlaceholder: '填写核实依据', inputValidator: value => Boolean(value?.trim()) && value.trim().length <= 500 || '请填写1—500字核实依据' })
    note = answer.value
  } catch { return }
  if (current !== generation || busy.value || !canConfirmPeople.value) return
  busy.value = true
  try {
    const value = await confirmTechnicalDataReturnPeople(batch.batchId, batch.attempt, note)
    if (current === generation) await accept(value)
  } catch (error) {
    if (current === generation) {
      // 确认后的第二步也可能已发送，先刷新服务端进度，不能保留旧的人工确认入口。
      result.value = { ...batch, status: 'SENDING', canRetry: false }
      showErrorOnce(error, '请刷新本次退回结果')
    }
  } finally { if (current === generation) busy.value = false }
}
watch(() => [props.modelValue, storageKey.value], ([visible]) => { if (visible) load(); else generation++ })
watch(() => owner.value?.employeeNo, (next, old) => {
  if (!old || old === next || locked.value || loading.value) return
  for (const row of options.value) row.selected = false
})
defineExpose({ busy })
</script>

<style scoped>
.return-body { max-height: min(76vh, calc(89vh - 120px)); overflow-y: auto; padding: 0 4px; }
.return-body :deep(.el-table .el-table__cell) { padding-block: 4px; }
.document-line, .section-title { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 20px; }
.document-line { background: var(--el-fill-color-light); padding: 10px 12px; color: var(--el-text-color-regular); }
strong, label { color: var(--el-text-color-primary); font-weight: 600; }
.section-title { justify-content: space-between; min-height: 26px; margin: 10px 0 5px; }
.muted, p { color: var(--el-text-color-regular); line-height: 1.6; font-weight: normal; }
p { margin: 8px 0 0; }
.reason label { display: block; margin: 14px 0 7px; }
.search, .choose-owner { width: min(240px, 100%); }
.choose-owner { margin-bottom: 8px; }
.selection-summary { float: left; line-height: 32px; color: var(--el-text-color-regular); }
@media (max-width: 620px) {
  .selection-summary { float: none; display: block; text-align: left; }
  .return-body { max-height: 60vh; }
}
.el-alert { margin-bottom: 14px; }
.el-checkbox { margin: 0; white-space: normal; height: auto; min-height: 30px; }
</style>
