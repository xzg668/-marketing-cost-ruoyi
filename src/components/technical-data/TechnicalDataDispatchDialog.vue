<template>
  <el-dialog :model-value="modelValue" title="检查资料并分派补录"
    :width="multipleMonths ? 'min(1224px, 96vw)' : 'min(1120px, 96vw)'" top="5vh"
    :close-on-click-modal="false" :close-on-press-escape="!busy" :show-close="!busy" @update:model-value="emit('update:modelValue', $event)">
    <div>
      <div class="source-actions">
        <strong>{{ selectedRows[0]?.oaNo || oaNo }}</strong>
        <el-button :disabled="busy || checking || !!pendingReceipt" @click="refresh">重新检查资料</el-button>
        <template v-if="!isCommercial">
          <el-link href="/base/cms-cost/import" target="_blank" type="primary" @click.prevent="openAccountTab($event.currentTarget.href)">CMS 资料导入</el-link>
          <el-link href="/base/cms-cost/effective-sources" target="_blank" type="primary" @click.prevent="openAccountTab($event.currentTarget.href)">工资、辅料来源</el-link>
        </template>
      </div>
      <el-alert v-if="redispatchRows.length" type="info" :closable="false" show-icon
        title="再次发起会保留原任务和已保存的草稿。OA 确认换人后，新负责人接着填，原负责人不能再改这款。" />
      <div v-if="!reviewing" class="assignment-form">
        <div class="people-line">
          <strong>技术员</strong>
          <TechnicalDataPersonSelect v-model="people" multiple :disabled="busy" aria-label="选择补录技术员" />
          <span v-if="multiple" class="hint">每款指定一人。技术员打开同一链接，各自填写并提交负责的产品。</span>
          <span v-else class="hint">选一人负责全部产品，选多人可按产品分工。</span>
        </div>
        <div v-if="multiple && !checking" class="split-actions">
          <span>{{ checked.length ? '已勾选 ' + checked.length + ' 款' : '勾选下方产品，再分给技术员' }}</span>
          <el-button v-for="person in people" :key="technicalPersonKey(person)" plain type="primary" size="small"
            :title="technicalDataPersonLabel(person)" :disabled="busy || !checked.length" @click="assign(checked, technicalPersonKey(person))">
            分给 {{ displayName(person) }}
          </el-button>
          <el-button v-if="remainingOwner" type="primary" size="small" :disabled="busy" @click="assign(unassigned, technicalPersonKey(remainingOwner))">
            剩余 {{ unassigned.length }} 款分给 {{ displayName(remainingOwner) }}
          </el-button>
        </div>
      </div>
      <el-alert v-if="readingReceipt" type="info" :closable="false" title="正在查询原分派结果，请勿重复提交。" />
      <el-alert v-else-if="error || splitIssue" :title="error || splitIssue" type="error" :closable="false" />
      <el-table ref="table" v-loading="checking" element-loading-text="正在核实产品缺口" :data="previews"
        border row-key="id" max-height="46vh" @selection-change="checked = $event">
        <el-table-column v-if="multiple && !reviewing" type="selection" width="42" :selectable="canAssign" />
        <el-table-column type="expand">
          <template #default="{ row }">
            <el-table :data="row.check?.modules || []" size="small" class="module-checks">
              <el-table-column label="模块" width="170"><template #default="{ row: module }">{{ moduleName(module.moduleType) }}</template></el-table-column>
              <el-table-column label="来源状态" width="120"><template #default="{ row: module }">{{ availabilityLabel(module.availability) }}</template></el-table-column>
              <el-table-column prop="reason" label="检查说明" />
            </el-table>
          </template>
        </el-table-column>
        <el-table-column label="产品" min-width="190"><template #default="{ row }">{{ row.materialNo || row.sunlModel }}<br>{{ row.productName }}</template></el-table-column>
        <el-table-column v-if="multipleMonths" label="核算月份" width="104">
          <template #default="{ row }">{{ row.costingWorkspace.periodMonth }}</template>
        </el-table-column>
        <el-table-column v-if="redispatchRows.length" label="原负责人" width="140">
          <template #default="{ row }">{{ row.redispatchRecipientId ? row.assigneeName : '未分派' }}</template>
        </el-table-column>
        <el-table-column v-if="reviewing" :label="redispatchRows.length ? '本次负责人' : '技术员'" width="215">
          <template #default="{ row }">{{ technicalDataPersonLabel(plannedPeople.get(row.defaultOwner)) }}</template>
        </el-table-column>
        <el-table-column v-else-if="multiple" label="负责人" width="235">
          <template #default="{ row }">
            <el-select v-if="dispatchRows.includes(row)" v-model="owners[row.id]" clearable placeholder="选择负责人"
              :disabled="busy || checking" :aria-label="(row.materialNo || row.sunlModel) + '负责人'">
              <el-option v-for="person in people" :key="technicalPersonKey(person)" :value="technicalPersonKey(person)" :label="technicalDataPersonLabel(person)" />
            </el-select>
            <span v-else class="hint">无法分派</span>
          </template>
        </el-table-column>
        <el-table-column label="本次资料情况" min-width="310">
          <template #default="{ row }">
            <template v-if="row.redispatchRecipientId && !row.error">
              <el-tag :type="ownerId(row) === row.assigneeUserId ? 'info' : 'warning'" size="small">
                {{ ownerId(row) === row.assigneeUserId ? '原负责人继续' : '改派' }}
              </el-tag>
              {{ row.dispatchModuleTypes.map(moduleName).join('、') }}
            </template>
            <template v-else>{{ row.error || missingModules(row).map(module => moduleName(module.moduleType)).join('、') || '没有已确认的补录缺口' }}</template>
            <div v-for="source in row.check?.sharedModules || []" :key="source.moduleType" class="shared-source">
              <p>{{ moduleName(source.moduleType) }}：{{ source.message }}</p>
              <el-link v-if="source.sourceTaskId" :href="sharedTaskUrl(source)" target="_blank" type="primary">查看原资料</el-link>
            </div>
            <p v-if="row.check?.taskUpdateMessage" class="hint">{{ row.check.taskUpdateMessage }}</p>
          </template>
        </el-table-column>
        <el-table-column label="资料核实" width="155" :fixed="multipleMonths ? 'right' : false">
          <template #default="{ row }">
            <el-button link type="primary" @click="openCosting(row)">进入产品核算查看</el-button>
          </template>
        </el-table-column>
      </el-table>
      <el-form v-if="assignableModules.length && !checking" class="overrides" label-width="125px">
        <el-collapse>
          <el-collapse-item title="按模块指定不同人员（选填）" name="module-assignments">
            <el-form-item v-for="module in assignableModules" :key="module.code" :label="module.label">
              <TechnicalDataPersonSelect v-model="overrides[module.code]" :disabled="busy" :aria-label="`${module.label}补录人`" />
            </el-form-item>
          </el-collapse-item>
        </el-collapse>
      </el-form>
    </div>
    <template #footer>
      <el-alert v-if="sharedEmployee" type="info" :closable="false" show-icon
        title="同一工号选了多个部门。OA 只发一份待办，该工号负责的产品一起填写和提交。" />
      <el-alert class="dispatch-reminder" :type="reminder ? 'error' : 'warning'" :closable="false" show-icon
        :title="reminder || (redispatchRows.length ? '本次只办理勾选的产品，请核对原负责人和本次负责人。' : '本轮只能分派一次，请核对产品和技术员后再确认。')" />
      <div class="dispatch-footer">
        <span v-if="checking" class="hint" role="status">正在检查资料</span>
        <div v-else-if="multiple" class="allocation" role="status">
          <span v-for="person in counts" :key="technicalPersonKey(person)" :class="{ missing: !person.count }">
            {{ displayName(person) }} {{ person.count }} 款
          </span>
          <strong v-if="!reviewing || unassigned.length" :class="{ missing: unassigned.length }">未分配 {{ unassigned.length }} 款</strong>
        </div>
        <span v-else-if="redispatchRows.length" class="hint">本次分派 {{ dispatchRows.length }} 款，其中 {{ redispatchRows.length }} 款沿用原任务。</span>
        <span v-else class="hint">本次分派 {{ dispatchRows.length }} 个产品，每个产品只办理自身缺口。</span>
        <div>
          <el-button :disabled="busy" @click="emit('update:modelValue', false)">{{ reviewing ? '返回修改' : '取消' }}</el-button>
          <el-button v-if="pendingReceipt" type="primary" :loading="busy" @click="lookup">查询分派结果</el-button>
          <el-button v-else type="primary" :loading="busy" :disabled="!canPublish" @click="publish">确认分派</el-button>
        </div>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import { createUuid } from '../../utils/uuid.js'
