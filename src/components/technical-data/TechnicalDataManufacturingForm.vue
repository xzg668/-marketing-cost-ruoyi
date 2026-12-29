<template>
  <section class="manufacturing-form" :class="{ 'manufacturing-form--compact': compact }" v-loading="loading">
    <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon />
    <el-alert v-if="state && quoteItemId && sourceNodeId && (String(state.source?.sourceVersionId) !== focusVersion || !state.source?.nodes?.some(node => String(node.sourceNodeId) === String(sourceNodeId)))"
      title="该图库节点已有变化，请返回核算页查看当前明细。" type="warning" :closable="false" />
    <template v-else-if="state">
      <template v-for="row in visibleSupplies" :key="row.sourceNodeId">
      <p v-if="state.historical && row.quantityPerParent != null">
        {{ row.drawingNo }} · {{ row.catalogMatched ? row.itemNo : '按型号' }} · 实际用量 {{ row.quantityPerParent }} {{ row.unit }}
      </p>
      <TechnicalDrawingRecipeForm v-else-if="row.recipeComponents?.length" :ref="instance => registerSupply(row, instance)"
        :row="row" :state="state" :product-id="productId" :editable="canFill" :trial="trial"
        @dirty="supplyChanged" @busy="supplyBusy" @error="error = $event" @saved="supplySaved" />
      <TechnicalDrawingSupplyForm v-else :ref="instance => registerSupply(row, instance)"
        :row="row" :state="state" :product-id="productId" :editable="canFill" :trial="trial" :read-raw="readSupplyRaw"
        :price-editable="priceEditable && !state.historical" @dirty="supplyChanged" @busy="supplyBusy"
        @mode="pendingMode = $event" @error="error = $event"
        @saved="supplySaved" @open-price="$emit('open-price')" />
      </template>
      <el-alert v-if="state.source?.unavailableReason" :title="state.source.unavailableReason" type="warning" :closable="false" show-icon />
      <p v-if="state.historical" class="note">以下为本次提交时保存的原材料及图库重量，当前来源变化不会覆盖这些内容。</p>
      <div v-if="inherited.length" class="source-status">
        <b>已有下级关系 · {{ inherited.length }} 项，无需填写</b>
        <p v-for="row in inherited" :key="row.sourceNodeId">{{ row.name }}（{{ row.supplyMode ? row.drawingNo : row.parentMaterialNo }}）：{{ row.message }}</p>
      </div>
      <div v-if="waiting.length" class="source-status warning">
        <b>待确认 · {{ waiting.length }} 项</b>
        <p v-for="row in waiting" :key="row.sourceNodeId">{{ row.name }}（图号 {{ row.drawingNo }}）：{{ row.message }}</p>
      </div>
      <section v-for="row in visibleRows" :key="row.sourceNodeId" class="material-table" aria-label="制造件用料明细">
        <div class="raw-heading">
          <strong>{{ row.supplyMode ? '单件用料' : row.name }}</strong>
          <span v-if="!row.supplyMode && row.drawingNo">图号 {{ row.drawingNo }}</span>
          <span v-if="!row.supplyMode && row.parentMaterialNo">料号 {{ row.parentMaterialNo }}</span>
          <span v-if="row.quantityPerParent != null">BOM 用量 {{ row.quantityPerParent }}</span>
          <el-button v-if="canFill && !draft[row.sourceNodeId]?.reuseReference && !onlyScrap(row)" link :disabled="saving || pendingReports.has(row.sourceNodeId)" @click="clear(row)">清除</el-button>
        </div>
        <p v-if="draft[row.sourceNodeId]?.rawIssue" class="error" role="alert">{{ draft[row.sourceNodeId].rawIssue }}。请核对净重（g）和毛重（kg）。</p>
        <div v-if="onlyScrap(row)" class="known-material">
          {{ draft[row.sourceNodeId].processType || '已保存用料' }} · {{ draft[row.sourceNodeId].rawMaterialNo }}
          <span v-if="draft[row.sourceNodeId].netLengthMm != null && draft[row.sourceNodeId].netLengthMm !== ''">单件净长 {{ draft[row.sourceNodeId].netLengthMm }} mm</span>
          <el-button link type="primary" @click="editKnown = true">修改已填用料</el-button>
        </div>
        <div v-else class="process-choice">
          <label>加工方式</label>
          <el-radio-group v-if="canFill && !draft[row.sourceNodeId]?.reuseReference" v-model="draft[row.sourceNodeId].processType"
            :disabled="saving" aria-label="加工方式" @change="processChanged(row)">
            <el-radio-button value="原材料加工">原材料加工</el-radio-button>
            <el-radio-button value="毛坯加工">毛坯加工</el-radio-button>
          </el-radio-group>
          <span v-else>{{ draft[row.sourceNodeId]?.processType || '未记录加工方式' }}</span>
        </div>
        <div v-if="!canFill || draft[row.sourceNodeId]?.processType || draft[row.sourceNodeId]?.rawMaterialNo" class="raw-fields">
          <div v-if="!onlyScrap(row)" class="identity-fields">
            <div class="field raw-code">
              <div class="identity-label">
                <label>{{ bomPath && draft[row.sourceNodeId]?.materialBasis === 'SPEC' ? 'BOM 材料' : draft[row.sourceNodeId]?.processType === '毛坯加工' ? '毛坯料号' : '原材料料号' }}</label>
                <el-button v-if="bomPath && canFill && row.specification && !draft[row.sourceNodeId]?.reuseReference" link type="primary" size="small"
                  :disabled="saving" @click="switchBasis(row)">{{ draft[row.sourceNodeId]?.materialBasis === 'SPEC' ? '改用料号' : '使用 BOM 材料' }}</el-button>
              </div>
              <TechnicalMaterialLookup v-if="canFill && !draft[row.sourceNodeId]?.reuseReference && draft[row.sourceNodeId]?.materialBasis !== 'SPEC'"
                :ref="instance => registerRaw(row, instance)" :key="rawFieldKeys[row.sourceNodeId] || 0"
                :initial-result="rawResults[row.sourceNodeId]" :model-value="draft[row.sourceNodeId].rawMaterialNo" :label="`${row.name}${draft[row.sourceNodeId]?.processType === '毛坯加工' ? '毛坯' : '原材料'}料号`" :placeholder="draft[row.sourceNodeId]?.processType === '毛坯加工' ? '输入毛坯料号' : '输入采购原材料料号'"
                :disabled="saving" :lookup="keyword => lookupEnteredMaterial(row, keyword)" @choose="option => rawMaterialCodes[row.sourceNodeId] = option.materialNo.trim().toUpperCase()"
                @update:model-value="value => setRaw(row, value)" @result="result => rawResult(row, result)"
                @confirm="result => confirmRaw(row, result)" :show-manual-note="false" />
              <span v-else class="readonly-value">{{ draft[row.sourceNodeId]?.rawMaterialNo || '尚未填写' }}</span>
              <span v-if="options[row.sourceNodeId] && !rawResults[row.sourceNodeId]" class="note">{{ [options[row.sourceNodeId].name, options[row.sourceNodeId].specification, options[row.sourceNodeId].unit].filter(Boolean).join(' · ') }}</span>
              <p v-if="draft[row.sourceNodeId]?.reuseReference" class="note">引用 {{ draft[row.sourceNodeId].sourceProductCode }} 已填资料</p>
            </div>
            <label v-if="showMaterialIdentifier(row, 'rawMaterialDrawingNo')" class="field raw-meta">用料图号
              <el-input v-if="canFill && scrapEditable(row) && !draft[row.sourceNodeId]?.reuseReference && !options[row.sourceNodeId]?.drawingNo"
                v-model="draft[row.sourceNodeId].rawMaterialDrawingNo" maxlength="128" aria-label="用料图号" placeholder="选填" :disabled="saving" @input="changed" />
              <span v-else class="readonly-value">{{ draft[row.sourceNodeId]?.rawMaterialDrawingNo || '—' }}</span>
            </label>
            <label v-if="showMaterialIdentifier(row, 'rawMaterialModel')" class="field raw-meta">用料型号
              <el-input v-if="canFill && scrapEditable(row) && !draft[row.sourceNodeId]?.reuseReference && !options[row.sourceNodeId]?.model"
                v-model="draft[row.sourceNodeId].rawMaterialModel" maxlength="128" aria-label="用料型号" placeholder="选填" :disabled="saving" @input="changed" />
              <span v-else class="readonly-value">{{ draft[row.sourceNodeId]?.rawMaterialModel || '—' }}</span>
            </label>
            <label v-if="canFill && draft[row.sourceNodeId].rawUnit && draft[row.sourceNodeId].processType !== '毛坯加工'" class="field raw-unit">采购单位
              <el-select v-model="draft[row.sourceNodeId].rawUnit" :disabled="saving" aria-label="无档原料采购单位" @change="changed">
                <el-option label="kg" value="kg" /><el-option label="g" value="g" />
              </el-select>
            </label>
          </div>
          <div v-if="!onlyScrap(row)" class="quantity-fields">
            <label class="field">单件净长（mm）
              <el-input v-if="canFill && !draft[row.sourceNodeId]?.reuseReference" v-model="draft[row.sourceNodeId].netLengthMm"
                :disabled="saving" type="number" min="0" step="any" placeholder="选填" :aria-label="`${row.name}单件净长`" @input="changed" />
              <span v-else class="readonly-value">{{ displayValue(draft[row.sourceNodeId]?.netLengthMm) }}</span>
            </label>
            <label class="field">单件净重（g）
              <el-input v-if="canFill && !draft[row.sourceNodeId]?.reuseReference"
                :model-value="appliedWeightGrams(row) ?? ''"
                :disabled="saving" type="number" min="0" step="any" :aria-label="`${row.name}单件净重`"
                @update:model-value="draft[row.sourceNodeId].netWeightG = $event" @input="changed" />
              <span v-else class="readonly-value">{{ appliedWeightGrams(row) ?? '未提供' }}</span>
              <small v-if="row.sourceNetWeight != null && appliedWeightGrams(row)
                && Number(appliedWeightGrams(row)) !== Number(netWeightGrams(row))" class="weight-note">
                原净重 {{ netWeightGrams(row) }} g，技术改为 {{ appliedWeightGrams(row) }} g
              </small>
            </label>
            <label class="field">单件毛重（kg）
              <el-input v-if="canFill && !draft[row.sourceNodeId]?.reuseReference" v-model="draft[row.sourceNodeId].grossWeightKg" :disabled="saving" type="number" min="0" step="any" :aria-label="`${row.name}单件毛重`" @input="changed" />
              <span v-else>{{ displayValue(draft[row.sourceNodeId]?.grossWeightKg) }}</span>
            </label>
          </div>
          <div class="field scrap-field">
            <label>回收废料</label>
            <div class="scrap-mapping">
              <template v-if="canFill && !draft[row.sourceNodeId]?.reuseReference">
                <TechnicalScrapDecision v-if="canDecideScrap(row)" :mode="scrapMode(row)"
                  :disabled="saving || pendingReports.has(row.sourceNodeId)" @change="mode => setScrapMode(row, mode)" />
                <span v-if="draft[row.sourceNodeId].noScrap" class="readonly-value">按下级采购用量计价</span>
                <span v-else-if="draft[row.sourceNodeId].scrapLabel" class="readonly-value">{{ draft[row.sourceNodeId].scrapLabel }}</span>
                <template v-else-if="draft[row.sourceNodeId]?.materialBasis === 'SPEC'">
                  <span v-if="candidates[row.sourceNodeId]?.loading">正在查找材质对应的废料…</span>
                  <template v-else-if="candidates[row.sourceNodeId]?.rows?.length">
                    <el-select v-model="draft[row.sourceNodeId].scrapMaterialNo" aria-label="材质对应废料" placeholder="选择适用的废料"
                      :disabled="saving" @change="changed">
                      <el-option v-for="item in candidates[row.sourceNodeId].rows" :key="item.materialNo" :value="item.materialNo"
                        :label="[item.materialNo,item.name].filter(Boolean).join(' · ')" />
                    </el-select>
                  </template>
                  <span v-else-if="candidates[row.sourceNodeId]?.error" class="error">{{ candidates[row.sourceNodeId].error }}</span>
                  <span v-else-if="candidates[row.sourceNodeId]?.rows" class="note">请确认是否有回收废料</span>
                </template>
                <el-select v-else-if="options[row.sourceNodeId]?.scrapStatus === 'AMBIGUOUS'"
                  v-model="draft[row.sourceNodeId].scrapMaterialNo" aria-label="对应废料" placeholder="选择对应的废料" :disabled="saving" @change="changed">
                  <el-option v-for="item in options[row.sourceNodeId].scrapMappings" :key="item.materialNo" :value="item.materialNo" :label="[item.materialNo, item.name].filter(Boolean).join(' · ')" />
                </el-select>
                <span v-else-if="autoScrap(row)" class="readonly-value">{{ autoScrap(row) }}</span>
                <span v-else-if="options[row.sourceNodeId]?.scrapStatus === 'MISSING'" class="note">请确认是否有回收废料</span>
                <span v-else-if="draft[row.sourceNodeId].noScrap || draft[row.sourceNodeId].scrapMaterialNo" class="readonly-value">{{ draft[row.sourceNodeId].noScrap ? '已确认无废料' : draft[row.sourceNodeId].scrapMaterialNo }}</span>
                <span v-else class="readonly-value">{{ rawResults[row.sourceNodeId]?.status === 'loading' ? '正在查询…' : '确定用料后显示' }}</span>
                <el-button v-if="canPickScrap(row) && !draft[row.sourceNodeId].scrapEditing" type="primary" link
                  :disabled="saving" @click="draft[row.sourceNodeId].scrapEditing = true">
                  {{ draft[row.sourceNodeId].scrapLabel ? '更换废料' : '查询或手工填写' }}
                </el-button>
                <el-button v-if="!bomPath && canNotify(row)" link type="primary" size="small"
                  :disabled="saving || pendingReports.has(row.sourceNodeId)" @click="reportMissing(row)">通知报价员</el-button>
                <template v-if="canEdit && reported[row.sourceNodeId]?.missing">
                  <span class="note" role="status">{{ matchesNotice(row) ? '已通知报价员' : '已通知报价员补 ' + reported[row.sourceNodeId].materialNo }}</span>
                  <el-button link size="small" :disabled="saving || pendingReports.has(row.sourceNodeId)" @click="withdrawGap(row)">撤回通知</el-button>
                </template>
                <el-button v-if="!draft[row.sourceNodeId].noScrap && draft[row.sourceNodeId].rawMaterialNo && (matchesNotice(row) && reported[row.sourceNodeId].missing || options[row.sourceNodeId]?.scrapStatus === 'MISSING' || draft[row.sourceNodeId]?.materialBasis === 'SPEC' && !candidates[row.sourceNodeId]?.loading)"
                  link type="primary" size="small" :disabled="saving || pendingReports.has(row.sourceNodeId)" @click="recheckScrap(row)">重新检查</el-button>
                <span v-if="noticeErrors[row.sourceNodeId]" class="error" role="alert">{{ noticeErrors[row.sourceNodeId] }}</span>
              </template>
              <span v-else>{{ draft[row.sourceNodeId]?.noScrap ? '已确认无废料' : draft[row.sourceNodeId]?.scrapLabel || autoScrap(row) || draft[row.sourceNodeId]?.scrapMaterialNo || '未填写' }}</span>
            </div>
            <output v-if="scrapWeights[row.sourceNodeId]" :class="scrapWeights[row.sourceNodeId].invalid ? 'error' : 'note'">{{ scrapWeights[row.sourceNodeId].text }}</output>
            <TechnicalScrapPicker v-if="canFill && canPickScrap(row) && draft[row.sourceNodeId].scrapEditing"
              :key="draft[row.sourceNodeId].rawMaterialNo" :product-id="productId" :hierarchy="bomPath"
              :version="initialState?.expectedVersion" :initial-keyword="scrapKeyword(row)" :busy="saving"
              @cancel="draft[row.sourceNodeId].scrapEditing = false" @choose="(input, name) => chooseScrap(row, input, name)" />
          </div>
        </div>
      </section>
      <p v-if="!visibleSupplies.length && !visibleRows.length && !state.source?.unavailableReason && !waiting.length" class="note">当前没有需要填写的原材料关系。</p>
      <details v-if="visibleSaved.length && pendingMode !== 'PURCHASE'" class="saved-relations">
        <summary>已保存的原材料关系</summary>
        <p v-for="row in visibleSaved" :key="row.itemKey">
          {{ row.evidence?.parentName || row.evidence?.parentDrawingNo || row.parentMaterialNo }} → {{ row.rawMaterialNo }}；单件原料用量 {{ row.quantityPerParent }} {{ row.unit }}，净长 {{ row.netLengthMm ?? '未记录' }} mm。
          <span v-if="row.evidence?.scrapStatus === 'MATCHED'">回收废料：{{ row.evidence.scrapMappings.map(item => item.materialNo).join('、') }}。</span>
          <span v-else-if="row.evidence?.scrapStatus === 'NO_SCRAP_CONFIRMED'">已确认无废料。</span>
          <span v-else class="warning-text">CMS 废料{{ row.evidence?.scrapStatus === 'AMBIGUOUS' ? '对应多个料号' : '尚未确认' }}，需核实后才能完成核算。</span>
        </p>
      </details>
      <div v-if="!compact && state.priceRequirements?.some(item => item.status === 'MISSING_PRICE')" class="price-status">
        <b>待补价格</b>
        <p v-for="item in state.priceRequirements.filter(item => item.status === 'MISSING_PRICE')" :key="item.role + ':' + item.materialNo">
          {{ ({ SCRAP: '废料', RAW: '原材料', PURCHASE: '采购件', PROCESSING_FEE: '加工费' })[item.role] || '物料' }} · {{ drawingPriceLabel(item.materialNo, item.specification, item.model) }}
        </p>
        <el-button v-if="priceEditable" type="primary" plain :disabled="saving" @click="emit('open-price')">填写缺价</el-button>
      </div>
      <el-alert v-for="message in visibleIssues" :key="message" :title="message" type="warning" :closable="false" />
      <el-alert v-if="state.bomMessage && (!compact || hasSavedNodeInputs && state.bomMessage.includes('未通过'))"
        :title="state.bomMessage" :type="state.bomComposed ? 'success' : 'info'" :closable="false" />
    </template>
  </section>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { drawingPriceLabel } from '../../utils/technicalDataPrice'
