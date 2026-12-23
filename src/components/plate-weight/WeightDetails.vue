<template>
  <table v-if="before" class="changes">
    <thead><tr><th>变更项</th><th>修改前</th><th>修改后</th></tr></thead>
    <tbody>
      <tr v-for="item in details" :key="item.key">
        <td>{{ item.label }}</td><td>{{ item.previous }}</td><td>{{ item.current }}</td>
      </tr>
    </tbody>
  </table>
  <dl v-else class="details">
    <div v-for="item in details" :key="item.key" :class="{ remark: item.key === 'remark' }">
      <dt>{{ item.label }}</dt>
      <dd>{{ item.current }}</dd>
    </div>
  </dl>
</template>

<script setup>
import { computed } from 'vue'
import { weightDetails } from '../../utils/plateMakeWeights'

const props = defineProps({ weight: { type: Object, required: true }, before: Object })
const details = computed(() => weightDetails(props.weight, props.before))
</script>

<style scoped>
.details, .changes { background: #f5f8fa; color: #233a4d; font-size: 13px; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.details { margin: 0; padding: 16px 20px; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(166px, 100%), 1fr)); gap: 14px 18px; }
dt, th { color: #586f80; font-weight: 400; }
dd { margin: 2px 0 0; white-space: pre-wrap; }
.remark { grid-column: 1 / -1; }
.changes { width: 100%; border-collapse: collapse; text-align: left; table-layout: fixed; }
.changes th, .changes td { text-align: left; padding: 8px 12px; border-bottom: 1px solid #e0e8ee; white-space: pre-wrap; }
.changes td:last-child { font-weight: 600; color: #0c7066; }
</style>
