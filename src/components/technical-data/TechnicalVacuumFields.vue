<template>
  <section class="vacuum" aria-label="板换真空炉用电">
    <header><h4>板换真空炉用电</h4><span>产品型号 <strong>{{ modelName }}</strong></span></header>
    <p v-if="retained">沿用本单原提交的{{ retained }}资料，本次只需确认用电。</p>
    <div class="vacuum-inputs">
      <div>
        <span>是否需要真空炉用电</span>
        <el-radio-group v-model="choice" :disabled="disabled" aria-label="是否需要真空炉用电">
          <el-radio-button value="YES">是</el-radio-button>
          <el-radio-button value="NO">否</el-radio-button>
        </el-radio-group>
      </div>
      <label v-if="choice === 'YES'">满炉摆放总数量 N
        <el-input v-model="quantity" inputmode="numeric" placeholder="请填写正整数"
          aria-label="满炉摆放总数量 N" :disabled="disabled" />
      </label>
    </div>
    <p v-if="choice === 'NO'">本型号无需真空炉用电，不收取此项费用。</p>
    <p v-if="editable">领导审批通过后，满炉数或免收选择按型号共用。审批前已有同型号记录时，沿用费用一览表中的记录。</p>
  </section>
</template>

<script setup>
defineProps({ modelName: String, retained: String, disabled: Boolean, editable: Boolean })
const choice = defineModel('choice', { type: String, required: true })
const quantity = defineModel('quantity', { type: String, required: true })
</script>

<style scoped>
.vacuum { margin-bottom: 18px; padding: 14px 16px; border-left: 3px solid #397da8; background: #f4f8fc; }
header, .vacuum-inputs, .vacuum-inputs > * { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
header { gap: 8px 26px; }
h4 { margin: 0; color: #183952; font-size: 15px; }
header span { color: #526a80; overflow-wrap: anywhere; }
strong { color: #183952; padding-left: 6px; }
.vacuum-inputs { margin-top: 12px; gap: 10px 32px; font-weight: 600; }
.vacuum .el-input { width: 168px; }
.vacuum :deep(.el-radio-button__inner) { min-width: 56px; }
.vacuum :deep(.el-radio-button.is-active .el-radio-button__inner) { background: #156a99; border-color: #156a99; color: white; }
p { margin: 10px 0 0; color: #526a80; font-size: 13px; line-height: 1.55; }
</style>
