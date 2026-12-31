<template>
  <section v-loading="loading" class="auxiliary-form">
    <template v-if="workspace">
      <TechnicalVacuumFields v-if="workspace.vacuumModel" :model-name="workspace.vacuumModel"
        v-model:choice="vacuum.choice" v-model:quantity="vacuum.quantity" :editable="canEdit" :disabled="!canEdit || busy"
        :retained="workspace.vacuumOnly && workspace.items.length ? '辅料' : ''" />
      <template v-if="!workspace.vacuumOnly">
        <el-radio-group v-if="canEdit || previewData" v-model="mode" :disabled="busy" aria-label="辅料录入方式" class="modes">
          <el-radio-button value="REFERENCE">参考辅料</el-radio-button>
          <el-radio-button value="UPLOAD">上传辅料表</el-radio-button>
          <el-radio-button v-if="workspace.manualEntryAllowed" value="MANUAL">直接填写</el-radio-button>
        </el-radio-group>
        <p v-else class="hint">{{ modeLabels[mode] }} · 只读</p>

        <div v-if="mode === 'MANUAL'" class="manual-amount">
          <label for="manual-auxiliary-amount">{{ furnace.enabled ? '其他辅料合计（不含炉焊退火）' : '辅料合计' }}（元／只）</label>
          <el-input id="manual-auxiliary-amount" v-model="form.items[0].amount" inputmode="decimal"
            :disabled="!canEdit || !workspace.manualEntryAllowed || busy" />
        </div>
        <template v-else>
          <template v-if="mode === 'REFERENCE'">
            <TechnicalReferenceSearch v-if="canEdit || previewData" label="辅料" placeholder="成品料号 / 名称 / 型号 / 规格"
              :disabled="!canEdit || busy" :load="(term, exact) => fetchTechnicalDataAuxiliaryReferences(props.productId, term, exact)"
              @select="selectReference" v-slot="{ references, choose }">
              <el-table :data="references" :max-height="360" border class="auxiliary-references">
                <el-table-column prop="materialNo" label="成品料号" min-width="160" />
                <el-table-column prop="name" label="名称" min-width="150" />
                <el-table-column prop="model" label="型号／图号" min-width="150" />
                <el-table-column label="辅料科目" width="100"><template #default="{ row }">{{ row.items.length }}</template></el-table-column>
                <el-table-column label="操作" min-width="120">
                  <template #default="{ row }">
                    <span v-if="referenceIssue(row)" class="hint">{{ referenceIssue(row) }}</span>
                    <el-button v-else link type="primary" :disabled="!canEdit || busy" @click="choose(row)">选择</el-button>
                  </template>
                </el-table-column>
                <template #empty><el-empty description="没有找到可用辅料，请更换成品或上传辅料表" /></template>
              </el-table>
            </TechnicalReferenceSearch>
            <p v-if="form.reference" class="source-note">参考成品：{{ form.reference.materialNo }} {{ form.reference.name }} {{ form.reference.model }}</p>
          </template>

          <template v-else>
            <TechnicalWorkbookActions :show-upload="canEdit || !!previewData" :download-disabled="!!previewData || busy"
              :upload-disabled="!canEdit || busy" :uploading="uploading" @download="download('template')" @choose="fileInput.click()">
              <el-button v-if="savedFile" :disabled="!!previewData || busy" @click="download('file')">导出已保存数据（原表）</el-button>
              <template #instructions>请替换或清除示例行。序号、辅料名称、分摊费用必填，支持公式。保留原归类，二级科目名称可留给财务填写。</template>
            </TechnicalWorkbookActions>
            <input ref="fileInput" type="file" accept=".xlsx" hidden @change="upload" />
            <p v-if="form.upload" class="source-note">文件：{{ form.upload.fileName }} · 工作表：{{ form.upload.sheetName }}</p>
            <el-alert v-if="uploadIssues.length" type="error" :closable="false" title="文件未通过检查，请修正后重新上传">
              <ul><li v-for="(issue, index) in uploadIssues" :key="index">{{ issue.sheetName || '工作表' }}{{ issue.row ? ` 第 ${issue.row} 行` : '' }}：{{ issue.message }}</li></ul>
            </el-alert>
          </template>

          <p class="hint">原金额供对照。本次金额可直接修改，单位：元／只。</p>
          <div class="table-scroll">
            <table class="auxiliary-items" :class="{ uploaded: mode === 'UPLOAD' }">
              <thead><tr>
                <template v-if="mode === 'REFERENCE'"><th>科目编码</th><th>科目名称</th><th>来源期间</th></template>
                <template v-else><th>序号</th><th>部件名称</th><th>工序名称</th><th>辅料料号</th><th>辅料名称</th><th>辅料价格（不含税）</th><th>体积／表面积</th><th>可加工数量（只）</th><th>原归类</th><th>二级科目名称</th><th>备注</th></template>
                <th>原金额（元／只）</th><th>本次金额（元／只）<em>*</em></th>
              </tr></thead>
              <tbody>
                <tr v-for="(row, index) in form.items" :key="row.itemKey" :data-item-key="row.itemKey">
                  <template v-if="mode === 'REFERENCE'"><td>{{ row.source?.cms?.item.subjectCode || '未提供' }}</td><td>{{ row.name }}</td><td>{{ row.source?.cms?.item.sourcePeriod || '未提供' }}</td></template>
                  <template v-else>
                    <td>{{ row.source?.upload?.item.sequence }}</td><td>{{ row.source?.upload?.item.partName || '—' }}</td><td>{{ row.source?.upload?.item.processName || '—' }}</td>
                    <td>{{ row.source?.upload?.item.materialNo || '—' }}</td><td>{{ row.name }}</td><td>{{ row.source?.upload?.item.priceExcludingTax ?? '—' }}</td>
                    <td>{{ row.source?.upload?.item.volumeOrArea ?? '—' }}</td><td>{{ row.source?.upload?.item.processableQuantity ?? '—' }}</td><td>{{ row.source?.upload?.item.category || '—' }}</td>
                    <td>{{ row.source?.upload?.item.secondarySubjectName || '待财务归类' }}</td><td>{{ row.source?.upload?.item.remark || '—' }}</td>
                  </template>
                  <td class="source-amount">
                    {{ row.sourceAmount == null ? '未提供' : auxiliaryAmountText(row.sourceAmount) }}
                    <div v-if="row.source?.cms?.item.surface?.excludedAmount" class="hint">
                      扣除烧结基座表面处理 {{ auxiliaryAmountText(row.source.cms.item.surface.excludedAmount) }} 元，
                      参考净额 {{ auxiliaryAmountText(row.source.cms.item.surface.remainingAmount) }} 元
                    </div>
                    <div v-else-if="row.source?.cms?.item.surface?.issue" class="hint">{{ row.source.cms.item.surface.issue }}</div>
                  </td>
                  <td><input v-model="row.amount" :aria-label="`第${index + 1}行本次金额`" type="number" min="0" step="any" :disabled="!canEdit || busy" placeholder="请填写" /></td>
                </tr>
                <tr v-if="!form.items.length"><td :colspan="mode === 'UPLOAD' ? 13 : 5" class="empty">{{ mode === 'UPLOAD' ? '上传后在此核对辅料明细' : '查询并选择参考成品' }}</td></tr>
              </tbody>
            </table>
          </div>
          <p class="total">{{ furnace.enabled ? '其他辅料合计（不含炉焊退火）' : '本次辅料合计' }} <strong>{{ auxiliaryTotal(form.items) }}</strong> 元／只</p>
        </template>
        <FurnaceCostEditor v-if="workspace.furnace || (!previewData && workspace.furnaceDivision !== 'OTHER' && !workspace.vacuumModel)"
          :key="loadSequence" v-model="furnace" :division="workspace.furnaceDivision"
          :product-id="productId" :version-id="versionId ?? workspace.draftVersionId" :editable="canEdit"
          :saved="workspace.furnace" :disabled="busy" @busy="furnaceUploading = $event" />
      </template>
      <el-alert v-if="workspace.issues.length && !dirty" type="warning" :closable="false" :title="workspace.issues.join('；')" />
    </template>
  </section>
