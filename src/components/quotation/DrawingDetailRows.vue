<template>
  <div class="drawing-detail-rows">
    <div v-if="skippedCount" class="drawing-detail-summary">
      <span>原始 {{ display.original.length }} 行，{{ skippedCount }} 行无图号，不参与计价。</span>
      <el-button v-if="allowOriginal" link type="primary" :aria-pressed="showOriginal" @click="showOriginal = !showOriginal">
        {{ showOriginal ? '只看有图号行' : '查看原始行' }}
      </el-button>
    </div>
    <el-table :data="showOriginal ? display.original : display.coded" :max-height="maxHeight"
      row-key="sourceRowNo" border size="small" empty-text="没有可用于计价的图号">
      <el-table-column v-if="skippedCount" prop="sourceRowNo" label="原行号" width="80" />
      <el-table-column v-for="[field, label] in drawingColumns" :key="field" :label="label" :min-width="field === 'note' ? 140 : 95">
        <template #default="{ row: detail }">
          <template v-if="field === 'code' && !hasDrawingCode(detail.row.code)">无图号（不计价）</template>
          <template v-else>{{ drawingText(detail.row[field]) }}</template>
        </template>
      </el-table-column>
    </el-table>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { drawingColumns, drawingRowsForDisplay, drawingText, hasDrawingCode } from '../../utils/drawingVerification'

const props = defineProps({
  rows: { type: Array, required: true },
  allowOriginal: Boolean,
  maxHeight: Number,
})
const showOriginal = ref(false)
const display = computed(() => drawingRowsForDisplay(props.rows))
const skippedCount = computed(() => display.value.original.length - display.value.coded.length)
</script>

<style scoped>
.drawing-detail-summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin: 8px 0;
  color: var(--el-text-color-secondary);
}
</style>
