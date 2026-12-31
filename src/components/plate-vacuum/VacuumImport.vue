<template>
  <el-dialog :model-value="true" title="导入板换真空炉用电费用一览表" width="min(800px, 96vw)" top="6vh"
    :close-on-click-modal="false" :close-on-press-escape="!busy" :show-close="!busy" @close="emit('close')">
    <p>请保留「技术提供的满炉数表格」A～AK 列，从第 4 行填写。</p>
    <p><strong>B 列必填</strong>，每行填一个完整型号，同一型号只填一次。</p>
    <p><strong>N 列必填</strong>，满炉数填正整数，例如 240。免收时填“无需用电”。</p>
    <p>同型号的满炉数和用电选择对所有年度生效。{{ year }} 年的电费按年度配置计算，导入不会修改年度配置。</p>
    <div class="selection">
      <input ref="picker" hidden type="file" accept=".xlsx" @change="choose" />
      <el-button :disabled="busy" @click="picker.click()">{{ file ? '重新选择' : '选择 Excel 文件' }}</el-button>
      <span>{{ file?.name || '支持 .xlsx 文件，最大 10 MB' }}</span>
      <el-button v-if="error" type="primary" link :disabled="busy" @click="preview">重新预览</el-button>
    </div>
    <el-alert v-if="error" :title="error" type="error" show-icon :closable="false" />
    <p v-if="checking" role="status">正在检查文件…</p>
    <template v-if="plan">
      <div v-if="plan.errors.length" class="errors" role="alert">
        <strong>发现 {{ plan.errors.length }} 处错误，尚未写入。请修正后重新选择文件。</strong>
        <p v-for="(issue, index) in plan.errors" :key="index">
          <span v-if="issue.row">第 {{ issue.row }} 行　</span>{{ issue.message }}
        </p>
      </div>
      <p v-else-if="!plan.added && !plan.updated">全部 {{ plan.unchanged }} 条与现有数据一致，无需导入。</p>
      <p v-else>新增 <b>{{ plan.added }}</b> 条　更新 <b>{{ plan.updated }}</b> 条　未变更 {{ plan.unchanged }} 条</p>
      <el-table v-if="plan.rows.length" :data="visible" max-height="min(350px, 40vh)">
        <el-table-column prop="row" label="行号" width="62" />
        <el-table-column label="操作" width="85">
          <template #default="{ row }">{{ actions[row.action] }}</template>
        </el-table-column>
        <el-table-column prop="model" label="型号" min-width="170" />
        <el-table-column label="满炉摆放总数量 N" min-width="155" align="right">
          <template #default="{ row }">{{ row.required ? row.quantity : '无需用电' }}</template>
        </el-table-column>
      </el-table>
      <el-pagination v-if="plan.rows.length > 20" v-model:current-page="page" :total="plan.rows.length"
        :pager-count="5" :page-size="20" layout="prev, pager, next" />
    </template>
    <template #footer>
      <el-button :disabled="busy" @click="emit('close')">取消</el-button>
      <el-button type="primary" :loading="saving" :disabled="busy || !canImportVacuum(plan)" @click="confirm">确认导入</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref, shallowRef } from 'vue'
import { ElMessage } from 'element-plus'
import { uploadVacuumEntries } from '../../api/plateVacuum'
import { canImportVacuum } from '../../utils/plateVacuum'

const props = defineProps({ year: { type: String, required: true } })
const emit = defineEmits(['close', 'imported'])
const actions = { ADD: '新增', UPDATE: '更新', UNCHANGED: '未变更' }
const file = shallowRef(null), picker = ref(null), plan = shallowRef(null), page = ref(1)
const checking = ref(false), saving = ref(false), error = ref('')
const busy = computed(() => checking.value || saving.value)
const visible = computed(() => plan.value.rows.slice((page.value - 1) * 20, page.value * 20))

function choose(event) {
  const selected = event.target.files[0]
  event.target.value = ''
  if (!selected || busy.value) return
  file.value = selected
  preview()
}

async function preview() {
  checking.value = true
  error.value = ''
  plan.value = null
  page.value = 1
  try { plan.value = await uploadVacuumEntries(file.value, props.year) }
  catch (e) { error.value = e.message }
  finally { checking.value = false }
}

async function confirm() {
  if (busy.value || !canImportVacuum(plan.value)) return
  saving.value = true
  try {
    const saved = await uploadVacuumEntries(file.value, props.year, plan.value.fingerprint)
    ElMessage.success(`已新增 ${saved.added} 条，更新 ${saved.updated} 条，未变更 ${saved.unchanged} 条`)
    emit('imported')
  } catch (e) {
    error.value = e.message
    plan.value = null
  } finally { saving.value = false }
}
</script>

<style scoped>
p { margin: 0 0 8px; line-height: 1.65; }
.selection { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; padding: 14px; background: #f3f7fa; margin-block: 12px; overflow-wrap: anywhere; }
.errors { max-height: 145px; overflow: auto; color: #ad322a; line-height: 1.6; margin: 10px 0; }
.errors p { margin: 4px 0; }
.el-pagination { margin-top: 12px; }
</style>
