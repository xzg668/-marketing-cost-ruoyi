<template>
  <section class="drawing-rules">
    <header class="rule-heading">
      <div>
        <h1>图库图号匹配规则</h1>
        <p>先用图库图号查 U9 料号，再按配置顺序查带后缀的图号和原图号。都未命中时，按完整规格匹配。同一步匹配到多个料号时需人工确认。</p>
      </div>
      <el-button type="primary" :disabled="loading || loadFailed" @click="openEditor()">新增规则</el-button>
    </header>

    <div class="rule-sheet">
      <div class="sheet-toolbar">
        <el-radio-group v-model="organization" aria-label="料品组织">
          <el-radio-button v-for="org in organizations" :key="org.value" :value="org.value">{{ org.label }}</el-radio-button>
        </el-radio-group>
        <span class="sheet-note">顺序数字越小，越先匹配</span>
      </div>
      <el-table v-loading="loading" :data="visibleRules" row-key="id">
        <el-table-column prop="priority" label="顺序" width="76" />
        <el-table-column prop="suffix" label="图号后缀" min-width="120">
          <template #default="{ row }"><strong class="rule-suffix">{{ displaySuffix(row.suffix) }}</strong></template>
        </el-table-column>
        <el-table-column label="匹配示例" min-width="235">
          <template #default="{ row }"><span class="drawing-code">{{ exampleDrawing }}<b>{{ displaySuffix(row.suffix) }}</b></span></template>
        </el-table-column>
        <el-table-column label="状态" width="90">
          <template #default="{ row }"><span class="rule-state" :class="{ enabled: row.enabled }">{{ row.enabled ? '已启用' : '已停用' }}</span></template>
        </el-table-column>
        <el-table-column label="操作" width="80" align="right">
          <template #default="{ row }"><el-button type="primary" link @click="openEditor(row)">编辑</el-button></template>
        </el-table-column>
        <template #empty>
          <div v-if="!loading" class="rules-empty">
            <strong>{{ loadFailed ? '暂时无法读取规则' : '暂无后缀规则' }}</strong>
            <el-button v-if="loadFailed" link type="primary" @click="refresh">重新读取</el-button>
            <span v-else>当前组织使用原图号匹配。</span>
          </div>
        </template>
      </el-table>
    </div>

    <el-dialog v-model="editorOpen" :title="editingId == null ? '新增匹配规则' : '编辑匹配规则'"
      width="min(480px, 94vw)" :close-on-click-modal="false" :close-on-press-escape="!saving" :show-close="!saving">
      <el-form label-position="top" :disabled="saving" @submit.prevent="save">
        <el-form-item label="料品组织">
          <el-radio-group v-model="form.organization" aria-label="规则适用的料品组织" @change="choosePriority">
            <el-radio-button v-for="org in organizations" :key="org.value" :value="org.value">{{ org.label }}</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="图号后缀" required>
          <el-input v-model="form.suffix" aria-label="图号后缀" maxlength="66" placeholder="例如 商用专用 或 -YZ5" />
          <p class="field-note">直接填「商用专用」会自动加括号。</p>
        </el-form-item>
        <div v-if="previewSuffix" class="match-preview">
          <span>匹配示例</span>
          <span class="drawing-code">{{ exampleDrawing }}<b>{{ previewSuffix }}</b></span>
        </div>
        <div class="rule-fields">
          <el-form-item label="匹配顺序" required>
            <el-input-number v-model="form.priority" aria-label="匹配顺序" :min="1" :max="9999" :precision="0" :step="1" controls-position="right" />
          </el-form-item>
          <el-form-item label="启用规则">
            <el-switch v-model="form.enabled" aria-label="启用规则" />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="editorOpen = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存规则</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { createDrawingMatchRule, listDrawingMatchRules, updateDrawingMatchRule } from '../api/drawingMatchRules'

const organizations = [{ label: '商用', value: 'COMMERCIAL' }, { label: '板换', value: 'PLATE' }]
const exampleDrawing = 'SHF-000-049204'
const organization = ref('COMMERCIAL')
const rows = ref([])
const loading = ref(false)
const loadFailed = ref(false)
const saving = ref(false)
const editorOpen = ref(false)
const editingId = ref(null)
const form = reactive({ organization: '', suffix: '', priority: 10, enabled: true, revision: null })

