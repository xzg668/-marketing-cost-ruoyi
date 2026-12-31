<template>
  <section v-loading="loading" class="package-form">
    <template v-if="workspace">
      <el-radio-group v-if="!financeAdjustment && (canEdit || previewData)" v-model="mode" :disabled="busy" aria-label="包装录入方式" class="package-modes">
        <el-radio-button value="REFERENCE">参考整套包装</el-radio-button>
        <el-radio-button value="UPLOAD">上传包装表</el-radio-button>
        <el-radio-button value="MANUAL">自行录入</el-radio-button>
        <el-radio-button value="DIRECT_AMOUNT">直接填写</el-radio-button>
      </el-radio-group>
      <p v-else-if="!financeAdjustment" class="hint">{{ modeLabels[mode] }} · 只读</p>

      <div v-if="mode === 'DIRECT_AMOUNT'" class="parent-quantity">
        <label for="direct-package-amount">包装费用（元／件） <em>*</em></label>
        <input id="direct-package-amount" v-model.trim="form.directAmount" inputmode="decimal"
          :disabled="!canEdit || busy" placeholder="请填写每件产品的包装费用" />
      </div>
      <template v-else>
        <TechnicalMaterialUpload v-if="canEdit && mode === 'UPLOAD' && (!financeAdjustment || showCosts)" type="PACKAGE"
          :adjustment="financeAdjustment" :disabled="busy" :has-entries="Boolean(form.items.length)" :import-file="importFile">
          <template v-if="showCosts">
            <el-button :disabled="busy || costs.invalid > 0 || priceLoading" :loading="downloading" @click="downloadCosts">下载包装费用明细</el-button>
            <label class="upload-base">母件底数
              <input v-model.trim="form.parentBaseQuantity" inputmode="decimal" aria-label="本次母件底数" :disabled="busy" />
              件
            </label>
          </template>
          <template #instructions>
            <template v-if="financeAdjustment">请上传本产品的「包装费用明细」，可调整底数、用量和单价，仍由原办理人提交审批。</template>
            <template v-else>母件底数、子件原始用量必填。料号为空或填「/」时，请填名称、型号／图号和单位，按型号／图号查价。也可上传「包装费用明细」。</template>
            <template v-if="showCosts">请核对 H 列单价后保存。本单包装补录价经确认后生效，无需在「价格」重复填写。</template>
          </template>
        </TechnicalMaterialUpload>
        <details v-if="mode === 'UPLOAD' && form.adjustments?.length" class="quantity-adjustments">
          <summary>{{ form.adjustments.length }} 处数值已四舍五入至 8 位小数，点击核对</summary>
          <div v-for="entry in form.adjustments" :key="entry.line + entry.column">
            第 {{ entry.line }} 行「{{ entry.column }}」{{ entry.value }} → {{ entry.rounded }}
          </div>
        </details>
        <template v-if="mode === 'REFERENCE' && (canEdit || previewData)">
          <div class="search-bar">
            <el-input v-model="keyword" :disabled="!canEdit || busy" placeholder="成品料号 / 型号 / 规格 / 包装组件码" clearable @keyup.enter="searchReferences" />
            <el-button :loading="searching" :disabled="!canEdit || busy" @click="searchReferences">查询包装</el-button>
          </div>
          <el-table v-if="searched" :data="components" row-key="key" border class="package-components">
            <el-table-column prop="materialNo" label="包装组件码" min-width="160" />
            <el-table-column prop="name" label="名称" min-width="140" />
            <el-table-column label="型号／BOM 版本" min-width="170">
              <template #default="{ row }">{{ row.model || '—' }} · {{ row.sources[0]?.evidence.bomVersion || '—' }}</template>
            </el-table-column>
            <el-table-column prop="childCount" label="子件数" width="85" />
            <el-table-column label="操作" width="85"><template #default="{ row }"><el-button link type="primary" @click="selectComponent(row)">选择</el-button></template></el-table-column>
            <template #empty><el-empty description="没有找到适用包装，请更换查询条件" /></template>
          </el-table>
          <div v-if="selectedComponent && selectedComponent.sources.length > 1" class="source-select">
            <label>来源成品</label>
            <el-select :model-value="form.source?.parentNodeId" placeholder="请选择来源成品及母件底数" @change="selectSourceById">
              <el-option v-for="source in selectedComponent.sources" :key="source.evidence.parentNodeId"
                :value="source.evidence.parentNodeId" :label="`${source.evidence.topProductCode} · 母件底数 ${source.evidence.parentBaseQuantity ?? '未提供'}`" />
            </el-select>
          </div>
        </template>

        <div v-if="form.source" class="source-note">
          <b>{{ form.source.parentMaterialNo }} {{ form.source.parentName }}</b>
          <span>来源成品：{{ form.source.topProductCode }} {{ form.source.topProductModel || '' }}</span>
          <span>BOM {{ form.source.bomVersion || '未提供版本号' }}</span>
          <span>来源母件底数：<strong>{{ form.source.parentBaseQuantity ?? '未提供，请核实后填写' }}</strong></span>
        </div>
        <div v-if="mode === 'UPLOAD' && !showCosts && form.parentBaseQuantity" class="parent-quantity">
          <span>模板带入的母件底数</span>
          <strong>{{ form.parentBaseQuantity }}</strong>
          <span>件产品</span>
        </div>
        <div v-else-if="mode !== 'UPLOAD'" class="parent-quantity">
          <label for="package-parent-base-quantity">本次母件底数 <em>*</em></label>
          <input id="package-parent-base-quantity" v-model="form.parentBaseQuantity" aria-label="本次母件底数" type="number" step="any" min="0" :disabled="!canEdit || busy" placeholder="请填写" />
          <span>件产品</span>
        </div>
        <p v-if="mode !== 'UPLOAD'" class="hint">每产品子件用量＝子件原始用量 ÷ 母件底数。例如这批包装供 150 件产品使用，母件底数填 150；纸箱、垫板等填写这批包装的总用量。</p>
        <el-alert v-if="legacyPackaging" type="info" :closable="false"
          :title="canEdit ? '旧稿未保存母件底数，请重新选择参考包装或核实底数与子件原始用量后保存。' : '历史版本按当时保存的用量口径展示，未改写历史成本。'" />
        <div v-if="(canEdit || previewData) && mode === 'MANUAL'" class="row-actions">
          <el-button :disabled="!canEdit || busy" @click="childDialog = true">选择已有包装子件</el-button>
          <el-button :disabled="!canEdit || busy" @click="form.items.push(packageRow())">新增包装子件</el-button>
        </div>
        <div class="table-scroll">
          <table class="package-items" :class="{ 'upload-costs': showCosts }">
            <thead><tr><th>子件料号</th><th>名称 <em v-if="mode !== 'UPLOAD'">*</em></th><th>型号／图号</th><th v-if="showSpec">规格</th><th>子件原始用量 <em>*</em></th><th>单位 <em v-if="mode !== 'UPLOAD'">*</em></th><th>每产品用量</th><th v-if="canEdit">本月单价</th><th v-if="showCosts">单件金额（元）</th><th v-if="canEdit && mode !== 'UPLOAD'">操作</th></tr></thead>
            <tbody>
              <tr v-for="(row, index) in form.items" :key="row.sourceNodeId ? `source-${row.sourceParentNodeId}-${row.sourceNodeId}` : `manual-${index}`">
                <td>
                  <template v-if="canEdit && mode === 'MANUAL'">
                    <input :value="row.fromMaterialMaster ? row.componentMaterialNo : row.typedCode" :aria-label="`第${index + 1}行子件料号`"
                      :disabled="busy" maxlength="64" placeholder="输入料号" @input="typeCode(row, $event.target.value)"
                      @change="resolveCode(row)" @keydown.enter.prevent="resolveCode(row)" />
                    <small v-if="row.codeIssue" role="status">{{ row.codeIssue }}</small>
                  </template>
                  <span v-else>{{ packageCode(row) || '—' }}</span>
                </td>
                <td><input v-if="canEdit && mode !== 'UPLOAD' && !hasSource(row)" v-model="row.componentName" :aria-label="`第${index + 1}行名称`" :disabled="!canEdit || busy" maxlength="255" /><span v-else>{{ row.componentName || '未提供' }}</span></td>
                <td><input v-if="canEdit && mode !== 'UPLOAD' && !hasSource(row)" v-model="row.componentModel" :aria-label="`第${index + 1}行型号`" :disabled="!canEdit || busy" maxlength="64" placeholder="型号即料号" /><span v-else>{{ row.componentModel || '未提供' }}</span></td>
                <td v-if="showSpec"><input v-if="canEdit && mode !== 'UPLOAD' && !hasSource(row)" v-model="row.componentSpec" :aria-label="`第${index + 1}行规格`" :disabled="!canEdit || busy" maxlength="255" /><span v-else>{{ row.componentSpec || '未提供' }}</span></td>
                <td class="quantity-column"><input v-if="showCosts" v-model.trim="row.quantity" :aria-label="`第${index + 1}行子件用量`" inputmode="decimal" :disabled="busy" />
                  <input v-else v-model="row.quantity" :aria-label="`第${index + 1}行子件用量`" type="number" step="any" min="0" :disabled="!canEdit || busy" /></td>
                <td class="unit-column"><input v-if="canEdit && mode !== 'UPLOAD' && !hasSource(row)" v-model="row.unit" :aria-label="`第${index + 1}行单位`" :disabled="!canEdit || busy" maxlength="32" placeholder="如只、张" /><span v-else>{{ row.unit || '未提供' }}</span></td>
                <td class="usage-column">{{ showCosts ? display(costs.rows[index].perProduct) : totalQuantity(row) }}</td>
                <template v-if="showCosts">
                  <td class="price-column">
                    <input v-if="costs.rows[index].systemPrice" class="system-price" readonly
                      :value="costs.rows[index].price" :aria-label="`第${index + 1}行本月单价`" />
                    <template v-else>
                      <input :value="editing === row ? row.confirmedUnitPrice : costs.rows[index].price"
                        inputmode="decimal" :aria-label="`第${index + 1}行本月单价`" :disabled="busy || !costs.rows[index].canEnter"
                        :placeholder="costs.rows[index].automatic.message" :class="{ adjusted: costs.rows[index].edited }"
                        @input="editing = row; row.confirmedUnitPrice = $event.target.value.trim()" @blur="editing = null" />
                    </template>
                  </td>
                  <td class="line-cost">
                    <span v-if="costs.rows[index].amount != null">{{ display(costs.rows[index].amount, 6) }}</span>
                    <span v-else class="missing-cost" :title="costs.rows[index].automatic.message">{{ costs.rows[index].badInput ? '请核对数值' : costs.rows[index].automatic.message }}</span>
                  </td>
                </template>
                <td v-else-if="canEdit">{{ priceLabel(row) }}</td>
                <td v-if="canEdit && mode !== 'UPLOAD'"><el-button link type="danger" :disabled="!canEdit || busy" @click="form.items.splice(index, 1)">删除</el-button></td>
              </tr>
              <tr v-if="!form.items.length"><td :colspan="canEdit ? mode === 'UPLOAD' ? 8 : 9 : 7" class="empty">{{ canEdit ? emptyDetail : '暂无已保存包装明细' }}</td></tr>
            </tbody>
            <tfoot v-if="showCosts">
              <tr>
                <td :colspan="showSpec ? 8 : 7">
                  <span v-if="costs.invalid" class="missing-cost">请填写大于 0 的数值，最多 12 位整数、8 位小数</span>
                  <span v-else-if="costs.missing && !priceLoading" class="missing-cost">{{ costs.missing }} 项待核实单价</span>
                  包装费合计（元／件）
                </td>
                <td aria-live="polite">{{ costs.total == null ? priceLoading && !costs.invalid ? '查价中' : '待补齐' : display(costs.total, 6) }}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <el-alert v-if="canEdit && priceIssues.length" type="warning" :closable="false" :title="priceIssues.join('；')" />
      </template>
      <el-alert v-if="!showCosts && workspace.issues.length && (mode !== 'DIRECT_AMOUNT' || workspace.packaging?.entryMode === mode)"
        type="warning" :closable="false" :title="workspace.issues.join('；')" />
    </template>
    <el-dialog v-model="childDialog" title="选择已有包装子件" width="980px" append-to-body>
      <div class="search-bar"><el-input v-model="childKeyword" placeholder="子件料号 / 型号 / 规格" @keyup.enter="searchChildren" /><el-button :loading="searchingChildren" @click="searchChildren">查询子件</el-button></div>
      <el-table :data="childOptions" empty-text="暂无匹配料品" border class="child-options">
        <el-table-column prop="materialNo" label="子件料号" min-width="140" />
        <el-table-column prop="name" label="名称" min-width="110" />
        <el-table-column prop="model" label="型号／图号" min-width="130" />
        <el-table-column prop="specification" label="规格" min-width="120" />
        <el-table-column prop="unit" label="单位" width="85" />
        <el-table-column label="操作" width="70"><template #default="{ row }"><el-button link type="primary" @click="selectChild(row)">选择</el-button></template></el-table-column>
      </el-table>
      <template #footer><el-button @click="childDialog = false">取消</el-button></template>
    </el-dialog>
  </section>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { fetchTechnicalDataPackage, fetchTechnicalDataPackageReferences, fetchTechnicalDataPackageMaterials, previewTechnicalData, previewPackagePrices, saveTechnicalDataPackage } from '../../api/technicalDataTasks'
