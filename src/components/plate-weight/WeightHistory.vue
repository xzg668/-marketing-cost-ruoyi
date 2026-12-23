<template>
  <el-drawer :model-value="true" title="变更记录" size="min(695px, 96vw)" @close="emit('close')">
    <h3>{{ entry.weight.input.partModel || entry.weight.input.materialNo }}　{{ entry.weight.input.partName }}</h3>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <div v-else v-loading="loading" class="history">
      <el-empty v-if="!loading && !changes.length" description="暂无变更记录" />
      <article v-for="(item, index) in changes" :key="index">
        <header>
          <strong>{{ item.source === 'MANUAL' ? '手工修改' : item.before ? '导入更新' : '导入新增' }}</strong>
          <span>{{ item.name }}</span>
          <time>{{ dateTime(item.at) }}</time>
        </header>
        <p v-if="item.batch">{{ item.reason }}<br />导入批次 {{ item.batch }}</p>
        <WeightDetails :weight="item.after" :before="item.before" />
      </article>
    </div>
  </el-drawer>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { fetchWeightHistory } from '../../api/plateMakeWeights'
import { dateTime } from '../../utils/plateMakeWeights'
import WeightDetails from './WeightDetails.vue'

const props = defineProps({ entry: { type: Object, required: true } })
const emit = defineEmits(['close'])
const changes = ref([]), error = ref(''), loading = ref(true)
onMounted(async () => {
  try { changes.value = await fetchWeightHistory(props.entry.id) }
  catch (failure) { error.value = failure.message }
  finally { loading.value = false }
})
</script>

<style scoped>
h3 { margin: 0 0 24px; font-size: 16px; color: #233a4d; overflow-wrap: anywhere; }
.history { min-height: 100px; }
article { margin-bottom: 28px; }
header { display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: baseline; margin-bottom: 10px; }
strong { font-size: 14px; color: #0b7468; }
time { margin-left: auto; font-variant-numeric: tabular-nums; }
p, time { color: #566c7b; font-size: 13px; line-height: 1.7; overflow-wrap: anywhere; }
</style>
