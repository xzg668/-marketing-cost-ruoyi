<template>
  <section class="part-suggestions">
    <div class="search">
      <el-input v-model="keyword" aria-label="查询料号、型号、名称或材质" placeholder="输入料号、型号、名称或材质"
        clearable :disabled="disabled || loading" @keyup.enter="search([keyword])" />
      <el-button :disabled="disabled || !partNumber(keyword)" :loading="loading" @click="search([keyword])">查询</el-button>
    </div>
    <div v-if="terms.length" class="terms">
      <span>按原表查找</span>
      <el-button v-for="term in terms" :key="term" link type="primary" :disabled="disabled || loading"
        @click="search([term])">{{ term }}</el-button>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-else-if="searched">
      <p v-if="options.length">按{{ searched }}找到 {{ options.length }} 个候选，请核对规格、属性和单位后选用。{{ limited ? '可输入更具体的关键词缩小范围。' : '' }}</p>
      <p v-else>按{{ searched }}未查到料号。可换关键词查询，或在下方确认供货方式。</p>
    </template>
    <el-table v-if="options.length" :data="options" row-key="materialNo" size="small" max-height="248" border>
      <el-table-column prop="materialNo" label="料号" min-width="116" />
      <el-table-column prop="name" label="名称" min-width="94" />
      <el-table-column label="型号 / 规格 / 材质" min-width="180">
        <template #default="{ row }">{{ details(row) }}</template>
      </el-table-column>
      <el-table-column prop="shapeAttr" label="属性" min-width="84" />
      <el-table-column prop="unit" label="单位" width="58" />
      <el-table-column label="操作" fixed="right" width="75">
        <template #default="{ row }">
          <el-button link type="primary" :disabled="disabled || loading" @click="$emit('choose', row)">{{ row.materialNo === current ? '当前料号' : '选用' }}</el-button>
        </template>
      </el-table-column>
    </el-table>
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { fetchDrawingPartSuggestions } from '../../api/technicalDataTasks'
import { mergeSuggestions, partNumber, suggestionKeywords } from '../../utils/drawingPartIdentity.js'

const props = defineProps({ productId: Number, name: String, drawing: String, material: String, current: String, disabled: Boolean })
defineEmits(['choose'])
const terms = computed(() => suggestionKeywords(null, props.name, props.material))
const keyword = ref(partNumber(props.drawing) || terms.value[0] || '')
const options = ref([]), loading = ref(false), error = ref(''), searched = ref(''), limited = ref(false)
function details(row) {
  return [...new Set([row.model, row.specification, row.material, row.drawingNo].map(partNumber).filter(Boolean))].join(' · ') || '—'
}

async function search(values) {
  const keys = values.map(partNumber).filter(Boolean)
  if (!keys.length || loading.value || props.disabled) return
  keyword.value = keys[0]
  loading.value = true
  options.value = []
  error.value = searched.value = ''
  try {
    const groups = await Promise.all(keys.map(key => fetchDrawingPartSuggestions(props.productId, key)))
    options.value = mergeSuggestions(groups)
    limited.value = groups.some(group => group.length === 50)
    searched.value = keys.map(key => '“' + key + '”').join('、')
  } catch (cause) { error.value = cause.message || '料号查询失败，请重试' }
  finally { loading.value = false }
}
onMounted(() => {
  if (!partNumber(props.drawing)) search(terms.value)
})
</script>

<style scoped>
.part-suggestions { width:100%; min-width:0; }
.search,.terms { display:flex; align-items:center; gap:10px; margin:8px 0; }
.terms { flex-wrap:wrap; }
.terms .el-button { white-space:normal; overflow-wrap:anywhere; margin:0; }
.terms,p { font-size:13px; color:#536780; }
[role="alert"] { color:#ad3733; }
</style>