import { packageCostSummary } from '../../utils/technicalPackageCost.js'
import { emptyPackage, packagePayload, packageRow, packageSourceRow, packageQuantityPerProduct, packagePriceForDemand, packageImportedPrice, restorePackageItems } from '../../utils/technicalDataPackage'
import TechnicalMaterialUpload from './TechnicalMaterialUpload.vue'
import { exactPackageMaterial, packageMasterRow, readMaterialWorkbook } from '../../utils/technicalMaterialWorkbook.js'
import { showErrorOnce } from '../../utils/errorHandler'

const props = defineProps({ productId: Number, quoteItemId: Number, oaNo: String, month: String, product: String, financeAdjustment: Boolean, editable: Boolean, trial: Boolean, versionId: Number, previewData: Object, priceInspection: Object })
const emit = defineEmits(['dirty', 'busy', 'saved'])
const workspace = ref(null), loading = ref(false), saving = ref(false), searching = ref(false)
const modeLabels = { MANUAL: '自行录入', REFERENCE: '参考整套包装', UPLOAD: '上传包装表', DIRECT_AMOUNT: '直接填写' }
const emptyDetail = computed(() => ({ MANUAL: '选择已有包装子件或新增子件', REFERENCE: '查询并选择参考包装', UPLOAD: '上传后在此核对包装明细' })[mode.value])
const mode = ref('MANUAL'), buffers = reactive({
  MANUAL: emptyPackage(), REFERENCE: emptyPackage(), UPLOAD: emptyPackage(), DIRECT_AMOUNT: { directAmount: '' },
})
const savedInput = ref('')
const keyword = ref(''), components = ref([]), searched = ref(false), selectedComponent = ref(null)
const childDialog = ref(false), childKeyword = ref(''), childOptions = ref([]), searchingChildren = ref(false)
const form = computed(() => buffers[mode.value])
const inputKey = computed(() => JSON.stringify([mode.value, form.value]))
const legacyPackaging = computed(() => workspace.value?.packaging?.entryMode && workspace.value.packaging.quantityBasis !== 'PACKAGE_PARENT')
const canEdit = computed(() => !props.previewData && (props.trial && workspace.value && !workspace.value.historical || props.editable && workspace.value?.editable))
const busy = computed(() => loading.value || saving.value || searching.value || searchingChildren.value)
watch(busy, value => emit('busy', value))

