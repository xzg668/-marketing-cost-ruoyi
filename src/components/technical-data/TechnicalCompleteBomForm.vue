<template>
  <section class="complete-bom" :class="{ populated: editable && rows.length }">
    <el-alert v-if="state.source?.state === 'MANUAL_ENTRY'" :title="state.source.message" type="warning" :closable="false" />
    <el-alert v-else-if="!state.editable && state.source?.message" :title="state.source.message" type="info" :closable="false" />
    <div v-if="editable || preview" class="source-actions">
      <el-button :type="mode === 'REFERENCE' ? 'primary' : ''" :disabled="structureLocked" @click="choose('REFERENCE')">参考成品BOM</el-button>
      <el-button :type="mode === 'UPLOAD' ? 'primary' : ''" :disabled="structureLocked" @click="choose('UPLOAD')">上传BOM</el-button>
    </div>
    <p v-if="editable && !rows.length" class="hint">
      <template v-if="snapshot.bom">仍保留已保存的 BOM，引用或上传成功后才会替换。<el-button link type="primary" :disabled="busy" @click="install(snapshot)">返回已保存的 BOM</el-button></template>
      <template v-else>选一个成品参考，或上传图库格式的明细表。只保留最后一次保存的 BOM。</template>
    </p>
    <p v-if="preview" class="hint">{{ canPreviewInputs ? '输入参考成品名称、型号或料号，查询后点击“查看BOM”核对技术员使用的填写内容；不会保存到本产品。' : '尚未提交BOM，以下展示需要填写的内容。可切换参考或上传方式查看，资料由负责技术员填写并提交。' }}</p>
    <template v-if="(editable || preview) && mode === 'REFERENCE'">
      <div class="reference-line"><label>参考成品</label><el-input v-model="keyword" aria-label="参考成品" placeholder="输入名称、型号或料号" clearable :disabled="!canQueryReferences || busy" @keyup.enter="search" /><el-button :loading="busy" :disabled="!canQueryReferences || busy" @click="search">查询</el-button></div>
      <el-table v-if="searched" :data="matches" border size="small" class="reference-table">
        <el-table-column prop="code" label="成品料号" /><el-table-column prop="name" label="产品名称" />
        <el-table-column prop="model" label="产品型号" /><el-table-column prop="specification" label="产品规格" />
        <el-table-column label="操作" width="110"><template #default="{ row }"><el-button link type="primary" :disabled="structureLocked" @click="selectReference(row)">{{ preview ? '查看BOM' : '引用BOM' }}</el-button></template></el-table-column>
        <template #empty>未找到匹配的成品，请更换条件查询</template>
      </el-table>
    </template>
    <template v-if="(editable || preview) && mode === 'UPLOAD'">
      <TechnicalWorkbookActions :download-disabled="!canFillInputs || busy" :upload-disabled="!canFillInputs || structureLocked"
        :uploading="busy" @download="downloadTemplate()" @choose="fileInput.click()">
        <el-button link type="primary" :disabled="!canFillInputs || busy" @click="templateVisible = true">下载带成品示例的模板</el-button>
        <template #instructions>只导入「BOM填写」表。序号、图号、名称、数量、材料、单重必填。重要性、风险、备注可留空。用 1、1.1、1.2 表示上下级。数量为 6 时，单重填 5.8 表示每件 5.8 克，填「总重 5.8g」表示六件合计 5.8 克。</template>
      </TechnicalWorkbookActions>
      <input ref="fileInput" type="file" accept=".xlsx" hidden @change="upload" />
    </template>
    <el-alert v-if="error && !decision && !replacementVisible" :title="error" type="error" :closable="false">
      <el-button v-if="!saved && canSave" link type="primary" @click="save()">重新保存</el-button>
      <el-button v-if="!saved && snapshot.bom" link type="primary" @click="install(snapshot)">返回已保存的 BOM</el-button>
    </el-alert>
    <el-alert v-if="issues.length" type="warning" :closable="false" title="请修正以下内容后重新上传或选择参考BOM">
      <ul class="issues"><li v-for="(issue, index) in issues" :key="index">{{ issue.lineNo ? `第${issue.lineNo}行 · ` : '' }}{{ issue.field ? `${issue.field}：` : '' }}{{ issue.message }}</li></ul>
    </el-alert>
    <template v-if="rows.length || preview">
      <div v-if="rows.length" class="bom-source"><b>{{ mode === 'REFERENCE' ? '参考来源' : '上传文件' }}：</b>
        <template v-if="mode === 'REFERENCE'">
          <span>{{ [reference?.productCode, reference?.model].filter(Boolean).join(' · ') }}</span>
          <details v-if="reference?.versions?.length" class="source-versions">
            <summary>U9 来源版本（{{ reference.versions.length }}）</summary>
            <span>{{ reference.versions.join(' / ') }}。各层用料沿用各自的 U9 版本。</span>
          </details>
        </template>
        <template v-else>{{ file?.fileName }} <el-button v-if="saved && snapshot.bom?.upload" link type="primary" :disabled="busy" @click="downloadOriginal">下载原表</el-button>
          <el-button v-if="saved && editable && snapshot.bom?.upload" link type="primary" :disabled="structureLocked" @click="retryCheck">重新检查并保存</el-button>
        </template>
        <el-button v-if="recoveryItems.length && !pendingRecoveries" class="recovery-link" link type="primary" :disabled="busy"
          @click="recoverySection?.$el.scrollIntoView({ block: 'start' })">查看回收废料 ↓</el-button>
        <span v-if="saved && state.historical"> · 已提交版本</span>
      </div>
      <button v-if="pendingRecovery" type="button" class="recovery-jump" :disabled="busy"
        @click="recoverySection?.focusPending()">
        <b>待确认回收废料（{{ pendingRecoveries }} 项）</b>
        <span>{{ pendingRecovery.hierarchy }} {{ pendingRecovery.name }} · 原料 {{ pendingRecovery.code }} {{ pendingRecovery.specification }}</span>
        <strong>{{ editable ? '去确认' : '查看' }} ↓</strong>
      </button>
      <div v-if="file?.excluded?.length" class="excluded-parts">
        <strong>以下明细按核算规则排除，不单独计价</strong>
        <div v-for="line in file.excluded" :key="line.hierarchy">
          {{ line.hierarchy }} {{ line.name }} · {{ line.materialCode }}
          <span v-if="line.component">（随配方修改）</span>
          <el-button v-else-if="editable && saved" link type="primary" :disabled="structureLocked"
            @click="acceptDecision({ reset: line.hierarchy })">撤销选料</el-button>
        </div>
      </div>
      <el-form v-if="!editable" label-position="top" class="product-inputs">
        <el-form-item v-for="[key, label] in productFields" :key="key" :label="label"><el-input :model-value="product?.[key] || ''" readonly :placeholder="key === 'code' ? '未提供料号' : '未提供'" /></el-form-item>
      </el-form>
      <TechnicalBomTreeTable :rows="rows" :nodes="nodes" :can-fill="canFillInputs" :preview="preview" :busy="structureLocked" :mode="mode"
        v-model:replacement-path="replacementPath"
        @quantity="editQuantity" @save-quantity="saveQuantity" @replace="openReplacement" @add="openReplacement($event, 'ADD')" @remove="removePart" @decide="openDecision" @retry="retryCheck" />
      <TechnicalBomRecovery v-if="recoveryItems.length" ref="recoverySection" :key="snapshot.rowVersion"
        :product-id="productId" :version="snapshot.rowVersion" :rows="recoveryItems" :pending="pendingRecoveries" :editable="editable"
        :busy="busy" @choose="chooseRecovery" @dirty="recoveryDirty = $event; emit('dirty', $event)" />
      <p v-if="preview && rows.length" class="hint">填写预览，未保存到本产品。</p>
      <el-button v-if="canPreviewInputs && mode === 'REFERENCE' && reference" type="primary" :loading="busy" @click="checkInputs">检查填写</el-button>
      <el-alert v-if="previewChecked && !issues.length" title="填写检查通过，未保存或提交资料" type="success" :closable="false" />
    </template>
    <TechnicalBomDecisionDialog v-if="decision" :row="decision.row" :kind="decision.kind" :product-id="productId"
      :state="snapshot" :busy="busy" :error="error" @close="closeDecision" @accept="acceptDecision" />
    <TechnicalBomPartDialog v-if="replacementVisible" v-model:keyword="replacementKeyword" :row="replacementRow"
      :action="partAction" :matches="replacementMatches" :searched="replacementSearched" :busy="busy" :error="error"
      :part-preview="partPreview" @inspect="inspectReplacement"
      :current-manual="edits?.[replacementRow.hierarchy]?.manual" :descendants="descendantCount(replacementRow)"
      @search="searchReplacement" @reset="resetSearch" @accept="acceptPart" @close="closePart" />
    <el-dialog v-model="templateVisible" title="下载BOM填写模板（含真实成品示例）" width="860px" append-to-body :close-on-click-modal="false">
      <p class="hint">选择一个已有成品作为格式示例。下载后在空白的“BOM填写”表编制自己的完整BOM，示例不会导入。</p>
      <div class="reference-line"><el-input v-model="exampleKeyword" placeholder="样例成品名称、型号或料号" clearable @keyup.enter="searchExamples" /><el-button :loading="busy" @click="searchExamples">查询成品</el-button></div>
      <el-table :data="examples" border size="small" class="reference-table"><el-table-column prop="code" label="成品料号" /><el-table-column prop="name" label="名称" /><el-table-column prop="model" label="型号" /><el-table-column label="操作" width="130"><template #default="{ row }"><el-button link type="primary" :disabled="busy" @click="downloadTemplate(row)">下载填写模板</el-button></template></el-table-column></el-table>
    </el-dialog>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessageBox } from 'element-plus'