import { openAccountTab } from '../../utils/accountSession.js'
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { queryDispatchReceipt } from '../../api/technicalDataDispatchReceipt'
import { useUserStore } from '../../store/modules/user'
import { checkTechnicalDataSources, publishTechnicalDataTasks } from '../../api/technicalDataTasks'
import { TECHNICAL_DATA_MODULES, canDispatchCheckedRow, dispatchPreviewModules, dispatchFailureMessage } from '../../utils/technicalDataWorkbench'
import { technicalDataPersonLabel, technicalPersonKey } from '../../utils/technicalDataPeople'
import TechnicalDataPersonSelect from './TechnicalDataPersonSelect.vue'

const props = defineProps({
  modelValue: Boolean, rows: { type: Array, default: () => [] }, oaNo: String,
  defaultPeople: { type: Array, default: () => [] }, reminder: String,
})
const emit = defineEmits(['update:modelValue', 'dispatched'])
const previews = ref([]), people = ref([]), overrides = ref({})
const owners = ref({}), checked = ref([]), table = ref(null)
const multiple = computed(() => people.value.length > 1)
const sharedEmployee = computed(() => new Set(people.value.map(person => person.userId)).size < people.value.length)
const assignee = computed(() => people.value.length === 1 ? people.value[0].userId : null)
const selectedRows = ref([])
const multipleMonths = computed(() => new Set(selectedRows.value.map(row => row.costingWorkspace?.periodMonth)).size > 1)
const plannedPeople = computed(() => new Map(props.defaultPeople.map(person => [technicalPersonKey(person), person])))
const reviewing = computed(() => selectedRows.value.length > 0 && selectedRows.value.every(row => plannedPeople.value.has(row.defaultOwner)))
const checking = ref(false), busy = ref(false), error = ref('')
const pendingReceipt = ref(null), readingReceipt = ref(false)
const user = useUserStore()
const isCommercial = computed(() => user.businessUnitType === 'COMMERCIAL')
let generation = 0
const missingModules = dispatchPreviewModules
const dispatchRows = computed(() => previews.value.filter(canDispatchCheckedRow))
const redispatchRows = computed(() => dispatchRows.value.filter(row => row.redispatchRecipientId))
const userForKey = computed(() => new Map(people.value.map(person => [technicalPersonKey(person), person.userId])))
function ownerId(row) {
  return multiple.value ? userForKey.value.get(owners.value[row.id]) : assignee.value
}
const unassigned = computed(() => dispatchRows.value.filter(row => !userForKey.value.has(owners.value[row.id])))
const counts = computed(() => people.value.map(person => ({ ...person,
  count: dispatchRows.value.filter(row => owners.value[row.id] === technicalPersonKey(person)).length })))