const priceRows = ref(new Map()), priceIssues = ref([]), checkingPrices = ref(false)
const hasSource = row => row.fromMaterialMaster || row.uploadedCode || row.sourceNodeId != null
const packageCode = row => String((hasSource(row) ? row.componentMaterialNo : row.componentModel) || '').trim()
const codesKey = computed(() => JSON.stringify([...new Set((form.value.items ?? []).map(packageCode).filter(Boolean))].sort()))
watch([canEdit, () => props.productId, codesKey, () => props.priceInspection !== undefined], ([editable, productId, key, inspected], _, onCleanup) => {
  priceRows.value = new Map()
  priceIssues.value = []
  const codes = JSON.parse(key)
  checkingPrices.value = Boolean(!inspected && editable && productId && codes.length)
  if (!checkingPrices.value) return
  let current = true
  const timer = setTimeout(async () => {
    try {
      const result = await previewPackagePrices(productId, codes)
      if (!current) return
      priceRows.value = new Map(result.items.map(item => [item.materialNo, item]))
      priceIssues.value = result.issues
    } catch (error) {
      if (current) priceIssues.value = [error?.message || '包装价格查询失败，请重新检查']
    } finally {
      if (current) checkingPrices.value = false
    }
  }, 250)
  onCleanup(() => { current = false; clearTimeout(timer) })
}, { immediate: true })

