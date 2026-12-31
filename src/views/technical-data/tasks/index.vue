<template>
  <div class="workbench-list">
    <header class="heading">
      <div>
        <h2>补录工作台</h2>
        <p class="viewer">当前查看：{{ user.nickName || user.username }}</p>
        <p>{{ canViewSupplementOverview ? (isEntry ? '查看本单技术员已提交的资料。' : '分组勾选产品，每组选一名技术员，最后统一确认。退回时由原负责人办理。') : '你负责的产品全部补齐后即可提交，无需等待其他技术员。' }}</p>
        <p v-if="canAdminDirect">正常补录请分派给技术员；管理员可补录未分派产品，提交后直接生效用于核算，无需 OA 审批。</p>
      </div>
      <div class="actions">
        <el-button :loading="loading" :disabled="submissionBusy" @click="load">刷新</el-button>
      </div>
    </header>


    <TechnicalDataDocumentSubmit v-if="entryDocument" class="entry-submit" :document="entryDocument"
      :refresh="load" :disabled="loading || submissionBusy || !!editorTaskId" @busy="submissionBusy = $event" @open-document="openDocument" />
    <div v-if="!entryDocument" class="task-overview" aria-label="补录任务统计">
      <div><span>{{ canViewSupplementOverview ? '补录产品' : '本人的补录任务' }}</span><b>{{ summary.total }}</b></div>
      <div><span>待补录 / 已退回</span><b>{{ summary.pending }}</b></div>
      <div><span>提交待确认</span><b>{{ summary.submitting }}</b></div>
      <div><span>已提交</span><b>{{ summary.submitted }}</b></div>
    </div>

    <el-alert v-if="scopedOaNo && !entryDocument" :title="`当前仅查看报价单：${scopedOaNo}${scopedItemId ? ' · 当前产品' : ''}`" type="info" :closable="false">
      <el-button v-if="productFeeReturn" link type="primary" @click="router.push(productFeeReturn)">返回新品费用补录</el-button>
      <el-button v-else-if="fromProductWorkbench" link type="primary" @click="returnToProduct">返回产品核算</el-button>
      <el-button v-else-if="canManage" link type="primary" @click="router.push({ name: 'ingest-quote-request-detail', params: { oaNo: scopedOaNo } })">返回本单核算</el-button>
      <template v-if="focusedManufacturingRow && !loading">
        <el-button v-if="moduleAction(focusedManufacturingRow, 'MANUFACTURING')" type="primary" size="small"
          @click="openFocusedBom">{{ adminEntryAvailable(focusedManufacturingRow, 'BOM') || focusedManufacturingRow.editableModules.includes('MANUFACTURING') ? '填写 BOM' : '查看 BOM' }}</el-button>
        <el-button v-if="canManage && canDispatchWorkbenchRow(focusedManufacturingRow)" size="small"
          @click="startDispatch([focusedManufacturingRow])">分派给技术</el-button>
      </template>
      <el-button v-if="focusedPriceRow && !loading && canHandlePrice(focusedPriceRow) && priceGapCount(focusedPriceRow) !== 0" type="primary" size="small"
        :loading="rechecking" @click="openMissingPrices(focusedPriceRow)">填写缺价</el-button>
      <el-button v-if="scopedItemId && canManage" link type="primary" @click="router.push({ path: '/collaboration/tasks', query: { oaNo: scopedOaNo, accountingMonth: scopedMonth } })">查看本单全部产品</el-button>
      <el-button v-if="scopedItemId || returnItemId" link type="primary" @click="router.push({ path: '/collaboration/tasks' })">查看全部待补产品</el-button>
    </el-alert>
    <el-alert v-if="fixedSubmission" title="本次提交资料快照，仅供查看；当前办理状态见列表。" type="info" :closable="false" />
    <el-alert v-if="trackedOrder && orderBatch?.active && orderBatch.periodMonth === fixedMonth"
      type="warning" show-icon :closable="false" class="order-check-progress"
      :title="`整单核算中，已检查 ${checkedProducts} / ${orderBatch.totalCount} 款。检查完成后清单会自动更新，请等更新后再一次选齐。`" />
    <div v-if="!fixedSubmission" class="filters">
      <el-select v-model="filters.taskStatus" :disabled="submissionBusy" clearable placeholder="全部状态" aria-label="处理状态" @change="search">
        <el-option v-for="status in statuses" :key="status" :label="taskStatusLabel(status)" :value="status" />
      </el-select>
      <el-date-picker v-model="filters.accountingMonth" :disabled="submissionBusy || !!fixedMonth" type="month" value-format="YYYY-MM" placeholder="核算月份" @change="search" />
      <el-input v-model="filters.keyword" :disabled="submissionBusy" clearable placeholder="任务号 / 产品 / 报价单" @keyup.enter="search" @clear="search" />
      <el-button type="primary" :disabled="submissionBusy" @click="search">查询</el-button>
      <el-button :disabled="submissionBusy" @click="reset">重置</el-button>
    </div>

    <div v-if="canManage" class="batch-assignment-bar" aria-label="已选产品办理">
      <span v-if="scopedDispatchRow" class="assignment-count">当前产品 <b>{{ scopedDispatchRow.product.materialNo || scopedDispatchRow.product.sourceModel }}</b></span>
      <span v-else class="assignment-count">已选 <b>{{ selected.length }}</b> 个产品</span>
      <template v-if="batch.mode === 'mixed' && batch.additions.some(row => row.redispatchRecipientId)">
        <span class="selection-note" role="alert">已提交的资料要退回修改，请与在办产品分开办理。</span>
        <el-button link type="primary" :disabled="loading" @click="keepSelected(canDispatchWorkbenchRow)">只选可分派产品</el-button>
        <el-button link type="primary" :disabled="loading" @click="keepSelected(canReturnRow)">只选可退回资料</el-button>
      </template>
      <template v-else-if="batch.mode === 'mixed'">
        <div class="selection-groups" role="status">
          <div><strong>退回修改 {{ batch.returns.length }} 个</strong>{{ batch.returns.map(productLabel).join('、') }}</div>
          <div><strong>追加补录 {{ batch.additions.length }} 个</strong>{{ batch.additions.map(productLabel).join('、') }}</div>
        </div>
        <el-button type="primary" :disabled="loading || !!batch.issue" @click="startReturn(batch.returns, batch.additions)">核对退回与追加（{{ selected.length }} 个产品）</el-button>
        <el-button link type="primary" :disabled="loading" @click="keepUnassigned">只选待分派产品</el-button>
        <div v-if="batch.issue" class="selection-note" role="alert">{{ batch.issue }}</div>
        <div v-else class="selection-note">已提交的产品不能重复分派。追加由原技术员{{ originalOwners }}办理，若只补漏选产品，请在确认框点「只追加产品」。</div>
      </template>
      <template v-else>
        <template v-if="batch.mode === 'dispatch'">
          <span v-if="!dispatchSelection.length" class="selection-note">勾选产品后选择技术员</span>
          <span v-else-if="dispatchIssue" class="selection-note" role="alert">{{ dispatchIssue }}</span>
          <template v-else>
            <span v-if="dispatchPeriods.length > 1" class="selection-note">
              {{ dispatchPeriods.join('、') }}，按各行原月份一次分派
            </span>
            <span v-if="redispatchCount" class="selection-note">其中 {{ redispatchCount }} 款已分派，保留已保存资料</span>
            <el-button v-if="redispatchCount && redispatchCount < dispatchSelection.length" link type="primary"
              :disabled="loading" @click="keepUnassigned">只选待分派产品</el-button>
            <div v-if="groups.length" class="planned-groups" role="status">
              <span v-for="group in groups" :key="group.key" :title="technicalDataPersonLabel(group.person)">
                {{ nameOf(group.person) }} <b>{{ group.count }} 款</b>
              </span>
            </div>
            <el-button v-if="groups.length" link type="primary" :disabled="loading" @click="clearPlan">全部重选技术员</el-button>
            <template v-if="pending.length">
              <el-button v-if="existingPending.length" :disabled="loading" @click="keepOwners">沿用原负责人（{{ existingPending.length }} 款）</el-button>
              <label>{{ groups.length ? `另 ${pending.length} 款分给` : '分派给' }}</label>
              <TechnicalDataPersonSelect :disabled="loading" aria-label="批量分派技术员"
                @picked="pickOwner" @visible-change="directoryOpen = $event" />
            </template>
            <el-button type="primary" :disabled="loading || !!pending.length" @click="startDispatch(dispatchSelection)">{{ scopedDispatchRow ? '分派当前产品' : `核对分派（${dispatchSelection.length} 款）` }}</el-button>
          </template>
        </template>
        <el-button v-if="batch.returns.length || (!selected.length && records.some(canReturnRow))" type="danger" plain
          :disabled="loading || !batch.returns.length" @click="startReturn(batch.returns)">退回选中资料</el-button>
        <span v-if="batch.mode === 'return'" class="selection-note">请一次选齐需要修改的产品。漏选的待补产品可与原技术员已提交的产品一起勾选追加。</span>
      </template>
      <el-button v-if="selected.length" link :disabled="loading" @click="clearSelection">清空勾选</el-button>
      <el-alert v-if="dispatchReminder" class="dispatch-partial" type="error" :closable="false" show-icon :title="dispatchReminder" />
    </div>
    <div v-if="personalTaskList" class="task-display">
      <strong>我负责的产品</strong>
      <el-button link type="primary" :aria-expanded="showModuleDetails" @click="showModuleDetails = !showModuleDetails">{{ showModuleDetails ? '收起模块明细' : '展开模块明细' }}</el-button>
    </div>
    <el-result v-if="accessDenied" icon="warning" title="当前账号无权查看此范围的补录任务" />
    <el-table v-else ref="workbenchTable" v-loading="loading" :data="records" :row-key="workbenchRowKey" border class="workbench-table" @selection-change="selected = $event">
      <el-table-column v-if="canManage" type="selection" width="44" fixed="left" :reserve-selection="true" :selectable="selectable" />
      <el-table-column label="产品与本次任务" width="240" fixed="left">
        <template #default="{ row }">
          <div class="product-cell">
            <b>{{ row.product.materialNo || row.product.sourceModel || '尚无料号' }}</b>
            <el-tag v-if="row.addedOnReturn" type="primary" size="small">新增补录</el-tag>
            <span>{{ row.product.productName || '来源未提供名称' }}</span>
            <small v-if="row.product.sourceModel">{{ row.product.sourceModel }}</small>
            <small>{{ row.oaNo }} · {{ row.accountingMonth }}</small>
            <small v-if="canManage && productOwners(row)" class="product-owner">负责人 {{ productOwners(row) }}<template v-if="row.redispatchRecipientId"> · 可再次分派</template></small>
            <el-button v-if="row.taskNo && !isUnassigned(row)" link type="primary" @click="open(row)">{{ row.taskNo }}</el-button>
            <small v-else-if="row.taskNo">{{ row.taskNo }}</small>
            <small v-if="returnReasons[row.taskId]" class="source-warning">退回意见：{{ returnReasons[row.taskId] }}</small>
            <el-tag v-if="canManage && batch.mode === 'dispatch' && ownerOf(row)" class="planned-owner" closable
              :title="technicalDataPersonLabel(ownerOf(row)) + '，移除后可重新选人'" @close="removeOwner(row)">
              拟分给 {{ nameOf(ownerOf(row)) }}
            </el-tag>
            <small v-else-if="!compactTasks" class="scope">{{ isUnassigned(row) ? (row.product.modules.some(module => module.required) ? (canManage ? (scopedDispatchRow ? '可在上方分派当前产品' : '勾选后在上方选技术员') : '等待分派') : '部分资料已采用生效补录') : scopeLabel(row) }}</small>
            <el-button v-if="adminEntryAvailable(row)" type="primary" plain size="small"
              :loading="adminStarting === adminEntryKey(row)" :disabled="!!adminStarting" @click="startAdmin(row)">补录</el-button>
            <el-button v-if="!isUnassigned(row)" :type="row.editableModules.length ? 'primary' : ''" size="small"
              @click="open(row)">
              {{ productAction(row, readyTasks.has(row.taskId)) }}
            </el-button>
          </div>
        </template>
      </el-table-column>
      <el-table-column v-if="compactTasks" label="我负责的资料" min-width="190">
        <template #default="{ row }">
          <div v-if="inputGuides.get(row.taskId)?.links.length" class="pending-inputs" aria-label="本轮待处理资料">
            <strong>待处理</strong>
            <el-button v-for="link in inputGuides.get(row.taskId).links" :key="link.code" link type="primary"
              :disabled="submissionBusy" @click="open(row, link.code)">{{ link.label }}</el-button>
          </div>
          <p v-for="message in inputGuides.get(row.taskId)?.messages" :key="message" class="source-warning">{{ message }}</p>
          <span class="assigned-scope">负责范围 · {{ [...new Set(row.assignedModules.map(code => isBomModule(code) ? 'BOM补录' : moduleName(code)))].join('、') || '暂无负责模块' }}</span>
        </template>
      </el-table-column>
      <el-table-column v-for="module in compactTasks ? [] : visibleColumns" :key="module.code" :label="module.label" :min-width="module.code === 'BOM' ? 185 : module.code === 'PRICE' ? 190 : 122">
        <template #default="{ row }">
          <div class="module-cell">
          <span v-if="module.code !== 'PRICE' && compressorPriceOnly(row.product)">无需补录</span>
          <template v-else-if="module.code === 'BOM'">
            <div v-for="item in bomModuleStates(row, canViewSupplementOverview)" :key="item.code" class="bom-module-state">
              <el-tooltip :disabled="directoryOpen" :content="moduleReason(row, item.code)"><span>{{ item.label }}：<el-tag :type="item.state.type" size="small">{{ item.state.label }}</el-tag></span></el-tooltip>
              <small v-if="item.module?.assigneeName">{{ item.module.assigneeName }}负责</small>
            </div>
          </template>
          <template v-else-if="module.code === 'PRICE' && priceGapCount(row) != null">
            <span v-if="priceGapCount(row)" class="price-gap-count">待补价 {{ priceGapCount(row) }} 项</span>
            <span v-else class="price-gap-status">{{ ['AVAILABLE','INPUT_COMPLETE'].includes(currentTechnicalModule(row.product, 'PRICE')?.state) ? '当前无缺价' : moduleReason(row, 'PRICE') }}</span>
            <small v-if="findModule(row.product, 'PRICE')?.assigneeName">{{ findModule(row.product, 'PRICE').assigneeName }}负责</small>
          </template>
          <el-tooltip v-else-if="!canViewSupplementOverview && !row.assignedModules.includes(module.code) && !findModule(row.product, module.code)?.requirementReasonCode?.startsWith('SHARED_MODULE_')" :content="moduleReason(row, module.code)" placement="top">
            <el-tag :type="unassignedModulePresentation(row.product, module.code).type" size="small">{{ unassignedModulePresentation(row.product, module.code).label }}</el-tag>
          </el-tooltip>
          <el-tooltip v-else :disabled="directoryOpen" :content="moduleReason(row, module.code)" placement="top" :show-after="250">
            <div class="module-summary" :class="{ owned: row.assignedModules.includes(module.code), muted: !findModule(row.product, module.code)?.required }">
              <el-tag :type="modulePresentation(row.product, module.code, row.taskStatus).type" size="small">{{ modulePresentation(row.product, module.code, row.taskStatus).label }}</el-tag>
              <b v-if="!isTechnicalModuleStatusOnly(row.product, module.code)">{{ technicalModuleSummary(row.product, module.code) }}</b>
              <small v-if="!isTechnicalModuleStatusOnly(row.product, module.code) && findModule(row.product, module.code)?.assigneeName">{{ findModule(row.product, module.code).assigneeName }}负责</small>
            </div>
          </el-tooltip>
          <div class="module-actions">
            <TechnicalBomOriginals v-if="canManage && module.code === 'BOM'" :files="bomOriginals[row.product.oaFormItemId]" />
            <el-button v-if="!fixedSubmission && hasEditableModuleDraft(row, module.code)" type="primary" plain size="small"
              :disabled="submissionBusy" @click="openPanel(row.taskId, module.code)">修改已填资料</el-button>
            <el-button v-else-if="(module.code !== 'PRICE' || priceGapCount(row) == null) && adminEntryAvailable(row, module.code)" type="primary" plain size="small"
              :loading="adminStarting === adminEntryKey(row, module.code)" :disabled="!!adminStarting"
              @click="startAdmin(row, module.code)">补录</el-button>
            <template v-if="module.code === 'PRICE' && priceGapCount(row) != null">
              <el-button v-if="priceGapCount(row) && canHandlePrice(row)" type="primary" plain size="small"
                :loading="rechecking" @click="openMissingPrices(row)">填写缺价</el-button>
              <el-button v-else-if="priceGapCount(row) && canManage" link type="primary" size="small"
                @click="priceGapRow = row">查看缺价明细</el-button>
            </template>
            <div v-else-if="isUnassigned(row) || !hasEditableModuleDraft(row, module.code)" class="module-secondary-actions">
              <el-button v-if="module.code === 'BOM' && bomEntryModule(row, canViewSupplementOverview) && moduleAction(row, bomEntryModule(row, canViewSupplementOverview))" link type="primary" size="small" @click="openBom(row)">{{ !isUnassigned(row) && (row.editableModules || []).some(isBomModule) ? '补录BOM' : '查看BOM' }}</el-button>
              <el-button v-if="module.code === 'BOM' && row.canCorrectMakePartUsage" link type="primary" size="small"
                :disabled="submissionBusy" @click="openPanel(row.taskId, 'MANUFACTURING')">修改自制件用料</el-button>
              <el-button v-else-if="module.code !== 'BOM' && moduleAction(row, module.code)" link type="primary" size="small" @click="open(row, module.code)">{{ moduleAction(row, module.code) }}</el-button>
              <el-button v-if="module.code === 'PRICE' && !canViewSupplementOverview && row.editableModules.some(code => ['MANUFACTURING','PACKAGE','SOLDER','PRICE'].includes(code))" link type="primary" size="small" :loading="rechecking" @click="recheckBomPrices(row)">检查价格</el-button>
              <el-button v-if="module.code === 'PRICE' && canManage && findModule(row.product, 'PRICE')?.required" link type="primary" size="small" @click="priceGapRow = row">查看缺价明细</el-button>
            </div>
          </div>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="140" fixed="right">
        <template #default="{ row }">
          <el-tag v-if="isUnassigned(row) && !row.product.modules.some(module => module.required)" type="success">已有资料</el-tag>
          <el-tag v-else-if="isUnassigned(row)" :type="taskStatusType(row.taskStatus)">{{ taskStatusLabel(row.taskStatus) }}</el-tag>
          <el-tag v-else-if="readyTasks.has(row.taskId)" type="success">已补齐，待提交</el-tag>
          <el-button v-else link @click="open(row)"><el-tag :type="taskStatusType(row.taskStatus)">{{ taskStatusLabel(row.taskStatus) }}</el-tag></el-button>
          <small v-if="row.sourceCheck?.sharedModules?.some(source => source.status === 'SUBMITTED')">部分资料已采用生效补录</small>
          <template v-if="canManage">
            <small v-for="m in row.product.modules.filter(item => item.requirementReasonCode === 'EARLIER_EFFECTIVE_SOURCE')"
              :key="m.moduleType" class="source-warning">{{ m.requirementReason }}</small>
          </template>
        </template>
      </el-table-column>
      <template #empty><el-empty description="当前范围没有补录产品"><p class="empty-hint">核算发现符合补录条件的资料缺口后，产品会显示在这里。</p></el-empty></template>
    </el-table>
    <div v-if="!fixedSubmission" class="footer"><span>共 {{ total }} 个产品</span><el-pagination v-model:current-page="filters.current" :disabled="submissionBusy || loading" :page-size="20" :total="total" layout="prev, pager, next" @current-change="load(true, true)" /></div>

    <el-alert v-if="documentError" :title="documentError" type="warning" :closable="false" />
    <template v-if="!canViewSupplementOverview && !fixedSubmission && !entryDocument">
      <TechnicalDataDocumentSubmit v-for="document in personalDocuments" :key="document.formId" :document="document"
        :refresh="load" :disabled="loading || submissionBusy || !!editorTaskId" @busy="submissionBusy = $event" @open-document="openDocument" />
    </template>

    <el-dialog :model-value="!!editorTaskId" title="补录资料" width="1200px" top="24px" class="technical-entry-dialog"
      :show-close="false" :close-on-click-modal="false" :before-close="closePanel" destroy-on-close>
      <TechnicalDataProductEditor v-if="editorTaskId" :task-id="editorTaskId" :submission-id="fixedSubmission || undefined" :admin-direct="canAdminDirect" :initial-drawing-revision="editorDrawingRevision" @close="closePanel" />
    </el-dialog>
    <TechnicalDataReturnDialog ref="returnDialog" v-model="returnVisible" :task-ids="returnTaskIds" :initial-additions="returnAdditions" @changed="load" />
    <TechnicalDataDispatchDialog ref="dispatchDialog" v-model="dispatchVisible" :rows="dispatchRows" :default-people="dispatchPeople"
      :reminder="dispatchReminder" @dispatched="load" />
    <TechnicalDataPriceGapDialog v-if="priceGapRow" :row="priceGapRow" @close="priceGapRow = null" @open-costing="openPriceCheck" @open-price-form="openPricePreview(priceGapRow)" />
    <TechnicalDataEntryPreviewDialog v-if="entryPreview" :row="entryPreview.row" :module-type="entryPreview.module"
      :focus-node-id="focusedManufacturingRow === entryPreview.row ? route.query.sourceNodeId : undefined" :focus-version="route.query.drawingVersion" @close="entryPreview = null" />
    <el-dialog :model-value="!!inspectRow" :title="inspectModule ? `${moduleName(inspectModule)} · 缺口说明` : '本产品资料检查'" width="900px" @close="inspectRow = null">
      <template v-if="inspectRow">
        <p>{{ inspectRow.product.materialNo || inspectRow.product.sourceModel }} · {{ inspectRow.product.productName }} · {{ inspectRow.accountingMonth }}</p>
        <p v-if="isUnassigned(inspectRow)">当前尚未分派补录任务。以下是本次检查的缺失原因；分派后可查看负责技术员填写的内容。</p>
        <el-table :data="inspectModule ? inspectRow.product.modules.filter(module => module.moduleType === inspectModule) : inspectRow.product.modules" border>
          <el-table-column label="模块" width="175"><template #default="{ row }">{{ moduleName(row.moduleType) }}</template></el-table-column>
          <el-table-column label="状态" width="110"><template #default="{ row }">{{ modulePresentation(inspectRow.product, row.moduleType, inspectRow.taskStatus).label }}</template></el-table-column>
          <el-table-column prop="requirementReason" label="检查说明" />
        </el-table>
        <p v-for="source in inspectRow.sourceCheck?.sharedModules || []" :key="source.moduleType">{{ moduleName(source.moduleType) }}：{{ source.message }} <el-link v-if="source.sourceTaskId" :href="`/collaboration/technical-data/tasks/${source.sourceTaskId}?module=${source.moduleType}`" target="_blank" type="primary">查看原资料</el-link></p>
      </template>
      <template v-if="canManage" #footer>
        <el-button :loading="rechecking" @click="recheck(inspectRow)">重新检查资料</el-button>
        <el-button @click="openCosting(inspectRow)">进入产品核算</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import { useTechnicalDataIdentity } from '../../../composables/useTechnicalDataIdentity'
