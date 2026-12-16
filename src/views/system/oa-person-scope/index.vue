<template>
  <div class="app-container scope-page">
    <header class="scope-heading">
      <div>
        <h2>OA 人员同步范围配置</h2>
        <p>勾选部门会包含所有下级部门。原有范围保留，新增部门同步成功后即可在技术补录中选人。</p>
      </div>
      <el-button :icon="Refresh" :loading="loading" :disabled="sending || checking" @click="refresh">刷新组织架构</el-button>
    </header>

    <el-alert v-if="error || view.message" :title="error || view.message" type="warning" show-icon :closable="false" />
    <div v-if="running" class="job-status" role="status" aria-live="polite">
      <div class="row">
        <strong>{{ job.message }}</strong>
        <span>{{ job.total ? job.completed + ' / ' + job.total + ' 人' : '可离开页面，任务会继续执行' }}</span>
      </div>
      <el-progress :percentage="job.total ? Math.round(job.completed * 100 / job.total) : 35"
        :indeterminate="!job.total" :show-text="false" />
    </div>
    <el-alert v-if="notice" :type="notice.type" :title="notice.text" show-icon @close="notice = null" />

    <div class="scope-columns">
      <section class="panel organization">
        <div class="row panel-title">
          <h3>OA 组织架构</h3>
          <span v-if="view.available">{{ tree.byId.size.toLocaleString() }} 个部门</span>
        </div>
        <div class="filter">
          <el-input v-model="keyword" :prefix-icon="Search" clearable :disabled="!view.available"
            placeholder="搜索部门名称或编号" aria-label="搜索部门名称或编号" />
        </div>
        <div v-loading="loading" class="tree-area">
          <el-tree-v2 v-if="tree.roots.length" ref="treeRef" :data="tree.roots" :height="treeHeight"
            :props="{ value: 'id', label: 'name', children: 'children' }" :item-size="38" :indent="20"
            :default-expanded-keys="tree.expanded" :filter-method="departmentMatches"
            empty-text="没有匹配的部门，请尝试其他名称或编号">
            <template #default="{ data }">
              <div class="org-node" :title="data.path + '（编号 ' + data.id + '）'">
                <el-checkbox :model-value="data.included || selected.covered.has(data.id)"
                  :disabled="busy || data.included || inherited(data)" @click.stop
                  @change="checked => toggle(data.id, checked)">
                  <span>{{ data.name }}</span>
                  <small v-if="data.duplicate" class="node-id">编号 {{ data.id }}</small>
                </el-checkbox>
                <span v-if="data.origin" class="node-label">{{ data.origin }}</span>
                <span v-else-if="inherited(data)" class="node-label">随上级新增</span>
                <span v-else-if="selected.covered.has(data.id)" class="node-label active">本次新增</span>
                <span v-else-if="data.children.length" class="node-count">{{ data.children.length }}</span>
              </div>
            </template>
          </el-tree-v2>
          <el-empty v-else-if="!loading" description="暂无可选部门" />
        </div>
      </section>

      <div class="summary">
        <section class="panel pending">
          <div class="row panel-title">
            <h3>本次新增 <b>{{ selected.roots.length }}</b></h3>
            <el-button v-if="selected.roots.length" link type="primary" :disabled="busy" @click="ids = []">清空选择</el-button>
          </div>
          <div v-if="selected.roots.length" class="pending-list">
            <div v-for="item in selected.roots" :key="item.id" class="scope-item">
              <div><strong>{{ item.name }}</strong><p>{{ item.path }} · 编号 {{ item.id }}</p></div>
              <el-button link :disabled="busy" :icon="Close" :aria-label="'移除' + item.name" @click="toggle(item.id, false)" />
            </div>
          </div>
          <p v-else class="empty-selection">从组织架构中勾选要新增的部门，可多选。</p>
          <div class="action">
            <span v-if="selected.roots.length">含下级共新增 {{ selected.covered.size }} 个部门</span>
            <el-button type="primary" :disabled="!canSave" :loading="sending || running" @click="confirming = true">
              {{ running ? '同步中' : '保存并立即同步' }}
            </el-button>
          </div>
        </section>

        <section class="panel saved">
          <div class="row panel-title">
            <h3>当前同步范围 <b>{{ tree.current.length }}</b></h3>
            <span><el-icon><Lock /></el-icon> 已锁定</span>
          </div>
          <div class="saved-list">
            <div v-for="item in tree.current" :key="item.key" class="scope-item">
              <div>
                <strong>{{ item.name }}</strong>
                <p>{{ item.path }}<template v-if="item.id"> · 编号 {{ item.id }}</template></p>
              </div>
              <el-tag v-if="item.missing" type="warning" effect="plain" size="small">OA 未匹配</el-tag>
              <el-tag v-else :type="item.id ? 'success' : 'info'" effect="plain" size="small">{{ item.origin }}</el-tag>
            </div>
          </div>
          <p v-if="tree.current.some(item => item.missing)" class="match-note">未匹配的部门会保留原配置，请核对 OA 部门名称和层级。</p>
        </section>
      </div>
    </div>

    <el-dialog v-model="confirming" title="确认新增同步范围" width="min(500px, 92vw)" append-to-body>
      <p>将新增以下 {{ selected.roots.length }} 个部门，含下级共 {{ selected.covered.size }} 个部门。保存后原有范围保留。</p>
      <ul class="review-list">
        <li v-for="item in selected.roots" :key="item.id">{{ item.path }}（编号 {{ item.id }}）</li>
      </ul>
      <p>系统会立即拉取人员，后续定时同步也会包含这些部门。</p>
      <template #footer>
        <el-button @click="confirming = false">取消</el-button>
        <el-button type="primary" :disabled="!canSave" @click="save">确认同步</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { Close, Lock, Refresh, Search } from '@element-plus/icons-vue'