const downloading = ref(false), editing = ref(null)
const showCosts = computed(() => canEdit.value && mode.value === 'UPLOAD' && form.value.items.length > 0)
const showSpec = computed(() => !showCosts.value || form.value.items.some(row => row.componentSpec))
const priceLoading = computed(() => checkingPrices.value || props.priceInspection?.checking || props.priceInspection?.pending)
const display = (n, digits = 8) => n == null ? '—' : n.toLocaleString('zh-CN', { useGrouping: false, minimumFractionDigits: digits === 6 ? 2 : 0, maximumFractionDigits: digits })

function matchingPrice(row, inspection = props.priceInspection) {
  const code = packageCode(row)
  if (inspection === undefined) return priceRows.value.get(code)
  const specification = String(row.componentSpec || row.componentModel || '').trim()
  const matching = inspection.demands.filter(item => item.input.purpose === 'PACKAGE'
    && (item.input.materialCode ? item.input.materialCode === code
      : !row.fromMaterialMaster && !row.uploadedCode && item.input.specification === specification)
    && item.input.unit === String(row.unit || '').trim())
  if (matching.length === 1) return matching[0]
  const exact = matching.filter(item => String(item.input.specification || '').trim() === String(row.componentSpec || '').trim())
  return exact.length === 1 ? exact[0] : null
}
function automaticPrice(row) {
  if (props.priceInspection?.error || priceIssues.value.length) return { message: '查价失败' }
  const item = matchingPrice(row)
  if (priceLoading.value && !item) return { message: '查价中' }
  return packagePriceForDemand(item)
}
const costs = computed(() => packageCostSummary(form.value, automaticPrice))
const payload = computed(() => packagePayload(mode.value, form.value, workspace.value.expectedVersion,
  showCosts.value ? costs.value.rows : undefined))
