<template>
  <dl class="quota-details" :class="{ diff: previous }">
    <div v-for="item in quotaDetails(quota, previous)" :key="item.key">
      <dt>{{ item.label }}</dt>
      <dd><template v-if="previous"><span>{{ item.old }}</span> → </template>{{ item.value }} {{ item.unit }}</dd>
    </div>
  </dl>
</template>
<script setup>
import { quotaDetails } from '../../utils/furnaceQuotas'
defineProps({ quota: { type: Object, required: true }, previous: Object })
</script>
<style scoped>
.quota-details { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(210px, 100%), 1fr)); gap: 10px 18px; margin: 0; padding: 14px; background: #f5f9fb; font-size: 13px; line-height: 1.6; }
.diff { grid-template-columns: 1fr; }
dt, span { color: #607587; }
dd { font-variant-numeric: tabular-nums; margin: 0; overflow-wrap: anywhere; color: #203c50; }
</style>
