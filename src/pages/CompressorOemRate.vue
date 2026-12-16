<template>
  <section class="compressor-rate" aria-label="压缩机 OEM 费用率">
    <strong>压缩机 OEM 费用率</strong>
    <span v-if="loading">读取中…</span>
    <template v-else-if="current">
      <span class="value">{{ formatCompressorPercent(current.rate) }}%</span>
      <el-button v-hasPermi="['base:three-expense:edit']" type="primary" link @click="edit">
        修改费率
      </el-button>
    </template>
    <template v-else>
      <span>读取失败</span>
      <el-button type="primary" link @click="load">重试</el-button>
    </template>
    <span class="scope">本业务单元的 OEM 压缩机直销、代销共用此费率。其他 OEM 产品按下表取值。</span>
  </section>
  <el-dialog v-model="visible" title="修改压缩机 OEM 费用率" width="460px"
    :close-on-click-modal="false" :close-on-press-escape="!saving" :show-close="!saving">
    <el-form label-position="top" @submit.prevent="save">
      <el-form-item label="压缩机 OEM 费用率" :error="validation">
        <el-input v-model="input" inputmode="decimal" :disabled="saving" placeholder="例如 4" @input="validation = ''">
          <template #append>%</template>
        </el-input>
      </el-form-item>
      <p class="scope">适用于本业务单元所有选了 OEM 的压缩机，不区分年度和部门。保存后重新核算生效，已保存的历史成本保持原值。</p>
    </el-form>
    <template #footer>
      <el-button :disabled="saving" @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="saving" @click="save">保存</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { fetchCompressorOemRate, saveCompressorOemRate } from '../api/threeExpenseRates'
import { formatCompressorPercent, parseCompressorPercent } from './compressorOemRate'

const current = ref(null)
const loading = ref(true)
const saving = ref(false)
const visible = ref(false)
const input = ref('')
const validation = ref('')

async function load() {
  loading.value = true
  try {
    current.value = await fetchCompressorOemRate()
  } catch {
    current.value = null
  } finally {
    loading.value = false
  }
}

function edit() {
  input.value = formatCompressorPercent(current.value.rate)
  validation.value = ''
  visible.value = true
}

async function save() {
  if (saving.value || !visible.value) return
  const rate = parseCompressorPercent(input.value)
  if (rate === null) {
    validation.value = '请输入 0 至 100 的百分数，最多保留四位小数'
    return
  }
  saving.value = true
  try {
    current.value = await saveCompressorOemRate(rate, current.value.revision)
    visible.value = false
    ElMessage.success('压缩机 OEM 费用率已保存，重新核算后生效')
  } catch (error) {
    // 请求层展示错误。版本冲突时重新读取，避免再次提交过期数据。
    if (error.response?.status === 409) {
      visible.value = false
      await load()
    }
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.compressor-rate {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 12px;
  padding-top: 12px;
  border-top: 1px solid var(--el-border-color-lighter);
  font-size: 14px;
  color: var(--el-text-color-primary);
}
.value { font-size: 16px; font-weight: 600; font-variant-numeric: tabular-nums; }
.scope { color: var(--el-text-color-regular); font-size: 13px; line-height: 1.6; margin: 0; }
</style>
