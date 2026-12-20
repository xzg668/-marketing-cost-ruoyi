<template>
  <div class="workbook-panel">
    <div class="workbook-actions">
      <el-button v-if="showDownload" :disabled="downloadDisabled" :loading="downloading" @click="$emit('download')">下载填写模板</el-button>
      <el-button v-if="showUpload" type="primary" :disabled="uploadDisabled" :loading="uploading" @click="$emit('choose')">上传数据</el-button>
      <slot />
    </div>
    <p><template v-if="showDownload">填写模板后上传 Excel 文件。</template><slot name="instructions" /></p>
  </div>
</template>

<script setup>
defineProps({ showDownload: { type: Boolean, default: true }, showUpload: { type: Boolean, default: true }, downloadDisabled: Boolean, uploadDisabled: Boolean,
  downloading: Boolean, uploading: Boolean })
defineEmits(['download', 'choose'])
</script>

<style scoped>
.workbook-panel {
  margin: 0 0 16px;
  padding: 14px 16px;
  background: #f4f8fb;
  border: 1px solid #dbe6ef;
  border-left: 3px solid #176895;
  border-radius: 4px;
}
.workbook-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.workbook-actions :deep(.el-button + .el-button) { margin-left: 0; }
.workbook-actions :deep(.el-button--primary) {
  --el-button-bg-color: #176895;
  --el-button-border-color: #176895;
  --el-button-hover-bg-color: #11577f;
  --el-button-hover-border-color: #11577f;
}
.workbook-panel p { margin: 8px 0 0; color: #486175; font-size: 13px; line-height: 1.6; }
</style>