import { fetchOaPersonScope, fetchOaSyncStatus, addOaDepartments } from '../../../api/system/oaPersonScope'
import { departmentMatches, organizationTree, scopeSelection } from '../../../utils/oaPersonScope'

const view = shallowRef({})
const tree = computed(() => organizationTree(view.value))
const treeRef = ref()
const keyword = ref('')
const ids = ref([])
const selected = computed(() => scopeSelection(tree.value, ids.value))
const treeHeight = ref(460)
const loading = ref(false), sending = ref(false), confirming = ref(false)
const job = ref({}), error = ref(''), notice = ref(null)
const running = computed(() => job.value.phase === 'RUNNING')
const checking = ref(false)
const busy = computed(() => loading.value || checking.value || sending.value || running.value || Boolean(error.value))
const canSave = computed(() => !busy.value && view.value.available && selected.value.roots.length > 0)
let timer, disposed = false, conflict = false

function resize() {
  treeHeight.value = Math.max(340, Math.min(780, window.innerHeight - 315))
}
function inherited(node) {
  return selected.value.covered.has(node.id) && !ids.value.includes(node.id)
}
function toggle(id, checked) {
  if (busy.value) return
  const next = checked ? [...ids.value, id] : ids.value.filter(value => value !== id)
  ids.value = scopeSelection(tree.value, next).roots.map(node => node.id)
}
function filter() {
  const el = treeRef.value
  if (!el) return
  el.filter(keyword.value)
  if (!keyword.value.trim()) el.setExpandedKeys(tree.value.expanded)
  el.scrollTo(0)
}
watch(keyword, filter)

async function loadTree() {
  loading.value = true
  try {
    view.value = await fetchOaPersonScope()
    if (view.value.available) ids.value = selected.value.roots.map(node => node.id)
    await nextTick()
    await nextTick()
    if (keyword.value) filter()
  } catch {
    error.value = '读取同步范围失败，请刷新组织架构后重试。'
  } finally {
    loading.value = false
  }
}
function scheduleCheck() {
  clearTimeout(timer)
  if (!disposed) timer = setTimeout(checkStatus, 1800)
}
async function checkStatus(refreshTree = false) {
  if (disposed || checking.value) return
  checking.value = true
  const previous = job.value
  try {
    const status = await fetchOaSyncStatus()
    if (disposed) return
    job.value = status
    error.value = ''
    if (previous.phase === 'RUNNING' && !running.value) {
      refreshTree = true
      if (conflict) {
        notice.value = { type: 'warning', text: '其他同步任务已结束，本次勾选尚未提交。请核对后再保存。' }
      } else if (previous.jobId !== status.jobId) {
        notice.value = { type: 'warning', text: '任务状态已变化，请核对当前同步范围。' }
      } else if (status.phase === 'SUCCESS') {
        notice.value = { type: 'success', text: '同步完成，匹配 ' + status.total + ' 人，其中 ' + status.selectable + ' 人可选。' }
      } else {
        notice.value = { type: 'warning', text: status.message }
      }
      conflict = false
    }
    if (refreshTree) await loadTree()
    if (running.value) scheduleCheck()
  } catch {
    error.value = '暂时无法查询任务状态，正在重新连接。'
    if (!disposed) timer = setTimeout(() => checkStatus(refreshTree), 3000)
  } finally {
    checking.value = false
  }
}
function refresh() {
  clearTimeout(timer)
  if (!conflict) notice.value = null
  error.value = ''
  return checkStatus(true)
}
async function save() {
  if (!canSave.value) return
  confirming.value = false
  sending.value = true
  conflict = false
  notice.value = null
  error.value = ''
  try {
    job.value = await addOaDepartments(selected.value.roots.map(item => item.id))
    scheduleCheck()
  } catch (cause) {
    conflict = cause.resultCode === 409
    notice.value = { type: 'warning', text: conflict
      ? '已有同步任务正在进行，本次勾选尚未提交。请等任务结束后核对并保存。'
      : cause.message || '未收到同步结果，请刷新后核对。' }
    await checkStatus(true)
  } finally {
    sending.value = false
  }
}
onMounted(() => {
  resize()
  window.addEventListener('resize', resize)
  refresh()
})
onBeforeUnmount(() => {
  disposed = true
  clearTimeout(timer)
  window.removeEventListener('resize', resize)
})
</script>

