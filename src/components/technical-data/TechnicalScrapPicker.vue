<template>
  <div ref="panel" class="scrap-picker">
    <div v-if="manual" class="actions">
      <b>手填回收废料</b>
      <el-input v-model="text" aria-label="手填回收废料" placeholder="填写废料名称、型号、料号或其他标识"
        clearable maxlength="64" :disabled="busy" @keyup.enter="useText" />
      <el-button type="primary" :disabled="busy || !text.trim()" @click="useText">使用此废料</el-button>
      <el-button link type="primary" :disabled="busy" @click="manual = false">返回查询</el-button>
      <el-button link :disabled="busy" @click="emit('cancel')">取消</el-button>
      <span class="hint">按填写内容查价。没有价格时，到「价格」补填每公斤回收价。</span>
    </div>
    <template v-else>
      <div class="actions">
        <b>查找回收废料</b>
        <el-input v-model="keyword" clearable aria-label="查找回收废料" placeholder="输入料号、名称、型号或材质"
          :disabled="busy" @input="resetResults" @keyup.enter="search" />
        <el-button type="primary" plain :loading="searching" :disabled="busy || !keyword.trim()" @click="search">查询</el-button>
        <el-button link type="primary" :disabled="busy" @click="manual = true">手工填写</el-button>
        <el-button link :disabled="busy" @click="emit('cancel')">取消</el-button>
      </div>
      <div class="results">
        <span v-if="error" role="alert">{{ error }}</span>
        <span v-else-if="matches && !matches.length" role="status">未找到回收废料。可点「手工填写」，用废料名称、型号或料号补录。</span>
        <el-table v-else-if="matches" :data="matches" size="small" border max-height="246">
          <el-table-column prop="materialNo" label="废料料号" min-width="115" />
          <el-table-column prop="name" label="废料名称" min-width="150" />
          <el-table-column label="型号 / 规格" min-width="150">
            <template #default="{ row: option }">{{ [...new Set([option.model, option.specification].filter(value => value && value !== option.name))].join(' / ') || '—' }}</template>
          </el-table-column>
          <el-table-column label="匹配依据" min-width="128">
            <template #default="{ row: option }">{{ option.matchedMaterial ? '关联原料 ' + option.matchedMaterial : '废料本身' }}</template>
          </el-table-column>
          <el-table-column label="操作" width="88">
            <template #default="{ row: option }">
              <el-button link type="primary" :disabled="busy" @click="emit('choose', { scrapMaterialNo: option.materialNo }, option.name)">选用</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </template>
  </div>
</template>

<script setup>
import { nextTick, onMounted, ref } from 'vue'
import { searchManufacturingRecovery, searchTechnicalBomRecovery } from '../../api/technicalDataTasks'

const props = defineProps({ productId: Number, hierarchy: String, version: Number, initialKeyword: String, busy: Boolean })
const emit = defineEmits(['choose', 'cancel'])
const panel = ref(null)
const manual = ref(false), text = ref('')
const keyword = ref(props.initialKeyword || ''), searching = ref(false)
const matches = ref(null), error = ref('')
let generation = 0
function useText() {
  if (text.value.trim() && !props.busy) emit('choose', { scrapText: text.value.trim() })
}
function resetResults() {
  generation++
  matches.value = null
  error.value = ''
  searching.value = false
}
async function search() {
  const term = keyword.value.trim()
  if (!term || props.busy) return
  resetResults()
  const current = generation
  searching.value = true
  try {
    const found = props.hierarchy
      ? await searchTechnicalBomRecovery(props.productId, props.hierarchy, props.version, term)
      : await searchManufacturingRecovery(props.productId, term)
    if (current !== generation) return
    matches.value = found
    await nextTick()
    // 表格在下一帧测量内容高度，短窗口也要露出结果和选用按钮。
    requestAnimationFrame(() => {
      if (!manual.value && current === generation) panel.value?.scrollIntoView({ block: 'center' })
    })
  } catch (cause) {
    if (current === generation) error.value = cause?.message || '回收废料查询失败，请重试'
  } finally {
    if (current === generation) searching.value = false
  }
}
onMounted(() => {
  if (keyword.value.trim()) search()
  else panel.value?.scrollIntoView({ block: 'center' })
})
</script>

<style scoped>
.scrap-picker {
  grid-column: 1 / -1;
  scroll-margin-block: 16px;
  min-width: 0;
  font-size: 13px;
  padding-top: 14px;
  border-top: 1px solid #dce6ed;
  color: #17364e;
  --el-color-primary: #12668b;
}
.hint { flex-basis: 100%; }
.results :deep(.el-table) { --el-table-header-bg-color: #eff5f8; --el-table-header-text-color: #37556c; }
.results :deep(.el-table__row .cell) { font-size: 13px; line-height: 1.5; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
.actions .el-input { max-width: 380px; flex: 1 1 200px; }
.actions .el-button { margin-left: 0; }
.results, .hint { color: var(--workbench-muted, #546b83); }
.results:not(:empty) { margin-top: 8px; }
.results [role="alert"] { color: #b43026; }
</style>