</template>

<script setup>
import TechnicalReferenceSearch from './TechnicalReferenceSearch.vue'
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { discardTemporaryTechnicalAttachment, fetchTechnicalDataAuxiliary, fetchTechnicalDataAuxiliaryReferences, previewTechnicalDataAuxiliaryUpload, saveTechnicalDataAuxiliary, downloadTechnicalDataAuxiliary } from '../../api/technicalDataTasks'
import { emptyAuxiliary, manualAuxiliary, auxiliaryAmountText, auxiliaryFromCms, auxiliaryFromUpload, auxiliaryPayload, auxiliaryTotal } from '../../utils/technicalDataAuxiliary'
import { showErrorOnce } from '../../utils/errorHandler'
import TechnicalVacuumFields from './TechnicalVacuumFields.vue'
import FurnaceCostEditor from './FurnaceCostEditor.vue'
import { furnaceState, furnaceKey, furnacePayload } from '../../utils/furnaceCosts'
import TechnicalWorkbookActions from './TechnicalWorkbookActions.vue'

const props = defineProps({ productId: Number, editable: Boolean, trial: Boolean, versionId: Number, previewData: Object })
const emit = defineEmits(['dirty', 'busy', 'saved'])
const workspace = ref(null), mode = ref('REFERENCE'), loading = ref(false), saving = ref(false), uploading = ref(false)
const fileInput = ref(null), uploadIssues = ref([])
const modeLabels = { REFERENCE: '参考辅料', UPLOAD: '上传辅料表', MANUAL: '直接填写' }
const buffers = reactive({})
const savedInput = ref('')
const furnace = ref(furnaceState()), furnaceUploading = ref(false)
const loadSequence = ref(0)
const vacuum = reactive({ choice: '', quantity: '' })
const vacuumKey = () => [vacuum.choice, vacuum.choice === 'YES' ? vacuum.quantity : '']
function currentInput() {
  const { expectedVersion, vacuumOnly, vacuumModel } = workspace.value
  if (vacuumOnly) return auxiliaryPayload('PLATE_VACUUM_ONLY', null, expectedVersion, vacuum)
  return { ...auxiliaryPayload(mode.value, form.value, expectedVersion, vacuumModel ? vacuum : undefined),
    furnace: furnacePayload(furnace.value) }
}
function resetBuffers() {
  for (const name of Object.keys(modeLabels)) {
    buffers[name] = name === 'MANUAL' ? manualAuxiliary() : emptyAuxiliary()
  }
}
resetBuffers()
const form = computed(() => buffers[mode.value])
const inputKey = computed(() => JSON.stringify([mode.value, form.value, furnaceKey(furnace.value), vacuumKey()]))
const dirty = computed(() => inputKey.value !== savedInput.value || mode.value === 'UPLOAD' && uploadIssues.value.length > 0)
const canEdit = computed(() => !props.previewData && (props.trial && workspace.value && !workspace.value.historical || props.editable && workspace.value?.editable))
const busy = computed(() => loading.value || saving.value || uploading.value || furnaceUploading.value)
const savedFile = computed(() => workspace.value?.items[0]?.source?.upload)
watch(busy, value => emit('busy', value))
watch(dirty, value => emit('dirty', value))

