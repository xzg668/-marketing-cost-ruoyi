<template>
  <el-radio-group class="recovery-switch" :model-value="mode" :disabled="disabled"
    aria-label="是否有回收废料" @change="value => emit('change', value)">
    <el-radio-button value="yes">有废料</el-radio-button>
    <el-radio-button value="no">无废料</el-radio-button>
  </el-radio-group>
</template>

<script setup>
defineProps({ mode: String, disabled: Boolean })
const emit = defineEmits(['change'])
</script>

<style scoped>
.recovery-switch {
  --el-color-primary: #12668b;
  --el-radio-button-checked-bg-color: #12668b;
  --el-radio-button-checked-border-color: #12668b;
  flex-wrap: nowrap;
  vertical-align: middle;
}
.recovery-switch :deep(.el-radio-button__inner) { min-width: 86px; font-weight: 600; font-size: 13px; }
.recovery-switch :deep(input:focus-visible + .el-radio-button__inner) { outline: 2px solid #12668b; outline-offset: 3px; }
</style>
