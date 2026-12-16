<template>
  <section v-loading="loading" class="salary-form">
    <template v-if="workspace">
      <div v-if="mode !== 'UPLOAD'" class="upload-actions"><el-button :loading="downloading" :disabled="busy" @click="download('template')">下载工时填写模板</el-button></div>
      <section v-if="!previewData && !versionId" class="salary-card" aria-label="工时PDF附件">
        <div class="card-heading"><h4>工时PDF附件</h4>
          <el-button v-if="canEdit" :loading="pdfUploading" :disabled="busy || !!pdfError" @click="pdfInput.click()">{{ pdfDocument ? '重新上传PDF' : '上传工时PDF' }}</el-button>
          <input ref="pdfInput" type="file" accept=".pdf,application/pdf" hidden @change="uploadPdf" />
        </div>
        <p class="hint">上传后自动保存，按本产品料号或型号命名。仅保存文档，不从PDF计算工资，文件不超过10MB。</p>
        <div v-if="pdfDocument" class="upload-actions"><span>{{ pdfDocument.fileName }}</span><el-button link type="primary" :disabled="busy" @click="downloadPdf">下载PDF</el-button></div>
        <p v-else-if="!pdfError" class="hint">尚未上传工时PDF</p>
        <el-alert v-if="pdfError" :title="pdfError" type="error" :closable="false"><el-button link @click="loadPdf(generation)">重新读取</el-button></el-alert>
      </section>
      <el-alert v-if="workspace.moduleStatus === 'NOT_REQUIRED'" type="info" :closable="false"
        :title="workspace.items.length ? '本产品已有工资来源，无需补录；以下为之前保存的补录记录。' : '本产品已有工资来源，无需补录。'" />
      <template v-if="canEdit || previewData || workspace.items.length">
        <section v-for="type in ['DIRECT', 'INDIRECT']" :key="type" class="salary-card" :data-labor-type="type">
          <div class="card-heading">
            <h4>{{ type === 'DIRECT' ? '直接人工工资' : '辅助人员工资' }}</h4>
            <el-radio-group v-if="type === 'DIRECT' && (canEdit || previewData)" v-model="mode" :disabled="busy" aria-label="工时录入方式" size="small">
              <el-radio-button value="REFERENCE">参考料号</el-radio-button>
              <el-radio-button value="UPLOAD">上传工时表</el-radio-button>
              <el-radio-button v-if="workspace.manualEntryAllowed" value="MANUAL">直接填写</el-radio-button>
            </el-radio-group>
            <el-radio-group v-if="type === 'INDIRECT' && canEdit && showIndirectChoice && (workspace.manualEntryAllowed || indirectManual)"
              v-model="form.indirectMode" :disabled="busy" aria-label="辅助人员工资录入方式" size="small">
              <el-radio-button value="REFERENCE">{{ mode === 'REFERENCE' ? '随参考料号' : '参考料号' }}</el-radio-button>
              <el-radio-button value="MANUAL" :disabled="!workspace.manualEntryAllowed">直接填写</el-radio-button>
            </el-radio-group>
            <strong>{{ salaryAmountText(line(type)?.amount) }} 元／只</strong>
          </div>
          <div v-if="type === 'DIRECT' && mode === 'MANUAL'" class="direct-adjustment">
            <label>直接人工工资（元／只） <input v-model="form.amount" inputmode="decimal" :disabled="!canEdit || !workspace.manualEntryAllowed || busy"></label>
            <label>备注说明（必填） <textarea v-model="form.note" maxlength="500" rows="2" :disabled="!canEdit || !workspace.manualEntryAllowed || busy"></textarea></label>
          </div>
          <template v-if="type === 'DIRECT' && mode === 'UPLOAD'">
            <TechnicalWorkbookActions :show-upload="canEdit || !!previewData" :upload-disabled="!canEdit || busy"
              :download-disabled="busy" :downloading="downloading" :uploading="uploading" @download="download('template')" @choose="fileInput.click()">
              <el-button v-if="savedFile && savedFile.fileSha256 === form.upload?.fileSha256" :disabled="!!previewData || busy" @click="download('file')">导出已保存数据（原表）</el-button>
              <template #instructions>表内单件工资以分计，合计除以 100 后计入直接人工工资（元／只）。</template>
            </TechnicalWorkbookActions>
            <input ref="fileInputs" type="file" accept=".xlsx" hidden @change="upload" />
            <p v-if="form.upload" class="file-meta">{{ form.upload.fileName }} · {{ form.upload.items.length }} 条有效明细</p>
            <el-alert v-if="uploadIssues.length" type="error" :closable="false" title="文件未通过检查，请修正后重新上传">
              <ul><li v-for="(issue, index) in uploadIssues" :key="index">{{ issue.sheetName || '工作表' }}{{ issue.row ? ` 第 ${issue.row} 行` : '' }}：{{ issue.message }}</li></ul>
            </el-alert>
            <details v-if="form.upload"><summary>工时明细</summary>
              <table class="salary-upload-items"><thead><tr><th>原表行号</th><th>零部件名称</th><th>型号</th><th>加工设备</th><th>工序号</th><th>工序名称</th><th>人员配置</th><th>理论节拍</th><th>小时工资标准</th><th>理论班产</th><th>单件工时</th><th>单件工资（分）</th><th>计入金额（元）</th><th>备注</th></tr></thead>
                <tbody><tr v-for="row in form.upload.items" :key="row.itemKey"><td>{{ row.row }}</td><td>{{ row.partName || '—' }}</td><td>{{ row.partModel || '—' }}</td><td>{{ row.equipment || '—' }}</td><td>{{ row.processNo || '—' }}</td><td>{{ row.processName || '—' }}</td><td>{{ row.staffing }}</td><td>{{ row.cycleTime }}</td><td>{{ row.hourlyWage }}</td><td>{{ row.shiftOutput }}</td><td>{{ row.unitTime }}</td><td>{{ row.amountFen }}</td><td>{{ row.amountYuan }}</td><td>{{ row.remark || '—' }}</td></tr></tbody>
              </table>
            </details>
          </template>
          <div v-if="type === 'INDIRECT' && mode !== 'REFERENCE' && (canEdit || previewData)" class="indirect-choice">
            <span>是否有辅助人员工资</span>
            <el-radio-group :model-value="form.hasIndirectSalary" aria-label="是否有辅助人员工资"
              :disabled="!canEdit || busy" @change="chooseIndirect">
              <el-radio :value="true">是</el-radio><el-radio :value="false">否</el-radio>
            </el-radio-group>
          </div>
          <div v-if="type === 'INDIRECT' && indirectManual" class="direct-adjustment">
            <label>辅助人员工资（元／只）
              <input v-model="indirectManual.amount" inputmode="decimal" placeholder="请输入金额"
                :disabled="!canEdit || !workspace.manualEntryAllowed || busy">
            </label>
            <label>备注说明（必填）
              <textarea v-model="indirectManual.note" maxlength="500" rows="2"
                :disabled="!canEdit || !workspace.manualEntryAllowed || busy"></textarea>
            </label>
            <small v-if="indirectManual.amount && !validWageAmount(indirectManual.amount)" class="invalid">请输入非负金额，最多六位小数。</small>
          </div>
          <p v-if="type === 'INDIRECT' && indirectManual && canEdit" class="hint">手填金额审批通过后参与报价。若本产品已有生效的 CMS 辅助工资，报价优先采用 CMS 金额。</p>
          <template v-if="(type === 'DIRECT' && mode === 'REFERENCE') || (type === 'INDIRECT' && mode !== 'REFERENCE' && form.hasIndirectSalary === true && !indirectManual)">
            <p v-if="canEdit" class="hint">{{ mode === 'REFERENCE' ? '选择参考成品，默认同时带出两项工资。参考成品只有直接人工时，辅助人员工资默认按 0 计。' : '选择参考成品，带出辅助人员工资。' }}</p>
            <template v-if="(canEdit || previewData) && picking">
              <div class="search-bar">
                <el-input v-model="keyword" :disabled="!canEdit || busy" placeholder="输入参考产品料号或型号" @keyup.enter="search" />
                <el-button :loading="searching" :disabled="!canEdit || busy" @click="search">查询工资</el-button>
              </div>
              <el-table v-if="searched" :data="references" border class="salary-references">
                <el-table-column prop="materialNo" label="产品料号" min-width="150" />
                <el-table-column prop="model" label="型号" min-width="130" />
                <el-table-column v-if="mode === 'REFERENCE'" label="直接人工（元）" min-width="130"><template #default="{ row }">{{ salaryAmountText(row.direct?.amountYuan) }}</template></el-table-column>
                <el-table-column label="辅助人员（元）" min-width="130"><template #default="{ row }">{{ mode === 'REFERENCE' && row.direct && !row.indirect && !row.issues.length ? '0（无辅助工资）' : salaryAmountText(row.indirect?.amountYuan) }}</template></el-table-column>
                <el-table-column label="操作" min-width="150"><template #default="{ row }">
                  <el-button v-if="!row.issues.length" link type="primary" :disabled="!canEdit || busy" @click="select(row)">选择</el-button>
                  <small v-else class="invalid">{{ row.issues.join('；') }}</small>
                </template></el-table-column>
                <template #empty><el-empty description="未找到本年度、本业务单元的工资参考，请更换查询条件" /></template>
              </el-table>
            </template>
            <div v-if="selected" class="reference-meta"><b>{{ selected.materialNo }}</b><span>{{ selected.model }}</span>
              <el-button v-if="canEdit && !picking" link type="primary" :disabled="!canEdit || busy" @click="picking = true">更换参考产品</el-button>
            </div>
          </template>
          <div v-if="type === 'DIRECT' && mode === 'REFERENCE' && selected?.direct" class="direct-adjustment">
            <span>CMS 参考工资 {{ selected.direct.amountYuan }} 元／只</span>
            <span v-if="selected.approvedDirect">最近审批采用 {{ approvedAmount }} 元／只</span>
            <template v-if="canEdit">
              <label>直接工资取值
                <select v-model="form.adjustMode" :disabled="busy" @change="form.adjustValue = form.adjustMode === 'FACTOR' ? '1' : selected.direct.amountYuan">
                  <option value="DEFAULT">沿用参考工资</option><option value="FACTOR">乘系数</option><option value="AMOUNT">直接改金额</option>
                </select>
              </label>
              <label v-if="form.adjustMode !== 'DEFAULT'">{{ form.adjustMode === 'FACTOR' ? '工资系数' : '采用金额（元／只）' }}
                <input v-model="form.adjustValue" inputmode="decimal" :disabled="busy">
              </label>
              <small v-if="adjustment && adjustedAmount == null" class="invalid">请输入非负数，最多六位小数。</small>
            </template>
            <span v-if="adjustment && adjustedAmount != null">{{ adjustment.mode === 'FACTOR' ? selected.direct.amountYuan + ' × ' + adjustment.value : '技术填写' }} ＝ {{ adjustedAmount }} 元／只</span>
          </div>
          <p v-if="type === 'INDIRECT' && zeroIndirect" class="hint">{{ mode === 'REFERENCE' ? '参考成品无辅助人员工资，按 0 计。' : '已选无辅助人员工资，按 0 计。' }}</p>
          <p v-else-if="type === 'INDIRECT' && mode === 'REFERENCE' && !indirectManual" class="hint">随直接人工参考，自动带出。</p>
          <details v-if="line(type)?.source"><summary>明细</summary>
            <table><thead><tr><th>参考料号</th><th>生效期间</th><th>科目</th><th>金额（元）</th></tr></thead>
              <tbody><tr><td>{{ selected?.materialNo }}</td><td>{{ line(type).source.sourcePeriod }}</td><td>{{ line(type).source.subjectCode }} / {{ line(type).source.subjectName }}</td><td>{{ salaryAmountText(line(type).source.amountYuan) }}</td></tr></tbody>
            </table>
          </details>
        </section>
        <p class="total">工资合计：<strong>{{ totalAmount }}</strong> 元／只</p>
        <el-alert v-if="totalError" :title="totalError" type="warning" :closable="false" />
        <el-alert v-else-if="workspace.issues.length && !selected && !complete" :title="workspace.issues.join('；')" type="warning" :closable="false" />
        </template>
      <el-empty v-else description="尚未保存工资补录资料" />
    </template>
  </section>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { discardTemporaryTechnicalAttachment, fetchTechnicalDataSalary, fetchTechnicalDataSalaryReferences, saveTechnicalDataSalary, previewTechnicalDataSalaryUpload, downloadTechnicalDataSalary,
  fetchTechnicalDataSalaryPdf, uploadTechnicalDataSalaryPdf, downloadTechnicalDataSalaryPdf } from '../../api/technicalDataTasks'
