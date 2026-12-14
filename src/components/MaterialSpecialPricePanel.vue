<template>
  <el-card v-if="!processingFee" shadow="never">
    <div class="policy-heading">
      <div><h3>特殊物料取价</h3><p>启用后仅使用指定类型的价格；缺少符合更新方式的数据时，提醒财务导入并等待核算。</p></div>
      <el-button v-if="canEdit" type="primary" @click="edit()">新增配置</el-button>
    </div>
    <el-form inline @submit.prevent="load">
      <el-form-item label="物料"><el-input v-model="search" placeholder="料号、名称、规格或型号" clearable style="width: 260px" /></el-form-item>
      <el-form-item><el-button native-type="submit" type="primary">查询</el-button></el-form-item>
    </el-form>
    <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon />
    <el-table v-loading="loading" :data="rows" row-key="id" stripe>
      <el-table-column prop="materialCode" label="料号" min-width="145" />
      <el-table-column prop="materialName" label="名称" min-width="140" />
      <el-table-column prop="materialSpec" label="规格" min-width="170" />
      <el-table-column prop="materialModel" label="型号" min-width="140" />
      <el-table-column label="组织" width="95"><template #default="{ row }">{{ row.priceOrgCode === 'ALL' ? '全部组织' : row.priceOrgCode }}</template></el-table-column>
      <el-table-column label="计价用途" min-width="130"><template #default="{ row }">{{ row.priceUsage === feeUsage ? '委外加工费' : '物料通用' }}</template></el-table-column>
      <el-table-column label="限定价格类型" min-width="125"><template #default="{ row }">{{ (row.priceUsage === feeUsage ? feeLabels : labels)[row.priceType] || row.priceType }}</template></el-table-column>
      <el-table-column label="更新方式" min-width="170"><template #default="{ row }">{{ row.refreshMode === 'CURRENT_MONTH' ? '每月重新导入' : '当月优先，允许沿用最新' }}</template></el-table-column>
      <el-table-column label="状态" width="85"><template #default="{ row }"><el-tag :type="row.enabled ? 'success' : 'info'">{{ row.enabled ? '启用' : '停用' }}</el-tag></template></el-table-column>
      <el-table-column prop="reminderText" label="提醒说明" min-width="200" />
      <el-table-column v-if="canEdit" label="操作" width="80" fixed="right"><template #default="{ row }"><el-button link type="primary" @click="edit(row)">编辑</el-button></template></el-table-column>
      <template #empty><el-empty :description="error ? '查询失败，请重试' : '暂无特殊配置，物料按普通规则取价'" /></template>
    </el-table>
    <p class="policy-note">配置持续有效；价格按所选更新方式检查。修改配置后，相关产品下次核算重新检查取价，历史成本保留。</p>
  </el-card>
  <el-dialog v-model="opened" :title="form.priceUsage === feeUsage ? '确认委外加工费取价来源' : form.id ? '编辑特殊物料取价' : '新增特殊物料取价'" width="660px" :close-on-click-modal="false" :close-on-press-escape="!saving" :show-close="!saving" @closed="emit('closed')">
    <el-alert v-if="editError" :title="editError" type="error" :closable="false" show-icon />
    <el-form label-width="120px" :disabled="saving || loading">
      <el-form-item label="料号" required><el-input v-model="form.materialCode" :disabled="!!processingFee || form.priceUsage === feeUsage && !!form.id"><template #append><el-button v-if="!processingFee" :loading="lookingUp" @click="lookup">查询料品档案</el-button></template></el-input></el-form-item>
      <el-form-item v-if="matches.length > 1" label="档案记录"><el-select v-model="selectedMaster" @change="useMaster" style="width: 100%"><el-option v-for="(item, i) in matches" :key="i" :value="i" :label="[item.materialName, item.materialSpec, item.materialModel].filter(Boolean).join(' / ')" /></el-select></el-form-item>
      <el-form-item label="名称"><el-input v-model="form.materialName" :disabled="quoteOnly" maxlength="128" /></el-form-item>
      <el-form-item v-if="!quoteOnly" label="规格"><el-input v-model="form.materialSpec" maxlength="128" /></el-form-item>
      <el-form-item v-if="!quoteOnly" label="型号"><el-input v-model="form.materialModel" maxlength="128" /></el-form-item>
      <el-form-item label="取价组织" required><el-select v-model="form.priceOrgCode" :disabled="!!processingFee || form.priceUsage === feeUsage && !!form.id"><el-option v-if="form.priceUsage !== feeUsage" value="ALL" label="全部组织" /><el-option value="210" label="210" /><el-option value="220" label="220" /></el-select></el-form-item>
      <el-form-item v-if="!processingFee" label="计价用途"><el-select v-model="form.priceUsage" :disabled="!!form.id" @change="resetPriceType"><el-option value="MATERIAL" label="物料通用" /><el-option :value="feeUsage" label="委外加工费" /></el-select></el-form-item>
      <el-form-item :label="form.priceUsage === feeUsage ? '加工费来源' : '限定价格类型'" required><el-select v-model="form.priceType" placeholder="请选择"><el-option v-for="(label, value) in form.priceUsage === feeUsage ? feeLabels : labels" :key="value" :value="value" :label="label"
        :disabled="quoteOnly && value !== 'INQUIRY_FIXED' || !!processingFee && value === 'INQUIRY_FIXED' && !fixedInquiry" /></el-select></el-form-item>
      <el-form-item v-if="processingFee?.processingFeeReview?.options?.length" label="当前候选">
        <div>
          <div v-for="option in processingFee.processingFeeReview.options" :key="`${option.type}:${option.taxBasis}`">
            {{ feeLabels[option.type] }} {{ option.unitPrice }} 元/{{ option.unit }}（{{ option.taxBasis === 'INCLUDED' ? '含税' : '未税' }}） {{ option.supplierName }} {{ option.approval }}
          </div>
        </div>
      </el-form-item>
      <el-form-item v-if="form.priceUsage !== feeUsage" label="更新方式" required><el-select v-model="form.refreshMode" style="width: 100%"><el-option value="CURRENT_MONTH" label="每月重新导入：仅接受当月数据" /><el-option value="LATEST_VALID" label="允许沿用：当月优先，没有则取最近有效历史数据" /></el-select></el-form-item>
      <p v-else class="policy-note">同一业务单元、取价组织和料号的委外加工费，跨报价单、跨月沿用所选来源。</p>
      <el-form-item v-if="!quoteOnly" label="启用"><el-switch v-model="form.enabled" /></el-form-item>
      <el-form-item v-if="!quoteOnly" label="提醒说明"><el-input v-model="form.reminderText" type="textarea" maxlength="500" show-word-limit /></el-form-item>
    </el-form>
    <template #footer><el-button :disabled="saving" @click="opened = false">取消</el-button><el-button type="primary" :loading="saving" :disabled="loading || !!processingFee && !!error || quoteOnly && (!canChooseInquiry || form.priceType !== 'INQUIRY_FIXED')" @click="save">{{ form.priceUsage === feeUsage ? '保存确认' : '保存' }}</el-button></template>
  </el-dialog>