// 上次保存后系统价可能已补齐。试算和保存同时去掉旧手填价，查看和下载不写草稿。
const hasReplacedPrice = computed(() => showCosts.value && costs.value.rows.some(item => item.systemPrice && item.row.confirmedUnitPrice))
watch([inputKey, hasReplacedPrice], ([key, replaced]) => emit('dirty', replaced || key !== savedInput.value))
async function downloadCosts() {
  if (downloading.value || !showCosts.value || costs.value.invalid || priceLoading.value) return
  downloading.value = true
  try {
    const { downloadPackageCosts } = await import('../../utils/technicalPackageCostWorkbook.js')
    await downloadPackageCosts({ summary: costs.value, base: form.value.parentBaseQuantity,
      oaNo: props.oaNo, product: props.product, month: props.month })
  } catch (error) { showErrorOnce(error, '包装费用明细下载失败') }
  finally { downloading.value = false }
}

function priceLabel(row) {
  if (props.priceInspection !== undefined) {
    const inspection = props.priceInspection
    if (inspection.error) return '查价失败，请重新检查'
    if (inspection.checking) return '查价中'
    if (inspection.pending) return '填写完成后检查'
    const item = matchingPrice(row)
    if (!item) return '待核实'
    if (item.status === 'AVAILABLE') return `${item.unitPrice} 元/${item.input.unit}`
    if (item.status === 'MISSING') return '缺价格'
    return item.message || '待核实'
  }
  const code = packageCode(row)
  if (!code) return '待填料号'
  if (checkingPrices.value) return '查价中'
  const item = priceRows.value.get(code)
  if (item?.status === 'AVAILABLE') return `${item.unitPrice} 元/${item.unit}`
  if (item?.status === 'MISSING') return '缺价格'
  return item?.message || '待核实'
}