import { outdatedSelections, useTechnicalDispatchPlan, useTechnicalDispatchReminder } from '../../../composables/useTechnicalDispatchPlan'
import { technicalDataPersonLabel, technicalPersonKey } from '../../../utils/technicalDataPeople'
import { useQuoteBatchCosting } from '../../../composables/useQuoteBatchCosting'
import { fetchCurrentQuoteBatchCostRun } from '../../../api/quoteRequests'
import { fetchTechnicalDataProducts, openTechnicalMaterialGaps, checkTechnicalDataSources, fetchTechnicalDataTask, fetchTechnicalDataWorkflow, fetchTechnicalDataDocument, startAdminTechnicalDataEntry, checkTechnicalDataBomPrices, previewTechnicalData } from '../../../api/technicalDataTasks'
import TechnicalDataProductEditor from '../../../components/technical-data/TechnicalDataProductEditor.vue'
import TechnicalBomOriginals from '../../../components/technical-data/TechnicalBomOriginals.vue'
import { useTechnicalBomOriginals } from '../../../composables/useTechnicalBomOriginals'
import TechnicalDataDocumentSubmit from '../../../components/technical-data/TechnicalDataDocumentSubmit.vue'
import { personalInputGuide, submittedDocumentRows } from '../../../utils/technicalDataDocument'
import TechnicalDataDispatchDialog from '../../../components/technical-data/TechnicalDataDispatchDialog.vue'
import TechnicalDataReturnDialog from '../../../components/technical-data/TechnicalDataReturnDialog.vue'
import TechnicalDataPersonSelect from '../../../components/technical-data/TechnicalDataPersonSelect.vue'
import TechnicalDataPriceGapDialog from '../../../components/technical-data/TechnicalDataPriceGapDialog.vue'
import TechnicalDataEntryPreviewDialog from '../../../components/technical-data/TechnicalDataEntryPreviewDialog.vue'
import { feeEntryRoute } from '../../../utils/quoteProductFeeEntry'
import { currentTechnicalModule, startTechnicalSourceRefresh } from '../../../utils/technicalDataCurrentSources'
import { showErrorOnce } from '../../../utils/errorHandler'
import { compressorPriceOnly, findModule, moduleName, unassignedModulePresentation, modulePresentation, technicalModuleSummary, isTechnicalModuleStatusOnly, taskStatusLabel, taskStatusType, workbenchRowKey, canDispatchWorkbenchRow, canReturnRow, workbenchBatch, workbenchDispatchRow, needsGalleryDraftReview, needsBomPriceCheck, onlyVacuumPower, isTechnicalDataAdmin } from '../../../utils/technicalDataWorkbench'

