<template>
  <div class="search-bar">
    <el-input v-model="keyword" :disabled="disabled" :placeholder="placeholder" clearable @keyup.enter="search(true)" />
    <el-button :loading="searching" :disabled="disabled" @click="search(true)">查询{{ label }}</el-button>
    <el-button v-if="exact" link type="primary" :disabled="disabled || searching" @click="search(false)">查找更多</el-button>
  </div>
  <slot v-if="results" :references="results" :choose="choose" />
</template>

<script setup>
import { onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { showErrorOnce } from '../../utils/errorHandler'

const props = defineProps({ label: String, placeholder: String, disabled: Boolean, load: { type: Function, required: true } })
const emit = defineEmits(['select'])
const keyword = ref(''), results = shallowRef(null), exact = ref(false), searching = ref(false)
let generation = 0

function reset() {
  generation++
  searching.value = false
  results.value = null
  exact.value = false
}
watch(keyword, reset, { flush: 'sync' })
watch(() => props.disabled, disabled => { if (disabled && searching.value) reset() })
onBeforeUnmount(reset)

async function search(preferExact) {
  if (props.disabled || searching.value) return
  const term = keyword.value.trim()
  if (!term) return ElMessage.warning('请输入参考成品查询条件')
  const request = ++generation
  searching.value = true
  try {
    const rows = await props.load(term, preferExact)
    if (request !== generation) return
    results.value = rows
    exact.value = preferExact && rows.some(row => {
      const { materialNo, model } = row.evidence || row
      return [materialNo, model].some(value => value?.trim().toUpperCase() === term.toUpperCase())
    })
  } catch (error) {
    if (request === generation) showErrorOnce(error, props.label + '查询失败')
  } finally {
    if (request === generation) searching.value = false
  }
}
function choose(row) {
  reset()
  emit('select', row)
}
</script>

<style scoped>
.search-bar { display:flex; align-items:center; gap:10px; max-width:650px; margin:12px 0; }
.search-bar .el-input { flex:1; min-width:0; }
.search-bar .el-button + .el-button { margin-left:0; }
</style>