const visibleRules = computed(() => rows.value.filter(row => row.organization === organization.value))
const previewSuffix = computed(() => {
  const suffix = form.suffix.trim().toUpperCase()
  if (!suffix) return ''
  if (/^[-_]/.test(suffix)) return suffix
  return `（${suffix.replace(/^[（(]|[）)]$/g, '').trim()}）`
})

function displaySuffix(suffix) {
  return suffix.replace(/^\(/, '（').replace(/\)$/, '）')
}

async function refresh() {
  loading.value = true
  loadFailed.value = false
  try {
    rows.value = await listDrawingMatchRules()
  } catch {
    loadFailed.value = true
    rows.value = []
  } finally {
    loading.value = false
  }
}

function choosePriority() {
  if (editingId.value != null) return
  const priorities = new Set(rows.value.filter(row => row.organization === form.organization).map(row => row.priority))
  let next = 10
  while (priorities.has(next) && next < 9990) next += 10
  form.priority = next
}

function openEditor(row) {
  editingId.value = row?.id ?? null
  Object.assign(form, {
    organization: row?.organization ?? organization.value,
    suffix: row ? displaySuffix(row.suffix) : '',
    priority: row?.priority ?? 10,
    enabled: row?.enabled ?? true,
    revision: row?.revision ?? null,
  })
  choosePriority()
  editorOpen.value = true
}

async function save() {
  if (saving.value) return
  const suffix = form.suffix.trim()
  if (!suffix || !Number.isInteger(form.priority)) {
    ElMessage.warning('请填写图号后缀和匹配顺序')
    return
  }
  saving.value = true
  try {
    const input = { ...form, suffix }
    if (editingId.value == null) await createDrawingMatchRule(input)
    else await updateDrawingMatchRule(editingId.value, input)
    organization.value = input.organization
    editorOpen.value = false
    ElMessage.success('匹配规则已保存')
    await refresh()
  } catch { /* The shared HTTP client presents the error. */ }
  finally { saving.value = false }
}

onMounted(refresh)
</script>

<style scoped>
.drawing-rules { max-width: 1050px; padding: clamp(16px, 3vw, 36px); color: #203248; }
.rule-heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px 24px; margin-bottom: 22px; }
.rule-heading h1 { margin: 0 0 6px; font-size: 25px; font-weight: 700; line-height: 1.35; }
.rule-heading p, .field-note { margin: 0; color: #5b6d81; font-size: 13px; }
.rule-heading p { line-height: 1.6; }
.rule-sheet { overflow: hidden; border: 1px solid #dce5ed; border-radius: 10px; background: #fff; }
.sheet-toolbar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; padding: 14px 16px; border-bottom: 1px solid #e4ebf2; }
.sheet-note { font-size: 13px; color: #5b6d81; }
.rule-sheet :deep(.el-table) { --el-table-header-bg-color: #f3f7fb; --el-table-header-text-color: #475d75; }
.rule-sheet :deep(.el-table .el-table__cell:first-child) { padding-left: 8px; }
.rule-sheet :deep(.el-table .el-table__cell:last-child) { padding-right: 8px; }
.rule-suffix { font-weight: 600; }
.drawing-code { color: #3b5270; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.drawing-code b { color: #145f99; font-weight: 650; }
.rule-state { display: inline-block; padding: 1px 7px; border-radius: 4px; background: #edf1f5; color: #4a5d71; font-size: 12px; }
.rule-state.enabled { background: #e7f5ed; color: #246042; }
.rules-empty { display: grid; justify-items: center; align-content: center; gap: 5px; min-height: 130px; line-height: 1.55; color: #586b80; }
.rules-empty strong { color: #344d68; }
.field-note { margin-top: 5px; }
.match-preview { display: grid; gap: 3px; margin: -3px 0 17px; padding: 9px 13px; border-left: 3px solid #2973aa; background: #f1f7fc; }
.match-preview > span:first-child { color: #4a637e; font-size: 12px; }
.rule-fields { display: flex; align-items: flex-start; gap: 24px; }
</style>