</template>

<script setup>
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useUserStore } from '../store/modules/user'
import { chooseFixedInquiryFee, fetchSpecialPriceRules, findSpecialPriceMaterial, saveSpecialPriceRule } from '../api/materialPriceTypes'

const user = useUserStore()
const props = defineProps({
  processingFee: { type: Object, default: null },
  quote: { type: Object, default: null },
})
const emit = defineEmits(['saved', 'closed'])
const canEdit = computed(() => user.permissions.includes('*:*:*') || user.permissions.includes('base:material-price-type:edit'))
const labels = { INQUIRY: '询价', FIXED: '固定价', LINKED: '联动价', RANGE: '区间价', SETTLE_FIXED: '结算固定价', SETTLE_LINKED: '结算联动价' }
const feeUsage = 'OUTSOURCE_PROCESS_FEE'
const feeLabels = { FIXED: 'SRM 固定价', ORDER: '订单价', INQUIRY_FIXED: '询价-固定价' }
const quoteOnly = computed(() => !!props.processingFee && !canEdit.value)
const fixedInquiry = computed(() => props.processingFee?.processingFeeReview?.options?.find(
  option => option.type === 'INQUIRY_FIXED' && option.inquiryRuleId))
const canChooseInquiry = computed(() => !!props.quote?.bomBuildBatchId && !!fixedInquiry.value
  && user.permissions.includes('ingest:quote:cost-run:execute'))