import TechnicalBomRecovery from './TechnicalBomRecovery.vue'
import { recoveryRows } from '../../utils/technicalBomRecovery.js'
import { saveTechnicalBomRecovery } from '../../api/technicalDataTasks'
import TechnicalBomTreeTable from './TechnicalBomTreeTable.vue'
import TechnicalBomDecisionDialog from './TechnicalBomDecisionDialog.vue'
import TechnicalBomPartDialog from './TechnicalBomPartDialog.vue'
import { changeReference, referenceQuantities, uploadSelections } from '../../utils/technicalBomTree.js'
import TechnicalWorkbookActions from './TechnicalWorkbookActions.vue'
import { technicalBomQuantity } from '../../utils/technicalBomQuantity.js'
import { discardTemporaryTechnicalAttachment, searchTechnicalBomReferences, fetchTechnicalBomReference, checkTechnicalBomReference, searchTechnicalBomReplacements, searchQuoteBomPreviewReplacements, searchQuoteBomPreviewReferences, fetchQuoteBomPreviewReference, checkQuoteBomPreviewReference, uploadQuoteBomPreview, downloadQuoteBomPreviewTemplate, previewTechnicalBomUpload, saveTechnicalBom, downloadTechnicalBom } from '../../api/technicalDataTasks'
const props = defineProps({ productId: Number, state: { type: Object, required: true }, allowed: Boolean, preview: Boolean, previewContext: Object, scrapGaps: Array })
const emit = defineEmits(['dirty', 'busy', 'saved'])
const mode = ref(''), rows = ref([]), product = ref(null), reference = ref(null), file = ref(null), issues = ref([]), error = ref('')
const keyword = ref(''), matches = ref([]), searched = ref(false), busy = ref(false), saved = ref(false)
const templateVisible = ref(false), exampleKeyword = ref(''), examples = ref([])
const fileInput = ref(null)
const previewChecked = ref(false)
const snapshot = ref(props.state)
const nodes = ref([]), decision = ref(null)
const recoverySection = ref(null)
const recoveryDirty = ref(false)
const structureLocked = computed(() => busy.value || recoveryDirty.value)
const recoveryItems = computed(() => saved.value ? recoveryRows(nodes.value, props.scrapGaps, snapshot.value.adoptedNetWeightsG) : [])
const pendingRecovery = computed(() => recoveryItems.value.find(row => !row.scrap && !row.noScrap))
const pendingRecoveries = computed(() => recoveryItems.value.filter(row => !row.scrap && !row.noScrap).length)
const replacements = ref({}), edits = ref(null)
const partAction = ref('REPLACE')
const replacementVisible = ref(false), replacementRow = ref(null), replacementKeyword = ref('')
const replacementMatches = ref([]), replacementSearched = ref(false)
const partPreview = ref(null), replacementPath = ref('')
let generation = 0
const editable = computed(() => !props.preview && props.allowed && props.state.editable)
const canPreviewInputs = computed(() => props.preview && !!props.previewContext?.itemId && !!props.previewContext?.accountingMonth)
const canQueryReferences = computed(() => editable.value || canPreviewInputs.value)
const canFillInputs = computed(() => editable.value || canPreviewInputs.value)
const productFields = [['code', '产品料号'], ['name', '产品名称'], ['model', '产品型号'], ['specification', '产品规格']]
function changed() { saved.value = false; previewChecked.value = false; if (!props.preview) emit('dirty', true) }
function setBusy(value) { busy.value = value; emit('busy', value) }
function install(state) {
  recoveryDirty.value = false
  snapshot.value = state
  error.value = ''; issues.value = []; searched.value = false; matches.value = []; previewChecked.value = false
  const bom = state.bom
  mode.value = bom?.entryMode || (props.preview ? 'REFERENCE' : '')
  product.value = bom?.product || state.target
  nodes.value = bom?.nodes || []
  rows.value = nodes.value.map(node => ({ ...node.input, quantity: technicalBomQuantity(node.input.quantity) }))
  replacements.value = bom?.replacements || {}
  edits.value = bom?.edits || null
  replacementVisible.value = false; replacementSearched.value = false; decision.value = null
  reference.value = bom?.reference || null; file.value = bom?.upload || null
  saved.value = !!bom; emit('dirty', false)
}
watch(() => props.state, state => {
  if (state === snapshot.value && rows.value.length) return
  generation++
  setBusy(false)
  install(state)
}, { immediate: true })
async function allowDiscard() {
  if (props.preview || saved.value || !rows.value.length) return true
  try { await ElMessageBox.confirm('当前BOM修改尚未保存，是否放弃？', '未保存的BOM', { confirmButtonText: '放弃修改', cancelButtonText: '继续填写', type: 'warning' }); return true }
  catch { return false }
}
function releaseTemporary(nextHash) {
  const hash = file.value?.sha256
  if (props.preview || !props.productId || !hash || hash === nextHash || hash === snapshot.value.bom?.upload?.sha256) return
  void discardTemporaryTechnicalAttachment(props.productId, hash).catch(() => {})
}
async function choose(next) {
  if (busy.value || mode.value === next || !await allowDiscard()) return
  replacementPath.value = ''
  releaseTemporary()
  replacements.value = {}; edits.value = null; replacementVisible.value = false; replacementSearched.value = false
  if (snapshot.value.bom?.entryMode === next) { install(snapshot.value); return }
  generation++; mode.value = next; nodes.value = []; rows.value = []; reference.value = null; file.value = null; error.value = ''; issues.value = []
  searched.value = false; saved.value = false; previewChecked.value = false; emit('dirty', false)
}
async function run(action) {
  if (busy.value) return
  const current = ++generation; setBusy(true); error.value = ''
  try { await action(() => current === generation) }
  catch (failure) { if (current === generation) error.value = failure?.message || 'BOM操作失败，请重试' }
  finally { if (current === generation) setBusy(false) }
}
async function search() {
  if (!canQueryReferences.value) return
  await run(async current => {
    const found = canPreviewInputs.value
      ? await searchQuoteBomPreviewReferences(props.previewContext.itemId, props.previewContext.accountingMonth, keyword.value)
      : await searchTechnicalBomReferences(props.productId, keyword.value)
    if (current()) { matches.value = found; searched.value = true }
  })
}
function applyPreview(value) {
  nodes.value = []
  rows.value = value.rows.map(row => ({ ...row, quantity: technicalBomQuantity(row.quantity) })); product.value = value.product
  reference.value = value.reference; file.value = value.upload; issues.value = value.issues || []
  previewChecked.value = false
  if (!props.preview) changed()
}
async function selectReference(row) {
  if (!canQueryReferences.value || !await allowDiscard()) return
  await run(async current => {
    const result = canPreviewInputs.value
      ? await fetchQuoteBomPreviewReference(props.previewContext.itemId, props.previewContext.accountingMonth, row.code)
      : await fetchTechnicalBomReference(props.productId, row.code)
    if (!current()) return
    if (result.issues?.length) { issues.value = result.issues; return }
    releaseTemporary()
    replacementPath.value = ''
    replacements.value = {}
    edits.value = snapshot.value.bom?.edits ? {} : null
    applyPreview(result)
    if (editable.value) await persist(current)
  })
}
async function upload(event) {
  const workbook = event.target.files[0]
  event.target.value = ''
  if (!workbook) return
  if (!canFillInputs.value || !await allowDiscard()) return
  await run(async current => {
    const result = canPreviewInputs.value
      ? await uploadQuoteBomPreview(props.previewContext.itemId, props.previewContext.accountingMonth, workbook)
      : await previewTechnicalBomUpload(props.productId, workbook)
    if (current()) {
      if (result.issues?.length) { issues.value = result.issues; previewChecked.value = false; return }
      releaseTemporary(result.upload?.sha256)
      applyPreview(result); previewChecked.value = props.preview
      if (editable.value) await persist(current)
    }
  })
}
async function searchExamples() {
  if (!canQueryReferences.value) return
  await run(async current => {
    const found = canPreviewInputs.value
      ? await searchQuoteBomPreviewReferences(props.previewContext.itemId, props.previewContext.accountingMonth, exampleKeyword.value)
      : await searchTechnicalBomReferences(props.productId, exampleKeyword.value)
    if (current()) examples.value = found
  })
}
async function downloadTemplate(row = {}) {
  if (!canFillInputs.value) return
  await run(async current => {
    if (canPreviewInputs.value) await downloadQuoteBomPreviewTemplate(props.previewContext.itemId, props.previewContext.accountingMonth, row.code)
    else await downloadTechnicalBom(props.productId, 'template', 'BOM填写模板.xlsx', { exampleCode: row.code })
    if (current()) templateVisible.value = false
  })
}
async function downloadOriginal() { await run(() => downloadTechnicalBom(props.productId, 'file', file.value.fileName, { versionId: snapshot.value.versionId })) }
function referenceInputs() {
  return { entryMode: 'REFERENCE', referenceCode: reference.value.productCode, referenceFingerprint: reference.value.fingerprint,
    quantities: referenceQuantities(rows.value, nodes.value),
    ...(edits.value ? { edits: edits.value } : {}),
    ...(Object.keys(replacements.value).length ? { replacements: replacements.value } : {}) }
}
function resetSearch() {
  partPreview.value = null
  replacementMatches.value = []
  replacementSearched.value = false
  error.value = ''
}
function openReplacement(row, action = 'REPLACE') {
  if (!canFillInputs.value || busy.value || mode.value !== 'REFERENCE') return
  partAction.value = action
  replacementRow.value = row || { hierarchy: '', name: product.value?.name, model: product.value?.model }
  replacementKeyword.value = action === 'REPLACE' ? row.model || '' : ''
  resetSearch()
  replacementVisible.value = true
}
function closePart() {
  replacementVisible.value = false
  resetSearch()
}
function descendantCount(row) {
  return rows.value.filter(item => item.hierarchy.startsWith(row.hierarchy + '.')).length
}
async function searchReplacement() {
  if (!replacementVisible.value || !canFillInputs.value) return
  await run(async current => {
    const query = replacementKeyword.value.trim()
    resetSearch()
    const found = canPreviewInputs.value
      ? await searchQuoteBomPreviewReplacements(props.previewContext.itemId, props.previewContext.accountingMonth, query)
      : await searchTechnicalBomReplacements(props.productId, query)
    if (!current() || !replacementVisible.value) return
    const comparable = value => String(value || '').trim().toUpperCase()
    const byCode = found.filter(row => comparable(row.code) === comparable(query))
    const exact = byCode.length ? byCode : found.filter(row => comparable(row.model) === comparable(query))
    const row = replacementRow.value
    if (partAction.value === 'REPLACE' && found.length === 1 && exact.length === 1 && exact[0].unit === row.unit) {
      await applyPart({ materialCode: exact[0].code, attribute: exact[0].attribute, quantity: row.quantity }, current)
    } else {
      replacementMatches.value = found
      replacementSearched.value = true
    }
  })
}
async function inspectReplacement(item) {
  if (!canFillInputs.value || !replacementVisible.value || partAction.value !== 'REPLACE') return
  await run(async current => {
    partPreview.value = null
    const row = replacementRow.value
    const path = row.hierarchy
    // 换单位时仅按一个母件试读下级，不把试算值用于保存。
    const quantity = item.unit === row.unit ? row.quantity : '1'
    const body = changeReference(referenceInputs(), { action: 'REPLACE', path, materialCode: item.code, quantity })
    const result = await checkBranch(body)
    if (!current()) return
    const children = result.rows.filter(row => row.hierarchy.startsWith(path + '.')
      && row.hierarchy.lastIndexOf('.') === path.length)
    partPreview.value = { code: item.code, children }
  })
}
async function acceptPart(value) {
  if (!canFillInputs.value || !replacementVisible.value) return
  await run(current => applyPart(value, current))
}
async function applyPart(value, current) {
  const row = replacementRow.value
  if (partAction.value === 'REPLACE' && value.materialCode === row.materialCode &&
      !edits.value?.[row.hierarchy]?.manual && value.quantity === row.quantity) {
    replacementPath.value = row.hierarchy
    closePart()
    return
  }
  const applied = await changeBranch({ ...value, action: partAction.value, path: row.hierarchy }, current)
  if (applied && partAction.value === 'REPLACE') replacementPath.value = value.manual ? '' : row.hierarchy
  if (applied && partAction.value === 'ADD' && !row.hierarchy) replacementPath.value = ''
}
async function removePart(row) {
  if (!canFillInputs.value || busy.value || mode.value !== 'REFERENCE') return
  const count = descendantCount(row)
  const message = '删除 ' + row.hierarchy + ' ' + row.name + (count ? ' 和它的 ' + count + ' 行下级' : '') + '？'
  const active = generation
  try {
    await ElMessageBox.confirm(message, '删除 BOM 明细', { confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning' })
  } catch { return }
  if (generation === active) await run(async current => {
    const removed = await changeBranch({ action: 'REMOVE', path: row.hierarchy }, current)
    if (removed && replacementPath.value === row.hierarchy) replacementPath.value = ''
  })
}
async function checkBranch(body) {
  const result = canPreviewInputs.value
    ? await checkQuoteBomPreviewReference(props.previewContext.itemId, props.previewContext.accountingMonth, body)
    : await checkTechnicalBomReference(props.productId, body)
  if (result.issues?.length) throw Error(result.issues.map(issue => issue.message).join('，'))
  return result
}
async function changeBranch(change, current) {
  const body = changeReference(referenceInputs(), change, rows.value.map(row => row.hierarchy))
  // 删除、手填件和采购件没有待展开的下级。用量已经完整，保存接口仍会重建整树并校验。
  if (editable.value && (change.action === 'REMOVE' || change.manual || change.attribute === '采购件')) {
    return persist(current, { referenceDraft: body })
  }
  const result = await checkBranch(body)
  if (!current()) return
  if (editable.value) {
    // 只在保存成功后替换正在编辑的树，校验冲突时保留原行和窗口中的手填内容。
    const quantities = referenceQuantities(result.rows.map(row => ({ ...row, quantity: technicalBomQuantity(row.quantity) })))
    return persist(current, { referenceDraft: { ...body, quantities } })
  }
  edits.value = body.edits || null
  replacements.value = body.replacements || {}
  applyPreview(result)
  closePart()
  return true
}
async function checkInputs() {
  if (!canPreviewInputs.value || mode.value !== 'REFERENCE' || !reference.value) return
  previewChecked.value = false
  await run(async current => {
    const result = await checkQuoteBomPreviewReference(props.previewContext.itemId, props.previewContext.accountingMonth, referenceInputs())
    if (current()) { issues.value = result.issues || []; previewChecked.value = true }
  })
}
const canSave = computed(() => editable.value && !busy.value && rows.value.length > 0 && !issues.value.length && (mode.value === 'REFERENCE' ? !!reference.value : !!file.value))
function editQuantity(row, value) {
  row.quantity = value
  changed()
}
async function saveQuantity() {
  if (editable.value && mode.value === 'REFERENCE' && !saved.value) await save()
}
function openDecision(row, kind) {
  if (!editable.value || !saved.value || busy.value) return
  error.value = ''
  decision.value = { row, kind }
}
function closeDecision() { decision.value = null; error.value = '' }
async function acceptDecision(change) {
  if (!editable.value || busy.value || !saved.value) return
  await run(current => persist(current, change))
}
async function retryCheck() {
  if (editable.value && saved.value) await run(current => persist(current))
}
function saveBody({ path, selection, material, reset, referenceDraft } = {}) {
  const body = { expectedVersion: snapshot.value.rowVersion, entryMode: mode.value }
  if (mode.value === 'REFERENCE') Object.assign(body, referenceDraft || referenceInputs())
  else {
    body.fileSha256 = file.value.sha256
    const selected = uploadSelections(nodes.value, selection && path, selection, file.value.excluded)
    if (reset) delete selected[reset]
    if (Object.keys(selected).length) body.selections = selected
  }
  if (material) body.materials = { [path]: material }
  return body
}
async function chooseRecovery(choice) {
  if (!editable.value || busy.value || !saved.value) return
  await run(current => persist(current, { recovery: choice }))
}
async function persist(current, change, next = false) {
  const result = change?.recovery
    ? await saveTechnicalBomRecovery(props.productId, { ...change.recovery, expectedVersion: snapshot.value.rowVersion })
    : await saveTechnicalBom(props.productId, saveBody(change))
  if (!current()) return false
  if (!result?.bom?.nodes?.length) throw Error('未收到已保存的 BOM，请刷新核对')
  install(result)
  emit('saved', { ...result, expectedVersion: result.rowVersion, next })
  return true
}
async function save(next = false) {
  if (!canSave.value) return false
  if (recoveryDirty.value) {
    const recovery = recoverySection.value?.currentChoice()
    if (!recovery) { recoverySection.value?.focusPending(); return false }
    let completed = false
    await run(async current => { completed = await persist(current, { recovery }, next) })
    return completed
  }
  if (saved.value) { if (next) emit('saved', { ...snapshot.value, next }); return true }
  let completed = false
  await run(async current => { completed = await persist(current, undefined, next) })
  return completed
}
function getPreviewInputs() {
  // 已保存时以服务端同一份树为准，禁止将派生的用料子行作为新输入回传。
  if (saved.value || !rows.value.length) return {}
  if (mode.value === 'REFERENCE' && reference.value) return { bomReference: referenceInputs() }
  return {}
}
defineExpose({ getPreviewInputs, save, canSave })
onBeforeUnmount(() => { generation++ })
</script>

<style scoped>
.source-actions,.reference-line { display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:12px 0 16px; }
.source-actions .el-button { margin-left:0; }
.populated { display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;column-gap:20px; }
.populated > * { grid-column:1 / -1;min-width:0; }
.populated > .source-actions { grid-column:1;margin:0; }
.populated > .workbook-panel,.populated > .reference-line {
  grid-column:2;margin:0;padding:0 0 0 18px;border:0;border-left:1px solid #dfe5ee;border-radius:0;background:none;
}
.populated :deep(.workbook-panel p) { display:none; }
.populated .bom-source { margin:12px 0 0; }
@media(max-width:960px) {
  .populated { display:block; }
  .populated > .workbook-panel,.populated > .reference-line { border:0;padding:0;margin-top:10px; }
}
.reference-line { padding:12px 16px;border:1px solid #dfe5ee;border-radius:5px; }
.reference-line .el-input { max-width:360px; }
.reference-table { margin-top:16px; }
.hint { color:#778396;font-size:13px;line-height:1.7; }
.bom-source { display:flex; flex-wrap:wrap; align-items:baseline; gap:4px 8px; margin:12px 0; font-size:13px; color:#4d6478; line-height:1.65; }
.populated > .bom-source { margin-block:12px 8px; }
.source-versions { margin-right:auto; }
.source-versions summary { color:#12668b; cursor:pointer; }
.source-versions[open] span { display:block; margin:3px 0; }
.recovery-jump {
  display:flex; flex-wrap:wrap; gap:4px 10px; align-items:baseline; width:100%;
  margin:0 0 12px; padding:9px 14px; text-align:left; cursor:pointer; font:inherit;
  font-size:13px; line-height:1.6; font-variant-numeric:tabular-nums;
  border:1px solid #c7dce6; border-left:3px solid #12668b; border-radius:4px;
  color:#17364e; background:#f2f8fb;
}
.recovery-jump b { color:#8f500d; }
.recovery-jump span { flex:1 1 240px; overflow-wrap:anywhere; }
.recovery-jump strong { margin-left:auto; color:#12668b; }
.recovery-jump:disabled { cursor:wait; }
.recovery-jump:enabled:hover { background:#eaf4f8; border-color:#12668b; }
.recovery-jump:focus-visible, .source-versions summary:focus-visible { outline:2px solid #12668b; outline-offset:2px; }
.product-inputs { display:grid;grid-template-columns:repeat(4,1fr);gap:16px; }
.product-inputs .el-form-item { margin-bottom:8px; }
.excluded-parts { margin:12px 0;max-height:128px;overflow:auto;color:#536780;line-height:1.7;font-size:13px; }
.issues { max-height:180px;overflow:auto;padding-left:20px; }
.el-alert { margin:12px 0; }
@media(max-width:800px) { .product-inputs { grid-template-columns:repeat(2,1fr); } }
</style>
