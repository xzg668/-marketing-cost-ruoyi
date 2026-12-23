<template>
  <section class="division-quoters">
    <header>
      <div>
        <h1>事业部报价员配置</h1>
        <p>每个事业部指定一名报价员。多事业部报价单提交时，OA 按工号通知剩余办理人。</p>
      </div>
      <el-button type="primary" :icon="Plus" @click="edit()">新增配置</el-button>
    </header>

    <div class="toolbar">
      <el-input v-model="query" :prefix-icon="Search" clearable placeholder="搜索事业部、报价员或工号"
        aria-label="搜索事业部、报价员或工号" />
      <el-button :icon="Refresh" @click="load">刷新</el-button>
    </div>
    <el-alert v-if="error" type="error" :title="error" :closable="false" show-icon />
    <el-table v-loading="loading" :data="filtered" row-key="id" :empty-text="query ? '没有匹配的配置' : '暂无配置'">
      <el-table-column prop="division" label="事业部" min-width="180" />
      <el-table-column prop="name" label="报价员" min-width="130">
        <template #default="{ row }">{{ row.name || '待指定' }}</template>
      </el-table-column>
      <el-table-column label="工号" min-width="120">
        <template #default="{ row }">{{ row.employeeNo || '—' }}</template>
      </el-table-column>
      <el-table-column label="状态" min-width="120">
        <template #default="{ row }">
          <el-tag v-if="!available(row)" type="warning" effect="plain">待配置</el-tag>
          <el-tag v-else :type="row.enabled ? 'success' : 'info'" effect="plain">{{ row.enabled ? '已启用' : '已停用' }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="最近修改" min-width="180">
        <template #default="{ row }">{{ row.updatedAt?.replace('T',' ').slice(0, 19) }}</template>
      </el-table-column>
      <el-table-column label="操作" width="135" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" @click="edit(row)">修改</el-button>
          <el-button v-if="available(row) || row.enabled" link :type="row.enabled ? 'danger' : 'primary'"
            :disabled="saving" @click="save({ ...row, enabled: !row.enabled })">{{ row.enabled ? '停用' : '启用' }}</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="open" :title="draft.id ? '修改事业部报价员' : '新增事业部报价员'" width="min(460px, 95vw)"
      :close-on-click-modal="false" destroy-on-close>
      <el-form label-position="top" @submit.prevent>
        <el-form-item label="事业部" required>
          <el-input v-model.trim="draft.division" maxlength="128" placeholder="填写 OA 上的事业部全称" />
        </el-form-item>
        <el-form-item label="报价员" required>
          <el-select v-model="draft.userId" filterable placeholder="按姓名或工号搜索" style="width:100%" aria-label="报价员">
            <el-option v-for="person in directory.candidates" :key="person.userId"
              :label="person.name + '　' + person.employeeNo" :value="person.userId" />
          </el-select>
          <p>只显示本业务单元内已启用、有工号和核算权限的账号。</p>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="open = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save(draft)">{{ draft.id && !draft.wasEnabled ? '保存并启用' : '保存' }}</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus, Refresh, Search } from '@element-plus/icons-vue'
import { fetchDivisionQuoters, saveDivisionQuoter } from '../api/divisionQuoters'

const directory = ref({ entries: [], candidates: [] })
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const open = ref(false)
const query = ref('')
const draft = ref({})
const filtered = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  return directory.value.entries.filter(row => [row.division, row.name, row.employeeNo]
    .some(value => value?.toLowerCase().includes(keyword)))
})
function available(row) {
  return directory.value.candidates.some(person => person.userId === row.userId)
}
async function load() {
  loading.value = true
  try {
    directory.value = await fetchDivisionQuoters()
    error.value = ''
  } catch (e) { error.value = e.message || '配置加载失败' }
  finally { loading.value = false }
}
function edit(row = {}) {
  draft.value = { ...row, wasEnabled: row.enabled, enabled: true, userId: available(row) ? row.userId : undefined }
  open.value = true
}
async function save(row) {
  if (!row.division?.trim()) return ElMessage.warning('请填写事业部名称')
  if (row.enabled && !row.userId) return ElMessage.warning('请选择报价员')
  saving.value = true
  try {
    await saveDivisionQuoter(row)
    open.value = false
    ElMessage.success(row.enabled ? '已保存并启用' : '已停用')
    await load()
  } catch (e) { ElMessage.error(e.message || '保存失败') }
  finally { saving.value = false }
}
onMounted(load)
</script>

<style scoped>
.division-quoters { padding: 22px 24px; background: #fff; }
header, .toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; }
header { justify-content: space-between; }
h1 { margin: 0; font-size: 19px; color: #26374d; }
p { margin: 6px 0 0; font-size: 13px; color: #596a80; line-height: 1.6; }
.toolbar { margin: 20px 0 12px; }
.toolbar .el-input { width: min(310px, 100%); }
@media (max-width: 650px) { .division-quoters { padding: 14px; } }
</style>