function restore(data, initial = false) {
  workspace.value = data
  const entryMode = data.packaging?.entryMode
  const savedMode = Object.hasOwn(modeLabels, entryMode) ? entryMode : 'MANUAL'
  if (initial) {
    buffers.MANUAL = emptyPackage(); buffers.REFERENCE = emptyPackage(); buffers.UPLOAD = emptyPackage()
    buffers.DIRECT_AMOUNT = { directAmount: '' }
    mode.value = savedMode
  }
  buffers[savedMode] = savedMode === 'DIRECT_AMOUNT'
    ? { directAmount: String(data.packaging.directAmount ?? '') }
    : {
      parentBaseQuantity: data.packaging?.parentBaseQuantity == null ? '' : String(data.packaging.parentBaseQuantity),
      source: data.packaging?.source ?? null, items: data.items.map(packageRow),
    }
  savedInput.value = JSON.stringify([savedMode, buffers[savedMode]])
  emit('dirty', inputKey.value !== savedInput.value)
}
watch(() => [props.productId, props.versionId, props.previewData], async () => {
  loading.value = true
  try { restore(props.previewData || await fetchTechnicalDataPackage(props.productId, props.versionId), true) }
  catch (error) { showErrorOnce(error, '包装资料加载失败') }
  finally { loading.value = false }
}, { immediate: true })