import TechnicalDrawingSupplyForm from './TechnicalDrawingSupplyForm.vue'
import TechnicalDrawingRecipeForm from './TechnicalDrawingRecipeForm.vue'
import TechnicalScrapDecision from './TechnicalScrapDecision.vue'
import TechnicalScrapPicker from './TechnicalScrapPicker.vue'
import TechnicalMaterialLookup from './TechnicalMaterialLookup.vue'
import { isDrawingRawAlert } from '../../utils/technicalDataWorkbench.js'
import { drawingRawIssue, manufacturingNodeRows, drawingSupplyRows, singlePartScrapWeight } from '../../utils/technicalBomWorkbench.js'
import { fetchTechnicalDataManufacturing, fetchQuoteTechnicalDataManufacturing, recordTechnicalScrapGap, fetchManufacturingMaterialOptions, saveTechnicalDataManufacturing } from '../../api/technicalDataTasks'

import { fetchTechnicalBomScrapOptions } from '../../api/technicalDataTasks'
const props = defineProps({ bomPath: String, saveBomMaterial: Function, compact: Boolean, initialState: Object, focusVersion: String, productId: Number, quoteItemId: [String, Number], accountingMonth: String, editable: Boolean, trial: Boolean, versionId: Number, priceEditable: Boolean, sourceNodeId: [String, Number] })
const emit = defineEmits(['dirty', 'busy', 'saved', 'open-price'])
const state = ref(null)
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const draft = reactive({})
const options = reactive({})
const rawResults = reactive({}), rawFieldKeys = reactive({})
const rawFields = new Map(), supplyFields = new Map()
const rawDirty = ref(false), supplyDirty = ref(false), pendingMode = ref(null)
const visibleSupplies = computed(() => manufacturingNodeRows(drawingSupplyRows(state.value), props.sourceNodeId))
function registerRaw(row, field) { if (field) rawFields.set(row.sourceNodeId, field); else rawFields.delete(row.sourceNodeId) }
function registerSupply(row, field) { if (field) supplyFields.set(row.sourceNodeId, field); else supplyFields.delete(row.sourceNodeId) }
function supplyChanged(value) { supplyDirty.value = value; emit('dirty', rawDirty.value || value) }
function supplyBusy(value) { saving.value = value; emit('busy', value) }
function supplySaved(result, next) {
  const original = visibleSupplies.value.find(row => String(row.sourceNodeId) === String(props.sourceNodeId))
  const updated = (result.source?.nodes || []).find(row => original && (String(row.sourceNodeId) === String(original.sourceNodeId)
    || original.sourceSequence && row.sourceSequence === original.sourceSequence && row.drawingNo === original.drawingNo))
  install(result)
  emit('saved', { next: !!next && !result.issues?.length, supplyNodeId: updated?.sourceNodeId, sourceVersionId: result.source?.sourceVersionId })
}
const routineIssues = new Set(['请先保存原材料或下级关系检查结果', '请确认剩余图号的供货方式', '请按当前缺口补齐原材料，已有下级关系的节点无需补录'])
const candidates = reactive({})
const reported = reactive({})
const pendingReports = reactive(new Map())
const noticeErrors = reactive({})
const codeChecks = new Map()
const editKnown = ref(false)
function onlyScrap(row) {
  const item = visibleSaved.value.find(item => String(item.parentSourceNodeId) === String(row.sourceNodeId))
  return props.compact && canFill.value && !editKnown.value && item?.evidence?.processType && item.rawMaterialNo && item.rawMaterialNo === draft[row.sourceNodeId]?.rawMaterialNo && item.netWeightKg > 0 && item.grossWeightKg > 0
    && state.value.saved?.evidence?.sourceFingerprint === state.value.source?.fingerprint
    && ['MISSING', 'AMBIGUOUS'].includes(item.evidence?.scrapStatus)
}
function matchesNotice(row) {
  const gap = reported[row.sourceNodeId], value = draft[row.sourceNodeId]
  return !!gap && gap.materialNo === value?.rawMaterialNo?.trim() && gap.materialBasis === (value.materialBasis || 'CODE')
}
function canDecideScrap(row) {
  const value = draft[row.sourceNodeId]
  return !!value?.rawMaterialNo && !value.reuseReference && (value.materialBasis === 'SPEC' || !!value.noScrap
    || !!value.scrapLabel || ['MATCHED', 'MISSING', 'AMBIGUOUS'].includes(options[row.sourceNodeId]?.scrapStatus))
}
function scrapMode(row) {
  const value = draft[row.sourceNodeId]
  if (value.noScrap) return 'no'
  return value.noScrap === false || value.scrapLabel || value.scrapMaterialNo || value.scrapEditing
    || options[row.sourceNodeId]?.scrapStatus === 'MATCHED' ? 'yes' : ''
}
function canPickScrap(row) {
  const value = draft[row.sourceNodeId]
  return canDecideScrap(row) && !value.noScrap && (value.materialBasis === 'SPEC' || !!value.scrapLabel
    || options[row.sourceNodeId]?.scrapStatus === 'MISSING')
}
function scrapKeyword(row) {
  const option = options[row.sourceNodeId]
  const term = option?.specification || row.specification || option?.model || draft[row.sourceNodeId].rawMaterialNo
  return term.trim().split(/[\sΦφ×]/)[0]
}
function clearScrap(value) {
  delete value.scrapLabel
  delete value.scrapEditing
  delete value.scrapText
  delete value.scrapMaterialNo
  delete value.noScrap
}
function setScrapMode(row, mode) {
  const value = draft[row.sourceNodeId]
  clearScrap(value)
  value.noScrap = mode === 'no'
  if (canPickScrap(row)) value.scrapEditing = true
  changed()
}
function chooseScrap(row, input, name) {
  const value = draft[row.sourceNodeId]
  clearScrap(value)
  Object.assign(value, input, { scrapLabel: [...new Set([input.scrapText || input.scrapMaterialNo, name].filter(Boolean))].join(' · ') })
  changed()
}
function canNotify(row) {
  const key = row.sourceNodeId, value = draft[key]
  if (!canEdit.value || !value?.rawMaterialNo || value.scrapMaterialNo || value.scrapText || value.noScrap || (matchesNotice(row) && reported[key].missing)) return false
  return !props.bomPath && options[key]?.scrapStatus === 'MISSING'
}
async function syncGap(row, action) {
  const key = row.sourceNodeId, previous = reported[key], value = draft[key]
  if (!canEdit.value || pendingReports.has(key)) return false
  const withdraw = action === 'WITHDRAW'
  if (withdraw ? !previous : !canNotify(row)) return false
  const basis = withdraw ? previous.materialBasis : 'CODE'
  const code = withdraw ? previous.materialNo : value.rawMaterialNo.trim()
  const source = state.value
  const body = { action, expectedNoticeId: previous?.noticeId ?? null, sourceNodeId: key, materialBasis: basis,
    rawMaterialNo: code, expectedVersion: source.expectedVersion,
    sourceVersionId: source.source.sourceVersionId, sourceFingerprint: source.source.fingerprint }
  delete noticeErrors[key]
  pendingReports.set(key, true)
  try {
    const result = await recordTechnicalScrapGap(props.productId, body)
    if (state.value !== source) return false
    if (withdraw) delete reported[key]
    else if (result.missing) reported[key] = { materialNo: code, materialBasis: basis, missing: true, noticeId: result.noticeId }
    else if (draft[key] === value && value.rawMaterialNo.trim() === code && (value.materialBasis || 'CODE') === basis) await recheckScrap(row)
    return true
  } catch (cause) {
    if (state.value === source) noticeErrors[key] = cause?.message || (withdraw ? '撤回通知失败，请重试' : '通知报价员失败，请重试')
    return false
  } finally { pendingReports.delete(key) }
}
function reportMissing(row) { return syncGap(row, 'NOTIFY') }
function withdrawGap(row) { return syncGap(row, 'WITHDRAW') }
function confirmRaw(row, result) {
  if (!props.bomPath) return
  const value = draft[row.sourceNodeId]
  if (value?.materialBasis !== 'SPEC' && value?.rawMaterialNo?.trim() === result.keyword &&
      result.status === 'manual' && row.specification?.trim() === result.keyword) return switchBasis(row)
}
function reflectCodeMapping(row, option) {
  const gap = reported[row.sourceNodeId]
  if (gap?.materialBasis === 'CODE' && gap.materialNo === option?.materialNo && option.scrapStatus) {
    gap.missing = option.scrapStatus === 'MISSING'
  }
}
async function findScrapForSpec(row) {
  if (!props.bomPath) return
  const key = row.sourceNodeId
  const pending = { loading: true }
  candidates[key] = pending
  // Comparing one record per request also ignores a response from an earlier basis or drawing.
  const current = candidates[key]
  try {
    const rows = await fetchTechnicalBomScrapOptions(props.productId, props.bomPath, props.initialState.expectedVersion)
    if (candidates[key] !== current) return
    if (!Array.isArray(rows)) throw Error('材质废料查询未返回有效数据')
    candidates[key] = { rows }
    if (!draft[key].scrapLabel && draft[key].scrapMaterialNo && !rows.some(item => item.materialNo === draft[key].scrapMaterialNo)) delete draft[key].scrapMaterialNo
  } catch (cause) {
    if (candidates[key] === current) candidates[key] = { error: cause?.message || '材质废料查询失败' }
  }
}
async function switchBasis(row) {
  if (!props.bomPath) return
  const key = row.sourceNodeId, value = draft[key], fromSpec = value.materialBasis === 'SPEC'
  delete candidates[key]
  delete value.materialBasis
  setRaw(row, fromSpec ? '' : row.specification)
  clearScrap(value)
  delete rawResults[key]; delete options[key]
  rawFieldKeys[key] = (rawFieldKeys[key] || 0) + 1
  if (!fromSpec) {
    value.materialBasis = 'SPEC'
    value.rawUnit = value.processType === '毛坯加工' ? '件' : 'kg'
    await findScrapForSpec(row)
  }
}
async function recheckScrap(row) {
  error.value = ''
  const key = row.sourceNodeId, value = draft[key]
  if (value.materialBasis === 'SPEC') return findScrapForSpec(row)
  const code = value.rawMaterialNo
  const request = Symbol()
  codeChecks.set(key, request)
  const current = () => codeChecks.get(key) === request && draft[key] === value && value.rawMaterialNo === code && value.materialBasis !== 'SPEC'
  try {
    const matches = await lookupRaw(code)
    if (!current()) return
    const option = matches.find(item => item.materialNo === code)
    if (!option) throw Error('请重新核对原材料料号')
    const result = { status: option.manualRaw ? 'manual' : 'matched', keyword: code, option }
    options[key] = option
    rawResults[key] = result
    if (option.drawingNo) value.rawMaterialDrawingNo = option.drawingNo
    if (option.model) value.rawMaterialModel = option.model
    if (option.manualRaw) value.rawUnit ||= value.processType === '毛坯加工' ? '件' : 'kg'
    if (option.scrapStatus !== 'MISSING' && !option.scrapMappings?.some(item => item.materialNo === value.scrapMaterialNo))
      clearScrap(value)
    // The input lookup caches its last response until its next edit.
    rawFieldKeys[key] = (rawFieldKeys[key] || 0) + 1
    reflectCodeMapping(row, option)
    return result
  } catch (cause) { if (current()) error.value = cause?.message || '回收废料映射检查失败' }
  finally { if (current()) codeChecks.delete(key) }
}
function processChanged(row) {
  const value = draft[row.sourceNodeId]
  if (value.rawUnit) value.rawUnit = value.processType === '毛坯加工' ? '件' : 'kg'
  changed()
}
async function lookupEnteredMaterial(row, keyword) {
  const issue = drawingRawIssue(row, keyword)
  if (issue) throw Error(issue)
  const matches = await lookupRaw(keyword)
  if (row.specification?.trim() === keyword && !matches.some(item => !item.manualRaw && item.materialNo.toUpperCase() === keyword.toUpperCase())) {
    if (props.bomPath) return [{ materialNo: keyword, manualRaw: true }]
    if (!matches.some(item => !item.manualRaw)) throw Error('请填写实际原材料料号并确认回收废料')
  }
  const options = matches.filter(item => !drawingRawIssue(row, item.materialNo))
  if (matches.length && !options.length) throw Error(drawingRawIssue(row, matches[0].materialNo))
  return options
}
function lookupRaw(keyword) { return fetchManufacturingMaterialOptions(props.productId, keyword) }
function setRaw(row, value) {
  draft[row.sourceNodeId].rawMaterialNo = value
  rawMaterialChanged(row)
}
function rawResult(row, result) {
  const key = row.sourceNodeId, value = draft[key]
  rawResults[key] = result
  if (!value.scrapLabel && !value.noScrap) delete value.scrapMaterialNo
  if (result.status !== 'manual') delete value.rawUnit
  if (result.option) {
    options[key] = result.option
    if (result.status === 'matched') delete value.rawIssue
    reflectCodeMapping(row, result.option)
    value.rawMaterialDrawingNo = result.option.drawingNo || ''
    value.rawMaterialModel = result.option.model || ''
  }
  else delete options[key]
  if (result.status === 'manual') value.rawUnit ||= value.processType === '毛坯加工' ? '件' : 'kg'
}
function autoScrap(row) {
  const option = options[row.sourceNodeId]
  if (option?.scrapStatus === 'MATCHED' && option.scrapMappings?.length === 1)
    return `${option.scrapMappings[0].materialNo} ${option.scrapMappings[0].name || ''}`
  if (option?.scrapStatus === 'AMBIGUOUS') return 'CMS 对应多个废料料号，请核实：' + (option.scrapMappings || []).map(item => item.materialNo).join('、')
  if (option?.scrapStatus === 'NO_SCRAP_CONFIRMED') return '已确认无废料'
  return ''
}
function scrapEditable(row) {
  return !!draft[row.sourceNodeId]?.rawUnit || !!options[row.sourceNodeId]
}
function showMaterialIdentifier(row, field) {
  const input = draft[row.sourceNodeId]
  return !props.compact || Boolean(input?.[field])
    || canFill.value && scrapEditable(row) && !input?.reuseReference
}

