<template>
  <div class="tree-heading">
    <strong>BOM 明细</strong>
    <span>共 {{ rows.length }} 行</span>
    <template v-if="pending.length">
      <span class="attention" role="status">{{ pending.length }} 行待处理</span>
      <el-checkbox v-model="onlyPending" :disabled="busy">只看待处理</el-checkbox>
    </template>
    <span class="guidance">{{ mode === 'UPLOAD' ? '实际用量 = 图上数量 × 单件计价用量' : '用量按每个直接母件填写，换件后请核对下级用量' }}</span>
    <el-button v-if="!onlyPending && branches.length" link type="primary" @click="toggleBranches">{{ expanded ? '收起全部' : '展开全部' }}</el-button>
  </div>
  <el-table :data="visible" border size="small" max-height="500" class="technical-bom-table" row-key="hierarchy"
    :default-expand-all="expanded" :key="String(onlyPending) + expanded" :indent="14" :row-class-name="rowStyle">
    <template #empty>尚未填写 BOM，补录后在这里查看子件明细</template>
    <el-table-column label="层级 / 零件名称" min-width="192" fixed="left">
      <template #default="{ row }">
        <span class="path">{{ row.hierarchy }}</span> {{ row.input.name || '—' }}
        <small v-if="row.generated">补录用料</small>
      </template>
    </el-table-column>
    <el-table-column label="料号 / 图号" min-width="170">
      <template #default="{ row }">
        {{ row.displayCode || '—' }}
        <small v-if="row.input.drawing?.code && row.input.drawing.code !== row.displayCode">图号 {{ row.input.drawing.code }}</small>
      </template>
    </el-table-column>
    <el-table-column label="属性" min-width="95">
      <template #default="{ row }">{{ row.input.attribute || '待确认' }}<small v-if="row.rawMaterial">{{ row.rawMaterial.evidence?.processType }}</small></template>
    </el-table-column>
    <el-table-column v-if="mode === 'UPLOAD'" label="图上数量" width="89" align="right">
      <template #default="{ row }">{{ row.input.drawing?.count ?? '—' }}</template>
    </el-table-column>
    <el-table-column v-if="mode === 'UPLOAD'" label="单件计价用量" min-width="130" align="right">
      <template #default="{ row }">
        <span v-if="row.usage">{{ row.usage }} {{ row.unit }}</span>
        <span v-else>—</span>
      </template>
    </el-table-column>
    <el-table-column label="实际用量" min-width="144" align="right">
      <template #default="{ row }">
        <div v-if="mode === 'REFERENCE' && canFill && !row.generated" class="quantity">
          <el-input :model-value="row.input.quantity" inputmode="decimal" size="small" :disabled="busy"
            :aria-label="'层级' + row.hierarchy + '子件用量'" @input="changeQuantity(row, $event)"
            @change="$emit('save-quantity')" @keyup.enter="$event.target.blur()" /> {{ row.unit }}
        </div>
        <span v-else-if="row.actual !== ''">{{ row.actual }} {{ row.unit }}</span>
        <span v-else>—</span>
      </template>
    </el-table-column>
    <el-table-column label="型号 / 规格" min-width="156">
      <template #default="{ row }">{{ row.input.model || '—' }}<small v-if="row.input.specification">{{ row.input.specification }}</small></template>
    </el-table-column>
    <el-table-column label="材料 / 单重" min-width="135">
      <template #default="{ row }">
        {{ row.input.material || '—' }}
        <small v-if="row.input.netWeight != null">{{ row.input.netWeight }} {{ row.input.netWeightUnit }}</small>
        <small v-if="row.rawMaterial?.evidence?.netWeightChange">
          技术改为 {{ row.rawMaterial.evidence.netWeightChange.afterG }} g
        </small>
      </template>
    </el-table-column>
    <el-table-column v-if="canFill || pending.length" label="处理" fixed="right" min-width="185">
      <template #default="{ row }">
        <div v-if="row.pending" class="attention">{{ row.pending.message }}</div>
        <template v-if="canFill && !row.generated">
          <el-button v-if="mode === 'REFERENCE'" link type="primary" :disabled="busy" @click="$emit('replace', row.input)">换件</el-button>
          <template v-if="!preview">
            <el-button v-if="row.pending && actions[row.pending.kind]" link type="primary" :disabled="busy"
              @click="$emit('decide', row, row.pending.kind)">{{ actions[row.pending.kind] }}</el-button>
            <el-button v-if="row.pending?.kind === 'RETRY'" link type="primary" :disabled="busy" @click="$emit('retry')">重新检查</el-button>
            <el-button v-if="row.rawMaterial" link type="primary" :disabled="busy" @click="$emit('decide', row, 'RAW')">修改用料</el-button>
            <el-button v-if="row.selection?.materialCode || row.selection?.supplyMode" link type="primary" :disabled="busy"
              @click="$emit('decide', row, 'SUPPLY')">{{ row.selection?.supplyMode ? '改供货方式' : '重选料号' }}</el-button>
            <el-button v-if="row.input.drawing && row.usage && canAdjustUsage(row)" link type="primary" :disabled="busy"
              @click="$emit('decide', row, 'USAGE')">改计价用量</el-button>
          </template>
        </template>
        <span v-if="row.generated">随母件修改</span>
      </template>
    </el-table-column>
  </el-table>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { bomTree } from '../../utils/technicalBomTree.js'

const props = defineProps({ rows: Array, nodes: Array, canFill: Boolean, preview: Boolean, busy: Boolean, mode: String })
const emit = defineEmits(['quantity', 'save-quantity', 'replace', 'decide', 'retry'])
const actions = { MATERIAL: '选料号', SUPPLY: '选料号或供货方式', USAGE: '填计价用量', RAW: '补用料' }
const tree = computed(() => bomTree(props.rows, props.nodes))
const branches = computed(() => tree.value.filter(row => row.children?.length))
const expanded = ref(props.rows.length <= 300)
const onlyPending = ref(false)
const pending = computed(() => {
  const rows = []
  function collect(branches) {
    for (const { children, ...row } of branches) {
      if (row.pending) rows.push(row)
      if (children) collect(children)
    }
  }
  collect(tree.value)
  return rows
})
watch(() => pending.value.length, count => { if (!count) onlyPending.value = false })
const visible = computed(() => onlyPending.value ? pending.value : tree.value)
function toggleBranches() { expanded.value = !expanded.value }
function rowStyle({ row }) { return row.pending ? 'pending-row' : '' }
function changeQuantity(row, value) { emit('quantity', row.input, value) }
function canAdjustUsage(row) { return ['g','kg','克','千克','公斤'].includes(row.unit?.toLowerCase()) || row.selection?.unitUsage != null }
</script>

<style scoped>
.tree-heading,.quantity { display:flex;align-items:center;gap:10px; }
.tree-heading { font-size:13px;color:#54657a;margin:10px 0;flex-wrap:wrap; }
.tree-heading strong { color:#253445;font-size:15px; }
.tree-heading .el-button { margin-left:auto; }
.guidance { color:#536780;margin-left:8px; }
.attention { color:#925112;font-size:13px;line-height:1.6; }
.path,small { color:#66778a; }
small { display:block;line-height:1.55; }
.quantity { gap:5px;white-space:nowrap; }
.technical-bom-table :deep(.pending-row) { --el-table-tr-bg-color:#fff8e7; }
.technical-bom-table :deep(.cell) { overflow-wrap:anywhere;word-break:normal; }
.technical-bom-table :deep(input) { text-align:right; }
</style>