const remainingOwner = computed(() => {
  const waiting = counts.value.filter(person => !person.count)
  return !checked.value.length && unassigned.value.length && waiting.length === 1 ? waiting[0] : null
})
const splitIssue = computed(() => {
  if (checking.value) return ''
  if (dispatchRows.value.length !== selectedRows.value.length) return '部分产品已无缺口或已有补录来源，请重新核对勾选的产品。'
  if (!multiple.value) return ''
  if (dispatchRows.value.some(row => !row.redispatchRecipientId && row.dispatchModuleTypes?.length)) return '本次包含已有负责人的追加模块，请与新产品分开办理。'
  if (people.value.length > dispatchRows.value.length) return '每位技术员至少负责一款产品，请减少技术员或增加产品。'
  if (!unassigned.value.length && counts.value.some(person => !person.count)) return '还有技术员未分到产品，请调整负责人或移除多选的人员。'
  return ''
})
const canPublish = computed(() => !pendingReceipt.value && !checking.value && !busy.value && !error.value && !splitIssue.value && dispatchRows.value.length > 0
  && (multiple.value ? !unassigned.value.length : !!assignee.value))
const displayName = person => people.value.filter(row => row.name === person.name).length > 1 ? technicalDataPersonLabel(person) : person.name
const canAssign = row => !checking.value && !busy.value && dispatchRows.value.includes(row)
function assign(rows, key) {
  if (!multiple.value || !people.value.some(person => technicalPersonKey(person) === key)) return
  for (const row of rows) if (canAssign(row)) owners.value[row.id] = key
  table.value?.clearSelection()
  checked.value = []
}
watch(people, list => {
  if (list.length > 1) overrides.value = {}
  else { owners.value = {}; checked.value = [] }
  for (const id of Object.keys(owners.value)) if (!list.some(person => technicalPersonKey(person) === owners.value[id])) delete owners.value[id]
})
const assignableModules = computed(() => {
  // 商用同一款产品的补录由一人负责，页面和提交都不采用模块分工。
  if (isCommercial.value || multiple.value || redispatchRows.value.length) return []
  return TECHNICAL_DATA_MODULES.filter(module => dispatchRows.value.some(row =>
    missingModules(row).some(item => item.moduleType === module.code)))
})
const moduleName = code => TECHNICAL_DATA_MODULES.find(module => module.code === code)?.label || code
const availabilityLabel = value => ({ AVAILABLE: '已有来源', MISSING: '需补录', UNCONFIRMED: '待核实', ERROR: '查询失败' })[value] || value
const sharedTaskUrl = source => `/collaboration/technical-data/tasks/${encodeURIComponent(source.sourceTaskId)}?module=${encodeURIComponent(source.moduleType)}`