import { salaryManualPayload, adjustedDirectSalary, salaryAmountText, salaryReferencePayload, salaryUploadPayload,
  salaryTotal, validManualWage, validWageAmount } from '../../utils/technicalDataSalary'
import { showErrorOnce } from '../../utils/errorHandler'
import TechnicalWorkbookActions from './TechnicalWorkbookActions.vue'

const props = defineProps({ productId: Number, editable: Boolean, versionId: Number, previewData: Object })
const emit = defineEmits(['dirty', 'busy', 'saved'])
const workspace = ref(null), mode = ref('REFERENCE'), originalKey = ref(''), keyword = ref(''), references = ref([])
const loading = ref(false), saving = ref(false), searching = ref(false), uploading = ref(false), downloading = ref(false)
const searched = ref(false), picking = ref(true), uploadIssues = ref([]), fileInputs = ref([])
const pdfDocument = ref(null), pdfInput = ref(null), pdfUploading = ref(false), pdfError = ref('')
function salaryBuffer() {
  return { reference: null, upload: null, adjustMode: 'DEFAULT', adjustValue: '', amount: '', note: '',
    hasIndirectSalary: null, indirectMode: 'REFERENCE', indirectManual: { amount: '', note: '' } }
}
const buffers = reactive({ MANUAL: salaryBuffer(), REFERENCE: salaryBuffer(), UPLOAD: salaryBuffer() })
const form = computed(() => buffers[mode.value])
const showIndirectChoice = computed(() => mode.value === 'REFERENCE' || form.value.hasIndirectSalary === true)
const indirectManual = computed(() => showIndirectChoice.value && form.value.indirectMode === 'MANUAL'
  ? form.value.indirectManual : null)
