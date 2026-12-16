<template>
  <section class="special-models">
    <el-card shadow="never">
      <header class="heading">
        <div>
          <h1>特殊型号产品属性配置</h1>
          <p>当前业务单元内跨年生效。板换统一按标准品核算，其他已配置型号按指定属性核算，不受 U9 和年用量影响。</p>
        </div>
        <div class="actions">
          <el-button :loading="downloading === 'template'" @click="download(true)">下载模板</el-button>
          <el-button :loading="downloading === 'data'" :disabled="!filtered.length || loading" @click="download(false)">导出数据</el-button>
          <el-button v-if="canImport" :disabled="saving" @click="openImport">导入</el-button>
          <el-button v-if="canEdit" type="primary" :disabled="saving" @click="edit()">新增型号</el-button>
        </div>
      </header>

      <div class="filters">
        <el-input v-model="keyword" clearable aria-label="搜索型号" placeholder="搜索型号" />
        <el-select v-model="attribute" clearable aria-label="筛选产品属性" placeholder="全部产品属性">
          <el-option v-for="attr in attributes" :key="attr" :label="attr" :value="attr" />
        </el-select>
        <el-button @click="reset">重置</el-button>
        <el-button :loading="loading" @click="refresh">刷新</el-button>
        <span class="count">共 {{ filtered.length }} 个型号</span>
      </div>
      <el-table v-loading="loading" :data="visibleRows" row-key="id" border stripe>
        <el-table-column prop="productModel" label="型号" min-width="240" show-overflow-tooltip />
        <el-table-column label="产品属性" min-width="150">
          <template #default="{ row }">
            <el-tag effect="plain" :type="row.productAttr === '标准品' ? 'success' : 'warning'">{{ row.productAttr }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column v-if="canEdit || canRemove" label="操作" width="155" fixed="right">
          <template #default="{ row }">
            <el-button v-if="canEdit" type="primary" link :disabled="saving" @click="edit(row)">编辑</el-button>
            <el-button v-if="canRemove" type="danger" link :disabled="saving" @click="remove(row)">删除</el-button>
          </template>
        </el-table-column>
        <template #empty>
          <el-empty :image-size="78" :description="loadError ? '加载失败，请刷新重试' : rows.length ? '没有符合条件的型号' : '暂无特殊型号配置'" />
        </template>
      </el-table>
      <el-pagination v-if="filtered.length > 20" v-model:current-page="page" :page-size="20" :total="filtered.length" layout="prev, pager, next" />
    </el-card>

    <el-dialog v-model="editing" :title="form.id ? '编辑特殊型号' : '新增特殊型号'" width="min(460px, 94vw)"
      :close-on-click-modal="false" :close-on-press-escape="!saving" :show-close="!saving">
      <el-form label-width="90px" :disabled="saving" @submit.prevent="save">
        <el-form-item label="型号" required>
          <el-input v-model="form.productModel" aria-label="型号" maxlength="255" placeholder="请输入报价单上的完整型号" />
        </el-form-item>
        <el-form-item label="产品属性" required>
          <el-radio-group v-model="form.productAttr" aria-label="产品属性">
            <el-radio v-for="attr in attributes" :key="attr" :value="attr">{{ attr }}</el-radio>
          </el-radio-group>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="editing = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="importing" title="导入特殊型号" width="min(500px, 94vw)"
      :close-on-click-modal="false" :close-on-press-escape="!saving" :show-close="!saving" destroy-on-close>
      <p>请在第一个工作表填写「型号」和「产品属性」，属性可填标准品、非标品或非标准品。每个型号只填一行。</p>
      <p>只新增或更新文件中的型号，未列出的型号保留。任意一行有误时，整份文件都不会写入。</p>
      <input type="file" accept=".xls,.xlsx" aria-label="选择特殊型号文件" :disabled="saving" @change="selectFile" />
      <el-alert v-if="importError" :title="importError" type="error" show-icon :closable="false" />
      <template #footer>
        <el-button :disabled="saving" @click="importing = false">取消</el-button>
        <el-button type="primary" :loading="saving" :disabled="!file" @click="upload">确认导入</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useUserStore } from '../store/modules/user'
import { saveWorkbook } from '../utils/workbookTransfer'
import { createSpecialModel, deleteSpecialModel, fetchSpecialModels, importSpecialModels, updateSpecialModel } from '../api/specialModelProperties'

const user = useUserStore()
const allowed = code => user.permissions.some(permission => permission === '*:*:*' || permission === code)
const canEdit = computed(() => allowed('base:special-model-property:edit'))
const canRemove = computed(() => allowed('base:special-model-property:remove'))
const canImport = computed(() => allowed('base:special-model-property:import'))
const attributes = ['标准品', '非标品']
const rows = ref([])
const keyword = ref(''), attribute = ref(''), page = ref(1)
const loading = ref(false), loadError = ref(false), saving = ref(false), downloading = ref('')
const editing = ref(false), importing = ref(false), file = ref(null), importError = ref('')
const form = reactive({})
const filtered = computed(() => {
  const query = keyword.value.trim().toUpperCase()
  return rows.value.filter(row => row.productModel.toUpperCase().includes(query)
    && (!attribute.value || row.productAttr === attribute.value))
})
const visibleRows = computed(() => filtered.value.slice((page.value - 1) * 20, page.value * 20))
let requestId = 0

