<template>
  <el-dialog :model-value="true" :title="title" :width="kind === 'RAW' ? 'min(1050px, 94vw)' : 'min(810px, 94vw)'"
    append-to-body :show-close="!saving" :close-on-click-modal="false" :close-on-press-escape="!saving" :before-close="close">
    <p class="part">{{ [row.hierarchy, input.name, row.displayCode, row.displayCode !== input.drawing?.code && partNumber(input.drawing?.code)].filter(Boolean).join(' · ') }}</p>
    <el-alert v-if="error || localError" :title="error || localError" type="error" :closable="false" />
    <template v-if="kind === 'RAW'">
      <TechnicalDataManufacturingForm ref="rawForm" compact editable :product-id="productId" :initial-state="materialState"
        :bom-path="row.hierarchy" :save-bom-material="acceptMaterial" @busy="readingRaw = $event" @dirty="dirty = $event" />
    </template>
    <div v-else-if="kind === 'RECIPE'" v-loading="loading" class="recipe-editor">
      <p>图上数量为 {{ input.drawing.count }} 份。请核对每份配方的实际用量，图纸中的比例仅供参考。</p>
      <TechnicalDrawingRecipeForm v-if="recipe" ref="recipeForm" upload :editable="!saving" :product-id="productId"
        :row="{ name: input.name, hierarchy: row.hierarchy, specification: input.material, recipeComponents: recipe.recipeComponents }"
        :state="{ ...recipe, expectedVersion: state.rowVersion }"
        @dirty="dirty = $event" @error="localError = $event" @accept="choose({ components: $event })" />
    </div>
    <div v-else-if="kind === 'USAGE'" class="usage">
      <label for="usage">一个{{ input.name }}的计价用量</label>
      <el-input id="usage" v-model="usage" :disabled="saving" inputmode="decimal" @keyup.enter="saveUsage">
        <template #append>{{ row.unit }}</template>
      </el-input>
      <p v-if="input.drawing?.totalWeightG != null">原表总重 {{ input.drawing.totalWeightG }} g 已包含 {{ input.drawing.count }} 件。修改单件用量后，将按新用量乘以件数。</p>
      <p v-else>实际用量 = 图上数量 {{ input.drawing?.count }} × 单件计价用量</p>
    </div>
    <template v-else>
      <TechnicalPartSuggestions v-if="!onlyCandidates" :product-id="productId" :disabled="saving"
        :name="input.name" :drawing="input.drawing?.code" :material="input.material" :current="selection?.materialCode"
        @choose="choose({ materialCode: $event.materialNo })" />
      <el-table v-else v-loading="loading" :data="options" size="small" max-height="320" border>
        <el-table-column prop="code" label="料号" min-width="125" />
        <el-table-column prop="name" label="名称" min-width="110" />
        <el-table-column prop="model" label="型号" min-width="125" />
        <el-table-column prop="specification" label="规格" min-width="145" />
        <el-table-column label="操作" width="80">
          <template #default="{ row: option }">
            <el-button link type="primary" :disabled="saving || loading" @click="choose({ materialCode: option.code })">{{ option.code === row.selection?.materialCode ? '当前料号' : '选用' }}</el-button>
          </template>
        </el-table-column>
        <template #empty>候选料号有变化，请重新检查 BOM</template>
      </el-table>
      <div v-if="!onlyCandidates" class="manual">
        <p>没有合适的料号时，请确认供货方式。可按名称或材质核算，采购件缺价时在“价格”中补录。</p>
        <el-radio-group v-model="supplyMode" :disabled="saving" aria-label="供货方式">
          <el-radio-button value="PURCHASE">采购件</el-radio-button>
          <el-radio-button value="MANUFACTURE">自制件</el-radio-button>
          <el-radio-button value="OUTSOURCE">委外加工件</el-radio-button>
        </el-radio-group>
        <div v-if="supplyMode" class="identification">
          <label>核算编号或名称<el-input v-model="itemNo" aria-label="核算编号或名称" maxlength="128" show-word-limit :disabled="saving" /></label>
          <label>用量单位<el-input v-model="unit" maxlength="20" aria-label="用量单位" placeholder="件、卷、kg 等" :disabled="saving" /></label>
        </div>
      </div>
    </template>
    <template #footer>
      <el-button :disabled="saving" @click="close">取消</el-button>
      <el-button v-if="kind === 'RAW'" type="primary" :loading="saving" :disabled="!rawForm?.canSave" @click="rawForm.save()">保存用料</el-button>
      <el-button v-else-if="kind === 'RECIPE'" type="primary" :loading="saving" :disabled="!recipeForm" @click="recipeForm.save()">保存组分用料</el-button>
      <el-button v-else-if="kind === 'USAGE'" type="primary" :loading="saving" @click="saveUsage">保存用量</el-button>
      <el-button v-else-if="supplyMode && !onlyCandidates" type="primary" :loading="saving" :disabled="!partNumber(unit) || !partNumber(itemNo) || itemNo.length > 128"
        @click="choose({ supplyMode, itemNo: itemNo.trim(), unit: unit.trim() })">确认供货方式</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import { fetchTechnicalBomCandidates, fetchTechnicalBomRecipe } from '../../api/technicalDataTasks'
