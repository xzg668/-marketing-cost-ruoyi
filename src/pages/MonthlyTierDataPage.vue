<template>
  <div class="base-page tier-page">
    <el-card shadow="never">
      <div class="heading">
        <h2>阶梯数据</h2>
        <div class="actions">
          <el-button :loading="exporting" :disabled="loading || importing" @click="download">导出 Excel</el-button>
          <el-button v-if="canEdit" :loading="importing" :disabled="saving !== ''" @click="fileInput.click()">导入 Excel</el-button>
          <input v-if="canEdit" ref="fileInput" type="file" accept=".xlsx" hidden @change="upload" />
        </div>
      </div>
      <el-form inline @submit.prevent="search">
        <el-form-item label="核算月份">
          <el-date-picker v-model="filter.month" type="month" value-format="YYYY-MM" :clearable="false" />
        </el-form-item>
        <el-form-item label="料号"><el-input v-model.trim="filter.materialCode" clearable placeholder="输入完整料号" /></el-form-item>
        <el-form-item><el-button type="primary" native-type="submit" :loading="loading">查询</el-button></el-form-item>
      </el-form>
      <p class="hint">每套阶梯可指定一档。没有指定时，核算按用量匹配。</p>
    </el-card>
    <el-card shadow="never">
      <el-alert v-if="error" :title="error" type="error" show-icon :closable="false" />
      <el-table v-loading="loading" :data="rows" :row-key="row => row.key" border :row-class-name="rowClass"
        aria-label="月度阶梯档位">
        <el-table-column prop="scope.month" label="核算月份" width="102" />
        <el-table-column prop="scope.organization" label="取价组织" width="86" />
        <el-table-column prop="scope.materialCode" label="料号" min-width="145" />
        <el-table-column prop="source.materialName" label="物料名称" min-width="126" show-overflow-tooltip />
        <el-table-column prop="scope.specification" label="规格" min-width="126" show-overflow-tooltip />
        <el-table-column prop="scope.supplierCode" label="供应商编码" width="112" />
        <el-table-column prop="source.supplierName" label="供应商名称" min-width="156" show-overflow-tooltip />
        <el-table-column prop="scope.unit" label="单位" width="68" />
        <el-table-column prop="approvalNo" label="阶梯审批单号" min-width="195" show-overflow-tooltip />
        <el-table-column prop="band.lower" label="区间下限" width="100" align="right" fixed="right" />
        <el-table-column label="区间上限" width="100" align="right" fixed="right">
          <template #default="{ row }">{{ row.band.upper ?? '不限' }}</template>
        </el-table-column>
        <el-table-column prop="band.price" label="未税单价" width="108" align="right" fixed="right" />
        <el-table-column label="是否采用" width="100" fixed="right" align="center">
          <template #default="{ row }">
            <el-checkbox v-if="canEdit" :model-value="row.band.adopted" :disabled="loading || importing || saving !== ''"
              :aria-label="`${row.scope.materialCode} ${row.scope.supplierCode} 第${row.index + 1}档是否采用`"
              @change="value => choose(row, value)" />
            <span v-else>{{ row.band.adopted ? '是' : '' }}</span>
          </template>
        </el-table-column>
        <template #empty><el-empty :description="error ? '查询失败，请重试' : '该月份没有已采用过的阶梯数据'" /></template>
      </el-table>
      <BasePagination v-model:current-page="filter.page" v-model:page-size="filter.size" :total="total" />
    </el-card>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import BasePagination from '../components/BasePagination.vue'
import { useUserStore } from '../store/modules/user'
import { exportMonthlyTierData, fetchMonthlyTierData, importMonthlyTierData, saveMonthlyTierSelection } from '../api/monthlyTierData'

const user = useUserStore()
const canEdit = computed(() => user.roles.some(role => ['admin', 'bu_director', 'finance_reviewer'].includes(role)) &&
  user.permissions.some(permission => ['*:*:*', 'price:monthly-tier:edit'].includes(permission)))
const filter = reactive({ month: '', materialCode: '', page: 1, size: 20 })
const applied = ref({ month: '', materialCode: '' })
const groups = ref([]), total = ref(0), error = ref('')
const loading = ref(false), exporting = ref(false), importing = ref(false), saving = ref('')
const fileInput = ref(null)
let requestVersion = 0
const rows = computed(() => groups.value.flatMap(group => group.document.bands.map((band, index) => ({
  key: `${group.id}:${index}`, groupId: group.id, revision: group.revision, index, band,
  scope: group.document.scope, source: group.document.source, approvalNo: group.approvalNo,
}))))
const rowClass = ({ row }) => row.index === 0 ? 'first-band' : ''

async function load() {
  const version = ++requestVersion
  const params = { ...applied.value, page: filter.page, size: filter.size }
  loading.value = true
  error.value = ''
  try {
    const result = await fetchMonthlyTierData(params)
    if (version !== requestVersion) return
    groups.value = result.rows
    total.value = result.total
    if (!params.month && !filter.month) filter.month = result.month
    applied.value = { month: result.month, materialCode: params.materialCode }
  } catch (cause) {
    if (version !== requestVersion) return
    groups.value = []
    total.value = 0
    error.value = cause?.message || '阶梯数据查询失败'
  } finally { if (version === requestVersion) loading.value = false }
}

function search() {
  applied.value = { month: filter.month || '', materialCode: filter.materialCode }
  if (filter.page === 1) load()
  else filter.page = 1
}

async function choose(row, adopted) {
  if (!canEdit.value || saving.value) return
  saving.value = row.groupId
  try {
    await saveMonthlyTierSelection({ scope: row.scope, expectedRevision: row.revision, bandIndex: adopted ? row.index : null })
    ElMessage.success(adopted ? '已保存采用档位' : '已恢复按用量选档')
  } catch (cause) { ElMessage.error(cause?.message || '保存失败，请刷新重试') }
  finally {
    await load()
    saving.value = ''
  }
}

async function download() {
  exporting.value = true
  try { await exportMonthlyTierData(applied.value) }
  catch (cause) { ElMessage.error(cause?.message || '阶梯数据导出失败') }
  finally { exporting.value = false }
}

async function upload(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file || !canEdit.value || importing.value) return
  importing.value = true
  try {
    const changed = await importMonthlyTierData(file)
    ElMessage.success(`导入完成，更新 ${changed} 套阶梯`)
    await load()
  } catch (cause) { ElMessage.error(cause?.message || '导入失败，请检查工作表') }
  finally { importing.value = false }
}

watch(() => [filter.page, filter.size], load)
watch(() => user.businessUnitType, () => { filter.month = ''; search() })
onMounted(load)
</script>

<style scoped>
.tier-page { display: grid; gap: 14px; }
.heading, .actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.heading { justify-content: space-between; margin-bottom: 14px; }
h2 { margin: 0; font-size: 20px; }
.hint { margin: 0; color: #64748b; font-size: 12px; }
.tier-page :deep(.first-band td) { border-top: 1px solid #cbd5e1; }
</style>
