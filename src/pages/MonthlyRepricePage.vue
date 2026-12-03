<template>
  <div class="monthly-reprice-page">
    <div class="page-head main-head"><div><h2>月度调价</h2><p>按本次BOM和价格，重新核算历史已报价单据。</p></div>
      <div class="head-actions"><span class="month-field">调价月份 <span class="pricing-month">{{ pricingMonth }}</span></span><el-tag effect="light" :type="publication.released ? 'success' : 'info'">{{ publication.statusLabel }}</el-tag><el-button :loading="busy" @click="refresh(true)">刷新</el-button>
        <template v-if="view && view.canOperate">
          <el-button v-if="!batch" type="primary" :disabled="!!error || !financeBase?.ready" :loading="busy" @click="run('start')">调价</el-button>
          <el-button v-if="batch" :disabled="busy" @click="showUncalculated()">未核算明细</el-button>
          <el-button v-if="view.statistics?.pendingAdmissionSources" type="primary" plain :disabled="busy" @click="showUncalculated('PENDING_ADMISSION')">待加入核算（{{ view.statistics.pendingAdmissionSources }}）</el-button>
        </template>
      </div>
    </div>
    <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon />
    <MonthlyRepriceSources :month="pricingMonth" :finance-base="financeBase" @prepared="refresh" />
    <el-card shadow="never" class="process-panel">
      <template #header><div class="panel-heading"><h3>自动处理进度</h3><el-button link type="primary" @click="showOperations">操作记录</el-button></div></template>
      <div v-for="(item,index) in publication.steps" :key="item.title" class="progress-row" :class="item.state">
        <span class="progress-circle">{{ item.state==='done' ? '✓' : index+1 }}</span>
        <div><div class="progress-name">{{ item.title }}</div><div class="progress-description">{{ item.description }}</div></div>
        <span class="progress-state">{{ item.label }}</span>
      </div>
      <el-progress :percentage="percentage" :show-text="false" :stroke-width="6" :status="percentage === 100 ? (publication.failed ? 'warning' : 'success') : undefined" aria-label="本轮核算处理进度" />
      <div class="progress-caption"><span>本轮已处理 <strong>{{ publication.processed }} / {{ publication.total }}</strong> 项</span><strong>{{ percentage }}%</strong></div>
      <MonthlyRepriceStatistics :statistics="view?.statistics" />
      <div v-if="batch" class="release-section" aria-live="polite">
        <div class="release-copy">
          <p v-if="publication.publishedCount != null">{{ publication.publishedCount }} 项已调价{{ view.quotationBlocked === false ? '，报价已恢复' : '' }}。</p>
          <p v-else-if="actionInProgress === 'confirm'">正在检查并确认 {{ publication.successful }} 项成功结果…</p>
          <p v-else-if="publication.canConfirm && !confirmError">本批次已核算成功 {{ publication.successful }} 项。{{ publication.released ? '确认后发布新增的补算结果。' : '确认后发布成功结果，并恢复报价。' }}</p>
          <p v-else-if="publication.checking">正在检查成功结果。检查通过后可以确认调价。</p>
          <p v-else-if="publication.checkFailed && !confirmError">成功结果检查未通过。<template v-if="view.canOperate">请到「未核算明细」查看原因。</template></p>
          <p v-else-if="publication.released">已确认的调价结果继续生效。</p>
          <p v-if="publication.failed || publication.unresolved" class="quotation-note"><span v-if="publication.failed">{{ publication.failed }} 项核算失败</span><span v-if="publication.failed && publication.unresolved">，</span><span v-if="publication.unresolved">{{ publication.unresolved }} 条来源待加入核算</span>。<template v-if="view.canOperate">请查看「未核算明细」。</template></p>
          <p v-if="view.quotationBlocked" class="quotation-note">当前业务单元已暂停报价{{ publication.released ? '。' : '，首次确认调价后恢复。' }}</p>
          <p v-else-if="publication.released && publication.publishedCount == null && view.quotationBlocked === false" class="quotation-note">报价已恢复。</p>
          <p v-if="confirmError" class="confirmation-error" role="alert">{{ confirmError }} <el-button link type="primary" @click="refresh(true)">刷新状态</el-button></p>
        </div>
        <el-button v-if="view.canOperate && publication.canConfirm" type="primary"
          :disabled="!!error || confirmNeedsRefresh || busy" :loading="actionInProgress === 'confirm'"
          @click="run('confirm')">{{ publication.confirmLabel }}</el-button>
      </div>
    </el-card>
    <el-card ref="reportPanel" shadow="never" class="report-panel">
      <el-tabs v-model="activeTab">
        <el-tab-pane label="成本对比" name="comparison"><MonthlyCostComparisonPanel embedded :month="pricingMonth" :active="activeTab==='comparison'" :batch-key="comparisonBatchKey" /></el-tab-pane>
        <el-tab-pane label="操作记录" name="operations">
          <div class="operation-records">
            <p v-if="batch" class="batch-reference">批次：{{ batch.repriceNo }}</p>
            <el-timeline v-if="operationRecords.length"><el-timeline-item v-for="record in operationRecords" :key="record.title" :timestamp="record.time" :type="record.type" placement="top"><div class="record-title">{{ record.title }}</div><p>{{ record.description }}</p></el-timeline-item></el-timeline>
            <el-empty v-else :description="batch ? '本批次暂无已保存的操作时间记录' : '尚未开始本次调价'" :image-size="70" />
            <template v-if="batch">
              <h3>确认与补算记录</h3>
              <el-alert v-if="auditError" :title="auditError" type="error" :closable="false" />
              <el-table :data="audits" stripe>
                <el-table-column prop="operationTime" label="时间" width="180" />
                <el-table-column prop="operationName" label="操作" width="170" />
                <el-table-column label="操作人" width="150"><template #default="{ row }">{{ row.operatorName || row.operatorId || '未记录' }}</template></el-table-column>
                <el-table-column label="处理结果" min-width="240"><template #default="{ row }">{{ auditSummary(row) }}</template></el-table-column>
              </el-table>
              <el-pagination v-model:current-page="auditPage" :page-size="20" :total="auditTotal" layout="prev, pager, next" @current-change="loadOperations" />
            </template>
          </div>
        </el-tab-pane>
      </el-tabs>
    </el-card>
    <el-collapse class="history"><el-collapse-item title="历史调价" name="history">
      <div class="history-actions"><el-button @click="loadHistory">查询历史</el-button></div>
      <el-table :data="history" stripe>
        <el-table-column prop="pricingMonth" label="月份" width="110" />
        <el-table-column prop="repriceNo" label="批次" min-width="230" />
        <el-table-column label="状态" width="120"><template #default="{ row }">{{ statusLabels[row.status] || row.status }}</template></el-table-column>
        <el-table-column prop="totalCount" label="产品数" width="100" />
        <el-table-column prop="confirmedName" label="确认人" width="120" />
        <el-table-column prop="confirmedAt" label="确认时间" min-width="170" />
        <el-table-column label="结果" width="90"><template #default="{ row }"><el-button link @click="showResults(row.repriceNo)">查看</el-button></template></el-table-column>
      </el-table>
      <el-pagination v-model:current-page="historyPage" :page-size="20" :total="historyTotal" layout="prev, pager, next" @current-change="loadHistory" />
    </el-collapse-item></el-collapse>
    <el-dialog v-model="resultsOpen" title="历史核算结果" width="85%">
      <el-alert v-if="historyError" :title="historyError" type="error" :closable="false" />
      <el-table :data="results"><el-table-column prop="oaNo" label="报价单" /><el-table-column prop="productCode" label="产品" />
        <el-table-column prop="totalCost" label="制造成本" /><el-table-column prop="calcStatus" label="核算状态" /><el-table-column prop="calcMessage" label="结果说明" min-width="200" />
        <el-table-column label="明细"><template #default="{ row }"><el-button link :disabled="row.totalCost == null" @click="showDetails(row)">查看明细</el-button></template></el-table-column></el-table>
      <el-pagination v-model:current-page="resultPage" :page-size="20" :total="resultTotal" layout="prev, pager, next" @current-change="loadResults" />
    </el-dialog>
    <el-dialog v-model="detailsOpen" title="保存的成本明细" width="85%">
      <el-table :data="parts"><el-table-column prop="partCode" label="物料" /><el-table-column prop="partName" label="名称" /><el-table-column prop="quantity" label="用量" /><el-table-column prop="amount" label="金额" /></el-table>
      <el-table :data="costs"><el-table-column prop="costItemName" label="项目" /><el-table-column prop="amount" label="金额" /></el-table>
    </el-dialog>
  </div>