watch(() => props.modelValue, async open => {
  const current = ++generation
  if (!open) { checking.value = false; return }
  pendingReceipt.value = null
  selectedRows.value = [...props.rows]
  checking.value = true; error.value = ''; previews.value = []
  people.value = [...props.defaultPeople]; overrides.value = {}; checked.value = []
  owners.value = Object.fromEntries(selectedRows.value.filter(row => row.defaultOwner != null).map(row => [row.id, row.defaultOwner]))
  try {
    await refresh()
  } catch (cause) {
    if (current !== generation) return
    error.value = cause.message || '资料检查失败'; checking.value = false
  }
})

async function refresh() {
  const current = ++generation
  checked.value = []; table.value?.clearSelection()
  checking.value = true; error.value = ''
  const rows = await Promise.all(selectedRows.value.map(async row => {
    const month = row.costingWorkspace?.periodMonth
    if (!month) return { ...row, error: '请先发起本产品核算，再检查补录资料' }
    try { return { ...row, check: await checkTechnicalDataSources(row.id, month) } }
    catch (cause) { return { ...row, error: cause.message || '请先发起本产品核算，再检查补录资料' } }
  }))
  if (current !== generation) return
  previews.value = rows; checking.value = false
  if (!reviewing.value) {
    for (const row of rows) if (!dispatchRows.value.some(item => item.id === row.id)) delete owners.value[row.id]
  }
  if (rows.some(row => row.error)) error.value = '部分产品未完成检查，请按提示处理后重新检查。'
  else if (new Set(rows.map(row => row.oaNo || props.oaNo)).size > 1) error.value = '请选择同一张 OA 单据的产品分派。'
  else if (rows.some(row => row.check.accountingMonth !== row.costingWorkspace.periodMonth)) error.value = '资料检查的核算月份已变化，请刷新工作台后重新选择。'
}

function openCosting(row) {
  openAccountTab(`/ingest/quote-requests/${encodeURIComponent(row.oaNo || props.oaNo)}/items/${row.id}/costing`)
}

async function publish() {
  if (!canPublish.value) return
  busy.value = true
  try {
    const rows = dispatchRows.value
    const command = {
      oaFormItemIds: rows.map(row => row.id).sort((a, b) => a - b),
      ...(multipleMonths.value
        ? { productAccountingMonths: Object.fromEntries(rows.map(row => [row.id, row.check.accountingMonth])) }
        : { accountingMonth: rows[0].check.accountingMonth }),
      ...(multiple.value ? {
        assigneeUserIds: [...new Set(userForKey.value.values())].sort((a, b) => a - b),
        productAssignees: Object.fromEntries(rows.map(row => [row.id, ownerId(row)])),
      } : {
        assigneeUserId: assignee.value,
        moduleAssignees: Object.fromEntries(assignableModules.value.filter(module => overrides.value[module.code]).map(module => [module.code, overrides.value[module.code]])),
      }),
      checkFingerprints: Object.fromEntries(rows.map(row => [row.id, row.check.fingerprint])),
    }
    if (redispatchRows.value.length) {
      command.redispatchRecipients = Object.fromEntries(redispatchRows.value.map(row => [row.id, row.redispatchRecipientId]))
    }
    const scope = command.accountingMonth ?? command.oaFormItemIds.map(id => command.productAccountingMonths[id]).join(',')
    const key = `technical-dispatch:${user.userId}:${scope}:${command.oaFormItemIds.join(',')}`
    const signature = JSON.stringify(command)
    let pending
    try { pending = JSON.parse(sessionStorage.getItem(key) || 'null') } catch { pending = null }
    const redispatch = redispatchRows.value.length > 0
    // 同一批产品还有未确认的请求时，换人或重新核对也不能覆盖原请求号。
    if (pending?.requestId && !pending.retryAllowed) {
      return await readReceipt({ key, pending, redispatch, previousPlan: pending.signature !== signature })
    }
    if (pending?.signature !== signature) pending = { signature, requestId: createUuid() }
    const context = { key, pending, redispatch }
    delete pending.retryAllowed
    sessionStorage.setItem(key, JSON.stringify(pending))
    let result
    try {
      result = await publishTechnicalDataTasks({ ...command, requestId: pending.requestId })
    } catch (cause) {
      if (cause.httpStatus >= 500 || cause.httpStatus === 408 ||
          (!cause.resultCode && /network error|timeout|failed to fetch/i.test(cause.message))) {
        return await readReceipt(context, true)
      }
      if (cause.resultCode && cause.resultCode < 500) sessionStorage.removeItem(key)
      throw cause
    }
    applyReceipt(context, result.oaResult)
  } catch (cause) { error.value = cause.message || '分派结果未确认，请核实原请求' }
  finally { busy.value = false }
}