import { TECHNICAL_WORKBENCH_COLUMNS, bomEntryModule, bomModuleStates, hasEditableModuleDraft, isBomModule } from '../../../utils/technicalBomWorkbench.js'

const router = useRouter(), route = useRoute(), user = useTechnicalDataIdentity()
const resolvedOaNo = ref('')
const scopedOaNo = computed(() => resolvedOaNo.value || String(route.query.oaNo || ''))
const scopedItemId = computed(() => route.query.oaFormItemId ? String(route.query.oaFormItemId) : '')
const scopedMonth = computed(() => String(route.query.accountingMonth || route.query.periodMonth || route.query.pricingMonth || ''))
const fixedMonth = computed(() => scopedOaNo.value ? scopedMonth.value : '')
const returnItemId = computed(() => /^\d+$/.test(String(route.query.returnItemId || '')) ? String(route.query.returnItemId) : '')
const productFeeReturn = computed(() => feeEntryRoute({ oaNo: scopedOaNo.value, oaFormItemId: scopedItemId.value,
  pricingMonth: scopedMonth.value, versionId: route.query.productFeeVersionId }, route.query.productFeeCode))
const fixedSubmission = computed(() => String(route.query.submission || ''))
const editorTaskId = computed(() => String(route.query.supplement || (route.query.module && route.params.taskId) || ''))
const isEntry = computed(() => Boolean(route.meta.technicalDataEntry))
const canManage = computed(() => canViewSupplementOverview.value && !fixedSubmission.value && !isEntry.value)
const canAdminDirect = computed(() => canManage.value && isTechnicalDataAdmin(user))
const adminStarting = ref('')
const personalDocuments = ref([]), documentError = ref(''), submissionBusy = ref(false)
const entryDocument = computed(() => isEntry.value && !fixedSubmission.value ? personalDocuments.value[0] : null)
const returnReasons = computed(() => Object.assign({}, ...personalDocuments.value.map(doc => doc.progress?.returnReasons)))
const readyTasks = computed(() => new Set(personalDocuments.value.flatMap(doc => doc.progress?.readyTaskIds || [])))
const storageKey = computed(() => `technical-data-product-workbench-state:${user.userId}:${user.businessUnitType}${scopedOaNo.value ? `:${scopedOaNo.value}:${scopedItemId.value || 'order'}:${scopedMonth.value}` : ''}`)
const appliedKeyword = ref('')
const filters = reactive({ taskStatus: '', accountingMonth: '', keyword: '', current: 1 })
const statuses = computed(() => [...(canViewSupplementOverview.value ? ['UNASSIGNED'] : []), 'PENDING', 'IN_PROGRESS', 'PREPARED', 'SUBMITTED', 'RETURN_PENDING', 'PARTIALLY_RETURNED'])
const records = ref([]), selected = ref([]), total = ref(0), loading = ref(false), accessDenied = ref(false), canViewSupplementOverview = ref(false)
const bomOriginals = useTechnicalBomOriginals(user, () => canManage.value ? records.value.map(row => row.product.oaFormItemId) : [])
const showModuleDetails = ref(false)
const personalTaskList = computed(() => !canViewSupplementOverview.value && !fixedSubmission.value && records.value.length > 0
  && records.value.every(row => row.taskId != null))
