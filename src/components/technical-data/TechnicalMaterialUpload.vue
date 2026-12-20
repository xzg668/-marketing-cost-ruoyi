<template>
  <div class="material-upload">
    <TechnicalWorkbookActions :show-download="!adjustment" :download-disabled="disabled" :upload-disabled="disabled" @download="download" @choose="fileInput.click()">
      <slot />
      <template v-if="$slots.instructions" #instructions><slot name="instructions" /></template>
    </TechnicalWorkbookActions>
    <input ref="fileInput" type="file" accept=".xlsx" hidden @change="upload" />
    <el-alert v-if="message" type="error" :title="message" :closable="false" show-icon />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import { downloadMaterialWorkbook } from '../../utils/technicalMaterialWorkbook.js'
import TechnicalWorkbookActions from './TechnicalWorkbookActions.vue'

const props = defineProps({ type: String, adjustment: Boolean, disabled: Boolean, hasEntries: Boolean, importFile: Function })
const label = computed(() => props.type === 'PACKAGE' ? '包装' : '焊料')
const fileInput = ref(null), message = ref('')
async function download() {
  message.value = ''
  try { await downloadMaterialWorkbook(props.type) } catch (error) { message.value = error.message }
}
async function upload(event) {
  const file = event.target.files[0]
  event.target.value = ''
  if (!file || props.disabled) return
  if (props.hasEntries) {
    const prompt = props.adjustment ? '将用表格中的母件底数、用量和补填单价更新当前页面，核对并保存后生效。'
      : '将用表格内容替换当前上传方式中的' + label.value + '明细。'
    try { await ElMessageBox.confirm(prompt, '确认导入', { confirmButtonText: props.adjustment ? '更新明细' : '替换明细', cancelButtonText: '取消' }) }
    catch { return }
  }
  message.value = ''
  try { await props.importFile(file) } catch (error) { message.value = error.message || '上传失败，请重试' }
}
</script>