// 手填辅助工资时仍保留直接人工的参考料号，其他方式下未采用的参考只留在当前表单。
const selected = computed(() => mode.value !== 'REFERENCE' && indirectManual.value ? null : form.value.reference)
const adjustment = computed(() => mode.value === 'REFERENCE' && form.value.adjustMode !== 'DEFAULT'
  ? { mode: form.value.adjustMode, value: form.value.adjustValue } : null)
const approvedAmount = computed(() => selected.value?.approvedDirect
  ? adjustedDirectSalary(selected.value.approvedDirect.base, selected.value.approvedDirect.adjustment) : null)
const adjustedAmount = computed(() => adjustment.value ? adjustedDirectSalary(selected.value?.direct?.amountYuan, adjustment.value)
  : approvedAmount.value ?? selected.value?.direct?.amountYuan)
const fileInput = computed(() => fileInputs.value[0])
let generation = 0
const canEdit = computed(() => !props.previewData && props.editable && workspace.value?.editable)
const busy = computed(() => loading.value || saving.value || searching.value || uploading.value || downloading.value || pdfUploading.value)
const zeroIndirect = computed(() => !indirectManual.value && (mode.value === 'REFERENCE'
  ? !!selected.value?.direct && !selected.value.indirect && !selected.value.issues?.length
  : form.value.hasIndirectSalary === false))
