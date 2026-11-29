<template>
  <section class="current-materials" aria-label="本次结算物料">
    <header><h3>本次结算物料</h3><el-button link type="primary" :loading="checking" @click="$emit('retry')">重新检查</el-button></header>
    <p v-if="pending || checking" role="status">{{ checking ? '正在检查当前填写…' : '当前填写已变化，完成输入后重新检查。' }}</p>
    <el-alert v-else-if="error" :title="error" type="warning" :closable="false" />
    <template v-else-if="check">
      <el-alert v-if="check.bom?.state !== 'AVAILABLE'" title="当前仅展示已能确定的部分物料，请继续处理前置资料。" type="warning" :closable="false" />
      <p class="hint">以下按当前 BOM、形态和用量检查。结算对象与实际用价物料分别列出，检查通过后仍需保存并按原流程提交。</p>
      <el-table :data="check.bom?.settlementRows || []" border size="small" max-height="320" aria-label="结算对象">
        <el-table-column prop="materialCode" label="结算对象料号" min-width="180" />
        <el-table-column prop="materialName" label="名称" min-width="150" />
        <el-table-column prop="qtyPerTop" label="每产品用量" min-width="115" />
        <el-table-column prop="unit" label="单位" width="85" />
        <el-table-column prop="shapeAttr" label="物料形态" min-width="100" />
        <template #empty>尚无可确定的结算对象，请先处理 BOM 资料</template>
      </el-table>
      <h4>实际用价物料</h4>
      <el-table :data="check.priceDemands || []" border size="small" max-height="320" aria-label="实际用价物料">
        <el-table-column prop="input.materialCode" label="用价物料" min-width="180" />
        <el-table-column prop="input.specification" label="型号／规格" min-width="170" />
        <el-table-column prop="input.unit" label="计价单位" width="95" />
        <el-table-column label="检查结果与原因" min-width="260"><template #default="{ row }">{{ row.message }}<span v-for="(issue, index) in row.inputIssues || []" :key="index"> · {{ issue }}</span></template></el-table-column>
        <el-table-column label="下一步" width="130"><template #default="{ row }"><el-button v-if="row.requiresEntry && priceEditable" link type="primary" @click="$emit('open-price')">去填写价格</el-button><span v-else-if="row.requiresEntry">请联系价格负责人</span><span v-else-if="row.status.startsWith('WAIT_FINANCE')">由财务处理</span><span v-else>—</span></template></el-table-column>
        <template #empty>尚无确定的用价需求</template>
      </el-table>
      <ul v-if="check.bom?.issues?.length" class="issues"><li v-for="(issue, index) in check.bom.issues" :key="index">{{ issue.message }}</li></ul>
    </template>
    <p v-else>完成 BOM 输入后查看本次结算物料。</p>
  </section>
</template>
<script setup>
defineProps({ check: Object, checking: Boolean, pending: Boolean, error: String, priceEditable: Boolean })
defineEmits(['retry', 'open-price'])
</script>
<style scoped>
.current-materials{margin-top:24px;padding-top:20px;border-top:1px solid #e2e8f0;min-width:0}.current-materials header{display:flex;align-items:center;justify-content:space-between;gap:12px}.current-materials h3{font-size:16px;margin:0}.hint,.issues{font-size:13px;line-height:1.7;color:#637085;overflow-wrap:anywhere}.current-materials h4{font-size:14px;margin:20px 0 12px}.current-materials .el-alert{margin:12px 0}
</style>