const rawMaterialCodes = reactive({})
const canEdit = computed(() => !props.quoteItemId && !props.trial && props.editable && state.value?.editable && !state.value?.historical)
const canFill = computed(() => canEdit.value || (props.trial && !props.quoteItemId && state.value && !state.value.historical))
const inherited = computed(() => manufacturingNodeRows((state.value?.source?.nodes || []).filter(row =>
  !row.recipeComponents?.length && ['U9_READY', 'DRAWING_READY'].includes(row.state)), props.sourceNodeId))
const waiting = computed(() => manufacturingNodeRows((state.value?.source?.nodes || []).filter(row => ['WAIT_FINANCE', 'ERROR'].includes(row.state)), props.sourceNodeId))
const editableRows = computed(() => state.value?.historical
  ? (state.value.saved?.items || []).map(row => ({ sourceNodeId: row.parentSourceNodeId,
    name: row.evidence?.parentName || row.parentMaterialNo, drawingNo: row.evidence?.parentDrawingNo,
    parentMaterialNo: row.parentMaterialNo, quantityPerParent: row.evidence?.parentQuantity,
    supplyMode: state.value.saved?.supplies?.find(supply => String(supply.sourceNodeId) === String(row.parentSourceNodeId))?.mode,
    sourceNetWeight: row.evidence?.sourceNetWeight, sourceNetWeightUnit: row.evidence?.sourceNetWeightUnit }))
  : (state.value?.source?.nodes || []).filter(row => row.state === 'MISSING_RAW'))