const compactTasks = computed(() => personalTaskList.value && !showModuleDetails.value)
const inputGuides = computed(() => {
  const guides = new Map()
  if (!compactTasks.value) return guides
  const inputs = Object.assign({}, ...personalDocuments.value.map(doc => doc.progress?.pendingInputs))
  const issues = Object.assign({}, ...personalDocuments.value.map(doc => doc.progress?.issues))
  for (const row of records.value) {
    if (!readyTasks.value.has(row.taskId)) guides.set(row.taskId, personalInputGuide(row, inputs[row.taskId], issues[row.taskId]))
  }
  return guides
})
const editorDrawingRevision = computed(() => {
  const row = records.value.find(row => row.taskId != null && String(row.taskId) === editorTaskId.value)
  return row && currentTechnicalModule(row.product, 'DRAWING_BOM')?.sourceRevision
})
const focusedManufacturingRow = computed(() => !fixedSubmission.value && (route.query.sourceNodeId || route.query.focusModule === 'BOM') && records.value.find(row =>
  row.oaNo === scopedOaNo.value && String(row.product.oaFormItemId) === scopedItemId.value
  && row.accountingMonth === scopedMonth.value && findModule(row.product, 'MANUFACTURING')?.required))
const fromProductWorkbench = computed(() => scopedOaNo.value && (returnItemId.value
  || scopedItemId.value && ['PRODUCT_DETAIL', 'PRICE_SOURCE_SUPPLEMENT'].includes(route.query.returnTab))
  && router.hasRoute('ingest-quote-product-costing'))
// 核算仍在逐款查缺时，先展示已发现的产品。只在整单结束后刷新一次，保留财务的跨页勾选。
const trackedOrder = computed(() => canManage.value && fromProductWorkbench.value && returnItemId.value
  && !scopedItemId.value && fixedMonth.value ? scopedOaNo.value : '')
const { batchRun: orderBatch, loadBatchProgress } = useQuoteBatchCosting(trackedOrder, {
  fetchProgress: oaNo => fetchCurrentQuoteBatchCostRun(oaNo, { periodMonth: fixedMonth.value }),
  refreshDetail: refreshFinishedOrder,
})
const checkedProducts = computed(() => ['successCount', 'waitingInputCount', 'failedCount', 'skippedCurrentCount']
  .reduce((count, key) => count + (Number(orderBatch.value?.[key]) || 0), 0))
function refreshFinishedOrder({ isCurrent }) {
  const batch = orderBatch.value
  if (!isCurrent() || !batch || batch.active || batch.oaNo !== trackedOrder.value || batch.periodMonth !== fixedMonth.value) return
  return load(false, true)
}
watch([trackedOrder, fixedMonth], ([number]) => { if (number) void loadBatchProgress() })
const focusedPriceRow = computed(() => !fixedSubmission.value && route.query.focusModule === 'PRICE' && records.value.find(row =>
  row.oaNo === scopedOaNo.value && String(row.product.oaFormItemId) === scopedItemId.value && row.accountingMonth === scopedMonth.value))
