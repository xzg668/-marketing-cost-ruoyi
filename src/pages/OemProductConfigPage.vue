<template>
  <section class="defaults-page">
    <el-card shadow="never">
      <div class="heading">
        <h1>OEM产品配置表</h1>
        <span>共 {{ total }} 条</span>
      </div>
      <p class="scope">
        系统按业务单元和料号记住 OEM、辅料和工装大修费三项选择。新报价自动带出，已有报价和历史成本保持原值。
      </p>
      <form class="filters" @submit.prevent="search">
        <el-input v-model="keyword" aria-label="搜索产品" placeholder="输入产品料号、名称、三花型号或规格"
          clearable maxlength="255" @clear="search" />
        <el-button type="primary" native-type="submit">查询</el-button>
        <el-button @click="reset">重置</el-button>
      </form>
      <el-table v-loading="loading" :data="rows" row-key="id" stripe
        :empty-text="error || (activeKeyword ? '没有匹配的产品' : '还没有按料号保存的 OEM 选择')">
        <el-table-column prop="productCode" label="产品料号" min-width="151" show-overflow-tooltip />
        <el-table-column prop="productName" label="产品名称" min-width="128" show-overflow-tooltip />
        <el-table-column prop="productModel" label="三花型号" min-width="134" show-overflow-tooltip />
        <el-table-column prop="productSpec" label="规格" min-width="122" show-overflow-tooltip />
        <el-table-column label="是否 OEM" align="center" width="98">
          <template #default="{ row }">{{ row.oem ? '是' : '否' }}</template>
        </el-table-column>
        <el-table-column label="是否需要辅料" align="center" width="118">
          <template #default="{ row }">{{ row.oem ? (row.auxiliaryRequired ? '是' : '否') : '—' }}</template>
        </el-table-column>
        <el-table-column label="是否含有工装大修费" align="center" width="158">
          <template #default="{ row }">
            <span v-if="row.oem && !row.toolingOverhaulIncluded" class="excluded">否</span>
            <span v-else>{{ row.oem ? '是' : '—' }}</span>
          </template>
        </el-table-column>
        <el-table-column label="更新时间" width="168">
          <template #default="{ row }">{{ row.updatedAt?.replace('T', ' ').slice(0, 19) || '—' }}</template>
        </el-table-column>
        <el-table-column v-if="canEdit" label="操作" align="center" fixed="right" width="110">
          <template #default="{ row }">
            <el-button type="primary" link @click="edit(row)">修改默认值</el-button>
          </template>
        </el-table-column>
      </el-table>
      <el-pagination v-if="total" :total="total" :page-size="pageSize" :current-page="pageNo"
        layout="prev, pager, next" @current-change="load" />
    </el-card>

    <el-dialog v-model="visible" title="修改 OEM 默认值" width="460px" :close-on-click-modal="false"
      :close-on-press-escape="!saving" :show-close="!saving" destroy-on-close>
      <template v-if="draft">
        <div class="product">{{ draft.productCode }} · {{ draft.productName || draft.productModel || '未填写名称' }}</div>
        <el-form label-width="154px" :disabled="saving">
          <el-form-item label="是否 OEM">
            <el-radio-group v-model="draft.oem" aria-label="是否 OEM">
              <el-radio :value="true">是</el-radio><el-radio :value="false">否</el-radio>
            </el-radio-group>
          </el-form-item>
          <template v-if="draft.oem">
            <el-form-item label="是否需要辅料">
              <el-radio-group v-model="draft.auxiliaryRequired" aria-label="是否需要辅料">
                <el-radio :value="true">是</el-radio><el-radio :value="false">否</el-radio>
              </el-radio-group>
            </el-form-item>
            <el-form-item label="是否含有工装大修费">
              <el-radio-group v-model="draft.toolingOverhaulIncluded" aria-label="是否含有工装大修费">
                <el-radio :value="true">是</el-radio><el-radio :value="false">否</el-radio>
              </el-radio-group>
            </el-form-item>
            <p v-if="!draft.toolingOverhaulIncluded" class="excluded">大修费和工装零星修理费将按 0 元计入。</p>
          </template>
        </el-form>
        <p class="scope">仅对本业务单元后续接收的同料号产品生效。要修改已有报价，请在该报价的产品明细中调整。</p>
      </template>
      <template #footer>
        <el-button :disabled="saving" @click="visible = false">取消</el-button>
        <el-button type="primary" :loading="saving" :disabled="!changed" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useUserStore } from '../store/modules/user'
import { fetchOemProductDefaults, updateOemProductDefault } from '../api/oemProductDefaults'

const user = useUserStore()
const canEdit = computed(() => user.roles.some(r => ['admin', 'bu_director', 'bu_staff'].includes(r.toLowerCase()))
  && user.permissions.some(p => p === '*:*:*' || p === 'ingest:quote:list'))
const pageSize = 20
const pageNo = ref(1)
const total = ref(0)
const rows = ref([])
const keyword = ref('')
const activeKeyword = ref('')
const loading = ref(false)
const error = ref('')
const visible = ref(false)
const original = ref(null)
const draft = ref(null)
const changed = computed(() => {
  const row = original.value
  const choice = draft.value
  return Boolean(row && choice && (choice.oem !== row.oem ||
    (choice.oem && (choice.auxiliaryRequired !== row.auxiliaryRequired ||
      choice.toolingOverhaulIncluded !== row.toolingOverhaulIncluded))))
})
const saving = ref(false)
let requestId = 0

async function load(page = 1) {
  const id = ++requestId
  loading.value = true
  error.value = ''
  try {
    const result = await fetchOemProductDefaults({ pageNo: page, pageSize, keyword: activeKeyword.value })
    if (id !== requestId) return
    pageNo.value = page
    rows.value = result.list
    total.value = result.total
  } catch (failure) {
    if (id !== requestId) return
    rows.value = []
    total.value = 0
    error.value = failure?.message || '读取失败，请重新查询'
  } finally {
    if (id === requestId) loading.value = false
  }
}

function search() {
  activeKeyword.value = keyword.value.trim()
  load()
}
function reset() {
  keyword.value = ''
  search()
}
function edit(row) {
  original.value = row
  draft.value = { ...row }
  visible.value = true
}
async function save() {
  if (!changed.value || saving.value || !canEdit.value) return
  saving.value = true
  try {
    await updateOemProductDefault(draft.value)
    visible.value = false
    ElMessage.success('已保存，新报价将自动带出')
    await load(pageNo.value)
  } catch (failure) {
    if (!failure?.userNotified) ElMessage.error(failure?.message || '保存失败')
    if (failure?.httpStatus === 409 || failure?.resultCode === 409) {
      visible.value = false
      await load(pageNo.value)
    }
  } finally {
    saving.value = false
  }
}
onMounted(() => load())
</script>

<style scoped>
.defaults-page { color: #303849; }
.heading, .filters { display: flex; align-items: center; gap: 12px; }
.heading h1 { font-size: 18px; font-weight: 600; margin: 0; }
.heading span, .scope { color: #667085; font-size: 13px; line-height: 1.65; }
.scope { margin: 8px 0 16px; }
.filters { margin-bottom: 18px; flex-wrap: wrap; }
.filters .el-input { width: 356px; max-width: 100%; }
.filters .el-button + .el-button { margin-left: 0; }
.el-pagination { justify-content: flex-end; margin-top: 16px; }
.product { font-weight: 600; overflow-wrap: anywhere; margin-bottom: 18px; }
.excluded { color: #995010; font-weight: 500; }
</style>