const totalAmount = computed(() => salaryTotal(line('DIRECT')?.amount, line('INDIRECT')?.amount))
const totalError = computed(() => totalAmount.value.split('.')[0].length > 12 ? '工资合计超出范围，整数部分最多 12 位' : '')
const complete = computed(() => {
  if (totalError.value) return false
  const manualAllowed = workspace.value?.manualEntryAllowed
  if (mode.value === 'REFERENCE' && (!selected.value?.direct || selected.value.issues?.length || adjustedAmount.value == null)) return false
  if (mode.value === 'MANUAL' && (!manualAllowed || !validManualWage(form.value))) return false
  if (mode.value === 'UPLOAD' && (!form.value.upload || uploadIssues.value.length)) return false
  if (indirectManual.value) return manualAllowed && validManualWage(indirectManual.value)
  return zeroIndirect.value || (showIndirectChoice.value && !!selected.value?.indirect)
})
const savedFile = computed(() => workspace.value?.items.find(row => row.laborType === 'DIRECT')?.source?.upload)
const currentKey = computed(() => JSON.stringify([mode.value, selected.value?.fingerprint, form.value.upload?.fileSha256,
  form.value.hasIndirectSalary, adjustment.value, form.value.amount, form.value.note, indirectManual.value]))
watch(busy, value => emit('busy', value))
watch([currentKey, () => mode.value === 'UPLOAD' && uploadIssues.value.length > 0],
  () => emit('dirty', currentKey.value !== originalKey.value || (mode.value === 'UPLOAD' && uploadIssues.value.length > 0)))