async function searchReferences() {
  if (!canEdit.value) return
  if (!keyword.value.trim()) return ElMessage.warning('请输入查询条件')
  searching.value = true
  try {
    const found = await fetchTechnicalDataPackageReferences(props.productId, keyword.value.trim())
    components.value = found.components; selectedComponent.value = null; buffers.REFERENCE = emptyPackage(); searched.value = true
    if (components.value.length === 1) selectComponent(components.value[0])
  }
  catch (error) { showErrorOnce(error, '包装查询失败') }
  finally { searching.value = false }
}
function selectComponent(component) {
  selectedComponent.value = component; buffers.REFERENCE = emptyPackage()
  if (component.sources.length === 1) selectSource(component.sources[0])
  else {
    const bases = component.sources.map(source => source.evidence.parentBaseQuantity)
    if (bases.length && bases.every(base => Number.isFinite(Number(base)) && Number(base) > 0 && Number(base) === Number(bases[0]))) {
      buffers.REFERENCE.parentBaseQuantity = String(Number(bases[0]))
    }
  }
}
function selectSourceById(id) { selectSource(selectedComponent.value.sources.find(source => source.evidence.parentNodeId === id)) }
function selectSource(source) {
  buffers.REFERENCE = {
    parentBaseQuantity: source.evidence.parentBaseQuantity == null ? '' : String(source.evidence.parentBaseQuantity),
    source: source.evidence, items: source.children.map(child => packageSourceRow(source.evidence, child)) }
}
async function searchChildren() {
  if (!canEdit.value || searchingChildren.value) return
  if (!childKeyword.value.trim()) return ElMessage.warning('请输入子件查询条件')
  searchingChildren.value = true; childOptions.value = []
  try { childOptions.value = await fetchTechnicalDataPackageMaterials(props.productId, childKeyword.value.trim()) }
  catch (error) { showErrorOnce(error, '包装子件查询失败') }
  finally { searchingChildren.value = false }
}
function selectChild(option) {
  if (buffers.MANUAL.items.some(row => hasSource(row) && row.componentMaterialNo === option.materialNo)) {
    return ElMessage.warning('该子件已选入')
  }
  buffers.MANUAL.items.push(packageMasterRow(option))
  childDialog.value = false
}
function typeCode(row, value) {
  if (row.fromMaterialMaster) Object.assign(row, packageRow(), { quantity: row.quantity, remark: row.remark })
  row.typedCode = value
  row.codeIssue = value.trim() ? '请确认料号后带出档案' : ''
}
async function resolveCode(row) {
  const code = row.typedCode?.trim(), productId = props.productId
  if (!code || row.fromMaterialMaster) return
  const current = () => props.productId === productId && buffers.MANUAL.items.includes(row) && row.typedCode?.trim() === code
  try {
    const material = await exactPackageMaterial(value => fetchTechnicalDataPackageMaterials(productId, value), code)
    if (current()) Object.assign(row, packageMasterRow(material), { quantity: row.quantity, remark: row.remark, typedCode: '', codeIssue: '' })
  } catch (error) {
    if (current()) row.codeIssue = error.message || '子件查询失败'
  }
}
async function importCosts(imported, productId, expectedVersion) {
  const lines = restorePackageItems(imported, form.value.items, props.financeAdjustment)
  const { reportLines, ...data } = imported
  data.items = lines.map(({ item }) => ({ ...item, confirmedUnitPrice: '', uploadedUnitPrice: '' }))
  if (!lines.some(({ item }) => item.confirmedUnitPrice || item.uploadedUnitPrice)) return data
  const result = await previewTechnicalData(props.quoteItemId, {
    productId, accountingMonth: props.month, expectedProductVersion: expectedVersion,
    inputs: { packaging: packagePayload('UPLOAD', data, expectedVersion) },
  })
  const inspection = { demands: result.priceDemands }
  lines.forEach(({ item, report }, index) => {
    const automatic = packagePriceForDemand(matchingPrice(item, inspection))
    const field = automatic.unitPrice == null ? 'confirmedUnitPrice' : 'uploadedUnitPrice'
    data.items[index][field] = packageImportedPrice(item.uploadedUnitPrice || item.confirmedUnitPrice, report, automatic)
  })
  return data
}
async function importFile(file) {
  if (!canEdit.value || mode.value !== 'UPLOAD' || busy.value) return
  const productId = props.productId, original = workspace.value
  const isCurrent = () => productId === props.productId && workspace.value === original && canEdit.value
  saving.value = true
  try {
    const imported = await readMaterialWorkbook('PACKAGE', file, code => fetchTechnicalDataPackageMaterials(productId, code), props)
    if (!isCurrent()) throw new Error('产品已切换，请重新导入')
    const next = imported.reportLines ? await importCosts(imported, productId, original.expectedVersion) : imported
    if (!isCurrent()) throw new Error('产品已切换，请重新导入')
    buffers.UPLOAD = next
    ElMessage.success(`已读取 ${next.items.length} 条包装明细，核对后请保存`)
  } finally { saving.value = false }
}
async function save(next) {
  if (props.trial) return
  if (!canEdit.value || busy.value) return
  if (mode.value === 'REFERENCE' && (!form.value.source?.parentNodeId || !form.value.source?.fingerprint)) {
    return ElMessage.warning(selectedComponent.value
      ? '请先选择来源成品，系统会自动带出母件底数和包装子件'
      : '请先查询并选择包装来源，系统会自动带出母件底数和包装子件')
  }
  saving.value = true
  try {
    if (showCosts.value && costs.value.invalid) return ElMessage.warning('请核对母件底数、原始用量和手填单价')
    if (mode.value === 'MANUAL') {
      const unresolved = form.value.items.filter(row => row.typedCode?.trim())
      await Promise.all(unresolved.map(resolveCode))
      const failed = unresolved.find(row => !row.fromMaterialMaster)
      if (failed) throw new Error(failed.codeIssue || '请核实子件料号')
    }
    const data = await saveTechnicalDataPackage(props.productId, payload.value)
    restore(data)
    ElMessage.success(data.issues.length ? '草稿已保存，请补齐提示内容后提交' : '包装资料已保存')
    emit('saved', { next: next && !data.issues.length })
  } catch (error) { showErrorOnce(error, '包装保存失败，本次输入已保留') }
  finally { saving.value = false }
}
function totalQuantity(row) {
  if (!canEdit.value && legacyPackaging.value) {
    return workspace.value.items.find(item => item.lineNo === row.lineNo)?.quantityPerProduct ?? '—'
  }
  return packageQuantityPerProduct(form.value, row) ?? '—'
}