const visibleRows = computed(() => {
  if (pendingMode.value === 'PURCHASE') return []
  if (pendingMode.value) return visibleSupplies.value.map(row => ({ ...row, supplyMode: pendingMode.value }))
  return manufacturingNodeRows(editableRows.value, props.sourceNodeId)
})
// 本行已在原料框上方说明旧图号的错误。选好新原料后也不再展示旧草稿的同一条提示。
const visibleIssues = computed(() => (state.value?.issues || []).filter(message => {
  if (props.compact && routineIssues.has(message)) return false
  if (props.bomPath || !canFill.value) return true
  return !state.value.saved?.items?.some(item => isDrawingRawAlert(message, item)
    && visibleRows.value.some(row => String(row.sourceNodeId) === String(item.parentSourceNodeId)))
}))
const visibleSaved = computed(() => (state.value?.saved?.items || []).filter(row =>
  (props.sourceNodeId == null || String(row.parentSourceNodeId) === String(props.sourceNodeId))
  && (props.bomPath || !canFill.value || !drawingRawIssue(row, row.rawMaterialNo, row.evidence?.materialBasis))))
const hasSavedNodeInputs = computed(() => visibleSaved.value.length > 0 || (state.value?.saved?.supplies || [])
  .some(row => props.sourceNodeId == null || String(row.sourceNodeId) === String(props.sourceNodeId)))