watch(mode, () => { generation++; references.value = []; searched.value = false; keyword.value = ''; picking.value = !selected.value })
onBeforeUnmount(() => { generation++ })
function line(type) {
  if (type === 'DIRECT' && mode.value === 'MANUAL') return { amount: form.value.amount || null }
  if (type === 'INDIRECT' && indirectManual.value) {
    const { amount } = indirectManual.value
    return { amount: validWageAmount(amount) ? amount : null }
  }

  if (type === 'DIRECT' && mode.value === 'UPLOAD') return form.value.upload ? { amount: form.value.upload.amountYuan } : null
  if (type === 'INDIRECT' && zeroIndirect.value) return { amount: 0 }
  const item = selected.value?.[type === 'DIRECT' ? 'direct' : 'indirect']
  if (item) return { amount: type === 'DIRECT' ? adjustedAmount.value : item.amountYuan, source: item }
  if (canEdit.value && !selected.value) return null
  const saved = workspace.value?.entryMode === mode.value && workspace.value.items.find(row => row.laborType === type)
  return saved ? { amount: saved.amount, source: null } : null
}
function restore(data) {
  workspace.value = data
  const savedMode = ['UPLOAD','MANUAL'].includes(data.entryMode) ? data.entryMode : 'REFERENCE'
  const direct = data.items.find(row => row.laborType === 'DIRECT')?.source
  const indirect = data.items.find(row => row.laborType === 'INDIRECT')?.source
  for (const key of Object.keys(buffers)) buffers[key] = salaryBuffer()
  const saved = buffers[savedMode]
  saved.reference = direct?.reference ?? indirect?.reference ?? null
  saved.upload = direct?.upload ?? null
  saved.adjustMode = direct?.directAdjustment?.mode ?? 'DEFAULT'
  saved.adjustValue = direct?.directAdjustment?.value ?? ''
  saved.amount = direct?.manual?.amount ?? ''
  saved.note = direct?.manual?.note ?? ''
  if (indirect?.manual) {
    saved.indirectMode = 'MANUAL'
    saved.indirectManual = { ...indirect.manual }
  }
  if (savedMode !== 'REFERENCE') {
    saved.hasIndirectSalary = indirect?.noIndirectSalary ? false : indirect?.manual || indirect?.reference ? true : null
  }
  mode.value = savedMode; picking.value = !selected.value; searched.value = false; uploadIssues.value = []
  originalKey.value = currentKey.value
  emit('dirty', false)
}
watch(() => [props.productId, props.versionId, props.previewData], async () => {
  const request = ++generation
  loading.value = true; workspace.value = null; references.value = []; keyword.value = ''; pdfDocument.value = null; pdfError.value = ''
  try { const data = props.previewData || await fetchTechnicalDataSalary(props.productId, props.versionId); if (request === generation) { restore(data); await nextTick(); await loadPdf(generation) } }
  catch (error) { if (request === generation) showErrorOnce(error, '工资资料加载失败') }
  finally { loading.value = false }
}, { immediate: true })
async function search() {
  if (!canEdit.value) return
  if (!keyword.value.trim()) return ElMessage.warning('请输入参考成品料号或型号')
  if (busy.value) return
  const request = generation
  searching.value = true; references.value = []; searched.value = true
  try { const data = await fetchTechnicalDataSalaryReferences(props.productId, keyword.value.trim(), mode.value === 'MANUAL' ? 'UPLOAD' : mode.value); if (request === generation) references.value = data }
  catch (error) { if (request === generation) showErrorOnce(error, '工资查询失败') }
  finally { searching.value = false }
}
function select(row) { if (mode.value === 'REFERENCE') { form.value.adjustMode = 'DEFAULT'; form.value.adjustValue = '' }
  form.value.reference = row; picking.value = false; searched.value = false }