<style scoped>
.scope-page {
  --edge: #e1e7ef;
  --muted: #596b82;
  color: #22344c;
  font-size: 14px;
  max-width: 1560px;
  margin: 0 auto;
}
.scope-heading, .row, .scope-item, .action, .org-node {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.scope-heading { margin-bottom: 18px; flex-wrap: wrap; }
.scope-page h2, .scope-page h3, .scope-page p { margin: 0; }
h2 { font-size: 20px; letter-spacing: .2px; }
h3 { font-size: 15px; font-weight: 600; }
.scope-page p { line-height: 1.6; color: var(--muted); }
.scope-heading p { margin-top: 5px; font-size: 13px; }
.scope-page > .el-alert, .job-status { margin-bottom: 14px; }
.job-status { background: #edf5ff; padding: 14px 18px; border-radius: 7px; }
.job-status .row { margin-bottom: 10px; }
.scope-columns { display: grid; grid-template-columns: minmax(0, 1.36fr) minmax(330px, 1fr); gap: 16px; align-items: start; }
.panel { background: #fff; border: 1px solid var(--edge); border-radius: 8px; min-width: 0; overflow: hidden; }
.panel-title { min-height: 48px; padding: 0 18px; border-bottom: 1px solid #edf0f5; }
.panel-title > span, .node-count, .node-label, .node-id, .action > span { font-size: 12px; color: var(--muted); }
.panel-title > span { display: inline-flex; align-items: center; gap: 4px; }
.panel-title b { margin-left: 5px; color: var(--el-color-primary); font-variant-numeric: tabular-nums; }
.filter { padding: 14px 16px 8px; }
.tree-area { min-height: 340px; padding: 0 10px 12px; }
.org-node { flex: 1; min-width: 0; padding-right: 12px; }
.org-node :deep(.el-checkbox) { min-width: 0; }
.org-node :deep(.el-checkbox__label) { overflow: hidden; text-overflow: ellipsis; }
.org-node :deep(.is-disabled.is-checked .el-checkbox__label) { color: #64748b; }
.org-node :deep(.is-disabled.is-checked .el-checkbox__inner) { background: #dfe8f3; border-color: #bdcce0; }
.org-node :deep(.is-disabled.is-checked .el-checkbox__inner::after) { border-color: #536c8a; }
.node-id { margin-left: 6px; }
.node-count, .node-label { flex-shrink: 0; }
.node-label.active { color: var(--el-color-primary); }
.summary { display: grid; gap: 14px; min-width: 0; }
.scope-item { margin: 0 18px; padding: 10px 0; border-bottom: 1px solid #edf0f5; }
.scope-item:last-child { border-bottom: 0; }
.scope-item strong { font-size: 14px; font-weight: 500; }
.scope-item p { margin-top: 3px; font-size: 12px; overflow-wrap: anywhere; }
.empty-selection { padding: 18px; font-size: 13px; }
.action { padding: 12px 18px; border-top: 1px solid #edf0f5; flex-wrap: wrap; }
.action .el-button { margin-left: auto; }
.pending-list { max-height: 190px; overflow-y: auto; }
.saved-list { max-height: clamp(240px, 43vh, 600px); overflow-y: auto; }
.scope-page .match-note { padding: 10px 18px; font-size: 12px; color: #84510c; background: #fff8e9; }
.review-list { max-height: 38vh; overflow-y: auto; padding-left: 20px; line-height: 1.8; overflow-wrap: anywhere; }
@media (max-width: 1040px) {
  .scope-columns { grid-template-columns: minmax(0, 1fr); }
  .tree-area { max-height: 420px; overflow-y: auto; }
}
</style>
