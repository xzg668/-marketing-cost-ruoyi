<template>
  <el-dialog :model-value="true" :title="adding ? '新增下级' : '换件'" width="min(850px, 94vw)" append-to-body
    :close-on-click-modal="false" :show-close="!busy" :close-on-press-escape="!busy" @close="$emit('close')">
    <div class="part-context">
      <b>{{ adding ? '直接母件' : '原零件' }}</b>
      <span>{{ [row.hierarchy, row.name, row.materialCode || row.model].filter(Boolean).join(' · ') }}</span>
    </div>
    <p v-if="adding && row.attribute === '采购件'" class="notice">新增后，本次报价将此件按制造件展开，计入下级材料，不再计整件采购价。</p>
    <p v-else-if="!adding && descendants" class="notice">换件将同时替换原来的 {{ descendants }} 行下级，请核对新分支用量。</p>
    <el-radio-group v-model="source" :disabled="busy" aria-label="选料方式" @change="switchSource">
      <el-radio-button value="U9">U9 选料</el-radio-button>
      <el-radio-button value="MANUAL">手工录入</el-radio-button>
    </el-radio-group>
    <template v-if="source === 'U9'">
      <div class="part-search">
        <el-input v-model="keyword" aria-label="查找 U9 料品" placeholder="输入名称、型号或料号" clearable
          :disabled="busy" @input="reset" @keyup.enter="search" />
        <el-button type="primary" :disabled="busy || !keyword.trim()" @click="search">查询</el-button>
      </div>
      <el-table v-if="searched && !selected" :data="matches" size="small" border max-height="288" highlight-current-row>
        <el-table-column prop="code" label="料号" min-width="130" />
        <el-table-column prop="name" label="名称" min-width="104" />
        <el-table-column label="型号 / 规格" min-width="158">
          <template #default="{ row: item }">{{ item.model || '—' }}<small v-if="item.specification && item.specification !== item.model">{{ item.specification }}</small></template>
        </el-table-column>
        <el-table-column prop="attribute" label="属性" width="98" />
        <el-table-column prop="unit" label="单位" width="70" />
        <el-table-column v-if="!adding" label="U9 下级" width="100">
          <template #default="{ row: item }">
            <span v-if="item.attribute === '采购件'">无下级</span>
            <el-button v-else-if="['制造件','委外加工件'].includes(item.attribute)" link type="primary"
              :disabled="busy" @click="emit('inspect', item)">查看下级</el-button>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="72" fixed="right">
          <template #default="{ row: item }"><el-button link type="primary" :disabled="busy" @click="choose(item)">选用</el-button></template>
        </el-table-column>
        <template #empty>
          未查到匹配的料品
          <el-button link type="primary" :disabled="busy" @click="useKeyword">用此型号手工录入</el-button>
        </template>
      </el-table>
      <div v-if="partPreview && !selected" class="part-preview" role="region" aria-label="U9 下级用量">
        <strong>{{ partPreview.code }}</strong>
        <span v-if="!partPreview.children.length"> 在 U9 没有下级，选用后请核实用料。</span>
        <template v-else>
          <span> 的直接下级，选用后可修改用量</span>
          <el-table :data="partPreview.children" size="small" max-height="200">
            <el-table-column prop="materialCode" label="子件料号" min-width="135" />
            <el-table-column prop="name" label="零件名称" min-width="120" />
            <el-table-column prop="attribute" label="属性" width="105" />
            <el-table-column label="每个母件用量" min-width="145" align="right">
              <template #default="{ row: child }">{{ technicalBomQuantity(child.quantity) }} {{ child.unit }}</template>
            </el-table-column>
          </el-table>
        </template>
      </div>
      <p v-if="selected" class="chosen">
        {{ [selected.code, selected.name, selected.model, selected.attribute].filter(Boolean).join(' · ') }}
        <el-button link type="primary" :disabled="busy" @click="selected = null">重选</el-button>
      </p>
    </template>
    <el-form v-if="editing" label-position="top" class="part-fields" :disabled="busy" @submit.prevent="accept">
      <template v-if="manual">
        <el-form-item label="型号 / 料号" required>
          <el-input v-model="part.model" aria-label="手工型号或料号" placeholder="未建档时以型号作为本次料号" maxlength="128" />
        </el-form-item>
        <el-form-item label="零件名称" required>
          <el-input v-model="part.name" aria-label="零件名称" placeholder="输入零件名称" maxlength="128" />
        </el-form-item>
        <el-form-item label="属性" required>
          <el-select v-model="part.attribute" aria-label="零件属性">
            <el-option v-for="attr in ['采购件','制造件','委外加工件']" :key="attr" :value="attr" />
          </el-select>
        </el-form-item>
      </template>
      <el-form-item label="实际用量（每个直接母件）" required>
        <el-input v-model="quantity" aria-label="实际用量" placeholder="输入大于 0 的用量" inputmode="decimal" />
      </el-form-item>
      <el-form-item label="用量单位" required>
        <el-select v-if="manual" v-model="part.unit" aria-label="用量单位" filterable allow-create default-first-option
          placeholder="选择或输入单位">
          <el-option v-for="unit in units" :key="unit" :value="unit" />
        </el-select>
        <span v-else>{{ selected.unit || '请先核实料品档案单位' }}</span>
      </el-form-item>
    </el-form>
    <p v-if="manual" class="hint">仅用于本次报价。保存后系统会检查价格，缺价时请到「价格」补录。</p>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <template #footer>
      <el-button :disabled="busy" @click="$emit('close')">取消</el-button>
      <el-button v-if="editing" type="primary" :disabled="!ready" :loading="busy" @click="accept">
        {{ adding ? '确认新增' : '确认换件' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { partNumber } from '../../utils/drawingPartIdentity.js'
import { technicalBomQuantity } from '../../utils/technicalBomQuantity.js'

const props = defineProps({ row: Object, action: String, matches: Array, searched: Boolean,
  busy: Boolean, error: String, descendants: Number, currentManual: Object, partPreview: Object })
const emit = defineEmits(['close', 'search', 'reset', 'accept', 'inspect'])
const keyword = defineModel('keyword', { type: String, default: '' })
const adding = props.action === 'ADD'
const current = adding ? null : props.currentManual
const source = ref(current ? 'MANUAL' : 'U9')
const manual = computed(() => source.value === 'MANUAL')
const selected = ref(null)
const editing = computed(() => manual.value || !!selected.value)
const quantity = ref(adding ? '' : props.row.quantity)
const units = ['只', '件', '个', '套', '千克', '克', '米', '毫米', '平方米', '升', '毫升', '卷']
const part = reactive({ name: current?.name || '', model: current?.model || '',
  attribute: current?.attribute || '采购件', unit: current?.unit || (adding ? '' : props.row.unit) })
const ready = computed(() => /^(?:\d+\.?\d*|\.\d+)$/.test(quantity.value.trim()) && Number(quantity.value) > 0
  && (manual.value ? partNumber(part.model) && partNumber(part.name) && partNumber(part.unit) : selected.value?.unit))
function reset() { selected.value = null; emit('reset') }
function search() {
  if (props.busy || !keyword.value.trim()) return
  selected.value = null
  emit('search')
}
function switchSource() {
  reset()
  if (manual.value && !part.model) part.model = keyword.value.trim()
}
function useKeyword() {
  part.model = keyword.value.trim()
  source.value = 'MANUAL'
  switchSource()
}
function choose(item) {
  selected.value = item
  if (adding) return
  quantity.value = item.unit === props.row.unit ? props.row.quantity : ''
  if (item.unit && quantity.value) accept()
}
function accept() {
  if (props.busy || !ready.value) return
  const identity = manual.value ? { manual: { ...part, name: part.name.trim(), model: part.model.trim(), unit: part.unit.trim() } }
    : { materialCode: selected.value.code, attribute: selected.value.attribute }
  emit('accept', { ...identity, quantity: quantity.value.trim() })
}
</script>

<style scoped>
.part-context,.part-search,.chosen { display:flex; align-items:center; gap:12px; margin:0 0 16px; }
.part-context b { color:#18374e; white-space:nowrap; }
.part-context span,.chosen { overflow-wrap:anywhere; }
.part-search,.part-fields { margin-top:16px; }
.part-fields { display:grid; grid-template-columns:repeat(auto-fit,minmax(216px,1fr)); column-gap:18px; }
.part-fields :deep(.el-form-item) { margin-bottom:14px; }
.notice { margin:0 0 16px; color:#925112; }
.part-preview { margin-top:14px; border-left:3px solid #186b96; padding:10px 12px; background:#f2f8fb; color:#29465d; }
.part-preview .el-table { margin-top:8px; }
.hint,small { display:block; color:#536780; line-height:1.55; }
.hint { margin:0 0 6px; }
@media (max-width:600px) { .part-fields { grid-template-columns:1fr; } }
</style>