const scrapWeights = computed(() => Object.fromEntries(visibleRows.value.map(row => {
  const key = row.sourceNodeId, input = draft[key]
  const netG = appliedWeightGrams(row)
  return [key, singlePartScrapWeight(input?.grossWeightKg, netG, input?.noScrap || options[key]?.scrapStatus === 'NO_SCRAP_CONFIRMED')]
})))

function install(value) {
  state.value = value
  Object.keys(draft).forEach(key => delete draft[key])
  Object.keys(options).forEach(key => delete options[key])
  Object.keys(rawResults).forEach(key => delete rawResults[key])
  Object.keys(candidates).forEach(key => delete candidates[key])
  Object.keys(reported).forEach(key => delete reported[key])
  Object.keys(noticeErrors).forEach(key => delete noticeErrors[key])
  codeChecks.clear()
  rawDirty.value = false; supplyDirty.value = false; pendingMode.value = null
  Object.keys(rawMaterialCodes).forEach(key => delete rawMaterialCodes[key])
  const saved = new Map((value.saved?.items || []).map(row => [String(row.parentSourceNodeId), row]))
  const reused = new Map((value.reusedItems || []).map(row => [String(row.parentSourceNodeId), row]))
  const rows = [...editableRows.value, ...(value.source?.nodes || []).filter(row =>
    row.state !== 'MISSING_RAW' && (row.state === 'SUPPLY_NEEDED' || row.supplyMode))]
  for (const row of rows) {
    const id = String(row.sourceNodeId)
    const old = saved.get(id) || reused.get(id)
    const rawIssue = !props.bomPath && canFill.value && old && drawingRawIssue(row, old.rawMaterialNo, old.evidence?.materialBasis)
    const reference = !rawIssue && reused.get(id)
    const previous = rawIssue ? null : old
    rawMaterialCodes[row.sourceNodeId] = String(previous?.rawMaterialNo || '').trim().toUpperCase()
    draft[row.sourceNodeId] = { rawMaterialNo: previous?.rawMaterialNo || '',
      ...(previous?.evidence?.materialBasis === 'SPEC' ? { materialBasis: 'SPEC' } : {}),
      ...(previous?.rawMaterialDrawingNo ? { rawMaterialDrawingNo: previous.rawMaterialDrawingNo } : {}),
      ...(previous?.evidence?.rawMaterialModel ? { rawMaterialModel: previous.evidence.rawMaterialModel } : {}),
      ...(rawIssue ? { rawIssue } : {}),
      ...(old?.evidence?.processType ? { processType: old.evidence.processType } : {}),
      netLengthMm: old?.netLengthMm ?? '', grossWeightKg: old?.grossWeightKg ?? '',
      ...(previous?.evidence?.manualRaw ? { rawUnit: previous.unit } : {}),
      ...(old?.evidence?.netWeightChange && !(old.evidence.netWeightChange.inherited && value.adoptedNetWeightsG?.[row.parentMaterialNo] != null)
        ? { netWeightG: old.evidence.netWeightChange.afterG }
        : old?.evidence?.manualNetWeight && old.netWeightKg != null
        ? { netWeightG: Number((Number(old.netWeightKg) * 1000).toPrecision(15)) } : {}),
      ...(previous?.evidence?.manualScrap ? { scrapMaterialNo: previous.evidence.scrapMappings?.[0]?.materialNo || '',
        noScrap: previous.evidence.scrapStatus === 'NO_SCRAP_CONFIRMED' } : {}),
      ...(reference ? { reuseReference: reference.sourceReference, sourceProductCode: reference.sourceProductCode } : {}) }
    const scrap = previous?.evidence?.scrapMappings?.[0]
    const explicit = ['MANUAL', 'SELECTED'].includes(scrap?.entryMode) || draft[row.sourceNodeId].noScrap
    if (explicit && scrap) {
      const input = draft[row.sourceNodeId]
      input.scrapLabel = [...new Set([scrap.materialNo, scrap.name].filter(Boolean))].join(' · ')
      if (scrap.entryMode === 'MANUAL') {
        input.scrapText = scrap.materialNo
        delete input.scrapMaterialNo
      }
    }
    if (previous) options[row.sourceNodeId] = { name: previous.evidence?.rawMaterialName || previous.rawMaterialName,
      drawingNo: previous.evidence?.manualDrawingNo || previous.evidence?.manualRaw ? null : previous.rawMaterialDrawingNo,
      model: previous.evidence?.manualModel || previous.evidence?.manualRaw ? null : previous.evidence?.rawMaterialModel, specification: previous.evidence?.rawMaterialSpec || previous.rawMaterialSpec, unit: previous.unit,
      scrapStatus: explicit ? 'MISSING' : previous.evidence?.manualScrap ? undefined : previous.evidence?.scrapStatus, scrapMappings: previous.evidence?.scrapMappings }
    const gap = (value.scrapMappingGaps || []).find(gap => String(gap.sourceNodeId) === String(row.sourceNodeId))
    const inEditor = props.sourceNodeId == null || String(row.sourceNodeId) === String(props.sourceNodeId)
    if (gap && inEditor && canEdit.value && !reference) {
      reported[row.sourceNodeId] = { ...gap }
      if (drawingRawIssue(row, gap.materialNo, gap.materialBasis)) continue
      if (draft[row.sourceNodeId].rawMaterialNo !== gap.materialNo) {
        delete options[row.sourceNodeId]
        clearScrap(draft[row.sourceNodeId])
        Object.assign(draft[row.sourceNodeId], { rawMaterialNo: gap.materialNo, rawMaterialDrawingNo: '', rawMaterialModel: '',
          grossWeightKg: '', netLengthMm: '', scrapMaterialNo: '', noScrap: false })
        rawMaterialCodes[row.sourceNodeId] = gap.materialNo
      }
      delete draft[row.sourceNodeId].materialBasis
    }
    if (inEditor && canFill.value && !reference) {
      if (draft[row.sourceNodeId].materialBasis === 'SPEC') void findScrapForSpec(row)
      else if (gap) void recheckScrap(row)
    }
  }
}
function changed() { error.value = ''; rawDirty.value = true; emit('dirty', true) }
function rawMaterialChanged(row) {
  const key = row.sourceNodeId, value = draft[key]
  const code = String(value.rawMaterialNo || '').trim().toUpperCase()
  if (code !== rawMaterialCodes[key]) {
    codeChecks.delete(key)
    delete noticeErrors[key]
    if (rawMaterialCodes[key] && !value.rawIssue) { value.netLengthMm = ''; value.grossWeightKg = '' }
    rawMaterialCodes[key] = code
    delete options[key]
    delete value.rawMaterialDrawingNo; delete value.rawMaterialModel
    delete rawResults[key]
    delete value.rawUnit
    clearScrap(value)
  }
  changed()
}
function displayValue(value) { return value == null || value === '' ? '尚未填写' : value }
function appliedWeightGrams(row) {
  return draft[row.sourceNodeId]?.netWeightG ?? state.value?.adoptedNetWeightsG?.[row.parentMaterialNo]
    ?? (row.sourceNetWeight == null ? null : netWeightGrams(row))
}
function netWeightGrams(row) {
  if (row.sourceNetWeight == null || row.sourceNetWeight === '') return '未提供'
  const weight = Number(row.sourceNetWeight)
  if (!Number.isFinite(weight)) return '未提供'
  const unit = String(row.sourceNetWeightUnit || '').trim().toLowerCase()
  if (['g', '克'].includes(unit)) return String(row.sourceNetWeight)
  if (['kg', '千克', '公斤'].includes(unit)) return String(Number((weight * 1000).toPrecision(15)))
  return '单位未明确'
}
async function clear(row) {
  const key = row.sourceNodeId, original = draft[key], code = original.rawMaterialNo, basis = original.materialBasis
  if (pendingReports.has(key)) return
  if (matchesNotice(row) && !await withdrawGap(row)) return
  if (draft[key] !== original || original.rawMaterialNo !== code || original.materialBasis !== basis) return
  codeChecks.delete(key)
  delete noticeErrors[key]
  delete candidates[row.sourceNodeId]
  draft[row.sourceNodeId] = { rawMaterialNo: '', netLengthMm: '', grossWeightKg: '' }
  rawMaterialCodes[row.sourceNodeId] = ''
  delete options[row.sourceNodeId]
  delete rawResults[row.sourceNodeId]
  rawFieldKeys[row.sourceNodeId] = (rawFieldKeys[row.sourceNodeId] || 0) + 1
  changed()
}
async function load() {
  loading.value = true
  error.value = ''
  emit('busy', true)
  try { install(await (props.quoteItemId
    ? fetchQuoteTechnicalDataManufacturing(props.quoteItemId, props.accountingMonth)
    : fetchTechnicalDataManufacturing(props.productId, props.versionId))) }
  catch (exception) { error.value = exception?.message || '制造件资料读取失败，请刷新重试' }
  finally { loading.value = false; emit('busy', false) }
}
function rawInput(key) {
  const value = draft[key]
  if (!value) return null
  const { rawMaterialNo, netLengthMm, grossWeightKg, reuseReference, rawUnit, netWeightG, noScrap, scrapMaterialNo } = value
  if (!rawMaterialNo && netLengthMm === '' && grossWeightKg === '' && (netWeightG == null || netWeightG === '')) return null
  return { parentSourceNodeId: Number(key), rawMaterialNo, netLengthMm, grossWeightKg, reuseReference,
    ...(value.rawMaterialDrawingNo != null ? { rawMaterialDrawingNo: value.rawMaterialDrawingNo } : {}),
    ...(value.rawMaterialModel != null ? { rawMaterialModel: value.rawMaterialModel } : {}),
    ...(value.materialBasis === 'SPEC' ? { materialBasis: 'SPEC' } : {}), ...(value.processType ? { processType: value.processType } : {}), ...(rawUnit ? { rawUnit } : {}), ...(netWeightG != null && netWeightG !== '' ? { netWeightG } : {}),
    ...(noScrap ? { noScrap: true } : value.scrapText ? { scrapText: value.scrapText } : scrapMaterialNo ? { scrapMaterialNo } : {}) }
}
async function readSupplyRaw(key) {
  const node = visibleRows.value.find(item => String(item.sourceNodeId) === String(key))
  const issue = node && drawingRawIssue(node, draft[key]?.rawMaterialNo, props.bomPath ? null : draft[key]?.materialBasis)
  if (issue || draft[key]?.rawIssue && !draft[key].rawMaterialNo?.trim()) throw Error(issue || draft[key].rawIssue)
  if (draft[key]?.rawMaterialNo && rawResults[key] && rawFields.has(key)) {
    const result = await rawFields.get(key)?.resolve()
    if (!['manual', 'matched'].includes(result?.status))
      throw Error(result?.message || (result?.status === 'multiple' ? '请选择具体原料料号。' : '请先完成原材料查询。'))
    if (props.bomPath && result.status === 'manual' && node?.specification?.trim() === result.keyword) await switchBasis(node)
  }
  const value = draft[key]
  if (pendingReports.has(key)) throw Error('正在处理报价员通知，请稍后保存')
  const decided = value?.noScrap || value?.scrapLabel
  if (!decided && value?.materialBasis === 'SPEC') {
    if (!candidates[key]?.rows?.some(item => item.materialNo === value.scrapMaterialNo))
      throw Error(candidates[key]?.error || (candidates[key]?.rows?.length ? '请从材料对应的候选中选择适用废料' : '该材料请确认是否有回收废料，有废料时请选择或手工填写'))
  } else if (!decided && options[key]?.scrapStatus === 'MISSING') {
    const row = visibleRows.value.find(item => item.sourceNodeId === key)
    const result = row && await recheckScrap(row)
    if (!result) throw Error(error.value || '请先检查回收废料映射')
    if (result.option.scrapStatus === 'MISSING') throw Error(`料号 ${value.rawMaterialNo} 请确认是否有回收废料，有废料时请选择或手工填写`)
  }
  if (!decided && options[key]?.scrapStatus === 'AMBIGUOUS' && !options[key].scrapMappings?.some(item => item.materialNo === value.scrapMaterialNo))
    throw Error('请选择对应的回收废料')
  if (value?.netLengthMm != null && value.netLengthMm !== '' && !(Number(value.netLengthMm) > 0))
    throw Error('单件净长须大于 0 mm，未知时可留空')
  if (value?.netWeightG != null && !(Number(value.netWeightG) > 0))
    throw Error('单件净重须大于 0 g')
  const oldItem = state.value.saved?.items?.find(item => String(item.parentSourceNodeId) === String(key))
  if (value?.rawMaterialNo && !value.processType && !value.reuseReference &&
      (value.materialBasis || rawResults[key] || reported[key] || ['MISSING','AMBIGUOUS'].includes(oldItem?.evidence?.scrapStatus)))
    throw Error('请选择原材料加工或毛坯加工')
  return rawInput(key)
}
function currentInput() {
  const items = editableRows.value.map(row => rawInput(row.sourceNodeId)).filter(Boolean)
  return { expectedVersion: state.value.expectedVersion, sourceVersionId: state.value.source.sourceVersionId,
    sourceFingerprint: state.value.source.fingerprint, items }
}
async function save(next) {
  if (!canEdit.value || saving.value) return
  const supply = [...supplyFields.values()].find(field => field.editing)
  if (supply) return supply.save(next)
  if (!visibleRows.value.length) {
    if (next && visibleSupplies.value.length) emit('saved', { next: true })
    return
  }
  saving.value = true
  emit('busy', true)
  error.value = ''
  try {
    for (const key of visibleRows.value.map(row => row.sourceNodeId)) await readSupplyRaw(key)
    const input = currentInput()
    if (props.saveBomMaterial) return await props.saveBomMaterial(input.items[0])
    if (props.sourceNodeId != null) {
      input.editedSourceNodeId = Number(props.sourceNodeId)
      input.editedNoticeId = reported[props.sourceNodeId]?.noticeId ?? null
    }
    const result = await saveTechnicalDataManufacturing(props.productId, input)
    install(result)
    emit('dirty', false)
    ElMessage.success(result.issues.length ? '已保存已填资料，请继续处理剩余问题' : '制造件原材料关系已保存')
    emit('saved', { next: next && !result.issues.length })
  } catch (exception) { error.value = exception?.message || '保存失败，当前输入已保留' }
  finally { saving.value = false; emit('busy', false) }
}
onMounted(() => props.initialState ? install(props.initialState) : load())