function returnToProduct() {
  if (fromProductWorkbench.value) router.push({ name: 'ingest-quote-product-costing',
    params: { oaNo: scopedOaNo.value, itemId: returnItemId.value || scopedItemId.value },
    query: { tab: route.query.returnTab, periodMonth: fixedMonth.value || undefined } })
}
function openFocusedBom() {
  const row = focusedManufacturingRow.value
  if (adminEntryAvailable(row, 'BOM')) return startAdmin(row, 'BOM')
  return open(row, 'MANUFACTURING')
}
function priceGapCount(row) {
  const price = currentTechnicalModule(row.product, 'PRICE')
  const demands = row.product.currentCheck?.priceDemands
  if (!price || price.state === 'ERROR' || !Array.isArray(demands)) return null
  return new Set(demands.filter(item => item.requiresEntry).map(item => item.entryKey || item.demandKey)).size
}
function canHandlePrice(row) {
  const price = findModule(row.product, 'PRICE')
  if (['SUBMITTED','APPROVED','FROZEN'].includes(price?.moduleStatus) || price?.sourceReference?.startsWith('TECH_SHARED:')) return false
  if (price?.assigneeUserId != null) return row.editableModules?.includes('PRICE')
  return adminEntryAvailable(row) || (row.editableModules || []).some(code => ['MANUFACTURING', 'PACKAGE', 'SOLDER', 'PRICE'].includes(code))
}
async function openMissingPrices(row) {
  if (!row || !canHandlePrice(row) || rechecking.value || submissionBusy.value) return
  rechecking.value = true
  try {
    const task = adminEntryAvailable(row) ? await startAdminTechnicalDataEntry(row.product.oaFormItemId, row.accountingMonth) : null
    const productId = task ? task.products?.find(item => String(item.oaFormItemId) === String(row.product.oaFormItemId))?.id : row.product.id
    if (!productId) throw Error('产品资料已变化，请刷新后再打开')
    const result = await checkTechnicalDataBomPrices(productId)
    if (!result.missing) {
      await load(false)
      if (result.issues?.length) ElMessage.warning(result.issues.join('；'))
      else ElMessage.info('当前没有待补价格')
      return
    }
    await openPanel(task?.id || row.taskId, 'PRICE')
  } catch (cause) { showErrorOnce(cause, '价格检查失败，请重试') }
  finally { rechecking.value = false }
}
const emptySummary = () => ({ total: 0, pending: 0, submitting: 0, submitted: 0, unassigned: 0 })
const summary = ref(emptySummary())
const dispatchVisible = ref(false), dispatchRows = ref([]), dispatchPeople = ref([])
const directoryOpen = ref(false)
const dispatchDialog = ref(null), returnDialog = ref(null)
const assignmentBusy = computed(() => (dispatchVisible.value && dispatchDialog.value?.busy)
  || (returnVisible.value && returnDialog.value?.busy))
function mayLeaveAssignment() {
  if (!assignmentBusy.value) return true
  ElMessage.warning('正在确认分派或退回结果，请稍候')
  return false
}
onBeforeRouteUpdate(mayLeaveAssignment)
onBeforeRouteLeave(mayLeaveAssignment)
function productOwners(row) {
  const names = row.product.modules.filter(module => module.required).map(module => module.assigneeName).filter(Boolean)
  return [...new Set(names)].join('、') || row.assigneeName
}
const inspectRow = ref(null), inspectModule = ref(''), rechecking = ref(false)
const visibleColumns = computed(() => records.value.length && records.value.every(row => compressorPriceOnly(row.product))
  ? TECHNICAL_WORKBENCH_COLUMNS.filter(column => column.code === 'PRICE') : TECHNICAL_WORKBENCH_COLUMNS)
const priceGapRow = ref(null)
const entryPreview = ref(null)
const workbenchTable = ref(null)
const returnVisible = ref(false), returnTaskIds = ref([]), returnAdditions = ref([])
const scopedDispatchRow = computed(() => {
  if (!canManage.value || !scopedOaNo.value || !scopedItemId.value || !scopedMonth.value || records.value.length !== 1) return null
  const row = records.value[0]
  return row.oaNo === scopedOaNo.value && String(row.product.oaFormItemId) === scopedItemId.value
    && row.accountingMonth === scopedMonth.value && canDispatchWorkbenchRow(row) ? row : null
})
const batch = computed(() => workbenchBatch(selected.value))
const dispatchSelection = computed(() => scopedDispatchRow.value ? [scopedDispatchRow.value] : batch.value.dispatch)
const dispatchPeriods = computed(() => [...new Set(dispatchSelection.value.map(row => row.accountingMonth))].sort())
const redispatchCount = computed(() => dispatchSelection.value.filter(row => row.redispatchRecipientId).length)
const { pending, existingPending, groups, nameOf, ownerOf, assignPending, keepOwners, removeOwner, clear: clearPlan } = useTechnicalDispatchPlan(
  computed(() => scopedDispatchRow.value ? [scopedDispatchRow.value] : selected.value)
)
const dispatchIssue = computed(() => {
  const rows = dispatchSelection.value
  if (rows.some(row => row.oaNo !== rows[0].oaNo)) return '请勾选同一张 OA 单据的产品进行分派'
  const seen = new Set()
  for (const row of rows) {
    const id = row.product.oaFormItemId
    if (seen.has(id)) return `同一产品明细「${productLabel(row)}」勾选了多个月份，请为这款保留一个月份。`
    seen.add(id)
  }
  return ''
})
const completeDispatchList = ref(false)
const dispatchReminder = useTechnicalDispatchReminder(dispatchSelection, records, completeDispatchList, fetchTechnicalDataProducts)
function pickOwner(person) {
  directoryOpen.value = false
  if (!loading.value && !dispatchIssue.value && dispatchSelection.value.length) assignPending(person)
}
const originalOwners = computed(() => {
  const owners = new Set(batch.value.returns.flatMap(row => row.product.modules
    .filter(module => module.required && ['SUBMITTED', 'APPROVED'].includes(module.moduleStatus))
    .map(module => module.assigneeName || row.assigneeName).filter(Boolean)))
  return owners.size === 1 ? '「' + [...owners][0] + '」' : ''
})
let generation = 0

