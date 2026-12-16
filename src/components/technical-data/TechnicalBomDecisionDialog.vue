<template>
  <el-dialog :model-value="true" :title="title" :width="kind === 'RAW' ? 'min(1050px, 94vw)' : 'min(810px, 94vw)'"
    append-to-body :show-close="!saving" :close-on-click-modal="false" :close-on-press-escape="!saving" :before-close="close">
    <p class="part">{{ [row.hierarchy, input.name, row.displayCode, row.displayCode !== input.drawing?.code && input.drawing?.code].filter(Boolean).join(' · ') }}</p>
    <el-alert v-if="error || localError" :title="error || localError" type="error" :closable="false" />
    <template v-if="kind === 'RAW'">
      <TechnicalDataManufacturingForm ref="rawForm" compact editable :product-id="productId" :initial-state="materialState"
        :bom-path="row.hierarchy" :save-bom-material="acceptMaterial" @busy="readingRaw = $event" @dirty="dirty = $event" />
    </template>
    <div v-else-if="kind === 'USAGE'" class="usage">
      <label for="usage">一个{{ input.name }}的计价用量</label>
      <el-input id="usage" v-model="usage" :disabled="saving" inputmode="decimal" @keyup.enter="saveUsage">
        <template #append>{{ row.unit }}</template>
      </el-input>
      <p>实际用量 = 图上数量 {{ input.drawing?.count }} × 单件计价用量</p>
    </div>
    <template v-else>
      <div v-if="!onlyCandidates" class="search">
        <el-input v-model="keyword" aria-label="查询料号或型号" placeholder="输入料号或型号" clearable :disabled="saving" @keyup.enter="search" />
        <el-button :disabled="saving" :loading="loading" @click="search">查询</el-button>
      </div>
      <el-table v-if="onlyCandidates || searched" v-loading="loading" :data="options" size="small" max-height="320" border>
        <el-table-column prop="code" label="料号" min-width="125" />
        <el-table-column prop="name" label="名称" min-width="110" />
        <el-table-column prop="model" label="型号" min-width="125" />
        <el-table-column prop="specification" label="规格" min-width="145" />
        <el-table-column label="操作" width="80">
          <template #default="{ row: option }">
            <el-button link type="primary" :disabled="saving || loading" @click="choose({ materialCode: option.code })">{{ option.code === row.selection?.materialCode ? '当前料号' : '选用' }}</el-button>
          </template>
        </el-table-column>
        <template #empty>{{ onlyCandidates ? '候选料号有变化，请重新检查 BOM' : '未查到料号' }}</template>
      </el-table>
      <div v-if="!onlyCandidates" class="manual">
        <p>没有对应的 U9 料号时，请确认供货方式。</p>
        <el-radio-group v-model="supplyMode" :disabled="saving" aria-label="供货方式">
          <el-radio-button value="PURCHASE">采购件</el-radio-button>
          <el-radio-button value="MANUFACTURE">自制件</el-radio-button>
          <el-radio-button value="OUTSOURCE">委外加工件</el-radio-button>
        </el-radio-group>
        <div v-if="supplyMode" class="identification">
          <label>图号或型号<el-input v-model="itemNo" maxlength="128" :disabled="saving" /></label>
          <label>用量单位<el-input v-model="unit" maxlength="20" placeholder="件、kg 等" :disabled="saving" /></label>
        </div>
      </div>
    </template>
    <template #footer>
      <el-button :disabled="saving" @click="close">取消</el-button>
      <el-button v-if="kind === 'RAW'" type="primary" :loading="saving" :disabled="!rawForm?.canSave" @click="rawForm.save()">保存用料</el-button>
      <el-button v-else-if="kind === 'USAGE'" type="primary" :loading="saving" @click="saveUsage">保存用量</el-button>
      <el-button v-else-if="supplyMode && !onlyCandidates" type="primary" :loading="saving" :disabled="!unit.trim() || !itemNo.trim()"
        @click="choose({ supplyMode, itemNo: itemNo.trim(), unit: unit.trim() })">确认供货方式</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import { searchTechnicalBomReplacements, fetchTechnicalBomCandidates } from '../../api/technicalDataTasks'
import { materialEditorState } from '../../utils/technicalBomTree.js'
import TechnicalDataManufacturingForm from './TechnicalDataManufacturingForm.vue'

const props = defineProps({ productId: Number, state: Object, row: Object, kind: String, busy: Boolean, error: String })
const emit = defineEmits(['accept', 'close'])
const input = props.row.input
const selection = props.row.selection
const title = { RAW: '自制件用料', USAGE: '单件计价用量', MATERIAL: '选择实际使用的料号', SUPPLY: '确认零件来源' }[props.kind]
const rawForm = ref(null), readingRaw = ref(false), dirty = ref(false)
const saving = computed(() => props.busy || readingRaw.value)
const materialState = computed(() => materialEditorState(props.state, props.row.hierarchy))
const usage = ref(props.row.usage)
const keyword = ref(input.drawing?.code || ''), options = ref(props.row.pending?.candidates || [])
const supplyMode = ref(selection?.supplyMode || ''), unit = ref(selection?.unit || '件'), itemNo = ref(selection?.itemNo || keyword.value)
const onlyCandidates = ref(props.kind === 'MATERIAL' || !!selection?.materialCode)
const loading = ref(false), searched = ref(false), localError = ref('')
let cancelled = false
onBeforeUnmount(() => { cancelled = true })
onMounted(async () => {
  if (props.kind !== 'SUPPLY' || !selection?.materialCode) return
  loading.value = true
  try {
    const results = await fetchTechnicalBomCandidates(props.productId, props.row.hierarchy, props.state.rowVersion)
    if (cancelled) return
    options.value = results
    onlyCandidates.value = results.length > 0
  } catch (error) { localError.value = error.message || '读取候选料号失败，请重新打开' }
  finally { loading.value = false }
})
async function close() {
  if (saving.value) return
  if (dirty.value) {
    try { await ElMessageBox.confirm('用料尚未保存，确定放弃本次修改？', '取消填写', { confirmButtonText: '放弃修改', cancelButtonText: '继续填写' }) }
    catch { return }
  }
  emit('close')
}
async function search() {
  if (saving.value || loading.value || !keyword.value.trim()) return
  loading.value = true
  localError.value = ''
  options.value = []
  try {
    options.value = await searchTechnicalBomReplacements(props.productId, keyword.value.trim())
    searched.value = true
  } catch (error) { localError.value = error.message || '料号查询失败' }
  finally { loading.value = false }
}
function choose(selection) {
  if (!saving.value) emit('accept', { path: props.row.hierarchy, selection })
}
function saveUsage() {
  const amount = usage.value.trim()
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(amount) || !(Number(amount) > 0)) {
    localError.value = '请填写大于 0 的计价用量'
    return
  }
  choose({ unitUsage: amount })
}
function acceptMaterial(material) {
  if (!material?.rawMaterialNo) throw Error('请选择加工方式，填写原材料或毛坯')
  emit('accept', { path: props.row.hierarchy, material })
}
</script>

<style scoped>
.part { margin-top:0;font-weight:600; }
.search,.identification { display:flex;align-items:center;gap:12px;margin:14px 0; }
.identification label { display:grid;gap:5px; }
.manual { padding-top:10px; }
.usage { display:grid;gap:8px;max-width:400px;margin-top:18px; }
.usage p { margin:0;color:#536780; }
.el-alert { margin-bottom:12px; }
</style>
