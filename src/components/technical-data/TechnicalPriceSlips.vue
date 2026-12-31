<template>
  <section v-if="active && available" aria-label="价格批单" class="price-slips">
    <div class="actions">
      <template v-if="canUpload">
        <el-button type="primary" plain :loading="uploading" :disabled="disabled || loading" @click="input.click()">
          上传价格批单
        </el-button>
        <input ref="input" type="file" accept=".pdf,application/pdf" multiple hidden @change="upload" />
        <span>选填，支持上传一份或多份 PDF，每份不超过 10&nbsp;MB</span>
      </template>
      <strong v-else-if="files.length">价格批单</strong>
      <span v-if="files.length" class="count">共 {{ files.length }} 份</span>
    </div>
    <div v-if="loadError" class="error" role="alert">
      {{ loadError }} <el-button type="primary" link @click="refresh">重试</el-button>
    </div>
    <div role="status" aria-live="polite">
      <span v-if="progress">{{ progress }}</span>
      <p v-for="(message, index) in failures" :key="index" class="error">{{ message }}</p>
    </div>
    <ul v-if="files.length" aria-label="已上传的价格批单">
      <li v-for="file in files" :key="file.sha256">
        <span class="name">{{ file.fileName }}</span>
        <span>{{ Math.max(1, Math.ceil(file.size / 1024)) }} KB</span>
        <time :datetime="file.uploadedAt">{{ file.uploadedAt.slice(0, 19).replace('T', ' ') }}</time>
        <el-button type="primary" link :aria-label="'下载 ' + file.fileName" @click="download(file)">下载</el-button>
      </li>
    </ul>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { downloadTechnicalPriceSlip, fetchTechnicalPriceSlips, uploadTechnicalPriceSlip } from '../../api/technicalDataTasks'
import { showErrorOnce } from '../../utils/errorHandler'

const props = defineProps({
  productId: { type: Number, required: true }, expectedVersion: Number, versionId: Number,
  active: Boolean, readOnly: Boolean, disabled: Boolean,
})
const input = ref(null), files = ref([]), editable = ref(false)
const loading = ref(false), loadError = ref(''), uploading = ref(false)
const progress = ref(''), failures = ref([])
const canUpload = computed(() => editable.value && !props.readOnly && props.versionId == null)
// 价格已齐时父组件依靠此状态开放页签。读取失败也要能进入本页重试。
const available = computed(() => canUpload.value || files.value.length > 0 || !!loadError.value)
let generation = 0

async function refresh() {
  if (uploading.value) return
  const current = ++generation
  loading.value = true
  loadError.value = ''
  try {
    const result = await fetchTechnicalPriceSlips(props.productId, props.versionId)
    if (generation !== current) return
    files.value = result.files
    editable.value = result.editable
  } catch (error) {
    if (generation !== current) return
    editable.value = false
    loadError.value = error.message || '价格批单读取失败'
  } finally {
    if (generation === current) loading.value = false
  }
}

watch(() => [props.productId, props.versionId], () => {
  editable.value = false
  files.value = []
  failures.value = []
  progress.value = ''
  uploading.value = false
  refresh()
}, { immediate: true })
onBeforeUnmount(() => { generation++ })

async function upload(event) {
  const selected = Array.from(event.target.files)
  event.target.value = ''
  if (!selected.length || !canUpload.value || props.disabled || loading.value || uploading.value) return
  const current = generation
  const { productId, expectedVersion } = props
  let added = 0, repeated = 0
  uploading.value = true
  failures.value = []
  try {
    for (const [index, file] of selected.entries()) {
      progress.value = '正在上传 ' + (index + 1) + ' / ' + selected.length
      try {
        if (!/\.pdf$/i.test(file.name)) throw new Error('请选择 PDF 文件')
        if (!file.size || file.size > 10 * 1024 * 1024) throw new Error('文件不能为空，每份不超过 10 MB')
        const saved = await uploadTechnicalPriceSlip(productId, file, expectedVersion)
        if (generation !== current) return
        if (files.value.some(row => row.sha256 === saved.sha256)) {
          repeated++
        } else {
          files.value.push(saved)
          added++
        }
      } catch (error) {
        if (generation !== current) return
        failures.value.push(file.name + '：' + (error.message || '上传失败，请重试'))
      }
    }
    if (added || repeated) {
      const summary = [added && '已上传 ' + added + ' 份价格批单', repeated && repeated + ' 份已存在'].filter(Boolean)
      ElMessage.success(summary.join('，'))
    }
  } finally {
    if (generation === current) {
      uploading.value = false
      progress.value = ''
    }
  }
}

async function download(file) {
  try { await downloadTechnicalPriceSlip(props.productId, file, props.versionId) }
  catch (error) { showErrorOnce(error, '价格批单下载失败') }
}

defineExpose({ available, uploading, refresh })
</script>

<style scoped>
.price-slips { margin: 0 0 14px; font-size: 13px; color: #52677b; line-height: 1.6; }
.actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 12px; }
.actions strong, .name { color: #17334b; }
.count { color: #176895; }
ul { list-style: none; max-height: 168px; overflow: auto; padding: 0; margin: 8px 0 0; }
li { display: grid; align-items: center; grid-template-columns: minmax(0, 1fr) auto auto auto; gap: 4px 16px; padding: 6px 0; border-bottom: 1px solid #e4ecf2; font-variant-numeric: tabular-nums; }
.name, .error { overflow-wrap: anywhere; }
.error { margin: 6px 0 0; color: #a33e2c; }
@media (max-width: 680px) {
  li { grid-template-columns: auto 1fr auto; gap: 2px 10px; }
  .name { grid-column: 1 / -1; }
}
</style>
