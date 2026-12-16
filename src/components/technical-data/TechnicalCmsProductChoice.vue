<template>
  <section v-if="error || candidates.length" class="cms-choice" aria-label="工资和辅料取数料号">
    <el-alert v-if="error" type="warning" :title="error" :closable="false">
      <el-button link type="primary" :disabled="saving" @click="load">重新读取</el-button>
    </el-alert>
    <div v-if="selected" class="current">
      <strong>工资和辅料取自</strong>
      <span>{{ [selected.materialCode, selected.name, selected.model, selected.specification].filter(Boolean).join(' · ') }}</span>
      <el-button v-if="editable" link type="primary" :disabled="disabled || saving" @click="changing = !changing">{{ changing ? '取消改选' : '改选料号' }}</el-button>
    </div>
    <template v-if="needsChoice || changing">
      <p>型号 {{ state.match.model }} 对应多个成品。{{ editable ? '请选择工资和辅料使用的料号，选择后不会更换 BOM。' : '请经办人选择工资和辅料使用的料号。' }}</p>
      <el-table :data="candidates" border size="small" max-height="270" row-key="materialCode">
        <el-table-column prop="materialCode" label="料号" />
        <el-table-column prop="name" label="名称" />
        <el-table-column prop="model" label="型号" />
        <el-table-column prop="specification" label="规格" />
        <el-table-column v-if="editable" label="操作" width="110">
          <template #default="{ row }">
            <el-button link type="primary" :disabled="disabled || saving || row.materialCode === selected?.materialCode"
              @click="choose(row.materialCode)">{{ row.materialCode === selected?.materialCode ? '当前料号' : '选用' }}</el-button>
          </template>
        </el-table-column>
      </el-table>
    </template>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { fetchTechnicalCmsProduct, selectTechnicalCmsProduct } from '../../api/technicalDataTasks'

const props = defineProps({ itemId: [Number, String], month: String, disabled: Boolean })
const emit = defineEmits(['saved', 'busy'])
const state = ref(null), error = ref(''), changing = ref(false), saving = ref(false)
const candidates = computed(() => state.value?.match?.candidates || [])
const selected = computed(() => candidates.value.find(row => row.materialCode === state.value?.match?.selected))
const needsChoice = computed(() => candidates.value.length > 1 && !selected.value)
const editable = computed(() => state.value?.editable && candidates.value.length > 1)
let request = 0
async function load() {
  const current = ++request
  changing.value = false
  state.value = null
  error.value = ''
  if (!props.itemId || !props.month) return
  try {
    const result = await fetchTechnicalCmsProduct(props.itemId, props.month)
    if (current === request) state.value = result
  } catch (cause) { if (current === request) error.value = cause.message || '读取工资和辅料对应的成品失败' }
}
async function choose(materialCode) {
  if (props.disabled || saving.value || !editable.value || materialCode === selected.value?.materialCode
      || !candidates.value.some(row => row.materialCode === materialCode)) return
  const current = ++request
  saving.value = true
  emit('busy', true)
  try {
    const next = await selectTechnicalCmsProduct(props.itemId, {
      materialCode, accountingMonth: props.month, revision: state.value.revision,
    })
    if (current !== request) return
    state.value = next
    error.value = ''
    changing.value = false
    emit('saved', next)
  } catch (cause) { if (current === request) error.value = cause.message || '选择未保存，请重新读取' }
  finally { saving.value = false; emit('busy', false) }
}
watch(() => [props.itemId, props.month], load, { immediate: true })
onBeforeUnmount(() => { request++ })
</script>

<style scoped>
.cms-choice { margin:10px 0;padding:12px 16px;background:#f5f8fc;border:1px solid #dce5ef;border-radius:5px;font-size:13px;color:#37465b; }
.current { display:flex;align-items:center;gap:14px;flex-wrap:wrap; }
.cms-choice p { margin:0 0 10px;color:#834b0c; }
</style>