function restore(data, initial = false) {
  workspace.value = data
  const savedMode = data.items.length && Object.hasOwn(modeLabels, data.entryMode) ? data.entryMode : 'REFERENCE'
  if (initial) {
    resetBuffers()
    mode.value = savedMode
  }
  const source = data.items[0]?.source
  buffers[savedMode] = savedMode === 'MANUAL' ? manualAuxiliary(data.items[0]?.amount)
    : { reference: source?.cms ?? null, upload: source?.upload ?? null,
        items: data.items.map(row => ({ ...row, amount: auxiliaryAmountText(row.amount) })) }
  furnace.value = furnaceState(data.furnace, data.noFurnace)
  vacuum.choice = !data.vacuum ? '' : data.vacuum.required ? 'YES' : 'NO'
  vacuum.quantity = String(data.vacuum?.quantity ?? '')
  savedInput.value = JSON.stringify([savedMode, buffers[savedMode], furnaceKey(furnace.value), vacuumKey()])
  emit('dirty', dirty.value)
}
watch(() => [props.productId, props.versionId, props.previewData], async () => {
  const generation = ++loadSequence.value
  loading.value = true
  workspace.value = null
  furnaceUploading.value = false
  try {
    const data = props.previewData || await fetchTechnicalDataAuxiliary(props.productId, props.versionId)
    if (generation === loadSequence.value) restore(data, true)
  } catch (error) {
    if (generation === loadSequence.value) showErrorOnce(error, '辅料资料加载失败')
  } finally {
    if (generation === loadSequence.value) loading.value = false
  }
}, { immediate: true })