</template>
<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import MonthlyRepriceStatistics from '../components/MonthlyRepriceStatistics.vue'
import MonthlyCostComparisonPanel from '../components/MonthlyCostComparisonPanel.vue'
import MonthlyRepriceSources from '../components/MonthlyRepriceSources.vue'
import { useUserStore } from '../store/modules/user'
import { businessPricingMonth } from './materialPricePriorityUtils'
import { monthlyRepricePublication } from '../utils/monthlyRepricePublication'
import { fetchRepriceCurrent, startReprice, checkAndConfirmReprice, fetchMonthlyRepriceBatches,
  fetchMonthlyRepriceResults, fetchMonthlyRepricePartItems, fetchMonthlyRepriceCostItems, fetchMonthlyRepriceAuditLogs } from '../api/monthlyReprice'
const user = useUserStore()
const router = useRouter()
function showUncalculated(status){router.push({path:'/cost/uncalculated',query:{month:pricingMonth.value,...(status ? {status} : {})}})}
const view=ref(null), actionInProgress=ref(''), confirmError=ref(''), error=ref(''), history=ref([]), historyPage=ref(1), historyTotal=ref(0)
const busy=computed(()=>Boolean(actionInProgress.value))
const resultsOpen=ref(false), results=ref([]), resultPage=ref(1), resultTotal=ref(0), historyError=ref(''), selectedNo=ref('')
const detailsOpen=ref(false), parts=ref([]), costs=ref([])
const activeTab=ref('comparison'),reportPanel=ref(null)
const audits=ref([]),auditPage=ref(1),auditTotal=ref(0),auditError=ref('')
const batch=computed(()=>view.value?.batch)
const failedConfirmRevision=ref(null)
const confirmNeedsRefresh=computed(()=>Boolean(confirmError.value) && failedConfirmRevision.value===batch.value?.resultRevision)
const comparisonBatchKey=computed(()=>{
  const current=batch.value
  return current?.repriceNo ? [current.repriceNo,current.totalCount,current.successCount,current.failedCount,current.publishedRevision,current.confirmedAt].join('|') : ''
})
const publication=computed(()=>monthlyRepricePublication(view.value))
const pricingMonth=computed(()=>view.value?.batch?.pricingMonth || view.value?.financeBase?.month || businessPricingMonth())
const financeBase=computed(()=>error.value ? null : view.value?.financeBase)
const statusLabels={ QUEUED:'已受理', RUNNING:'正在核算', CHECKING:'正在检查', FAILED:'待处理', WAIT_CONFIRM:'待确认', CONFIRMED:'已确认' }
const percentage=computed(()=>publication.value.percentage)
const operationRecords=computed(()=>{
  const current=batch.value
  if(!current)return []
  const records=[]
  const add=(time,title,description,type)=>{if(time)records.push({time:String(time).replace('T',' '),title,description,type})}
  add(current.createdAt,'受理调价',`${current.createdName || current.createdBy || '操作人未记录'} · ${current.pricingMonth}`,'primary')
  add(current.startedAt,'开始自动处理','获取目标月BOM、准备适用价格并重新核算。','primary')
  add(current.checkedAt,current.checkStatus==='PASSED'?'自动检查通过':'自动检查未通过',`结果版本：${current.checkedRevision ?? current.resultRevision ?? '未记录'}`,current.checkStatus==='PASSED'?'success':'danger')
  add(current.confirmedAt,'首次确认并放行',`${current.confirmedName || current.confirmedBy || '确认人未记录'} · 已恢复报价`,'success')
  return records
})
async function showOperations(){activeTab.value='operations';await nextTick();reportPanel.value?.$el.scrollIntoView({behavior:'smooth',block:'start'})}
let epoch=0, timer, refreshNo=0, historyNo=0, resultNo=0, detailNo=0, auditNo=0
let refreshingEpoch=null
let lastRefreshAt=0
function auditSummary(row) {
  const summary=row.changeSummary
  if(row.operationType==='RETRY_SOURCE' && summary==='仍缺少客户资料，请完善原报价客户后再次核算') return '当次尝试未加入核算'
  if(row.operationType==='CONFIRM') return summary?.replace('未核算客户产品','未核算产品').replace('待补客户来源','当次未加入核算')
  return summary
}
async function loadOperations(){
  const current=epoch,id=++auditNo,no=batch.value?.repriceNo
  if(!no)return
  try {const value=await fetchMonthlyRepriceAuditLogs({repriceNo:no,page:auditPage.value,pageSize:20})
    if(current===epoch && id===auditNo && no===batch.value?.repriceNo){audits.value=value.list || [];auditTotal.value=value.total || 0;auditError.value=''}
  }catch(e){if(current===epoch && id===auditNo){audits.value=[];auditError.value=e.message || '操作记录读取失败'}}
}
watch(activeTab,value=>{if(value==='operations')loadOperations()})
watch(()=>batch.value?.repriceNo,()=>{auditNo++;audits.value=[];auditPage.value=1;auditTotal.value=0;auditError.value='';if(activeTab.value==='operations')loadOperations()})
watch(()=>batch.value?.publishedRevision,()=>{if(activeTab.value==='operations')loadOperations()})
async function refresh(clearConfirmError=false) {
  if(busy.value || refreshingEpoch===epoch)return
  const current=epoch,id=++refreshNo
  refreshingEpoch=current;lastRefreshAt=Date.now()
  try {
    const value=await fetchRepriceCurrent()
    if(current===epoch && id===refreshNo) {
      if(clearConfirmError === true || value?.batch?.status==='CONFIRMED'
          || value?.batch?.resultRevision!==batch.value?.resultRevision || value?.batch?.repriceNo!==batch.value?.repriceNo) confirmError.value=''
      view.value=value;error.value=''
    }
  }
  catch(e){if(current===epoch && id===refreshNo) error.value=e.message || '调价状态读取失败'}
  finally {if(refreshingEpoch===current) refreshingEpoch=null}
}
function pollProgress() {
  const statistics = view.value?.statistics
  const hasWork = ['QUEUED','RUNNING','CHECKING'].includes(batch.value?.status)
    || statistics?.pending > 0 || statistics?.running > 0
  const waitingForRepair = !publication.value.released && (publication.value.failed > 0 || publication.value.unresolved > 0)
    && Date.now()-lastRefreshAt >= 15000
  if(document.visibilityState==='visible' && (hasWork || waitingForRepair)) refresh()
}
async function run(action) {
  if(busy.value || error.value || !view.value?.canOperate) return
  const submitted=batch.value
  const unit=user.businessUnitType
  if(action==='confirm') {
    if(confirmNeedsRefresh.value || !publication.value.canConfirm || !submitted?.repriceNo) return
    if(submitted.businessUnitType && submitted.businessUnitType!==unit) return
    confirmError.value=''
  } else if(action!=='start' || batch.value || !financeBase.value?.ready) return
  actionInProgress.value=action;refreshNo++;const current=epoch
  try {
    const value=action==='start' ? await startReprice() : await checkAndConfirmReprice(submitted.repriceNo,submitted.resultRevision)
    if(current===epoch){view.value=value;error.value='';await loadHistory()}
  } catch(e) {
    if(current!==epoch) return
    if(action==='confirm') await reconcileConfirmation(submitted,unit,current,e)
    else error.value=e.message || '操作失败，请刷新后重试'
  }
  finally {if(current===epoch) actionInProgress.value=''}
}
function checkFailureMessage(raw) {
  let details
  try { details=typeof raw==='string' ? JSON.parse(raw) : raw } catch { return '' }
  if(!Array.isArray(details?.problems)) return ''
  return details.problems.filter(p=>typeof p==='string' && p.trim()).slice(0,3)
    .map(p=>p.trim().replace(/\s+/g,' ').slice(0,160)).join('；')
}
async function reconcileConfirmation(submitted,unit,requestEpoch,failure) {
  const revision=submitted.resultRevision
  failedConfirmRevision.value=revision
  const message=failure?.message
  confirmError.value=!message || /服务器内部错误|internal server error|status code 5\d\d|network error|timeout|canceled/i.test(message)
    ? '未能确认本次发布状态，请刷新后查看。' : message.slice(0,480)
  try {
    // A poll started before the POST can still be in flight. Read the committed outcome separately.
    const latest=await fetchRepriceCurrent({dedupKey:'confirm-status/'+submitted.repriceNo+'/'+revision,suppressErrorToast:true})
    if(requestEpoch!==epoch || user.businessUnitType!==unit) return
    const stored=latest?.batch
    if(stored?.repriceNo!==submitted.repriceNo || stored.businessUnitType!==unit
      || !Number.isSafeInteger(stored.resultRevision) || stored.resultRevision<revision) return
    view.value=latest
    if(stored.confirmedAt && (stored.publishedRevision===revision
      || stored.status==='CONFIRMED' && stored.publishedRevision===stored.resultRevision)) {
      confirmError.value=''
    } else if(stored.resultRevision!==revision) {
      confirmError.value=`调价结果已更新，当前核算成功 ${stored.successCount} 项，请重新核对。`
    } else if(stored.checkedRevision===revision && stored.checkStatus==='FAILED') {
      const reason=latest.canOperate ? checkFailureMessage(stored.checkResultJson) : ''
      confirmError.value=reason ? '成功结果检查未通过：'+reason : '成功结果检查未通过，请核对核算资料。'
    }
  } catch {
    // The POST outcome is still uncertain. Only a fresh user action may submit again.
  }
}
async function loadHistory(){const current=epoch,id=++historyNo;try{const v=await fetchMonthlyRepriceBatches({page:historyPage.value,pageSize:20});if(current===epoch && id===historyNo){history.value=v.list || [];historyTotal.value=v.total || 0}}catch(e){if(current===epoch && id===historyNo)error.value=e.message}}
async function showResults(no){selectedNo.value=no;resultPage.value=1;resultsOpen.value=true;await loadResults()}
async function loadResults(){const current=epoch,id=++resultNo,no=selectedNo.value;try{const v=await fetchMonthlyRepriceResults(no,{page:resultPage.value,pageSize:20});if(current===epoch && id===resultNo && no===selectedNo.value){results.value=v.list || [];resultTotal.value=v.total || 0;historyError.value=''}}catch(e){if(current===epoch && id===resultNo && no===selectedNo.value)historyError.value=e.message}}
async function showDetails(row){const current=epoch,id=++detailNo,no=selectedNo.value;try{const [p,c]=await Promise.all([fetchMonthlyRepricePartItems(no,row.id),fetchMonthlyRepriceCostItems(no,row.id)]);if(current===epoch && id===detailNo && no===selectedNo.value){parts.value=p;costs.value=c;detailsOpen.value=true}}catch(e){if(current===epoch && id===detailNo && no===selectedNo.value)historyError.value=e.message}}
watch(()=>user.businessUnitType,()=>{epoch++;refreshNo++;historyNo++;resultNo++;detailNo++;view.value=null;history.value=[];results.value=[];parts.value=[];costs.value=[];resultsOpen.value=false;detailsOpen.value=false;activeTab.value='comparison';actionInProgress.value='';confirmError.value='';refresh();loadHistory()},{flush:'sync'})
onMounted(()=>{refresh();loadHistory();window.addEventListener('focus',refresh);timer=setInterval(pollProgress,2000)})
onUnmounted(()=>{epoch++;clearInterval(timer);window.removeEventListener('focus',refresh)})
</script>
<style scoped>
.monthly-reprice-page{display:grid;gap:18px;max-width:1800px;margin:8px auto 30px;padding:0 10px;min-width:0}.monthly-reprice-page>*{min-width:0}.page-head,.panel-heading{display:flex;align-items:center;justify-content:space-between;gap:16px}.page-head h2,h3{margin:0}.page-head p{color:#8b93a1;font-size:13px;margin:10px 0 0;line-height:1.7}.main-head{margin-bottom:4px;align-items:flex-start}.main-head h2{font-size:25px;font-weight:600}.head-actions{display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap}.head-actions .el-button{margin:0}.month-field{display:flex;align-items:center;gap:8px;font-size:13px;color:#606266}.pricing-month{padding:8px 13px;border:1px solid #dcdfe6;background:white;border-radius:5px;font-variant-numeric:tabular-nums}.process-panel,.report-panel{border-radius:7px;border-color:#e5e9f0}.process-panel :deep(.el-card__header){padding:17px 20px;border-color:#edf0f4}.process-panel :deep(.el-card__body){padding:6px 20px 16px}.panel-heading h3{font-size:16px;font-weight:600}.progress-row{display:grid;grid-template-columns:24px minmax(0,1fr) auto;gap:10px;align-items:center;padding:13px 0;border-bottom:1px solid #f1f3f7}.progress-circle{width:23px;height:23px;border:1px solid #dce2eb;border-radius:50%;display:grid;place-items:center;color:#a5adb8;font-size:12px}.done .progress-circle{background:#edf8f1;border-color:#a8d6bd;color:#269366}.active .progress-circle{background:#eaf4ff;border-color:#91c4fb;color:#348fe8}.progress-name{font-size:14px;color:#414956}.progress-description{font-size:12px;color:#969eaa;margin-top:5px;line-height:1.6}.progress-state{font-size:12px;color:#969eaa}.done .progress-state{color:#269366}.active .progress-state{color:#348fe8}.failed .progress-state{color:#d95f5f}.process-panel .el-progress{margin-top:18px}.progress-caption{display:flex;justify-content:space-between;gap:12px;margin-top:9px;font-size:12px;color:#929ba8}.quotation-note,.batch-reference{font-size:12px;line-height:1.7;color:#738092}.quotation-note{margin:10px 0 0}.batch-reference{overflow-wrap:anywhere;margin:0 0 24px}.report-panel :deep(.el-card__body){padding:0}.report-panel :deep(.el-tabs__header){margin:0}.report-panel :deep(.el-tabs__nav-wrap){padding:0 20px}.report-panel :deep(.el-tabs__item){height:50px;font-weight:400}.report-panel :deep(.el-tabs__nav-wrap::after){height:1px;background:#e5e9f0}.operation-records{padding:22px 24px}.operation-records .el-timeline{padding-left:5px;margin:0}.operation-records p{font-size:12px;color:#929ba8;line-height:1.7}.record-title{font-size:14px}.history{background:white;border:1px solid #e5e9f0;border-radius:7px;padding:0 20px}.history :deep(.el-collapse-item__header){font-size:14px;color:#697482;border:0}.history :deep(.el-collapse-item__wrap){border:0}.history-actions{display:flex;justify-content:flex-end;margin:0 0 14px}@media(max-width:760px){.monthly-reprice-page{padding:0;margin-top:6px;gap:14px}.main-head{display:block}.head-actions{margin-top:14px;justify-content:flex-start;gap:8px}.main-head h2{font-size:23px}.process-panel :deep(.el-card__body){padding-left:14px;padding-right:14px}.progress-row{gap:8px}.progress-description{font-size:11px}.month-field{font-size:12px}.pricing-month{padding:7px 9px}.operation-records{padding:18px}}
@media(max-width:760px){:global(.app-layout:has(.monthly-reprice-page)>.sidebar){display:none}:global(.app-layout:has(.monthly-reprice-page) .main-container){min-width:0}:global(.app-layout:has(.monthly-reprice-page) .navbar .unit-tag){display:none}:global(.app-layout:has(.monthly-reprice-page) .navbar-left){min-width:0}:global(.app-layout:has(.monthly-reprice-page) .breadcrumb){white-space:nowrap}}

.progress-caption strong{color:#46556a;font-variant-numeric:tabular-nums}
.attention .progress-state{color:#945f0d}.attention .progress-circle{border-color:#e6bc75;color:#945f0d}
.release-section{display:flex;align-items:center;justify-content:space-between;gap:12px 20px;flex-wrap:wrap;margin-top:16px;padding-top:14px;border-top:1px solid #e5e9f0}
.release-section:has(.release-copy:empty):not(:has(button)){display:none}.release-section p{margin:0;color:#414956;font-size:14px;line-height:1.6}.release-section p.quotation-note{color:#68778b;font-size:13px}.release-section p.confirmation-error{color:#a33729}
</style>