// The workbench owns the shared footer; validation and saving stay in this form.
defineExpose({ showsPackageCosts: showCosts, getPreviewInputs: () => ({ packaging: payload.value }), save, canSave: computed(() => !props.trial && canEdit.value && !busy.value && (mode.value !== 'UPLOAD' || form.value.items.length > 0)) })
</script>

<style scoped>
.upload-base { display:flex; align-items:center; gap:8px; margin-left:auto; font-size:14px }
.package-form .upload-base input { width:112px; padding:6px 9px; text-align:right; background:white }
.package-items.upload-costs { min-width:1080px; font-variant-numeric:tabular-nums }
.package-items.upload-costs th:nth-last-child(-n+5), .package-items.upload-costs td:nth-last-child(-n+5), .upload-costs input { text-align:right }
.package-items.upload-costs th:nth-last-child(4), .package-items.upload-costs .unit-column { text-align:center }
.package-items.upload-costs td { padding:7px 9px; overflow-wrap:anywhere }
.package-items.upload-costs th { white-space:nowrap; padding:10px 9px }
.upload-costs .quantity-column, .upload-costs .price-column { width:137px }
.upload-costs .usage-column, .upload-costs .line-cost { min-width:116px }
.upload-costs tbody td:first-child { min-width:125px }
.upload-costs tbody tr:hover { background:#f7fafc }
.package-form .upload-costs input { padding:7px 8px; background:white }
.package-form .upload-costs .adjusted { color:#105e8e; border-color:#74abc9; background:#f4faff }
.package-form input.system-price { min-width:0; padding:7px 0; border-color:transparent; background:transparent; color:#303b4b }
.package-form input:focus { outline:2px solid #176895; outline-offset:1px }
.line-cost { font-weight:600 }
.upload-costs tfoot td { background:#edf5fa; padding:12px 10px; font-weight:600; text-align:right }
.upload-costs tfoot td:last-child { font-size:17px; color:#105e8e }
.missing-cost { color:#985307; font-size:13px; font-weight:400 }
tfoot .missing-cost { margin-right:20px }
@media(max-width:760px) { .upload-base { margin-left:0 } }
.quantity-adjustments { margin: 8px 0; color: #975600; font-size: 13px; line-height: 1.7; max-height: 150px; overflow: auto; }
.quantity-adjustments summary { cursor: pointer; }
.package-form{min-height:160px;color:#303b4b}.package-modes{margin-bottom:18px}.search-bar{display:flex;gap:12px;margin-bottom:14px;max-width:780px}.source-select,.parent-quantity{display:flex;align-items:center;gap:12px;margin:18px 0}.source-select .el-select{width:480px}.source-note{display:flex;flex-wrap:wrap;gap:12px 24px;padding:15px;background:#f3f6fa;margin-top:14px;border-radius:6px}.source-note b{width:100%}.parent-quantity input{width:170px}.hint{font-size:13px;color:#637085;line-height:1.7}.row-actions{display:flex;gap:10px;margin:15px 0}.table-scroll{overflow-x:auto;margin:16px 0}.package-items{width:100%;min-width:1050px;border-collapse:collapse;font-size:14px}.package-items th,.package-items td{text-align:left;border:1px solid #e1e6ee;padding:12px;vertical-align:middle}.package-items th{background:#f4f6f9;color:#586579}.package-items td:first-child{max-width:180px;overflow-wrap:anywhere}.package-items input{width:100%;min-width:75px;box-sizing:border-box}.package-items input[type=number]{width:115px}.package-form input{border:1px solid #cbd3df;border-radius:4px;padding:9px;font:inherit;color:inherit;box-sizing:border-box}.package-form input:disabled{background:#f5f7fa;color:#576173}.package-form em{color:#e05252;font-style:normal}.empty{text-align:center!important;color:#8792a5;padding:30px!important}
</style>