const referenceIssue = source => source.items.find(item => item.surface?.issue)?.surface.issue
function selectReference(source) { buffers.REFERENCE = auxiliaryFromCms(source) }
async function upload(event) {
  if (!canEdit.value) return
  const file = event.target.files[0]
  if (!file) return
  uploading.value = true; uploadIssues.value = []
  try {
    const parsed = await previewTechnicalDataAuxiliaryUpload(props.productId, file, props.trial)
    uploadIssues.value = parsed.issues
    if (!parsed.issues.length) {
      const previous = buffers.UPLOAD.upload?.fileSha256
      buffers.UPLOAD = auxiliaryFromUpload(parsed)
      if (!props.trial && previous && previous !== parsed.fileSha256 && previous !== savedFile.value?.fileSha256)
        void discardTemporaryTechnicalAttachment(props.productId, previous).catch(() => {})
    }
  } catch (error) { uploadIssues.value = [{ message: error.message || '上传失败，请重新选择辅料表' }]; showErrorOnce(error, '辅料上传失败，原输入已保留') }
  finally { uploading.value = false; event.target.value = '' }
}
async function download(kind) {
  if (props.previewData) return
  try { await downloadTechnicalDataAuxiliary(props.productId, kind, kind === 'template' ? '辅料模板_含二级科目.xlsx' : savedFile.value.fileName, kind === 'file' ? workspace.value.draftVersionId : null) }
  catch (error) { showErrorOnce(error, '辅料文件下载失败') }
}
async function save(next) {
  if (props.trial) return
  if (!canEdit.value || busy.value || mode.value === 'MANUAL' && !workspace.value.manualEntryAllowed) return
  if (mode.value === 'UPLOAD' && uploadIssues.value.length) return ElMessage.warning('请先修正本次上传文件的错误')
  saving.value = true
  try {
    const data = await saveTechnicalDataAuxiliary(props.productId, currentInput())
    restore(data)
    ElMessage.success(data.issues.length ? '草稿已保存，请补齐金额后提交'
      : data.vacuumOnly ? '板换真空炉用电已保存' : data.vacuumModel ? '辅料和真空炉用电已保存' : '辅料资料已保存')
    emit('saved', { next: next && !data.issues.length })
  } catch (error) { showErrorOnce(error, '辅料保存失败，本次输入已保留') }
  finally { saving.value = false }
}

// The workbench owns the shared footer; validation and saving stay in this form.
defineExpose({ getPreviewInputs: () => props.trial && mode.value === 'UPLOAD' ? {} : ({ auxiliary: currentInput() }), save, canSave: computed(() => !props.trial && canEdit.value && !busy.value &&
  (workspace.value.vacuumOnly || !furnace.value.enabled || !!furnace.value.sheet) && (mode.value !== 'MANUAL' || workspace.value.manualEntryAllowed && form.value.items[0].amount.trim() !== '')) })
</script>

<style scoped>
.manual-amount { display: grid; gap: 8px; max-width: 260px; margin-bottom: 16px; }
.auxiliary-form{min-height:180px;color:#303b4b}.modes{margin-bottom:18px}.upload-actions{display:flex;gap:12px;margin-bottom:16px;max-width:820px}.hint{font-size:13px;color:#637085;line-height:1.7}.source-note{padding:14px;background:#f3f6fa;border-radius:6px}.table-scroll{overflow-x:auto;margin:16px 0}.auxiliary-items{width:100%;min-width:760px;border-collapse:collapse;font-size:14px}.auxiliary-items.uploaded{min-width:1740px}.auxiliary-items th,.auxiliary-items td{padding:12px;border:1px solid #e1e6ee;text-align:left;vertical-align:middle}.auxiliary-items th{background:#f4f6f9;color:#586579}.auxiliary-items input{width:155px;border:1px solid #cbd3df;border-radius:4px;padding:9px;font:inherit;box-sizing:border-box}.auxiliary-items input:disabled{background:#f5f7fa;color:#576173}.source-amount{color:#637085}.empty{text-align:center!important;color:#8792a5;padding:30px!important}.total{text-align:right}em{font-style:normal;color:#e05252}
.auxiliary-items.uploaded th:last-child,.auxiliary-items.uploaded td:last-child{position:sticky;right:0;min-width:180px;width:180px;box-sizing:border-box;background:#fff;box-shadow:-2px 0 3px #e1e6ee;z-index:1}.auxiliary-items.uploaded th:last-child{background:#f4f6f9;z-index:2}
</style>
