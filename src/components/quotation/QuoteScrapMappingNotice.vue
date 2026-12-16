<template>
  <section v-if="gaps.length || error" class="scrap-mapping-notice" aria-label="待补回收废料映射" aria-live="polite">
    <p v-for="gap in gaps" :key="gap.materialBasis + ':' + gap.materialNo" class="gap">
      <strong>{{ gap.materialBasis === 'SPEC' ? '历史用料通知' : '原材料' }} {{ gap.materialNo }}</strong>
      {{ gap.materialBasis === 'SPEC' ? '尚未确认对应的回收废料。' : '缺少回收废料映射。' }}
      请打开<router-link :to="{ path: '/base/cms-cost/material-scrap-refs', query: gap.materialBasis === 'CODE' ? { materialCode: gap.materialNo } : {} }">【CMS 回收废料映射】</router-link>。
    </p>
    <p v-if="gaps.length" class="instruction">点击「下载填写模板」，填好对应的回收废料料号后点击「导入映射」。</p>
    <p v-if="error" class="read-error">回收废料映射提醒读取失败。<el-button link type="primary" @click="refresh.check()">重新检查</el-button></p>
  </section>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { fetchQuoteScrapMappingGaps } from '../../api/technicalDataTasks'
import { startTechnicalSourceRefresh } from '../../utils/technicalDataCurrentSources'

const props = defineProps({ itemId: String, month: String, revision: Number })
const gaps = ref([]), error = ref(false)
let disposed = false, refresh

async function read() {
  try {
    const data = await fetchQuoteScrapMappingGaps(props.itemId, props.month)
    if (disposed) return
    if (!Array.isArray(data)) throw Error('回收废料映射缺口格式有误')
    const distinct = new Map()
    for (const row of data) distinct.set(row.materialBasis + ':' + row.materialNo, row)
    gaps.value = [...distinct.values()]
    error.value = false
  } catch {
    if (!disposed) error.value = true
  }
}

onMounted(() => {
  refresh = startTechnicalSourceRefresh(read, () => !disposed)
  void refresh.check()
})
watch(() => props.revision, () => refresh?.check())
onBeforeUnmount(() => { disposed = true; refresh?.stop() })
</script>

<style scoped>
.scrap-mapping-notice { padding:10px 14px; border-inline-start:3px solid #b42318; background:#fff7f6; color:#9c261d; }
.scrap-mapping-notice p { margin:0; font-size:14px; line-height:1.65; overflow-wrap:anywhere; }
.scrap-mapping-notice strong { font-weight:600; }
.scrap-mapping-notice a { color:inherit; text-decoration:underline; text-underline-offset:3px; }
.scrap-mapping-notice .instruction { margin-top:2px; font-size:13px; }
</style>
