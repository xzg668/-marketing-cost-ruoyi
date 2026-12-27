<template>
  <div class="trial-bar">
    <div class="trial-tools">
      <div class="trial-switch" role="group" aria-label="切换见机表">
        <button type="button" :aria-pressed="!trial.active" @click="trial.close">正式见机表</button>
        <button type="button" :aria-pressed="trial.active" @click="trial.open">财务试算见机表</button>
      </div>
      <div v-if="trial.active" class="trial-actions">
        <el-button link type="primary" @click="$emit('locate')">定位调整项</el-button>
        <el-button size="small" @click="trial.reset">恢复原值</el-button>
        <el-button size="small" :loading="trial.loading" @click="trial.calculate">重新试算</el-button>
        <el-button size="small" type="primary" :disabled="!trial.canExport" :loading="trial.exporting"
          @click="trial.exportTrial">导出试算见机表</el-button>
      </div>
    </div>
    <div v-if="trial.active" class="trial-info">
      <span class="trial-guide">黄框内可改净损失率（质量成本）、三项费率和产品属性。自动试算，刷新后清除，正式成本不变。</span>
      <div aria-live="polite">
        <span v-if="trial.error" class="trial-error" role="alert">{{ trial.error }}。表中金额暂未更新。</span>
        <span v-else-if="trial.loading">正在试算…</span>
        <span v-else-if="trial.result" class="trial-comparison">
          <span v-for="(label, key) in costLabels" :key="key">
            {{ label }}　{{ trial.result.original[key] }} → <strong>{{ trial.display.totals[key] }}</strong>
            <span :class="direction(trial.result.difference[key])">{{ deltaText(trial.result.difference[key]) }}</span>
          </span>
          <span>元/件</span>
        </span>
      </div>
    </div>
  </div>
</template>
<script setup>
defineProps({ trial: { type: Object, required: true } })
defineEmits(['locate'])
const costLabels = { totalCost: '成本1', finalQuoteAmount: '成本2' }
const direction = value => value === '0.000000' ? 'same' : value.startsWith('-') ? 'lower' : 'higher'
function deltaText(value) {
  if (value === '0.000000') return '持平'
  return value.startsWith('-') ? `减少 ${value.slice(1)}` : `增加 ${value}`
}
</script>
<style scoped>
.trial-bar { position:sticky; top:0; z-index:5; background:#fff; font-size:14px; line-height:1.5; color:#344054; }
.trial-tools, .trial-info, .trial-comparison, .trial-actions { display:flex; flex-wrap:wrap; align-items:center; gap:8px 16px; }
.trial-tools,.trial-info { justify-content:space-between; }
.trial-tools { border-bottom:1px solid #d7dfe8; margin-bottom:8px; }
.trial-actions { gap:8px; margin:4px 0; }
.trial-actions :deep(.el-button) { margin-left:0; }
.trial-switch { display:flex; gap:20px; }
.trial-switch button { padding:7px 1px; line-height:22px; font:inherit; font-weight:600; color:#475467; background:none; border:0; border-bottom:3px solid transparent; cursor:pointer; }
.trial-switch button[aria-pressed=true] { box-shadow:inset 0 -3px #1262a3; color:#1262a3; }
.trial-switch button:focus-visible { outline:2px solid #1262a3; outline-offset:1px; }
.trial-info { font-size:13px; line-height:22px; padding:0 0 8px; }
.trial-guide { color:#684809; }
.trial-comparison { font-variant-numeric:tabular-nums; }
.trial-comparison > span { white-space:nowrap; }
.trial-comparison strong + span { margin-left:6px; }
.trial-comparison strong { color:#172b4d; }
.trial-comparison .lower { color:#09714a; }
.trial-error,.trial-comparison .higher { color:#a93819; }
@media print { .trial-bar { display:none; } }
</style>
