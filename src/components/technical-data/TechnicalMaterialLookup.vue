<template>
  <el-input :model-value="modelValue" :aria-label="label" :placeholder="placeholder || label" :disabled="disabled"
    @update:model-value="type" @change="confirm" />
  <p v-if="result.status === 'loading'" class="note">正在查询料品档案…</p>
  <div v-else-if="result.status === 'multiple'" class="choices">
    <span>匹配到多个料号，请选择</span>
    <el-button v-for="item in result.options" :key="item.materialNo" link type="primary" :disabled="disabled"
      @click="confirmChoice(item)">{{ [item.materialNo, item.name, item.drawingNo, item.model, item.specification, item.unit].filter(Boolean).join(' · ') }}</el-button>
  </div>
  <p v-else-if="result.status === 'matched'" class="note">{{ [result.option.name, result.option.specification || result.option.model, result.option.unit].filter(Boolean).join(' · ') }}</p>
  <p v-else-if="result.status === 'manual' && showManualNote" class="note">无档案，按所填编号核算。</p>
  <p v-else-if="result.status === 'error'" role="alert">{{ result.message }}
    <el-button link type="primary" @click="resolve">重试查询</el-button>
  </p>
</template>

<script setup>
import { onBeforeUnmount, ref } from 'vue'
const props = defineProps({ modelValue: String, label: String, placeholder: String, initialResult: Object, lookup: Function, disabled: Boolean, showManualNote: { type: Boolean, default: true } })
const emit = defineEmits(['update:modelValue', 'result', 'choose', 'confirm'])
const result = ref(props.initialResult || { status: 'idle' })
let generation = 0, timer, pending
function update(value) { result.value = value; emit('result', value); return value }
function type(value) {
  clearTimeout(timer); generation++; pending = null
  emit('update:modelValue', value)
  update({ status: 'idle' })
  if (value.trim()) timer = setTimeout(() => resolve(), 300)
}
function choose(option) {
  emit('choose', option)
  emit('update:modelValue', option.materialNo)
  return update({ status: 'matched', keyword: option.materialNo, option })
}
function confirmChoice(option) { emit('confirm', choose(option)) }
async function confirm() {
  const value = await resolve()
  if (value && ['matched', 'manual', 'idle'].includes(value.status)) emit('confirm', value)
}
async function resolve() {
  clearTimeout(timer)
  const keyword = String(props.modelValue || '').trim()
  if (!keyword) return update({ status: 'idle' })
  if (result.value.keyword === keyword) {
    if (pending) return pending
    if (['matched', 'manual', 'multiple'].includes(result.value.status)) return result.value
  }
  const request = ++generation
  update({ status: 'loading', keyword })
  pending = (async () => {
    try {
      const options = await props.lookup(keyword)
      if (request !== generation) return
      if (!Array.isArray(options)) throw Error('料品查询未返回有效结果')
      if (options.length === 1 && options[0].manualRaw) return update({ status: 'manual', keyword, option: options[0] })
      if (options.length === 1) return choose(options[0])
      return update({ status: options.length ? 'multiple' : 'manual', keyword, options })
    } catch (cause) {
      if (request === generation) return update({ status: 'error', keyword, message: cause?.message || '料品档案查询失败' })
    } finally { if (request === generation) pending = null }
  })()
  return pending
}
onBeforeUnmount(() => { clearTimeout(timer); generation++ })
defineExpose({ resolve })
</script>

<style scoped>
.note,.choices { color:#667085; font-size:13px; margin:4px 0; }
.choices { display:grid; justify-items:start; }
.choices .el-button { margin:0; white-space:normal; }
[role="alert"] { color:#ad3733; }
</style>