function persistState() { sessionStorage.setItem(storageKey.value, JSON.stringify({ ...filters, keyword: appliedKeyword.value })) }
function clearSelection() {
  clearPlan()
  workbenchTable.value?.clearSelection()
  selected.value = []
}
async function load(autoCheck = true, keepSelection = false) {
  const request = ++generation
  if (!keepSelection) {
    clearSelection()
    appliedKeyword.value = filters.keyword.trim()
  }
  loading.value = true; accessDenied.value = false; documentError.value = ''; persistState()
  try {
    let document = null
    if (route.params.formId || route.params.taskId) {
      const formId = route.params.formId || (await fetchTechnicalDataTask(route.params.taskId)).oaFormId
      document = await fetchTechnicalDataDocument(formId, fixedSubmission.value || undefined)
      if (request !== generation) return
      resolvedOaNo.value = document.oaNo
    }
    if (fixedSubmission.value && document) {
      records.value = submittedDocumentRows(document); total.value = records.value.length
      summary.value = { ...emptySummary(), total: total.value,
        pending: records.value.filter(row => ['PARTIALLY_RETURNED', 'RETURN_PENDING'].includes(row.taskStatus)).length,
        submitted: records.value.filter(row => ['SUBMITTED', 'APPROVED'].includes(row.taskStatus)).length }
      canViewSupplementOverview.value = true; personalDocuments.value = []; selected.value = []
      return
    }
    if (isEntry.value && document) {
      const rows = await Promise.all(document.tasks.map(async task => {
        const workflow = await fetchTechnicalDataWorkflow(task.id)
        const addedOnReturn = !document.readOnly && workflow.participants?.some(person =>
          person.status === 'OPEN' && !person.submissionId && person.returnReason)
        return { ...task, taskId: task.id, product: task.products[0], assignedModules: workflow.assignedModules,
          addedOnReturn, editableModules: document.readOnly ? [] : workflow.editableModules }
      }))
      if (request !== generation) return
      if (autoCheck !== false && !document.readOnly) {
        // 旧待办可能漏掉由其他单据草稿占用的资料。先在原任务内补齐范围，再显示本人进度。
        let changed = false
        for (const row of rows) {
          if (row.externalTaskStatus !== 'PUBLISHED' || !row.editableModules?.length
              || !needsGalleryDraftReview(row.product, row.editableModules)
              && !row.product.modules.some(m => m.required && !m.currentVersionId && !m.assigneeUserId
                && m.moduleStatus === 'PENDING' && m.sourceAvailability === 'MISSING'
                && m.requirementReasonCode !== 'JJB_PRODUCT_FEES_REQUESTED')) continue
          const added = await openTechnicalMaterialGaps(row.id).catch(cause => {
            if (cause?.httpStatus === 404) return []
            throw cause
          })
          if (request !== generation) return
          if (added.length) changed = true
        }
        if (changed) return load(false)
        const pending = rows.filter(row => needsBomPriceCheck(row.product, row.editableModules))
        for (const row of pending) {
          if (request !== generation) return
          try {
            await checkTechnicalDataBomPrices(row.product.id)
            changed = true
          } catch (cause) {
            if (request === generation) showErrorOnce(cause, '自动查价失败，可继续修改资料后再检查价格')
          }
        }
        if (changed && request === generation) return load(false)
      }
      canViewSupplementOverview.value = document.readOnly
      personalDocuments.value = document.readOnly ? [] : [{ ...document, hasAdditions: rows.some(row => row.addedOnReturn) }]
      summary.value = { total: rows.length, pending: rows.filter(r => ['PENDING','IN_PROGRESS','PARTIALLY_RETURNED','RETURN_PENDING'].includes(r.taskStatus)).length,
        submitting: rows.filter(r => r.taskStatus === 'PREPARED').length,
        submitted: rows.filter(r => ['SUBMITTED', 'APPROVED'].includes(r.taskStatus)).length, unassigned: 0 }
      const filtered = rows.filter(row => (!filters.taskStatus || row.taskStatus === filters.taskStatus)
        && (!filters.accountingMonth || row.accountingMonth === filters.accountingMonth)
        && (!appliedKeyword.value || [row.taskNo, row.product.materialNo, row.product.productName].some(text => text?.includes(appliedKeyword.value))))
      total.value = filtered.length; records.value = filtered.slice((filters.current - 1) * 20, filters.current * 20)
      selected.value = []
      return
    }
    const query = { ...filters, oaNo: scopedOaNo.value || undefined,
      oaFormItemId: scopedItemId.value || undefined, accountingMonth: fixedMonth.value || filters.accountingMonth,
      keyword: appliedKeyword.value, size: 20 }
    // 刷新旧核算页的链接时，浏览器可能不发送来源地址。专用补录链接保留单品筛选。
    if (route.path === '/collaboration/tasks' && query.oaFormItemId && query.oaNo
        && route.query.accountingMonth && Object.keys(route.query).length === 3
        && route.query.oaNo === query.oaNo && route.query.oaFormItemId === query.oaFormItemId) {
      query.fromCosting = true
    }
    const result = await fetchTechnicalDataProducts(query)
    if (request !== generation) return
    // 旧核算地址的产品号经服务端核对后只用于返回。替换旧历史记录，避免刷新又限定为一款。
    if (result.returnItemId && result.canViewSupplementOverview && !isEntry.value
        && String(result.returnItemId) === scopedItemId.value) {
      await router.replace({ path: route.path, query: {
        oaNo: scopedOaNo.value, accountingMonth: fixedMonth.value,
        returnItemId: scopedItemId.value, returnTab: 'PRODUCT_DETAIL',
      } })
      return
    }
    if (autoCheck !== false && !productFeeReturn.value && result.canViewSupplementOverview && !isEntry.value && scopedItemId.value && scopedMonth.value && !fixedSubmission.value) {
      const stale = result.records.find(row => String(row.product.oaFormItemId) === String(scopedItemId.value)
        && row.accountingMonth === scopedMonth.value && row.product.materialNo
        && row.product.modules.some(module => module.moduleType === 'PROFILE' && module.required
          && module.requirementReasonCode === 'U9_ORIGINAL_NOT_FOUND'))
      if (stale && isUnassigned(stale)) {
        await checkTechnicalDataSources(stale.product.oaFormItemId, stale.accountingMonth)
        if (request === generation) return load(false)
        return
      }
    }
    // 用当前结果对应的查询条件判断是否覆盖整单，输入框里尚未查询的内容不影响提醒。
    completeDispatchList.value = !query.oaFormItemId && !query.keyword
      && (!query.taskStatus || query.taskStatus === 'UNASSIGNED') && result.records.length === result.total
    records.value = result.records; total.value = result.total; summary.value = result.summary
    canViewSupplementOverview.value = Boolean(result.canViewSupplementOverview)
    if (result.canViewSupplementOverview) { personalDocuments.value = []; return }
    // 列表可以跨单分页，提交始终读取该 OA 单据中本人的完整任务，不随列表筛选缩小。
    personalDocuments.value = []; loading.value = false
    const representatives = [...new Map(result.records.filter(row => row.taskId).map(row => [row.oaNo, row])).values()]
    const documents = document ? [{ status: 'fulfilled', value: document }] : await Promise.allSettled(representatives.map(async row => {
      const task = await fetchTechnicalDataTask(row.taskId)
      return fetchTechnicalDataDocument(task.oaFormId)
    }))
    if (request !== generation) return
    personalDocuments.value = documents.filter(item => item.status === 'fulfilled').map(item => item.value)
    if (documents.some(item => item.status === 'rejected')) documentError.value = '部分单据的提交状态加载失败，请刷新后重试。'
  } catch (error) {
    if (request !== generation) return
    clearSelection()
    records.value = []; total.value = 0; summary.value = emptySummary(); personalDocuments.value = []
    if ([401, 403].includes(Number(error?.resultCode))) accessDenied.value = true
    else showErrorOnce(error, '补录工作台加载失败')
  } finally { if (request === generation) { loading.value = false; void sourceRefresh.check() } }
}
async function recheckBomPrices(row) {
  rechecking.value = true
  try {
    const result = await checkTechnicalDataBomPrices(row.product.id)
    await load(false)
    if (result.issues?.length) ElMessage.warning(result.issues.join('；'))
    else ElMessage.success(result.missing ? `还有 ${result.missing} 项价格需补录` : '检查完成，已有价格无需重复填写')
  } catch (cause) { showErrorOnce(cause, '价格检查失败，已填资料保留') }
  finally { rechecking.value = false }
}
function openDocument(formId) {
  if (!submissionBusy.value) router.push({ name: 'technical-data-document-workbench', params: { formId } })
}