function reset() {
  keyword.value = ''
  attribute.value = ''
  page.value = 1
}

async function refresh() {
  const id = ++requestId
  loading.value = true
  try {
    const result = await fetchSpecialModels()
    if (id !== requestId) return
    rows.value = result
    loadError.value = false
    page.value = Math.min(page.value, Math.max(1, Math.ceil(filtered.value.length / 20)))
  } catch {
    if (id === requestId) {
      rows.value = []
      loadError.value = true
    }
  } finally {
    if (id === requestId) loading.value = false
  }
}

function edit(row) {
  Object.assign(form, { id: row?.id, revision: row?.revision, productModel: row?.productModel || '', productAttr: row?.productAttr || '' })
  editing.value = true
}

function openImport() {
  file.value = null
  importError.value = ''
  importing.value = true
}

function selectFile(event) {
  file.value = event.target.files[0] || null
  importError.value = ''
}

async function change(action, message) {
  if (saving.value) return
  const unit = user.businessUnitType
  saving.value = true
  try {
    const result = await action()
    if (unit !== user.businessUnitType) return
    if (importing.value || (editing.value && !form.id)) reset()
    editing.value = importing.value = false
    ElMessage.success(message(result))
    await refresh()
  } catch (error) {
    if (unit === user.businessUnitType && importing.value) importError.value = error.message || '导入失败，请核对表格'
  } finally {
    saving.value = false
  }
}

function save() {
  const body = { productModel: form.productModel.trim(), productAttr: form.productAttr, revision: form.revision }
  if (!body.productModel) return ElMessage.warning('请填写型号')
  if (!body.productAttr) return ElMessage.warning('请选择产品属性')
  return change(() => form.id ? updateSpecialModel(form.id, body) : createSpecialModel(body), () => '特殊型号已保存')
}

async function remove(row) {
  const unit = user.businessUnitType
  try {
    await ElMessageBox.confirm('确认删除型号「' + row.productModel + '」的配置？下次核算将按普通规则判断。', '删除特殊型号', {
      type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消',
    })
  } catch { return }
  if (unit === user.businessUnitType) await change(() => deleteSpecialModel(row.id, row.revision), () => '特殊型号已删除')
}

function upload() {
  if (!file.value) return
  importError.value = ''
  return change(() => importSpecialModels(file.value), count => '已导入 ' + count + ' 个型号')
}

async function download(template) {
  if (downloading.value) return
  const unit = user.businessUnitType
  downloading.value = template ? 'template' : 'data'
  try {
    const xlsx = await import('xlsx')
    if (unit !== user.businessUnitType) return
    const values = template ? [] : filtered.value.map(row => [row.productModel, row.productAttr])
    const sheet = xlsx.utils.aoa_to_sheet([['型号', '产品属性'], ...values])
    sheet['!cols'] = [{ wch: 36 }, { wch: 18 }]
    const book = xlsx.utils.book_new()
    xlsx.utils.book_append_sheet(book, sheet, '特殊型号产品属性')
    saveWorkbook(xlsx, book, template ? '特殊型号产品属性模板.xlsx' : '特殊型号产品属性.xlsx')
  } catch {
    ElMessage.error('下载失败，请重试')
  } finally {
    downloading.value = ''
  }
}

watch([keyword, attribute], () => { page.value = 1 })
watch(() => user.businessUnitType, () => {
  rows.value = []
  editing.value = importing.value = false
  reset()
  refresh()
}, { immediate: true })
</script>

<style scoped>
.special-models { padding: 20px; }
.heading, .filters, .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.heading { justify-content: space-between; margin-bottom: 20px; }
h1 { margin: 0; color: var(--el-text-color-primary); font-size: 19px; }
p, .count { font-size: 14px; line-height: 1.65; color: var(--el-text-color-regular); }
p { margin: 7px 0 0; }
.actions .el-button, .filters .el-button { margin-left: 0; }
.filters { margin-bottom: 16px; }
.filters .el-input { width: min(300px, 100%); }
.filters .el-select { width: 175px; }
.count { margin-left: auto; }
.el-pagination { margin-top: 16px; justify-content: flex-end; }
input[type="file"] { margin: 18px 0 10px; max-width: 100%; }
input::file-selector-button { padding: 7px 14px; border: 1px solid var(--el-border-color); background: var(--el-fill-color-light); border-radius: 4px; cursor: pointer; margin-right: 12px; }
@media (max-width: 640px) { .special-models { padding: 10px; } .actions, .filters { gap: 8px; } }
</style>