function chooseIndirect(value) {
  form.value.hasIndirectSalary = value
  form.value.indirectMode = 'REFERENCE'
  form.value.indirectManual = { amount: '', note: '' }
  form.value.reference = null
  keyword.value = ''; references.value = []; searched.value = false; picking.value = true
}
async function upload(event) {
  const file = event.target.files[0]
  if (!file || !canEdit.value || busy.value) return
  const request = generation
  uploading.value = true; uploadIssues.value = []
  try {
    const parsed = await previewTechnicalDataSalaryUpload(props.productId, file)
    if (request !== generation) return
    uploadIssues.value = parsed.issues
    if (!parsed.issues.length) {
      const previous = form.value.upload?.fileSha256
      form.value.upload = parsed
      if (previous && previous !== parsed.fileSha256 && previous !== savedFile.value?.fileSha256)
        void discardTemporaryTechnicalAttachment(props.productId, previous).catch(() => {})
    }
  } catch (error) {
    if (request === generation) { uploadIssues.value = [{ message: error.message || '工时表上传失败' }]; showErrorOnce(error, '工时表上传失败，原选择已保留') }
  } finally { uploading.value = false; event.target.value = '' }
}
async function download(kind) {
  if (props.previewData && kind !== 'template') return
  if (busy.value) return
  downloading.value = true
  try { await downloadTechnicalDataSalary(props.productId, kind, kind === 'template' ? '工时模板2026第一版.xlsx' : savedFile.value.fileName, kind === 'file' ? workspace.value.draftVersionId : null) }
  catch (error) { showErrorOnce(error, '工时文件下载失败') }
  finally { downloading.value = false }
}
async function loadPdf(request) {
  if (props.previewData || props.versionId || !props.productId) return
  try {
    const document = await fetchTechnicalDataSalaryPdf(props.productId)
    if (request === generation) { pdfDocument.value = document; pdfError.value = '' }
  } catch (error) { if (request === generation) pdfError.value = error.message || '工时PDF读取失败，请重试' }
}
async function uploadPdf(event) {
  const file = event.target.files[0]
  event.target.value = ''
  if (!file || !canEdit.value || busy.value) return
  if (!file.name.toLowerCase().endsWith('.pdf') || !file.size || file.size > 10 * 1024 * 1024) return ElMessage.warning('请选择不超过10MB的PDF文件')
  const request = generation
  pdfUploading.value = true
  try {
    const document = await uploadTechnicalDataSalaryPdf(props.productId, file, workspace.value.expectedVersion, pdfDocument.value?.sha256)
    if (request !== generation) return
    pdfDocument.value = document; pdfError.value = ''
    ElMessage.success(`已保存：${document.fileName}`)
  } catch (error) { if (request === generation) { showErrorOnce(error, '工时PDF上传失败，原文件已保留'); await loadPdf(request) } }
  finally { pdfUploading.value = false }
}
async function downloadPdf() {
  if (busy.value || !pdfDocument.value) return
  downloading.value = true
  try { await downloadTechnicalDataSalaryPdf(props.productId, pdfDocument.value.fileName) }
  catch (error) { showErrorOnce(error, '工时PDF下载失败') }
  finally { downloading.value = false }
}
async function save(next) {
  if (!canEdit.value || busy.value) return
  if (mode.value === 'UPLOAD' && uploadIssues.value.length) return ElMessage.warning('请先修正本次上传文件的错误')
  const request = generation
  saving.value = true
  try {
    const body = currentPayload()
    const data = await saveTechnicalDataSalary(props.productId, body)
    if (request !== generation) return
    restore(data); saving.value = false
    ElMessage.success('工资资料已保存')
    emit('saved', { next })
  } catch (error) { if (request === generation) showErrorOnce(error, '工资保存失败，当前选择已保留') }
  finally { saving.value = false }
}