function search() { if (submissionBusy.value) return; filters.current = 1; load() }
function reset() { if (submissionBusy.value) return; Object.assign(filters, { taskStatus: '', accountingMonth: fixedMonth.value, keyword: '', current: 1 }); load() }
function selectable(row) { return canManage.value && (canDispatchWorkbenchRow(row) || canReturnRow(row)) }
function productLabel({ product }) {
  const model = product.sourceModel || product.sourceSpec
  if (product.materialNo && model && model !== product.materialNo) return `${product.materialNo}（${model}）`
  return product.materialNo || model || product.productName || `明细 ${product.oaFormItemId}`
}
function keepSelected(include) {
  for (const row of [...selected.value]) {
    if (!include(row)) workbenchTable.value.toggleRowSelection(row, false)
  }
}
function keepUnassigned() { keepSelected(row => row.taskStatus === 'UNASSIGNED' && canDispatchWorkbenchRow(row)) }
function startReturn(rows, additions = []) {
  if (!rows.length || rows.length + additions.length > 100) return ElMessage.warning('请一次选择 1 至 100 个产品')
  if (new Set(rows.map(row => row.oaNo)).size !== 1) return ElMessage.warning('请勾选同一张 OA 单据的产品进行退回')
  if (new Set(rows.map(row => row.accountingMonth)).size !== 1) return ElMessage.warning('请勾选同一核算月份的产品进行退回')
  returnTaskIds.value = rows.map(row => row.taskId)
  returnAdditions.value = additions.map(row => ({
    itemId: row.product.oaFormItemId, productNo: productLabel(row), oaNo: row.oaNo, accountingMonth: row.accountingMonth,
  }))
  returnVisible.value = true
}
function scopeLabel(row) {
  if (row.sourceSystem === 'QUOTE_ADMIN_DIRECT' && ['PENDING', 'IN_PROGRESS'].includes(row.taskStatus)) {
    return row.editableModules.length
      ? '新增待补项为' + row.editableModules.map(moduleName).join('、') + '，原资料已保留'
      : '请原管理员补齐新增资料'
  }
  const assigned = canViewSupplementOverview.value ? row.product.modules.filter(module => module.required).map(module => module.moduleType) : row.assignedModules
  const modules = assigned.filter(code => !isTechnicalModuleStatusOnly(row.product, code))
  return `${canViewSupplementOverview.value ? '本次' : '我负责'}：${modules.map(moduleName).join('、') || '无需补录'}`
}
function isUnassigned(row) { return !row.taskId || row.taskStatus === 'UNASSIGNED' }
function moduleReason(row, code) { return currentTechnicalModule(row.product, code)?.message || findModule(row.product, code)?.requirementReason || '尚未取得本模块的检查结论' }
function moduleAction(row, code) {
  if (findModule(row.product, code)?.sourceReference?.startsWith('TECH_SHARED:')) return '查看原资料'
  if (!canViewSupplementOverview.value && !row.assignedModules.includes(code)) return ''
  if (canManage.value && code === 'DRAWING_BOM' && (isUnassigned(row) || !findModule(row.product, code)?.required)
    && ['DRAWING_SOURCE_AVAILABLE', 'DRAWING_SOURCE_PENDING'].includes(findModule(row.product, code)?.requirementReasonCode)) return '查看图库 BOM'
  if (isTechnicalModuleStatusOnly(row.product, code)) {
    return canAdminDirect.value && !isUnassigned(row) && currentTechnicalModule(row.product, code)?.state === 'MISSING' ? '查看填写页' : ''
  }
  if (code === 'MANUFACTURING' && !row.editableModules.includes(code)) return '查看明细'
  if (isUnassigned(row)) return findModule(row.product, code)?.required ? '查看缺口' : '查看来源'
  if (['AUXILIARY', 'SOLDER'].includes(code) && row.editableModules.includes(code) && onlyVacuumPower(findModule(row.product, code)?.requirementReasonCode)) {
    return findModule(row.product, code)?.moduleStatus === 'READY' ? '查看 / 修改' : '填写真空炉用电'
  }
  if (row.editableModules.includes(code)) return findModule(row.product, code)?.moduleStatus === 'READY' ? '查看 / 修改' : ({ DRAWING_BOM: '登记 / 检查', MANUFACTURING: '填写原材料', PACKAGE: '引用 / 新增', AUXILIARY: '参考 / 上传', SOLDER: '参考 / 新增', SALARY: '参考 / 上传', NET_LOSS: '参考 / 填写', PRICE: '补录价格' })[code] || '填写'
  return '查看'
}
function productAction(row, ready = false) {
  if (ready && row.editableModules.length) return '查看并修改'
  if (row.sourceSystem === 'QUOTE_ADMIN_DIRECT' && row.editableModules.length) return '补录新增项'
  if (row.taskStatus === 'PARTIALLY_RETURNED' && row.editableModules.length) return '查看并修改'
  if (row.editableModules.length) return '继续补录'
  return '查看资料'
}
function adminEntryAvailable(row, module) {
  if (!canAdminDirect.value || !row || !isUnassigned(row)) return false
  return row.product.modules.some(item => item.required
    && (!module || (module === 'BOM' ? isBomModule(item.moduleType) : item.moduleType === module))
    && (row.taskId == null || row.editableModules?.includes(item.moduleType))
    && !item.sourceReference?.startsWith('TECH_SHARED:'))
}
function adminEntryKey(row, module = '') { return `${row.product.oaFormItemId}:${row.accountingMonth}:${module}` }
async function startAdmin(row, module) {
  if (!adminEntryAvailable(row, module) || adminStarting.value || submissionBusy.value) return
  adminStarting.value = adminEntryKey(row, module)
  try {
    const task = await startAdminTechnicalDataEntry(row.product.oaFormItemId, row.accountingMonth)
    await openPanel(task.id, module)
  } catch (cause) { showErrorOnce(cause, '直接补录暂不可用，请刷新产品状态') }
  finally { adminStarting.value = '' }
}
async function openBom(row) {
  const module = bomEntryModule(row, canViewSupplementOverview.value)
  if (module) return open(row, module)
}
async function open(row, module) {
  if (submissionBusy.value) return
  module ||= inputGuides.value.get(row.taskId)?.links[0]?.code
  if (module && !moduleAction(row, module)) return
  if (moduleAction(row, module) === '查看原资料') {
    const sourceTaskId = findModule(row.product, module).sourceReference.split(':')[1]
    return openPanel(sourceTaskId, module)
  }
  if (moduleAction(row, module) === '查看图库 BOM') {
    return router.push({ path: `/ingest/quote-requests/${encodeURIComponent(row.oaNo)}/items/${row.product.oaFormItemId}/costing`, query: { tab: 'PRODUCT_DETAIL', drawingBom: '1', periodMonth: row.accountingMonth } })
  }
  if (isUnassigned(row)) {
    if (canViewSupplementOverview.value && findModule(row.product, module)?.required && ['PROFILE', 'DRAWING_BOM', 'MANUFACTURING', 'PACKAGE', 'AUXILIARY', 'SOLDER', 'SALARY', 'NET_LOSS', 'PRICE'].includes(module)) {
      entryPreview.value = { row, module }; return
    }
    inspectModule.value = module || ''; inspectRow.value = row
    return
  }
  persistState()
  openPanel(row.taskId, module)
}
function openPanel(taskId, module) {
  return router.push({ query: { ...route.query, supplement: String(taskId), module } })
}
function closePanel() {
  const { supplement, module, ...query } = route.query
  return router.replace({ query })
}
function openCosting(row) { router.push(`/ingest/quote-requests/${encodeURIComponent(row.oaNo)}/items/${row.product.oaFormItemId}/costing`) }
function openPricePreview(row) {
  if (!row || !canManage.value || submissionBusy.value) return
  priceGapRow.value = null; entryPreview.value = { row, module: 'PRICE' }
}
function openPriceCheck() {
  const row = priceGapRow.value
  priceGapRow.value = null
  router.push({ path: `/ingest/quote-requests/${encodeURIComponent(row.oaNo)}/items/${row.product.oaFormItemId}/costing`, query: { tab: 'PRICE_SOURCE_SUPPLEMENT' } })
}
function startDispatch(rows) {
  if (dispatchIssue.value) return ElMessage.warning(dispatchIssue.value)
  const people = new Map()
  dispatchRows.value = rows.map(row => {
    const person = ownerOf(row)
    const result = workbenchDispatchRow(row)
    if (person) {
      result.defaultOwner = technicalPersonKey(person)
      people.set(result.defaultOwner, person)
    }
    return result
  })
  dispatchPeople.value = [...people.values()]
  inspectRow.value = null; dispatchVisible.value = true
}
async function recheck(row) {
  rechecking.value = true
  try {
    await checkTechnicalDataSources(row.product.oaFormItemId, row.accountingMonth)
    inspectRow.value = null
    await load()
    ElMessage.success('已重新检查资料，工作台已更新')
  } catch (error) { showErrorOnce(error, '资料检查失败') }
  finally { rechecking.value = false }
}
async function refreshCurrentSources(listGeneration = generation) {
  if (fixedSubmission.value || editorTaskId.value || dispatchVisible.value || compactTasks.value) return
  const rows = [...records.value]
  let next = 0
  async function readNext() {
    while (next < rows.length && listGeneration === generation && !editorTaskId.value && !dispatchVisible.value && !compactTasks.value && !document.hidden) {
      const row = rows[next++]
      if (!row.product.oaFormItemId || !row.accountingMonth) continue
      try {
        const checked = await previewTechnicalData(row.product.oaFormItemId, { accountingMonth: row.accountingMonth })
        if (listGeneration !== generation || fixedSubmission.value) return
        const current = records.value.find(value => value.product.oaFormItemId === row.product.oaFormItemId && value.accountingMonth === row.accountingMonth)
        if (current) { current.product.currentCheck = checked; current.product.currentCheckError = false }
      } catch {
        if (listGeneration === generation) {
          const current = records.value.find(value => value.product.oaFormItemId === row.product.oaFormItemId && value.accountingMonth === row.accountingMonth)
          if (current) current.product.currentCheckError = true
        }
      }
    }
  }
  await Promise.all([readNext(), readNext()])
}
const sourceRefresh = startTechnicalSourceRefresh(() => refreshCurrentSources(), () => !loading.value && !submissionBusy.value && !fixedSubmission.value && !editorTaskId.value && !dispatchVisible.value && !compactTasks.value)
watch(records, page => {
  if (!selected.value.length) return
  const removed = outdatedSelections(selected.value, page, total.value)
  if (!removed.length) return
  for (const row of removed) workbenchTable.value.toggleRowSelection(row, false)
  if (!assignmentBusy.value) {
    dispatchVisible.value = false
    returnVisible.value = false
  }
  ElMessage.warning(`有 ${removed.length} 款产品的办理范围已变化，已取消对应勾选，请重新核对。`)
})
watch(showModuleDetails, expanded => { if (expanded && personalTaskList.value) void sourceRefresh.check() })
onMounted(() => {
  try { const saved = JSON.parse(sessionStorage.getItem(storageKey.value) || '{}'); for (const key of Object.keys(filters)) if (key in saved) filters[key] = saved[key] }
  catch { sessionStorage.removeItem(storageKey.value) }
  if (scopedOaNo.value || route.params.formId || route.params.taskId) Object.assign(filters, { taskStatus: '', accountingMonth: fixedMonth.value, keyword: '', current: 1 })
  load()
})
watch([() => route.query.oaNo, scopedItemId, scopedMonth, () => route.params.formId, () => route.params.taskId, fixedSubmission], () => {
  dispatchVisible.value = false
  returnVisible.value = false
  inspectRow.value = null
  resolvedOaNo.value = ''
  personalDocuments.value = []
  reset()
})
// Opening or saving in the editor keeps the list hidden. Re-read it once when it becomes visible.
watch(editorTaskId, (current, previous) => { if (previous && !current) void load() })
onBeforeUnmount(() => { sourceRefresh.stop(); generation++; persistState() })
</script>