const search = ref(''), rows = ref([]), loading = ref(false), error = ref(''), opened = ref(false), saving = ref(false), editError = ref('')
const form = ref({}), matches = ref([]), selectedMaster = ref(null), lookingUp = ref(false)
let readGeneration = 0, editGeneration = 0, active = true
const unwrap = (value) => value?.data ?? value
const message = (failure) => failure?.message || '操作失败，请重试'
async function load() {
  const generation = ++readGeneration
  loading.value = true; error.value = ''
  try { const result = unwrap(await fetchSpecialPriceRules(props.processingFee?.materialCode || search.value)); if (active && generation === readGeneration) rows.value = Array.isArray(result) ? result : [] }
  catch (failure) { if (active && generation === readGeneration) error.value = message(failure) }
  finally { if (active && generation === readGeneration) loading.value = false }
}
function edit(row) {
  ++editGeneration; editError.value = ''; matches.value = []; selectedMaster.value = null; lookingUp.value = false
  const fee = props.processingFee
  form.value = row ? { ...row, priceUsage: row.priceUsage || 'MATERIAL', enabled: Boolean(row.enabled), expectedVersion: row.version } : {
    materialCode: fee?.materialCode || '', materialName: fee?.materialName || '', materialSpec: '', materialModel: '',
    priceOrgCode: fee?.priceOrgCode || 'ALL', priceUsage: fee ? feeUsage : 'MATERIAL', enabled: true, reminderText: '',
  }
  if (!row) resetPriceType()
  opened.value = true
}
function resetPriceType() {
  const isFee = form.value.priceUsage === feeUsage
  if (isFee && form.value.priceOrgCode === 'ALL') form.value.priceOrgCode = ''
  form.value.priceType = isFee ? props.processingFee ? '' : 'FIXED' : 'INQUIRY'
  form.value.refreshMode = isFee ? 'LATEST_VALID' : 'CURRENT_MONTH'
}
function useMaster(index) {
  const item = matches.value[index]
  if (item) Object.assign(form.value, { materialName: item.materialName || '', materialSpec: item.materialSpec || '', materialModel: item.materialModel || '' })
}
async function lookup() {
  const generation = editGeneration, code = form.value.materialCode?.trim()
  if (!code) { editError.value = '请输入料号'; return }
  lookingUp.value = true; editError.value = ''
  try {
    const result = unwrap(await findSpecialPriceMaterial(code))
    if (!active || generation !== editGeneration || code !== form.value.materialCode?.trim() || !opened.value) return
    matches.value = Array.isArray(result) ? result : []
    if (matches.value.length === 1) { selectedMaster.value = 0; useMaster(0) }
    else editError.value = matches.value.length ? '该料号有多套档案信息，请选择对应记录' : '料品档案中没有匹配记录，请核对料号'
  } catch (failure) { if (active && generation === editGeneration) editError.value = message(failure) }
  finally { if (active && generation === editGeneration) lookingUp.value = false }
}
async function save() {
  if (saving.value || loading.value || props.processingFee && error.value) return
  if (!canEdit.value && !(quoteOnly.value && canChooseInquiry.value && form.value.priceType === 'INQUIRY_FIXED')) return
  if (props.processingFee && form.value.priceType === 'INQUIRY_FIXED' && !fixedInquiry.value) {
    editError.value = '当前没有可用的固定询价，请刷新后重试'
    return
  }
  if (!form.value.materialCode?.trim()) { editError.value = '请输入料号'; return }
  if (!form.value.priceOrgCode) { editError.value = '请选择取价组织'; return }
  if (!form.value.priceType) { editError.value = '请选择委外加工费来源'; return }
  const generation = editGeneration
  saving.value = true; editError.value = ''
  try {
    if (quoteOnly.value) {
      const { oaNo, itemId, periodMonth, bomBuildBatchId } = props.quote
      const { materialCode, priceOrgCode, processingFeeReview } = props.processingFee
      await chooseFixedInquiryFee(oaNo, itemId, {
        materialCode, priceOrgCode, periodMonth, bomBuildBatchId,
        expectedVersion: processingFeeReview.policyVersion, inquiryRuleId: fixedInquiry.value.inquiryRuleId,
      })
    } else {
      await saveSpecialPriceRule(form.value.id, { ...form.value })
    }
    if (active && generation === editGeneration) {
      opened.value = false
      ElMessage.success(props.processingFee ? '加工费来源已保存，请点击「核算本产品」' : '配置已保存，相关产品下次核算重新检查取价')
      if (props.processingFee) emit('saved')
      else await load()
    }
  }
  catch (failure) { if (active && generation === editGeneration) editError.value = message(failure) }
  finally { saving.value = false }
}
watch(() => user.businessUnitType, () => { ++editGeneration; opened.value = false; rows.value = []; if (!props.processingFee) load() })
onMounted(async () => {
  const fee = props.processingFee
  if (!fee) return load()
  edit()
  if (quoteOnly.value) {
    form.value.priceType = fee.processingFeeReview?.confirmedType || ''
    return
  }
  const generation = editGeneration
  await load()
  if (!active || generation !== editGeneration || !opened.value) return
  if (error.value) { editError.value = error.value; return }
  const existing = rows.value.find(row => row.priceUsage === feeUsage
      && row.materialCode === fee.materialCode && row.priceOrgCode === fee.priceOrgCode)
  if (existing) edit(existing)
})
onBeforeUnmount(() => { active = false; ++readGeneration; ++editGeneration })
</script>

<style scoped>
.policy-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.policy-heading h3 { margin: 0 0 8px; }
.policy-heading p, .policy-note { color: #606266; font-size: 13px; line-height: 1.6; }
</style>