// The workbench owns the shared footer; validation and saving stay in this form.
defineExpose({ getPreviewInputs: () => props.trial || supplyDirty.value ? {} : ({ manufacturing: currentInput() }), save,
  canSave: computed(() => canEdit.value && !loading.value && !saving.value && Boolean(state.value?.source?.sourceVersionId)
    && (visibleRows.value.length > 0 || visibleSupplies.value.some(row => row.mode || row.recipeComponents?.length)
      || visibleSupplies.value.length > 0 && !!pendingMode.value)) })
</script>

<style scoped>
.source-status { margin: 16px 0; padding: 14px 16px; border: 1px solid #dce6df; border-radius: 6px; background: #f6faf7; }
.source-status.warning { border-color: #eddfbe; background: #fffbf3; }
.manufacturing-form { container-type:inline-size; color:#344256; }
.material-table { padding:0; margin:0; }
.raw-heading,.process-choice { display:flex; align-items:center; flex-wrap:wrap; gap:8px 12px; }
.raw-heading { line-height:1.5; padding-bottom:10px; border-bottom:1px solid #dce4eb; }
.raw-heading strong { color:#233b50; font-size:16px; }
.raw-heading span,.field label { font-size:13px; }
.raw-heading span { color:#586b7c; }
.raw-heading .el-button { margin-left:auto; }
.process-choice { margin:14px 0 0; font-size:14px; }
.known-material { display:flex; flex-wrap:wrap; align-items:center; gap:6px 14px; margin:12px 0; font-size:14px; }
.known-material span { font-size:13px; color:#586b7c; }
.raw-fields { display:grid; gap:14px; margin-top:14px; }
.identity-fields,.quantity-fields { display:grid; align-items:start; gap:10px 14px; }
.identity-fields { grid-template-columns:minmax(160px,1.6fr) repeat(2,minmax(100px,1fr)); }
.identity-fields:has(.raw-unit) { grid-template-columns:minmax(140px,1.6fr) repeat(2,minmax(95px,1fr)) 80px; }
.quantity-fields { grid-template-columns:repeat(3,minmax(0,1fr)); }
.field { display:flex; flex-direction:column; align-items:stretch; gap:5px; font-size:13px; min-width:0; }
.weight-note { color:#875111; font-size:12px; line-height:1.5; }
.readonly-value { display:flex; align-items:center; min-height:32px; color:#425870; font-variant-numeric:tabular-nums; }
.identity-label { display:flex; align-items:baseline; justify-content:space-between; gap:6px; }
.field.scrap-field { display:grid; grid-template-columns:6em minmax(0,1fr) auto; align-items:baseline; gap:8px 12px; padding-top:12px; border-top:1px solid #dce4eb; }
.scrap-mapping { display:flex; flex-wrap:wrap; align-items:center; gap:4px 10px; min-width:0; }
.scrap-mapping .el-select { max-width:28em; }
.scrap-mapping .el-button { margin:0; }
.scrap-field output { font-size:13px; font-variant-numeric:tabular-nums; }
.scrap-mapping .readonly-value { min-height:0; }
.saved-relations { margin:12px 0; font-size:13px; }
.saved-relations summary { cursor:pointer; }
.manufacturing-form--compact .raw-heading { gap:4px 12px; padding-bottom:8px; }
.manufacturing-form--compact .process-choice { margin-top:10px; gap:6px 10px; }
.manufacturing-form--compact .process-choice label,
.manufacturing-form--compact .scrap-field > label { color:#24384a; font-weight:600; }
.manufacturing-form--compact .process-choice :deep(.el-radio-button__inner) { padding:7px 11px; }
.manufacturing-form--compact .process-choice :deep(.el-radio-button.is-active .el-radio-button__inner) {
  color:#184f77; background:#e8f2fa; border-color:#83b3d6; box-shadow:-1px 0 0 0 #83b3d6;
}
.manufacturing-form--compact .process-choice :deep(.el-radio-button__original-radio:focus-visible + .el-radio-button__inner) {
  outline:2px solid #225987; outline-offset:2px; position:relative; z-index:1;
}
.manufacturing-form--compact .raw-fields { gap:10px; margin-top:12px; }
.manufacturing-form--compact .identity-fields:not(:has(.raw-meta)) {
  grid-template-columns:minmax(0,420px);
}
.manufacturing-form--compact .identity-fields:not(:has(.raw-meta)):has(.raw-unit) {
  grid-template-columns:minmax(0,420px) minmax(72px,95px);
}
.manufacturing-form--compact .readonly-value { overflow-wrap:anywhere; }
.manufacturing-form--compact .scrap-field { padding-top:9px; }
@container (max-width:600px) {
  .identity-fields,.identity-fields:has(.raw-unit),.quantity-fields { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .raw-code { grid-column:1/-1; }
  .field.scrap-field { grid-template-columns:minmax(0,1fr); gap:5px; }
  .quantity-fields { grid-template-columns:repeat(3,minmax(0,1fr)); }
  .identity-fields:has(.raw-unit) .raw-code { grid-column:1; }
  .raw-unit { grid-area:1/2; }
}
@container (max-width:405px) {
  .quantity-fields { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .raw-heading { gap:3px 10px; }
  .raw-heading strong { flex-basis:100%; }
  .manufacturing-form--compact .identity-label { flex-wrap:wrap; }
  .manufacturing-form--compact .raw-heading strong { flex-basis:100%; }
}
p { line-height: 1.6; }
.note, small { color: #667085; }
.error { color: #c03a35; }
.warning-text { color: #a96800; }
.el-alert { margin: 10px 0; }
</style>
