<template>
  <el-button :loading="busy" @click="download">下载简版模板</el-button>
</template>

<script setup>
import { onBeforeUnmount, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { downloadSettlementTemplate } from '../../api/settlementPrices'

const busy = ref(false)
const controller = new AbortController()
onBeforeUnmount(() => controller.abort())

async function download() {
  busy.value = true
  try {
    await downloadSettlementTemplate({ signal: controller.signal })
  } catch (error) {
    if (!controller.signal.aborted) ElMessage.error(error.message || '模板下载失败')
  } finally {
    busy.value = false
  }
}
</script>
