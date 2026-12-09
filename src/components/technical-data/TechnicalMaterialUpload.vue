<template>
  <div class="material-upload">
    <el-button :disabled="disabled" @click="download">下载{{ label }}模板</el-button>
    <el-button :disabled="disabled" @click="fileInput.click()">上传{{ label }}模板</el-button>
    <input ref="fileInput" type="file" accept=".xlsx" hidden @change="upload" />
    <span v-if="message" role="alert">{{ message }}</span>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import { downloadMaterialWorkbook } from '../../utils/technicalMaterialWorkbook.js'

const props = defineProps({ type: String, disabled: Boolean, hasEntries: Boolean, importFile: Function })
const label = computed(() => props.type === 'PACKAGE' ? '包装' : '焊料')
const fileInput = ref(null), message = ref('')
async function download() {
  try { await downloadMaterialWorkbook(props.type) } catch (error) { message.value = error.message }
}
async function upload(event) {
  const file = event.target.files[0]
  event.target.value = ''
  if (!file || props.disabled) return
  if (props.hasEntries) {
    try { await ElMessageBox.confirm('将用表格内容替换当前上传方式中的' + label.value + '明细。', '确认导入', { confirmButtonText: '替换明细', cancelButtonText: '取消' }) }
    catch { return }
  }
  message.value = ''
  try { await props.importFile(file) } catch (error) { message.value = error.message || '上传失败，请重试' }
}
</script>

<style scoped>
.material-upload { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin:10px 0; }
.material-upload span { color:#a62f2b; }
</style>