// The workbench owns the shared footer; validation and saving stay in this form.
function currentPayload() {
  if (totalError.value) throw new Error(totalError.value)
  const version = workspace.value.expectedVersion
  if (mode.value === 'MANUAL') return salaryManualPayload(form.value.amount, form.value.note, selected.value, version, form.value.hasIndirectSalary, indirectManual.value)
  if (mode.value === 'UPLOAD') return salaryUploadPayload(form.value.upload, selected.value, version, form.value.hasIndirectSalary, indirectManual.value)
  return salaryReferencePayload(selected.value, version, adjustment.value, indirectManual.value)
}
defineExpose({ getPreviewInputs: () => ({ salary: currentPayload() }), save, canSave: computed(() => canEdit.value && complete.value && !busy.value) })
</script>

<style scoped>
.direct-adjustment { display:flex; align-items:center; flex-wrap:wrap; gap:12px; margin-top:12px; font-size:14px; }
.direct-adjustment label { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.direct-adjustment input,.direct-adjustment select,.direct-adjustment textarea { padding:5px 8px; border:1px solid var(--el-border-color); border-radius:4px; }
.direct-adjustment input { width: 11em; }
.direct-adjustment textarea { width: min(28em, 100%); resize: vertical; font: inherit; }
.indirect-choice { display:flex; flex-wrap:wrap; align-items:center; gap:8px 18px; }
.salary-card { border: 1px solid var(--el-border-color); border-radius: 6px; padding: 18px; margin: 16px 0; }
.card-heading { display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; }
.card-heading + .workbook-panel { margin-top: 12px; }
h4 { margin: 0; font-size: 16px; }
.card-heading strong, .total strong { color: var(--el-color-primary); margin-left: auto; }
.hint { color: var(--el-text-color-secondary); font-size: 13px; }
.search-bar, .reference-meta, .upload-actions { display: flex; align-items: center; gap: 12px; margin: 14px 0; }
.search-bar .el-input { max-width: 420px; }
.reference-meta, .upload-actions { flex-wrap: wrap; }
.file-meta { padding: 12px; background: var(--el-fill-color-light); border-radius: 4px; }
.invalid { color: var(--el-color-warning-dark-2); }
details { margin-top: 16px; overflow-x: auto; } summary { cursor: pointer; color: var(--el-color-primary); }
table { width: 100%; border-collapse: collapse; margin-top: 12px; } th, td { padding: 10px; text-align: left; border: 1px solid var(--el-border-color-lighter); }
.salary-upload-items { min-width: 1400px; }
th { background: var(--el-fill-color-light); } .total { text-align: right; font-size: 16px; }
</style>