<style scoped>
.source-warning { display: block; color: var(--el-color-warning-dark-2); line-height: 1.5; }
.pending-inputs { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 12px; }
.pending-inputs .el-button { margin: 0; }
.assigned-scope { color: var(--el-text-color-secondary); font-size: 13px; }
.task-display { display:flex; align-items:center; justify-content:space-between; margin:12px 0 6px; }
.price-gap-count { color:#8d5518; font-weight:600; }
.price-gap-status { color:#536579; font-size:13px; }
.bom-module-state { margin: 6px 0; line-height: 1.8; }
.bom-module-state small { display: block; color: #748196; }
.workbench-list { padding: 4px; }
.workbench-list > .entry-submit { margin: 0 0 16px; }
.heading, .actions, .filters, .footer, .batch-assignment-bar { display: flex; align-items: center; gap: 12px; }
.heading { justify-content: space-between; align-items: flex-start; margin-bottom: 20px; }
h2 { margin: 0 0 10px; font-size: 24px; }
p, small, .footer { color: #7d8999; }
.heading p { margin: 7px 0; font-size: 13px; }
.heading .viewer, .scope { color: #6485a9; }
.actions { flex-shrink: 0; }
.actions .el-button { margin: 0; }
.task-overview { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 16px; }
.task-overview > div { display: flex; justify-content: space-between; align-items: center; min-height: 28px; padding: 16px; background: white; border: 1px solid #e3e9f1; border-radius: 5px; }
.task-overview span { color: #7d8999; font-size: 13px; }
.task-overview b { font-size: 24px; color: #38516f; }
.filters { background: white; border: 1px solid #e3e9f1; border-radius: 5px; padding: 12px; flex-wrap: wrap; margin-bottom: 14px; }
.filters .el-select { width: 155px; }
.filters :deep(.el-date-editor) { width: 160px; flex-grow: 0; }
.filters .el-input { width: 300px; }
.batch-assignment-bar { padding: 14px 16px; margin-bottom: 16px; border: 1px solid #e0e8f3; background: #f7faff; border-radius: 10px; color: #637a98; font-size: 13px; flex-wrap: wrap; gap: 14px; }
.assignment-count { padding-right: 16px; border-right: 1px solid #dfe7f2; color: #76869b; white-space: nowrap; }
.assignment-count b { color: #3a6aa6; margin: 0 3px; font-variant-numeric: tabular-nums; }
.batch-assignment-bar > label { color: #536780; }
.batch-assignment-bar .technical-person-select { width: min(300px, 100%); }
.planned-groups { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 16px; color: #44536a; }
.planned-groups b { font-weight: 600; color: #326ba9; white-space: nowrap; }
.planned-owner { max-width: 100%; height: auto; padding-block: 4px; white-space: normal; line-height: 1.4; }
.workbench-table .product-owner { color: #3167a3; font-weight: 500; }
.batch-assignment-bar .dispatch-partial { flex-basis: 100%; color: #b42318; font-weight: 600; }
.batch-assignment-bar > .el-button { height: 40px; border-radius: 8px; margin-left: 0; }
.selection-groups { flex: 1 1 335px; min-width: 0; max-height: 128px; overflow: auto; color: #44536a; line-height: 1.8; overflow-wrap: anywhere; }
.selection-groups strong { display: inline-block; margin-right: 12px; color: #3a6aa6; }
.selection-note { flex-basis: 100%; border-top: 1px solid #e0e8f3; padding-top: 9px; color: #536780; line-height: 1.6; }
.selection-note[role="alert"] { color: #a04a12; }
.workbench-table { width: 100%; }
.workbench-table :deep(th.el-table__cell) { background: #f6f8fb; font-size: 12px; color: #64748b; }
.workbench-table :deep(td.el-table__cell) { padding: 14px 0; vertical-align: middle; }
.product-cell { display: flex; align-items: flex-start; flex-direction: column; gap: 4px; font-size: 12px; }
.product-cell > b { color: #44536a; font-size: 13px; }
.product-cell small { line-height: 1.6; }
.product-cell .el-button { margin: 4px 0 0; }
.module-cell, .module-summary, .module-actions { display: flex; flex-direction: column; align-items: flex-start; }
.module-cell { gap: 10px; padding: 8px 3px; }
.module-summary { gap: 7px; color: #526174; line-height: 1.5; }
.module-summary.muted b { font-weight: 400; color: #8c98a8; }
.module-summary b { font-size: 12px; font-weight: 500; }
.module-summary small { font-size: 11px; }
.module-summary.owned b { color: #306eae; }
.module-actions { gap: 8px; }
.module-actions:has(.module-secondary-actions:empty):not(:has(> .el-button)) { display: none; }
.module-secondary-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 12px; }
.module-secondary-actions:empty { display: none; }
.module-actions .el-button { margin: 0; font-size: 12px; font-weight: 400; }
.module-secondary-actions .el-button { padding: 0; min-height: 22px; line-height: 22px; }
.not-assigned { color: #a1aab8; }
.empty-hint { font-size: 13px; }
.footer { justify-content: space-between; margin-top: 16px; font-size: 13px; }
@media (max-width: 1000px) { .heading { flex-wrap: wrap; } .task-overview { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width:680px) { .workbench-table :deep(.el-table-fixed-column--left), .workbench-table :deep(.el-table-fixed-column--right) { position:static !important; } }
:global(.technical-entry-dialog) { max-width: calc(100vw - 40px); margin-right: 20px; padding: 0; overflow: hidden; border-radius: 8px; }
:global(.technical-entry-dialog > .el-dialog__header) { display: none; }
:global(.technical-entry-dialog > .el-dialog__body) { padding: 0; }
</style>
