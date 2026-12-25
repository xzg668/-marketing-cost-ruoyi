<template>
  <section class="vacuum">
    <header>
      <div>
        <h1>炉焊单班能耗定额-板换</h1>
        <p>板换真空炉用电每年配置一条。修改后，该年度所有用电型号按新配置计费，已保存的成本保持不变。</p>
      </div>
      <div class="actions">
        <el-button :icon="Refresh" :disabled="loading" @click="load">刷新</el-button>
        <el-button type="primary" :icon="Plus" :disabled="loading" @click="edit()">新增年度</el-button>
      </div>
    </header>
    <div v-loading="loading" class="sheet">
      <el-alert v-if="error" :title="error" type="error" show-icon :closable="false" />
      <div v-else-if="rows.length" class="scroll">
        <table aria-label="板换真空炉用电配置">
          <thead>
            <tr>
              <th>年度</th>
              <th class="kwh">整炉耗电量（度）</th>
              <th class="unitPrice">电费单价（元/度）</th>
              <th>最近修改</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.year">
              <td><strong>{{ row.year }} 年</strong></td>
              <td data-label="整炉耗电量（度）">{{ row.kwh }}</td>
              <td data-label="电费单价（元/度）">{{ row.unitPrice }}</td>
              <td data-label="最近修改">{{ row.updatedBy }}　{{ row.updatedAt?.replace('T', ' ').slice(0, 19) }}</td>
              <td><el-button type="primary" link @click="edit(row)">修改</el-button></td>
            </tr>
          </tbody>
        </table>
      </div>
      <el-empty v-else-if="!loading" :image-size="74" description="暂无配置，请新增年度并填写整炉耗电量和电费单价" />
    </div>

    <el-dialog v-if="form" :model-value="true" :title="form.revision == null ? '新增年度' : '修改年度配置'"
      width="min(460px, 96vw)" :close-on-click-modal="false" :close-on-press-escape="!saving"
      :show-close="!saving" @close="form = null">
      <el-form label-position="top" :model="form" :disabled="saving" @input="saveError = ''" @submit.prevent="save">
        <el-form-item required label="年度">
          <el-date-picker v-model="form.year" type="year" value-format="YYYY" aria-label="年度" style="width: 100%"
            :disabled="form.revision != null" :clearable="false" @change="saveError = ''" />
        </el-form-item>
        <el-form-item required label="整炉耗电量">
          <el-input v-model.trim="form.kwh" inputmode="decimal" aria-label="整炉耗电量"><template #append>度</template></el-input>
        </el-form-item>
        <el-form-item required label="电费单价">
          <el-input v-model.trim="form.unitPrice" inputmode="decimal" aria-label="电费单价"><template #append>元/度</template></el-input>
        </el-form-item>
        <el-alert v-if="saveError" type="error" :title="saveError" show-icon :closable="false" />
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="form = null">取消</el-button>
        <el-button type="primary" :loading="saving" :disabled="!complete" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Plus, Refresh } from '@element-plus/icons-vue'
import { listVacuumConfigs, saveVacuumConfig } from '../api/plateVacuum'
import { nextVacuumYear } from '../utils/plateVacuum'

const route = useRoute()
const rows = ref([]), error = ref(''), loading = ref(false)
const form = ref(null), saving = ref(false), saveError = ref('')
const complete = computed(() => form.value?.year && form.value.kwh && form.value.unitPrice)

async function load() {
  loading.value = true
  error.value = ''
  try { rows.value = await listVacuumConfigs() }
  catch (e) { error.value = e.message }
  finally { loading.value = false }
}

function edit(entry) {
  saveError.value = ''
  if (entry) {
    form.value = { ...entry, year: String(entry.year) }
    return
  }
  const requested = route.query.year
  const missing = /^[1-9]\d{3}$/.test(requested) && !rows.value.some(row => String(row.year) === requested)
  form.value = { year: missing ? requested : nextVacuumYear(rows.value), kwh: '', unitPrice: '' }
}

async function save() {
  if (saving.value || !complete.value) return
  saving.value = true
  saveError.value = ''
  try {
    await saveVacuumConfig(form.value)
    ElMessage.success(form.value.year + ' 年配置已保存')
    form.value = null
    await load()
  } catch (e) { saveError.value = e.message }
  finally { saving.value = false }
}

onMounted(load)
</script>

<style scoped src="../components/plate-vacuum/page.css"></style>
<style scoped>
th:last-child, td:last-child { width: 90px; text-align: center; }
@container (max-width: 820px) {
  td:first-child { grid-column: span 2; }
  td:last-child { width: auto; align-self: center; text-align: right; }
}
</style>