import { partDescription, partNumber } from '../../utils/drawingPartIdentity.js'
import TechnicalDrawingRecipeForm from './TechnicalDrawingRecipeForm.vue'
import TechnicalPartSuggestions from './TechnicalPartSuggestions.vue'
import { materialEditorState } from '../../utils/technicalBomTree.js'
import TechnicalDataManufacturingForm from './TechnicalDataManufacturingForm.vue'

const props = defineProps({ productId: Number, state: Object, row: Object, kind: String, busy: Boolean, error: String })
const emit = defineEmits(['accept', 'close'])
const input = props.row.input
const selection = props.row.selection
const recipeForm = ref(null), recipe = ref(null)
const title = { RECIPE: '确认配方用料', RAW: '自制件用料', USAGE: '单件计价用量', MATERIAL: '选择实际使用的料号', SUPPLY: '确认零件来源' }[props.kind]
const rawForm = ref(null), readingRaw = ref(false), dirty = ref(false)
const saving = computed(() => props.busy || readingRaw.value)
const materialState = computed(() => materialEditorState(props.state, props.row.hierarchy))
const usage = ref(input.drawing?.totalWeightG != null && selection?.unitUsage == null ? '' : props.row.usage)
const options = ref(props.row.pending?.candidates || [])
const proposed = partNumber(selection?.itemNo) || partNumber(input.drawing?.code) || partDescription(input.name, input.material)
const supplyMode = ref(selection?.supplyMode || ''), unit = ref(selection?.unit || '件'), itemNo = ref(proposed)
const onlyCandidates = ref(props.kind === 'MATERIAL' || !!selection?.materialCode)
const loading = ref(false), localError = ref('')
let cancelled = false
onBeforeUnmount(() => { cancelled = true })
onMounted(async () => {
  if (props.kind !== 'RECIPE' && (props.kind !== 'SUPPLY' || !selection?.materialCode)) return
  loading.value = true
  try {
    if (props.kind === 'RECIPE') {
      const data = await fetchTechnicalBomRecipe(props.productId, props.row.hierarchy, props.state.rowVersion)
      if (!cancelled) recipe.value = data
      return
    }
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
.identification { display:grid;grid-template-columns:2fr 1fr;gap:12px;margin:14px 0; }
.identification label { display:grid;gap:5px; }
.manual { padding-top:10px; }
.usage { display:grid;gap:8px;max-width:400px;margin-top:18px; }
.usage p { margin:0;color:#536780; }
.el-alert { margin-bottom:12px; }
</style>
