<template>
  <el-dialog :model-value="true" title="导入板换自制件重量数据" width="min(1160px, 96vw)" top="6vh"
    :close-on-click-modal="false" :close-on-press-escape="!busy" :show-close="!busy" @close="emit('close')">
    <p class="guide">从第 5 行开始填写。按原材料料号更新，原材料料号为空时按零部件型号更新。加工类型和零件料号不参与判重。文件以外的记录保留。</p>
    <div class="selection">
      <input ref="picker" hidden type="file" accept=".xlsx" @change="choose" />
      <el-button :disabled="busy" @click="picker.click()">{{ file ? '重新选择' : '选择 Excel 文件' }}</el-button>
      <span>{{ file?.name || '支持 .xlsx 文件，最大 10 MB' }}</span>
      <el-button v-if="file && !preview && !busy" link type="primary" @click="inspect">重新预览</el-button>
    </div>
    <el-alert v-if="error" type="error" :title="error" show-icon :closable="false" />
    <p v-if="checking" role="status">正在校验文件并计算重量…</p>
    <template v-if="preview">
      <div v-if="preview.errors.length" class="errors" role="alert">
        <strong>发现 {{ preview.errors.length }} 处错误，请修正后重新选择文件。当前没有写入数据。</strong>
        <p v-for="item in preview.errors" :key="item.row">第 {{ item.row }} 行　{{ item.message }}</p>
      </div>
      <p v-else-if="!canImportWeights(preview)" class="summary">全部 {{ preview.unchanged }} 条与现有数据一致，无需导入。</p>
      <p v-else class="summary">
        新增 <b>{{ preview.inserted }}</b> 条　更新 <b>{{ preview.updated }}</b> 条　未变更 {{ preview.unchanged }} 条
        <span v-if="preview.updated">展开更新行可核对修改前后的值。</span>
      </p>
      <el-table v-if="preview.rows.length" :data="visible" row-key="row" max-height="350">
        <el-table-column type="expand" width="40">
          <template #default="{ row }"><WeightDetails :weight="row.next" :before="row.action === 'UPDATE' ? row.previous.weight : null" /></template>
        </el-table-column>
        <el-table-column prop="row" label="行号" width="64" />
        <el-table-column label="处理" width="84">
          <template #default="{ row }">
            <el-tag disable-transitions effect="plain" :type="actions[row.action].type">{{ actions[row.action].label }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="加工类型" min-width="102"><template #default="{ row }">{{ row.next.input.processType || '—' }}</template></el-table-column>
        <el-table-column label="零件料号" min-width="125"><template #default="{ row }">{{ row.next.input.partNo || '—' }}</template></el-table-column>
        <el-table-column label="原材料料号" min-width="128"><template #default="{ row }">{{ row.next.input.materialNo || '—' }}</template></el-table-column>
        <el-table-column label="零部件型号" min-width="146"><template #default="{ row }">{{ row.next.input.partModel || '—' }}</template></el-table-column>
        <el-table-column v-for="mass in masses" :key="mass.key" :label="mass.label + '（kg）'" min-width="138" align="right">
          <template #default="{ row }">{{ row.next[mass.key] }}</template>
        </el-table-column>
      </el-table>
      <el-pagination v-if="preview.rows.length > 20" v-model:current-page="page" :total="preview.rows.length" :page-size="20" layout="total, prev, pager, next" />
    </template>
    <template #footer>
      <el-button :disabled="busy" @click="emit('close')">取消</el-button>
      <el-button type="primary" :loading="saving" :disabled="busy || !canImportWeights(preview)" @click="confirm">确认导入</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref, shallowRef } from 'vue'
import { ElMessage } from 'element-plus'
import { importWeights, previewWeights } from '../../api/plateMakeWeights'
import { canImportWeights, masses } from '../../utils/plateMakeWeights'
import WeightDetails from './WeightDetails.vue'

const emit = defineEmits(['close', 'imported'])
const actions = { INSERT: { label: '新增', type: 'success' }, UPDATE: { label: '更新', type: 'warning' }, UNCHANGED: { label: '未变更', type: 'info' } }
const file = shallowRef(null), preview = shallowRef(null), picker = ref(null)
const checking = ref(false), saving = ref(false), page = ref(1), error = ref('')
const busy = computed(() => checking.value || saving.value)
const visible = computed(() => preview.value.rows.slice((page.value - 1) * 20, page.value * 20))

function choose(event) {
  const selected = event.target.files[0]
  event.target.value = ''
  if (!selected || busy.value) return
  file.value = selected
  inspect()
}

async function inspect() {
  if (busy.value || !file.value) return
  preview.value = null
  error.value = ''
  page.value = 1
  checking.value = true
  try {
    preview.value = await previewWeights(file.value)
  } catch (failure) {
    error.value = failure.message
  } finally {
    checking.value = false
  }
}

async function confirm() {
  if (busy.value || !canImportWeights(preview.value)) return
  saving.value = true
  try {
    const result = await importWeights(file.value, preview.value.fingerprint)
    ElMessage.success(`已新增 ${result.inserted} 条，更新 ${result.updated} 条，未变更 ${result.unchanged} 条`)
    emit('imported')
  } catch (failure) {
    error.value = failure.message
    preview.value = null
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.guide { color: #465f71; margin: 0 0 16px; line-height: 1.7; }
.selection { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; padding: 14px 16px; background: #f3f7fa; margin-bottom: 14px; overflow-wrap: anywhere; }
.summary { font-variant-numeric: tabular-nums; }
.summary span { margin-left: 16px; color: #586f80; }
.errors { color: #ad322a; max-height: 145px; overflow: auto; line-height: 1.6; margin: 10px 0; }
.errors p { margin: 4px 0; }
.el-pagination { margin-top: 12px; }
</style>
