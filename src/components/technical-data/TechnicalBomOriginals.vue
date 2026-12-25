<template>
  <el-button v-if="files?.length === 1" link type="primary" :loading="busy"
    :title="describe(files[0])" @click.stop="download(files[0])">下载BOM原表</el-button>
  <el-dropdown v-else-if="files?.length" trigger="click" :disabled="busy" max-height="340"
    @command="download">
    <el-button link type="primary" :loading="busy" @click.stop>下载BOM原表 ▾</el-button>
    <template #dropdown>
      <el-dropdown-menu>
        <el-dropdown-item v-for="file in files" :key="file.productId + ':' + file.sha256" :command="file">
          <div class="original">
            <strong>{{ file.fileName }}</strong>
            <span>{{ label(file) }} · {{ file.changedAt }} · {{ file.sha256.slice(0, 8) }}</span>
          </div>
        </el-dropdown-item>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>

<script setup>
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import { downloadTechnicalBomOriginal } from '../../api/technicalDataTasks'

defineProps({ files: Array })
const busy = ref(false)
const status = { DRAFT: '已保存草稿', FROZEN: '已冻结', SUBMITTED: '已提交', APPROVED: '已审批',
  RETURNED: '已退回', VOIDED: '已作废', REPLACED: '已替换' }
const label = file => [file.accountingMonth, file.current ? '当前' : '历史', status[file.status]].filter(Boolean).join(' · ')
const describe = file => file.fileName + ' · ' + label(file)
async function download(file) {
  if (busy.value) return
  busy.value = true
  try { await downloadTechnicalBomOriginal(file) }
  catch (error) { ElMessage.error(error?.message || 'BOM 原表下载失败') }
  finally { busy.value = false }
}
</script>

<style scoped>
.original { display: grid; gap: 3px; padding: 5px 0; max-width: min(420px, 78vw); line-height: 1.45; }
.original strong { font-weight: 500; overflow-wrap: anywhere; white-space: normal; }
.original span { color: var(--el-text-color-secondary); font-size: 12px; }
</style>