function applyReceipt(context, receipt) {
  const { key, pending, redispatch, previousPlan } = context
  const prefix = previousPlan ? '本次修改未发送。' : ''
  if (receipt?.status === 'NOT_FOUND') {
    // 未找到回执不能证明未送达。只允许人工核对后用原编号再次确认。
    sessionStorage.setItem(key, JSON.stringify({ ...pending, retryAllowed: true }))
    pendingReceipt.value = null
    error.value = prefix + '尚未查到原分派记录。请先核对 OA 待办，确认未办理后再重新检查资料。'
    return
  }
  if (!['SUCCESS', 'REJECTED', 'NOT_SENT'].includes(receipt?.status)) {
    pendingReceipt.value = context
    error.value = prefix + dispatchFailureMessage(receipt, true)
    return
  }
  pendingReceipt.value = null
  sessionStorage.removeItem(key)
  if (receipt.status === 'SUCCESS') {
    ElMessage.success(previousPlan ? '上次分派已确认，本次修改未发送，请核对当前负责人。'
      : 'OA 分派已确认，技术员可进入补录工作台办理')
    emit('update:modelValue', false)
  } else {
    error.value = prefix + dispatchFailureMessage(receipt, redispatch)
  }
  emit('dispatched')
}

async function readReceipt(context, automatic = false) {
  pendingReceipt.value = context
  readingReceipt.value = true
  try {
    const result = await queryDispatchReceipt(context.pending.requestId, automatic)
    applyReceipt(context, result)
  } catch (cause) {
    error.value = (context.previousPlan ? '本次修改未发送。' : '') + (cause.message || '查询未成功') + '。原分派结果未确认，请勿重复提交。'
  } finally { readingReceipt.value = false }
}

async function lookup() {
  if (busy.value || !pendingReceipt.value) return
  busy.value = true
  try { await readReceipt(pendingReceipt.value) }
  finally { busy.value = false }
}

defineExpose({ busy })
</script>

<style scoped>
.source-actions, .people-line, .split-actions, .allocation, .dispatch-footer { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.source-actions { margin-bottom: 14px; }
.dispatch-reminder.el-alert--error { color: #b42318; font-weight: 600; }
.source-actions strong { margin-right: auto; font-variant-numeric: tabular-nums; color: #25354b; }
.module-checks { padding: 8px 20px; }
.assignment-form { margin-bottom: 14px; padding: 12px 16px; border: 1px solid #e0e8f3; border-radius: 8px; background: #f7faff; color: #25354b; }
.people-line .technical-person-select { width: min(445px, 100%); }
.split-actions { margin-top: 12px; gap: 10px; font-size: 13px; color: #54677f; }
.split-actions .el-button { margin: 0; }
.overrides :deep(.el-collapse) { margin-top: 10px; border: none; }
.overrides :deep(.el-collapse-item__header) { color: #54677f; font-size: 13px; }
.dispatch-footer { justify-content: space-between; }
.allocation { font-variant-numeric: tabular-nums; color: #3167a3; }
.allocation .missing { color: #a04a12; }
.el-alert { margin-bottom: 12px; }
.hint { color: #667085; font-size: 13px; margin: 0 12px; }
.shared-source { margin-top: 8px; color: #475467; }
.shared-source p { margin: 0; }
</style>
