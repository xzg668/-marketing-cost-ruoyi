<template>
  <section class="quote-page" v-loading="loading">
    <div class="page-head">
      <div class="quote-heading">
        <div class="quote-title-line"><h1>报价单详情</h1><span class="product-count">{{ detail.items?.length || 0 }} 个产品</span>
          <el-tag v-if="closedCount" type="success">{{ detail.monthClose.periodMonth }} {{ allClosed ? '已结账' : '部分已结账' }}</el-tag>
        </div>
        <p class="quote-identity"><span class="quote-number">{{ oaNo }}</span><span v-if="detail.customer" class="quote-customer">{{ detail.customer }}</span>
          <span v-if="detail.oaWorkflow && !oaWorkflowMessage" class="quote-oa-status">
            OA流程 <strong>{{ quoteOaWorkflowLabel(detail.oaWorkflow, finalState, detail.calcStatus) }}</strong>
          </span>
        </p>
      </div>
      <div class="page-actions">
        <el-button :icon="ArrowLeft" @click="goBack">返回</el-button>
        <el-button :loading="checking" @click="refreshQuoteState">刷新状态</el-button>
        <el-button v-if="canConfirmClassification(detail)" type="warning" @click="openConfirmDialog">确认分类</el-button>
        <el-button
          type="primary"
          :loading="batchSubmitting"
          :disabled="allClosed || batchRun?.active || materialDisabled || detail.oaWorkflow?.canCost === false || oemSavingId !== ''"
          @click="submitWholeQuoteCosting"
        >
          {{ batchRun?.active ? '整单核算中' : wholeLabel }}
        </el-button>
      </div>
    </div>

    <el-alert v-if="finalState?.repricing && !batchRun?.active && !finalLoading"
      :type="finalState.readyProducts < finalState.totalProducts ? 'warning' : 'info'"
      :title="repricingReminder(finalState)" :closable="false" show-icon />
    <section v-if="!batchRun?.active && currentCostSummary.total" class="current-cost-summary"
      :class="`current-cost-summary--${currentCostSummary.type}`" role="status" :aria-label="currentCostSummary.description">
      <strong class="current-cost-summary__title">{{ currentCostSummary.title }}</strong>
      <div class="current-cost-summary__metrics">
        <span v-for="metric in currentCostSummary.metrics" :key="metric.key" class="current-cost-metric" :class="`current-cost-metric--${metric.key}`">
          {{ metric.label }} <b>{{ metric.count }}</b>
        </span>
      </div>
      <span v-if="currentCostSummary.waiting || currentCostSummary.failed" class="current-cost-summary__note"
        title="各产品独立处理，待补资料或失败不影响其他产品核算">各产品独立核算</span>
    </section>
    <details v-if="batchRun && batchRun.status !== 'NOT_STARTED'" :key="`${batchRun.batchNo}:${batchRun.executionNo}:${batchRun.active}`"
      class="batch-record" :open="batchRun.active">
      <summary>{{ batchRun.active ? '整单核算进度' : '查看最近一次整单执行记录（历史）' }}</summary>
    <div class="batch-progress">
      <div class="batch-progress__head">
        <strong>{{ batchRun.active ? '本次整单核算' : '历史整单执行结果' }}</strong>
        <span>{{ batchStatusLabel(batchRun.status) }} · {{ batchRun.progress || 0 }}%</span>
      </div>
      <el-progress :percentage="batchRun.progress || 0" :show-text="false" :stroke-width="8" />
      <div class="batch-progress__counts">
        该次业务结果：{{ batchBusinessOutcomeLabel(batchRun.businessOutcome) }}；
        共 {{ batchRun.totalCount || 0 }} 项，成功 {{ batchRun.successCount || 0 }}，
        等待资料 {{ batchRun.waitingInputCount || 0 }}，运行 {{ batchRun.runningCount || 0 }}，
        排队 {{ batchRun.queuedCount || 0 }}，跳过 {{ batchRun.skippedCurrentCount || 0 }}，
        失败 {{ batchRun.failedCount || 0 }}
      </div>
      <el-alert
        v-if="batchRun.message"
        class="batch-progress__error"
        type="error"
        :closable="false"
        show-icon
        :title="batchRun.message"
      />
    </div>
    </details>

    <el-alert v-if="detail.oaWorkflow" v-show="oaWorkflowMessage" :closable="false" show-icon
      :type="detail.oaWorkflow.syncError ? 'warning' : 'info'"
      :title="'OA流程：' + quoteOaWorkflowLabel(detail.oaWorkflow, finalState, detail.calcStatus)"
      :description="oaWorkflowMessage" />

    <section v-if="choiceSummary.products.length" class="choice-alert" role="alert">
      <strong><el-icon><WarningFilled /></el-icon>{{ choiceSummary.products.length }} 款产品待选择物料</strong>
      <span>选好并保存后才能核算{{ choiceSummary.products.length < productRows.length ? '，其他产品可正常核算' : '' }}。</span>
      <el-button v-if="choiceSummary.alternativeCount" link type="danger" @click="openChoices('bom-alternatives')">标准／替代料 {{ choiceSummary.alternativeCount }} 组</el-button>
      <el-button v-if="choiceSummary.shapeCount" link type="danger" @click="openChoices('material-shapes')">多源物料形态 {{ choiceSummary.shapeCount }} 项</el-button>
    </section>
    <el-alert v-if="choiceReadError" type="warning" :closable="false" title="物料选择状态读取失败，请刷新状态。核算时会逐款检查。" />
    <QuoteCostingPreparationPanel :oa-no="oaNo" :state="materialState" :checks="materialChecks" :products="productRows" :error="materialError" :exporting="gapExporting" @refresh="materials.refresh" @view-gap="openCostingGap" @export-gap="exportCostingGaps" />
    <el-alert v-if="drawingReviewCount" :title="`${drawingReviewCount} 个产品的电子图库有差异，请在产品明细中点击“去修正”。`" type="warning" :closable="false" show-icon />


    <details :key="oaNo" class="quote-base-info">
      <summary>
        <span class="base-info-title">单据资料</span>
        <span class="base-info-preview">
          <span v-if="detail.applicantName">申请人：{{ detail.applicantName }}</span>
          <span v-if="detail.applyDate">申请日期：{{ detail.applyDate }}</span>
        </span>
        <span class="base-info-toggle" aria-hidden="true"><span class="when-closed">展开</span><span class="when-open">收起</span></span>
      </summary>
      <el-descriptions class="quote-summary" :column="3" border>
      <el-descriptions-item label="报价单号">{{ detail.oaNo || '-' }}</el-descriptions-item>
      <el-descriptions-item label="来源">{{ statusLabel('sourceType', detail.sourceType) }}</el-descriptions-item>
      <el-descriptions-item label="外部单号">{{ detail.externalFormNo || '-' }}</el-descriptions-item>
      <el-descriptions-item label="流程类型">{{ detail.processCode || '-' }}</el-descriptions-item>
      <el-descriptions-item label="流程名称">{{ detail.processName || '-' }}</el-descriptions-item>
      <el-descriptions-item label="报价场景">{{ statusLabel('quoteScenario', detail.quoteScenario) }}</el-descriptions-item>
      <el-descriptions-item label="客户名称">{{ detail.customer || '-' }}</el-descriptions-item>
      <el-descriptions-item label="申请日期">{{ detail.applyDate || '-' }}</el-descriptions-item>
      <el-descriptions-item label="申请单位">{{ detail.applicantUnit || '-' }}</el-descriptions-item>
      <el-descriptions-item label="申请部门">{{ detail.applicantDept || '-' }}</el-descriptions-item>
      <el-descriptions-item label="申请处室">{{ detail.applicantOffice || '-' }}</el-descriptions-item>
      <el-descriptions-item label="申请人">{{ detail.applicantName || '-' }}</el-descriptions-item>
      <el-descriptions-item label="核算状态">
        <el-tag :type="statusTagType('calcStatus', detail.calcStatus || '未核算')" effect="plain">
          {{ statusLabel('calcStatus', detail.calcStatus || '未核算') }}
        </el-tag>
      </el-descriptions-item>
      <el-descriptions-item label="备注" :span="2">{{ detail.remark || '-' }}</el-descriptions-item>
      </el-descriptions>
    </details>

    <el-tabs v-model="activeTab" class="detail-tabs">
      <el-tab-pane label="产品明细" name="items">
        <div class="product-toolbar">
          <el-input v-model="productSearch" class="product-search" clearable :prefix-icon="Search"
            placeholder="输入产品料号或型号，支持模糊搜索" aria-label="搜索产品料号或型号" />
          <span class="product-search-count" role="status">显示 {{ filteredProductRows.length }} / {{ productRows.length }} 个产品</span>
          <el-button v-if="productSearch" link type="primary" @click="productSearch = ''">清除搜索</el-button>
          <span v-if="requiresProductSelection(finalState) && (finalState.canHandle || canResubmit(finalState))" class="division-scope">
            <template v-if="finalState.multiDivision">{{ finalState.currentDivisions.join('、') }} · </template>
            已选 {{ selectedProducts.size }} 款，{{ canResubmit(finalState) ? '只提交本次勾选的产品' : '请勾选您负责的全部产品' }}
          </span>
          <el-button class="product-fields-toggle" size="small" :aria-expanded="showProductFields"
            aria-controls="quote-product-table" @click="toggleProductFields">
            {{ showProductFields ? '收起更多字段' : '更多字段' }}
          </el-button>
        </div>
        <TableTopScrollbar :table="itemsTableRef" :active="activeTab === 'items'" label="产品明细" />
        <el-table
          id="quote-product-table"
          ref="itemsTableRef"
          :data="filteredProductRows"
          border
          row-key="id"
          class="items-table"
          :row-class-name="rowClassName"
          max-height="max(440px, calc(100vh - 280px))"
          scrollbar-always-on
        >
          <el-table-column v-if="requiresProductSelection(finalState)" label="提交" :width="finalState.repricing ? 110 : canResubmit(finalState) ? 94 : 62" align="center" fixed="left">
            <template #default="{ row }">
              <el-checkbox v-if="canPickRow(row)" :model-value="selectedProducts.has(String(row.id))"
                :aria-label="'提交第 ' + row.seq + ' 行产品'" :disabled="finalSending || !canSelectProduct(row)"
                @change="finalSubmission.select(row.id, $event)">
                <span v-if="submittedCost(row)" class="cost-sent">已提交</span>
                <span v-else-if="previouslySubmitted(row)">上期已交</span>
              </el-checkbox>
              <span v-else-if="submittedCost(row)" class="cost-sent">已提交</span>
              <span v-else-if="previouslySubmitted(row)" title="请原报价员提交本月新成本">原报价员提交</span>
              <span v-else>—</span>
            </template>
          </el-table-column>
          <el-table-column label="序号" width="48" fixed="left">
            <template #default="{ row }">
              <span class="product-seq">{{ row.seq || '-' }}</span>
            </template>
          </el-table-column>
          <el-table-column label="产品料号" prop="materialNo" min-width="126" fixed="left">
            <template #default="{ row }">{{ row.materialNo || '新品暂无料号' }}</template>
          </el-table-column>
          <el-table-column label="产品名称" prop="productName" min-width="74">
            <template #default="{ row }">{{ row.productName || '未填写' }}</template>
          </el-table-column>
          <el-table-column label="三花型号" min-width="114">
            <template #default="{ row }">{{ row.sunlModel || row.spec || '未填写' }}</template>
          </el-table-column>
          <el-table-column label="是否 OEM" :width="filteredProductRows.some(item => item.oem) ? 134 : 94" align="center">
            <template #default="{ row }">
              <div class="oem-cell" :title="row.oem ? '压缩机按专用费率计算营业费用，其他 OEM 产品取三项费用率表中的 OEM 费用率' : undefined">
                <el-select v-if="canEditOem && !submittedCost(row)" :model-value="Boolean(row.oem)" aria-label="是否 OEM" size="small"
                  :disabled="batchRun?.active || oemSavingId !== '' || Boolean(actionLoadingId)"
                  @change="saveOemSelection(row, { oem: $event })">
                  <el-option label="否" :value="false" />
                  <el-option label="是" :value="true" />
                </el-select>
                <span v-else>{{ row.oem ? '是' : '否' }}</span>
                <template v-if="row.oem">
                  <span class="oem-aux-label">是否需要辅料</span>
                  <el-select v-if="canEditOem && !submittedCost(row)" :model-value="Boolean(row.oemAuxiliaryRequired)" aria-label="是否需要辅料" size="small"
                    :disabled="batchRun?.active || oemSavingId !== '' || Boolean(actionLoadingId)"
                    @change="saveOemSelection(row, { auxiliaryRequired: $event })">
                    <el-option label="否" :value="false" />
                    <el-option label="是" :value="true" />
                  </el-select>
                  <span v-else>{{ row.oemAuxiliaryRequired ? '是' : '否' }}</span>
                  <span class="oem-aux-label" title="选否后，大修费和工装零星修理费均按 0 元计入">是否含有工装大修费</span>
                  <el-select v-if="canEditOem && !submittedCost(row)" :model-value="row.oemToolingOverhaulIncluded !== false"
                    aria-label="是否含有工装大修费" size="small"
                    :disabled="batchRun?.active || oemSavingId !== '' || Boolean(actionLoadingId)"
                    @change="saveOemSelection(row, { toolingOverhaulIncluded: $event })">
                    <el-option label="是" :value="true" />
                    <el-option label="否" :value="false" />
                  </el-select>
                  <span v-else>{{ row.oemToolingOverhaulIncluded === false ? '否' : '是' }}</span>
                </template>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="当前状态" min-width="96">
            <template #default="{ row }">
              <el-tag class="product-status-tag" v-if="closedVersion(row)" type="success" effect="plain">已结账</el-tag>
              <div v-else-if="row.materialChoice" class="choice-reason">
                <span v-for="label in materialChoiceLabels(row.materialChoice)" :key="label">待选{{ label }}</span>
              </div>
              <el-tag class="product-status-tag" v-else :type="workflowStatusTagType(displayCostStatus(row).code)" effect="plain">
                {{ displayCostStatus(row).label }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="BOM状态" min-width="102">
            <template #default="{ row }">
              <el-tag class="product-status-tag" :type="workflowStatusTagType(row.workflow?.bomStatus)" effect="plain">
                {{ row.workflow?.bomStatusLabel || '待检查' }}
              </el-tag>
              <DrawingVerificationPanel v-if="!row.oemCompressor && row.electronicDrawingAccountingMonth" inline class="product-drawing"
                :oa-no="oaNo" :item-id="row.id" :accounting-month="row.electronicDrawingAccountingMonth"
                :readonly="detail.oaWorkflow?.canCost === false || !!submittedCost(row) || !!closedVersion(row) || batchRun?.active || batchSubmitting || actionLoadingId === rowActionKey(row)" @state-change="onDrawingState" />
            </template>
          </el-table-column>
          <el-table-column label="价格状态" min-width="82">
            <template #default="{ row }">
              <span v-if="row.materialChoice">待核算</span>
              <el-tag v-else class="product-status-tag" :type="workflowStatusTagType(row.workflow?.priceStatus === 'READY' ? 'AVAILABLE' : row.workflow?.currentStatus)" effect="plain">
                {{ row.workflow?.priceStatusLabel || '待检查' }}
              </el-tag>
            </template>
          </el-table-column>
          <template v-if="showProductFields">
            <el-table-column label="客户图号" min-width="160">
              <template #default="{ row }">{{ row.customerDrawing || '未填写' }}</template>
            </el-table-column>
            <el-table-column label="业务类型" prop="businessType" min-width="110">
              <template #default="{ row }">{{ row.businessType || '未填写' }}</template>
            </el-table-column>
            <el-table-column label="预计年用量（万只）" min-width="160" align="right">
              <template #default="{ row }">{{ row.annualVolume ?? '未填写' }}</template>
            </el-table-column>
            <el-table-column label="包装类型" prop="packageType" min-width="120">
              <template #default="{ row }">{{ row.packageType || '-' }}</template>
            </el-table-column>
            <el-table-column label="包装方式" prop="packageMethod" min-width="140">
              <template #default="{ row }">{{ row.packageMethod || '-' }}</template>
            </el-table-column>
            <el-table-column label="包装组件" prop="packageComponentCode" min-width="140">
              <template #default="{ row }">{{ row.packageComponentCode || '-' }}</template>
            </el-table-column>
            <el-table-column label="辅料归类" min-width="160">
              <template #default="{ row }">
                <el-button v-if="auxiliaryStatuses[row.id]?.status === 'CLASSIFIED'" link type="primary" @click="openCostingWorkbench(row, { auxiliaryClassification: '1' })">
                  {{ auxiliaryStatuses[row.id].message }}
                </el-button>
                <span v-else-if="auxiliaryStatuses[row.id]?.status === 'PENDING'">{{ auxiliaryStatuses[row.id].message }}</span>
                <span v-else-if="auxiliaryStatusError" class="state-message">归类状态读取失败</span>
                <span v-else>—</span>
              </template>
            </el-table-column>
            <el-table-column label="报价员" min-width="120">
              <template #default="{ row }">{{ row.quoterName || '-' }}</template>
            </el-table-column>
          </template>
          <el-table-column v-if="showValidity" label="成本有效期" width="114" align="center" fixed="right">
            <template #default="{ row }">
              <span v-if="submittedCost(row) && !(canPickRow(row) && selectedProducts.has(String(row.id)))">{{ submittedCost(row).validMonth }} 个月</span>
              <el-select v-else-if="canChooseValidity && canSelectProduct(row)" v-model="validMonths[row.id]" size="small" clearable
                :aria-label="'第 ' + row.seq + ' 行成本有效期'" placeholder="请选择" :disabled="finalSending">
                <el-option v-for="month in finalState.validityMonths" :key="month" :label="month + ' 个月'" :value="month" />
              </el-select>
              <span v-else>—</span>
            </template>
          </el-table-column>
          <el-table-column label="核算成本（元/只）" width="128" align="right" fixed="right">
            <template #header>
              <span>核算成本（元/只）</span>
              <div class="cost-unit-note">不含税、不含运费</div>
            </template>
            <template #default="{ row }">
              <span class="product-cost">{{ row.materialChoice && !submittedCost(row) ? '—' : quoteItemCostAmount(finalCosts.get(String(row.id)), row) ?? '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="120" fixed="right">
            <template #default="{ row }">
              <div class="row-actions">
                <el-button v-if="closedVersion(row)" link type="primary"
                  @click="openCostingWorkbench(row, { tab: 'COST_RUN', versionId: closedVersion(row), historyResult: 'quote' })">
                  查看结账成本
                </el-button>
                <el-button v-else-if="submittedCost(row)" link type="primary"
                  @click="openCostingWorkbench(row, { tab: 'COST_RUN', versionId: submittedCost(row).costVersionId, historyResult: 'quote' })">
                  查看提交成本
                </el-button>
                <el-button v-else-if="row.materialChoice" link type="danger" class="choose-material"
                  @click="openChoices(row.materialChoice.alternatives.length ? 'bom-alternatives' : 'material-shapes', row.id)">
                  去选择
                </el-button>
                <el-button v-else-if="!awaitingTechnicalReview(row) && (needsCostRecalculation(row) || canRegenerateCost(row))" link type="primary"
                  :disabled="detail.oaWorkflow?.canCost === false"
                  :loading="actionLoadingId === rowActionKey(row)" @click="submitSingleProductCosting(row, 'INPUT_CHANGED')">
                  {{ '重新核算本产品' }}
                </el-button>
                <el-button
                  v-else-if="row.workflow?.actionEnabled && row.workflow?.nextAction !== 'VIEW_COSTING_GAP' && !isDrawingReview(row)"
                  link
                  :type="operationType(row.workflow?.nextAction)"
                  :disabled="['START_COSTING', 'RESTART_COSTING'].includes(row.workflow?.nextAction) && detail.oaWorkflow?.canCost === false"
                  :loading="actionLoadingId === rowActionKey(row)"
                  @click="handleRowAction(row)"
                >
                  {{ row.workflow?.nextActionLabel }}
                </el-button>
                <el-button v-if="!closedVersion(row) && !submittedCost(row) && !row.materialChoice && hasQuoteItemCostingGap(row)" link type="warning" @click="openCostingGap(row)">
                  查看缺口
                </el-button>
                <el-button
                  v-if="!closedVersion(row) && !submittedCost(row) && hasHistoricalCostResult(row) && (row.materialChoice || needsCostRecalculation(row) || canRegenerateCost(row) || row.workflow?.nextAction !== 'VIEW_COSTING_RESULT')"
                  link
                  type="primary"
                  :loading="costResultDialog.loading && costResultDialog.itemId === row.id"
                  @click="openCostResultHistory(row)"
                >
                  查看结果
                </el-button>
                <el-button v-if="auxiliaryStatuses[row.id]?.status === 'PENDING'" link type="primary"
                  @click="openCostingWorkbench(row, { auxiliaryClassification: '1' })">
                  {{ auxiliaryStatuses[row.id].message }}
                </el-button>
                <TechnicalBomOriginals :files="bomOriginals[row.id]" />
                <span v-if="!bomOriginals[row.id] && !row.materialChoice && !row.workflow?.actionEnabled && !hasHistoricalCostResult(row) && auxiliaryStatuses[row.id]?.status !== 'PENDING'" class="no-action">—</span>
              </div>
            </template>
          </el-table-column>
          <template #empty><p class="table-empty-message" role="status">{{ productSearch.trim() ? '没有匹配的产品，请更换料号或型号，或清除搜索' : '暂无产品明细' }}</p></template>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="多源物料形态" name="material-shapes" lazy>
        <template #label>多源物料形态<span v-if="choiceSummary.shapeCount" class="choice-count">{{ choiceSummary.shapeCount }} 待选</span></template>
        <QuoteOrderMaterialShapes :oa-no="oaNo" :focus-item-id="choiceItemId" :focus-label="choiceLabel" @clear-focus="choiceItemId = ''" :active="activeTab === 'material-shapes'"
          :readonly="detail.oaWorkflow?.canCost === false" :busy="batchRun?.active || batchSubmitting"
          :material-code="String(route.query.materialCode || '')" @saved="refreshQuoteState(false)" @cost="submitWholeQuoteCosting" />
        <QuoteOrderCostResults :oa-no="oaNo" :items="productRows" :focus-item-id="choiceItemId" :active="activeTab === 'material-shapes'" />
      </el-tab-pane>
      <el-tab-pane label="标准／替代料" name="bom-alternatives" lazy>
        <template #label>标准／替代料<span v-if="choiceSummary.alternativeCount" class="choice-count">{{ choiceSummary.alternativeCount }} 待选</span></template>
        <QuoteOrderBomAlternatives :oa-no="oaNo" :focus-item-id="choiceItemId" :focus-label="choiceLabel" @clear-focus="choiceItemId = ''" :active="activeTab === 'bom-alternatives'"
          :readonly="detail.oaWorkflow?.canCost === false" :busy="batchRun?.active || batchSubmitting"
          @saved="refreshQuoteState(false)" @cost="submitWholeQuoteCosting" />
        <QuoteOrderCostResults :oa-no="oaNo" :items="productRows" :focus-item-id="choiceItemId" :active="activeTab === 'bom-alternatives'" />
      </el-tab-pane>
      <el-tab-pane label="操作日志" name="logs">
        <el-descriptions :column="2" border>
          <el-descriptions-item label="流水 ID">{{ detail.ingestLog?.id || '-' }}</el-descriptions-item>
          <el-descriptions-item label="请求 ID">{{ detail.ingestLog?.requestId || '-' }}</el-descriptions-item>
          <el-descriptions-item label="幂等键">{{ detail.ingestLog?.idempotencyKey || '-' }}</el-descriptions-item>
          <el-descriptions-item label="接入状态">{{ statusLabel('ingestStatus', detail.ingestLog?.ingestStatus) }}</el-descriptions-item>
          <el-descriptions-item label="接收时间">{{ formatDateTime(detail.ingestLog?.receivedAt) }}</el-descriptions-item>
          <el-descriptions-item label="处理时间">{{ formatDateTime(detail.ingestLog?.processedAt) }}</el-descriptions-item>
        </el-descriptions>
      </el-tab-pane>
    </el-tabs>

    <QuoteFinalSubmissionPanel v-if="detail.oaNo && activeTab === 'items'" v-hasPermi="['ingest:quote:cost-run:execute']"
      :state="finalState" :total-products="detail.items?.length || 0" :loading="finalLoading"
      :sending="finalSending" :error="finalError" @submit="submitFinalCosts" />


    <el-dialog
      v-model="costResultDialog.visible"
      title="成本结果"
      width="1120px"
      class="cost-result-dialog"
      destroy-on-close
    >
      <el-alert
        type="info"
        :closable="false"
        show-icon
        class="cost-result-guide"
        title="默认查看最近保存的报价成本。原报价、重新核算和月度调价结果均可从列表查看。"
      />
      <div v-loading="costResultDialog.loading" class="cost-result-layout">
        <el-table
          :data="costResultDialog.data.results || []"
          border
          highlight-current-row
          row-key="historyKey"
          :current-row-key="costResultDialog.selected?.historyKey"
          class="cost-result-list"
          @row-click="selectCostResult"
        >
          <el-table-column label="结果类型" width="150">
            <template #default="{ row }">
              <el-tag :type="row.resultType === 'QUOTE_COST' ? 'success' : 'warning'" effect="plain">
                {{ row.resultTypeLabel }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="periodMonth" label="核算月份" width="110" />
          <el-table-column prop="resultNo" label="结果编号" min-width="210" show-overflow-tooltip />
          <el-table-column label="总成本" width="130" align="right">
            <template #default="{ row }">{{ formatCostAmount(row.finalQuoteAmount ?? row.totalCost) }}</template>
          </el-table-column>
          <el-table-column label="完成时间" min-width="170">
            <template #default="{ row }">{{ formatDateTime(row.completedAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="100" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" @click.stop="viewCostResult(row)">查看</el-button>
            </template>
          </el-table-column>
          <template #empty><el-empty description="暂无可查看的成本结果" /></template>
        </el-table>

        <template v-if="costResultDialog.selected">
          <div class="cost-result-section-head">
            <div>
              <strong>{{ costResultDialog.selected.resultTypeLabel }}</strong>
              <span>{{ costResultDialog.selected.periodMonth || '-' }} · {{ costResultDialog.selected.resultNo || '-' }}</span>
            </div>
            <el-button
              v-if="costResultDialog.selected.resultType === 'QUOTE_COST'"
              type="primary"
              :disabled="!costResultDialog.selected.versionId"
              @click="openSelectedQuoteCostResult"
            >
              查看完整成本表
            </el-button>
          </div>

          <el-descriptions :column="4" border class="cost-result-summary">
            <el-descriptions-item label="结果类型">{{ costResultDialog.selected.resultTypeLabel }}</el-descriptions-item>
            <el-descriptions-item label="核算月份">{{ costResultDialog.selected.periodMonth || '-' }}</el-descriptions-item>
            <el-descriptions-item label="结果状态">{{ costResultStatusLabel(costResultDialog.selected.status) }}</el-descriptions-item>
            <el-descriptions-item label="总成本">{{ formatCostAmount(costResultDialog.selected.finalQuoteAmount ?? costResultDialog.selected.totalCost) }}</el-descriptions-item>
            <el-descriptions-item v-if="costResultDialog.selected.resultType === 'QUOTE_COST'" label="裸品码">
              {{ costResultBareCode || '—' }}
            </el-descriptions-item>
            <template v-if="costResultDialog.selected.cuMaterialAdjustment != null">
              <el-descriptions-item label="财务正常成本">{{ formatCostAmount(costResultDialog.selected.totalCost) }}</el-descriptions-item>
              <el-descriptions-item label="材料费差额">{{ formatCostAmount(costResultDialog.selected.cuMaterialAdjustment) }}</el-descriptions-item>
            </template>
            <template v-if="costResultDialog.selected.resultType === 'MONTHLY_REPRICE'">
              <el-descriptions-item label="材料费">{{ formatCostAmount(costResultDialog.selected.materialCost) }}</el-descriptions-item>
              <el-descriptions-item label="人工费">{{ formatCostAmount(costResultDialog.selected.laborCost) }}</el-descriptions-item>
              <el-descriptions-item label="辅料费">{{ formatCostAmount(costResultDialog.selected.auxiliaryCost) }}</el-descriptions-item>
              <el-descriptions-item label="制造费用">{{ formatCostAmount(costResultDialog.selected.manufacturingCost) }}</el-descriptions-item>
              <el-descriptions-item label="管理费用">{{ formatCostAmount(costResultDialog.selected.managementCost) }}</el-descriptions-item>
              <el-descriptions-item label="销售费用">{{ formatCostAmount(costResultDialog.selected.salesCost) }}</el-descriptions-item>
              <el-descriptions-item label="财务费用">{{ formatCostAmount(costResultDialog.selected.financeCost) }}</el-descriptions-item>
            </template>
          </el-descriptions>

          <template v-if="costResultDialog.selected.resultType === 'MONTHLY_REPRICE'">
            <div v-loading="costResultDialog.detailLoading" class="monthly-result-detail">
              <h3>月度调价部品明细</h3>
              <el-table :data="costResultDialog.monthlyDetail.partItems || []" border stripe max-height="300">
                <el-table-column prop="lineNo" label="行号" width="70" />
                <el-table-column prop="partCode" label="部品料号" min-width="150" show-overflow-tooltip />
                <el-table-column prop="partName" label="部品名称" min-width="150" show-overflow-tooltip />
                <el-table-column prop="quantity" label="数量" width="100" align="right" />
                <el-table-column label="单价" width="110" align="right"><template #default="{ row }">{{ formatCostAmount(row.unitPrice) }}</template></el-table-column>
                <el-table-column label="金额" width="120" align="right"><template #default="{ row }">{{ formatCostAmount(row.amount) }}</template></el-table-column>
                <el-table-column prop="priceSource" label="价格来源" min-width="150" show-overflow-tooltip />
              </el-table>
              <h3>月度调价费用明细</h3>
              <el-table :data="costResultDialog.monthlyDetail.costItems || []" border stripe max-height="260">
                <el-table-column prop="lineNo" label="行号" width="70" />
                <el-table-column prop="costItemName" label="费用项" min-width="160" show-overflow-tooltip />
                <el-table-column label="基数" width="120" align="right"><template #default="{ row }">{{ formatCostAmount(row.baseAmount) }}</template></el-table-column>
                <el-table-column prop="rate" label="费率" width="100" align="right" />
                <el-table-column label="金额" width="120" align="right"><template #default="{ row }">{{ formatCostAmount(row.amount) }}</template></el-table-column>
                <el-table-column prop="calcFormula" label="计算公式" min-width="220" show-overflow-tooltip />
              </el-table>
            </div>
          </template>
          <el-alert
            v-else
            type="success"
            :closable="false"
            show-icon
            title="完整成本表按选中的保存版本打开。"
          />
        </template>
      </div>
      <template #footer><el-button @click="costResultDialog.visible = false">关闭</el-button></template>
    </el-dialog>

    <el-dialog v-model="confirmDialog.visible" title="确认报价单分类" width="460px">
      <el-form :model="confirmDialog.form" label-width="96px">
        <el-form-item label="报价场景">
          <el-select v-model="confirmDialog.form.quoteScenario" placeholder="请选择报价场景">
            <el-option v-for="item in QUOTE_SCENARIO_OPTIONS.filter((option) => option.value !== 'UNKNOWN')" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
        </el-form-item>
        <el-form-item label="事业部类型"><el-input v-model="confirmDialog.form.businessUnitType" placeholder="COMMERCIAL" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="confirmDialog.visible = false">取消</el-button>
        <el-button type="primary" :loading="confirming" @click="submitClassification">确认</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup>
import { fetchQuoteCostingWorkbench, fetchQuoteCostingPreparation, prepareQuoteCosting, fetchDrawingVerificationWorkspace } from '../api/quoteRequests'
import { useDrawingCostingContinuation } from '../composables/useDrawingCostingContinuation'
import { drawingInputChanged } from '../utils/drawingVerification'
import { useUserStore } from '../store/modules/user'
import TechnicalBomOriginals from '../components/technical-data/TechnicalBomOriginals.vue'
import { useTechnicalBomOriginals } from '../composables/useTechnicalBomOriginals'
import { fetchAuxiliaryClassifications } from '../api/auxiliaryClassification'
import { computed, h, nextTick, onMounted, onScopeDispose, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowLeft, Search, WarningFilled } from '@element-plus/icons-vue'
import { useQuoteMaterialChoices, materialChoiceLabels } from '../composables/useQuoteMaterialChoices'
import QuoteFinalSubmissionPanel from '../components/quotation/QuoteFinalSubmissionPanel.vue'
import QuoteOrderMaterialShapes from '../components/quotation/QuoteOrderMaterialShapes.vue'
import QuoteOrderBomAlternatives from '../components/quotation/QuoteOrderBomAlternatives.vue'
import TableTopScrollbar from '../components/TableTopScrollbar.vue'
import { quoteOaWorkflowLabel } from '../utils/quoteOaWorkflowLabel.js'
import DrawingVerificationPanel from '../components/quotation/DrawingVerificationPanel.vue'
import {
  confirmQuoteRequestClassification,
  fetchQuoteFinalSubmission,
  confirmQuoteFinalSubmission,
  fetchQuoteCostRun,
  fetchQuoteCostResultHistory,
  fetchQuoteMonthlyCostResultDetail,
  fetchCurrentQuoteBatchCostRun,
  fetchQuoteRequestDetail,
  fetchQuoteMaterialChoices,
  updateQuoteItemOem,
  submitQuoteProductCostRun,
  exportQuoteCostingGaps,
} from '../api/quoteRequests'
import QuoteCostingPreparationPanel from '../components/quotation/QuoteCostingPreparationPanel.vue'
import QuoteOrderCostResults from '../components/quotation/QuoteOrderCostResults.vue'
import {
  canPickCost, canResubmit, COST_SUBMISSION_REMINDER, REVIEW_REMARK_LIMIT, repricingReminder,
  requiresProductSelection, submissionCounts, useQuoteFinalSubmission, validateReviewRemark,
} from '../composables/useQuoteFinalSubmission'
import { useQuoteCostingPreparation } from '../composables/useQuoteCostingPreparation'
import { useQuoteBatchCosting } from '../composables/useQuoteBatchCosting'
import { withQuoteItemWorkflow, awaitingTechnicalReview, hasQuoteItemCostingGap, quoteItemCostStatus, quoteItemCostAmount, quoteCurrentCostSummary } from '../utils/quoteItemWorkflow'
import { rememberQuoteGap } from '../utils/quoteCostingGapEntry'
import { workflowStatusTagType } from '../utils/workflowStatus'
import {
  QUOTE_SCENARIO_OPTIONS,
  canConfirmClassification,
  formatDateTime,
  filterQuoteProducts,
  statusLabel,
  statusTagType,
} from '../utils/quoteRequestWorkbench'

const route = useRoute()
const router = useRouter()
const user = useUserStore()
const oaNo = computed(() => String(route.params.oaNo || ''))
const materials = useQuoteCostingPreparation(oaNo, {
  fetch: fetchQuoteCostingPreparation, submit: prepareQuoteCosting,
})
const { state: materialState, checks: materialChecks, error: materialError, disabled: materialDisabled, wholeLabel } = materials
const loading = ref(false)
const checking = ref(false)
const confirming = ref(false)
const actionLoadingId = ref('')
const gapExporting = ref('')
let gapExportGeneration = 0
watch(oaNo, () => { gapExportGeneration++; gapExporting.value = '' })
onScopeDispose(() => { gapExportGeneration++ })
async function exportCostingGaps(category) {
  if (gapExporting.value) return
  const generation = gapExportGeneration, number = oaNo.value
  const isCurrent = () => generation === gapExportGeneration && oaNo.value === number
  gapExporting.value = category
  try { await exportQuoteCostingGaps(number, category, { isCurrent }) }
  catch (failure) { if (isCurrent()) ElMessage.error(failure?.message || '缺口导出失败，请重试') }
  finally { if (isCurrent()) gapExporting.value = '' }
}
const detailTabs = ['items', 'material-shapes', 'bom-alternatives', 'logs']
const choiceItemId = ref(String(route.query.choiceItemId || ''))
function openChoices(tab, itemId = '') {
  choiceItemId.value = String(itemId)
  activeTab.value = tab
}
const activeTab = ref(detailTabs.includes(route.query.tab) ? route.query.tab : 'items')
watch(() => route.query.tab, value => { activeTab.value = detailTabs.includes(value) ? value : 'items' })
watch([activeTab, choiceItemId], ([value]) => {
  if (value === 'items' || value === 'logs') choiceItemId.value = ''
  if (value === (route.query.tab || 'items') && choiceItemId.value === (route.query.choiceItemId || '')) return
  router.replace({ query: { ...route.query, tab: value === 'items' ? undefined : value,
    choiceItemId: choiceItemId.value || undefined } })
})
const detail = ref({})
const bomOriginals = useTechnicalBomOriginals(user, () => (detail.value.items || []).map(row => row.id))
const oaWorkflowMessage = computed(() => detail.value.oaWorkflow?.syncError || detail.value.oaWorkflow?.reason || '')
const closedCount = computed(() => (detail.value.items || []).filter(closedVersion).length)
const allClosed = computed(() => closedCount.value > 0 && closedCount.value === detail.value.items.length)
function closedVersion(row) { return detail.value.monthClose?.lockedVersions?.[row.id] }
const oemSavingId = ref('')
const canEditOem = computed(() => detail.value.oaWorkflow?.canCost !== false &&
  user.roles.some(role => ['admin', 'bu_director', 'bu_staff'].includes(String(role).toLowerCase())))
const drawingStates = reactive({})
const { choiceSummary, choicesByItem, choiceReadError } = useQuoteMaterialChoices(detail,
  computed(() => [user.userId, user.businessUnitType, oaNo.value].join('|')), fetchQuoteMaterialChoices,
  () => batchRun.value?.active)
const productRows = computed(() => withQuoteItemWorkflow(detail.value, drawingStates, materialState.value).items
  .map(row => ({ ...row, materialChoice: choicesByItem.value.get(String(row.id)) })))
const choiceLabel = computed(() => {
  const product = productRows.value.find(row => String(row.id) === choiceItemId.value)
  return product?.materialNo || product?.sunlModel
})
const productSearch = ref('')
const filteredProductRows = computed(() => filterQuoteProducts(productRows.value, productSearch.value))

async function saveOemSelection(row, change) {
  if (oemSavingId.value || batchRun.value?.active || actionLoadingId.value || !canEditOem.value) return
  const scope = captureScope()
  oemSavingId.value = String(row.id)
  try {
    await updateQuoteItemOem(scope.oaNo, row.id, {
      oem: Boolean(row.oem), ...change,
      expectedOem: Boolean(row.oem),
      expectedAuxiliaryRequired: Boolean(row.oemAuxiliaryRequired),
      expectedToolingOverhaulIncluded: row.oemToolingOverhaulIncluded !== false,
      expectedProductRevision: row.oemProductRevision ?? 0,
    })
    if (scope.isCurrent()) {
      ElMessage.success(row.oemProductReusable
        ? '已保存，同业务单元后续新报价将按料号带出'
        : '已保存到本行，没有有效料号的产品不跨单带出')
    }
  } catch (error) {
    if (scope.isCurrent() && !error?.userNotified) ElMessage.error(error?.message || '保存 OEM 选择失败')
  } finally {
    try {
      if (scope.isCurrent()) await refreshQuoteState(false)
    } finally {
      if (scope.isCurrent()) oemSavingId.value = ''
    }
  }
}

const currentCostSummary = computed(() => quoteCurrentCostSummary(productRows.value))
const drawingReviewCount = computed(() => productRows.value.filter(isDrawingReview).length)
function isDrawingReview(row) { return row.workflow?.currentStatus === 'E_DRAWING_WAIT_REVIEW' }
const drawingContinuation = useDrawingCostingContinuation(oaNo, {
  fetchDrawing: fetchDrawingVerificationWorkspace,
  sessionKey: () => `${user.userId}:${user.businessUnitType}:${oaNo.value}`,
  resume: async options => {
    if (detail.value.oaWorkflow?.canCost === false) return
    if (options.itemId) {
      const row = detail.value.items?.find(item => String(item.id) === String(options.itemId))
      if (row) await submitSingleProductCosting(row, 'DRAWING_CONFIRMED', options.periodMonth)
    } else await submitWholeQuoteCosting(options)
  },
  onError: error => ElMessage.warning(error?.message || '图纸已确认，请按当前状态继续核算'),
})
async function onDrawingState(workspace) {
  const previous = drawingStates[workspace.itemId]
  drawingStates[workspace.itemId] = workspace
  await drawingContinuation.accept(workspace)
  if (drawingInputChanged(previous, workspace)) await refreshQuoteState(false)
}
const itemsTableRef = ref()
const showProductFields = ref(false)
function toggleProductFields() {
  showProductFields.value = !showProductFields.value
  if (!showProductFields.value) itemsTableRef.value?.setScrollLeft(0)
}
watch(productSearch, async () => {
  await nextTick()
  itemsTableRef.value?.setScrollTop(0)
})
const finalSubmission = useQuoteFinalSubmission(oaNo, { fetch: fetchQuoteFinalSubmission, submit: confirmQuoteFinalSubmission })
const { state: finalState, loading: finalLoading, sending: finalSending, error: finalError, canSubmit: canSubmitFinal,
  costsByItem: finalCosts, selected: selectedProducts, months: validMonths } = finalSubmission
const canChooseValidity = computed(() => (finalState.value?.canHandle || canResubmit(finalState.value))
  && finalState.value.validityMonths.length > 0)
function canPickRow(row) {
  const state = finalState.value
  if (submittedCost(row)) return canResubmit(state) && state.resubmittableItemIds.includes(row.id)
  return canPickCost(state, row.id)
}
function previouslySubmitted(row) { return finalState.value?.repricing?.previousItemIds.includes(row.id) }
const showValidity = computed(() => finalState.value?.validityMonths?.length > 0 ||
  finalState.value?.costs?.some(line => line.validMonth != null))
function canSelectProduct(row) {
  if (submittedCost(row)) return canPickRow(row)
  return !(finalState.value?.personalSelection || canResubmit(finalState.value)) ||
    (!row.materialChoice && finalCosts.value.get(String(row.id))?.status === 'READY')
}
function submittedCost(row) {
  const line = finalCosts.value.get(String(row.id))
  return line?.submittedDivisions == null ? null : line
}
function needsCostRecalculation(row) { return finalCosts.value.get(String(row.id))?.status === 'STALE' }
function displayCostStatus(row) { return quoteItemCostStatus(row, finalCosts.value.get(String(row.id))) }
function canRegenerateCost(row) {
  const retryOem = row.oem && row.costingWorkspace?.workspaceStatus === 'WAIT_TECH_DATA'
    && canEditOem.value && !batchRun.value?.active
  return (retryOem || finalCosts.value.get(String(row.id))?.status === 'READY')
    && detail.value.oaWorkflow?.canCost !== false
}
watch(detail, () => { if (detail.value.oaNo) finalSubmission.refresh() })
async function confirmProducts(state, products, draft) {
  const scope = state.multiDivision ? '请核对' + state.currentDivisions.join('、') + '的勾选范围。' : ''
  const next = state.nextQuoters.length ? '提交后转交给' + state.nextQuoters.join('、') + '。' : ''
  const repeat = canResubmit(state)
  const { repeated, added, remaining } = submissionCounts(state, products)
  const progress = state.personalSelection && remaining > 0 ? '提交后还有 ' + remaining + ' 款未提交。' : ''
  const counts = repeat ? `其中再次提交 ${repeated} 款，补交 ${added} 款。` : ''
  const period = state.repricing ? `采用 ${state.periodMonth} 核算的成本。` : ''
  const reminder = '本次提交 ' + products.length + ' 款产品。' + period + counts + scope + next + progress + COST_SUBMISSION_REMINDER
  const message = h('div', [
    h('div', reminder),
    h('div', { class: 'review-label' }, [
      h('strong', '评审意见'), `（必填，最多 ${REVIEW_REMARK_LIMIT} 字）`,
    ]),
  ])
  return ElMessageBox.prompt(message, repeat ? '确认再次提交成本' : '确认提交成本', {
    inputType: 'textarea', inputValue: draft, inputValidator: validateReviewRemark,
    inputPlaceholder: '请填写本次提交给 OA 的评审意见',
    confirmButtonText: repeat ? '确认再次提交' : '确认提交', cancelButtonText: '返回核对', closeOnClickModal: false,
    customClass: 'cost-review-prompt',
  }).then(({ value }) => value, () => null)
}
async function submitFinalCosts() {
  if (!canSubmitFinal.value) {
    ElMessage.warning(finalLoading.value ? '正在读取成本，请稍候' : finalError.value || finalState.value?.error || '请先完成产品核算')
    return
  }
  try {
    const state = await finalSubmission.submit(confirmProducts)
    if (!state) return
    if (canResubmit(state) && state.error) ElMessage.warning(state.error)
    else if (state.status === 'SUBMITTED') ElMessage.success('成本已提交 OA，等待审批')
    else if (state.status === 'PARTIAL') ElMessage.success('所选产品已提交 OA，其余产品仍待提交')
    else if (state.status === 'UNKNOWN' || state.status === 'PENDING') ElMessage.warning('OA 提交结果待确认，请核实原流程')
    else if (state.status === 'REJECTED' || state.status === 'NOT_SENT') ElMessage.warning(state.error || '提交未成功，请核对后重试')
    await loadDetail()
  } catch (error) { ElMessage.error(error?.message || '提交未完成，请刷新核实') }
}

const costResultDialog = reactive({
  visible: false,
  loading: false,
  detailLoading: false,
  itemId: null,
  row: null,
  data: { results: [] },
  selected: null,
  monthlyDetail: { partItems: [], costItems: [] },
})
const costResultBareCode = ref('')
watch(() => [
  oaNo.value,
  costResultDialog.visible,
  costResultDialog.itemId,
  costResultDialog.selected?.resultType === 'QUOTE_COST' ? costResultDialog.selected.versionId : null,
], async ([quote, visible, itemId, versionId], _, onCleanup) => {
  costResultBareCode.value = ''
  if (!visible || !itemId || !versionId) return
  let active = true
  onCleanup(() => { active = false })
  costResultBareCode.value = '读取中…'
  try {
    const result = await fetchQuoteCostRun(quote, itemId, { versionId })
    if (String(result?.sheet?.identity?.versionId) !== String(versionId)) throw new Error('成本版本不一致')
    if (active) costResultBareCode.value = result.sheet.header?.bareCode || ''
  } catch {
    if (active) costResultBareCode.value = '读取失败'
  }
})
const confirmDialog = reactive({ visible: false, form: { quoteScenario: '', businessUnitType: 'COMMERCIAL' } })
let electronicDrawingContinuationHandled = false

const auxiliaryStatuses = ref({})
const auxiliaryStatusError = ref(false)
let auxiliaryStatusGeneration = 0
watch(() => detail.value, async value => {
  const current = ++auxiliaryStatusGeneration
  auxiliaryStatuses.value = {}; auxiliaryStatusError.value = false
  if (!value.oaNo) return
  try {
    const statuses = await fetchAuxiliaryClassifications(value.oaNo)
    if (current === auxiliaryStatusGeneration) auxiliaryStatuses.value = Object.fromEntries(statuses.map(row => [row.oaFormItemId,row]))
  } catch { if (current === auxiliaryStatusGeneration) auxiliaryStatusError.value = true }
})

async function loadDetail() {
  if (!oaNo.value) return
  const scope = captureScope()
  const requestedOaNo = scope.oaNo
  loading.value = true
  try {
    const preparation = materials.refresh()
    const base = await fetchQuoteRequestDetail(requestedOaNo)
    if (!scope.isCurrent()) return
    detail.value = withQuoteItemWorkflow(base)
    loading.value = false
    await locateReturnRow()
    if (!scope.isCurrent()) return
    await Promise.all([preparation, loadBatchProgress()])
    if (scope.isCurrent()) await continueElectronicDrawingCosting()
  } catch (error) {
    if (!scope.isCurrent()) return
    detail.value = {}
    ElMessage.error(error?.message || '获取报价单详情失败')
  } finally {
    if (scope.isCurrent()) loading.value = false
  }
}

async function continueElectronicDrawingCosting() {
  if (electronicDrawingContinuationHandled || route.query.electronicDrawing !== 'resolved') return
  electronicDrawingContinuationHandled = true
  const scope = captureScope()
  const itemId = String(route.query.itemId || '')
  const nextQuery = { ...route.query }
  delete nextQuery.electronicDrawing
  await router.replace({ path: route.path, query: nextQuery })
  if (!itemId || !scope.isCurrent()) return
  try {
    const base = await fetchQuoteRequestDetail(scope.oaNo)
    if (!scope.isCurrent()) return
    detail.value = withQuoteItemWorkflow(base)
    const row = detail.value.items?.find((item) => String(item.id) === itemId)
    if (row?.workflow?.nextAction === 'START_COSTING') {
      ElMessage.success('电子图库 BOM 已准备，正在继续价格检查与核算')
      await submitSingleProductCosting(row, 'ELECTRONIC_DRAWING_RESOLVED')
      return
    }
    ElMessage.warning(row?.workflow?.message || '电子图库 BOM 已保存，请按当前状态继续处理')
  } catch (error) {
    if (!scope.isCurrent()) return
    ElMessage.error(error?.message || '电子图库 BOM 已保存，自动继续核算失败，请点击“核算本产品”重试')
  }
}

const { batchRun, batchSubmitting, loadBatchProgress, submitWholeQuoteCosting, captureScope } =
  useQuoteBatchCosting(oaNo, {
    fetchProgress: fetchCurrentQuoteBatchCostRun,
    submitBatch: async (_, options) => {
      const preparationOptions = options?.periodMonth ? { periodMonth: options.periodMonth } : {}
      const outcome = await materials.submit(preparationOptions)
      if (!outcome) return null
      await drawingContinuation.remember(outcome, preparationOptions)
      if (!outcome.batch) {
        ElMessage.warning(outcome.preparation.message)
        const base = await fetchQuoteRequestDetail(oaNo.value)
        detail.value = withQuoteItemWorkflow(base)
      }
      return outcome.batch
    },
    refreshDetail: async (scope) => {
      const [base] = await Promise.all([fetchQuoteRequestDetail(scope.oaNo), materials.refresh()])
      if (!scope.isCurrent()) return
      detail.value = withQuoteItemWorkflow(base)
    },
    onSubmitted: (next) => ElMessage.success(next?.message || `整单核算已提交，共 ${next?.totalCount || 0} 个产品`),
    onError: (error) => ElMessage.error(error?.message || '整单核算提交失败'),
    onFinished: (next) => {
      // 红色待选提示会随最新清单持续展示，避免把报价员的选择误报成资料缺口。
      if (next?.waitingInputCount > 0 && !next.failedCount &&
          next.waitingInputCount === choiceSummary.value.products.length) return
      if (next?.businessOutcome === 'WAITING_INPUT') {
        ElMessage.warning('整单处理结束，但产品仍在等待业务资料补齐')
      } else if (next?.businessOutcome === 'PARTIAL_SUCCESS') {
        ElMessage.warning('整单部分产品已核算，请在产品明细中查看待处理项')
      } else if (next?.status === 'FAILED') {
        ElMessage.error(next.message || '整单核算执行失败，请处理后重新发起')
      } else if (next?.status === 'PARTIAL_FAILED') {
        ElMessage.warning(next.message || '整单核算已完成，但存在失败项')
      }
    },
  })

function batchBusinessOutcomeLabel(outcome) {
  return ({
    NOT_STARTED: '未开始',
    IN_PROGRESS: '处理中',
    SUCCESS: '全部成功',
    WAITING_INPUT: '等待资料',
    PARTIAL_SUCCESS: '部分成功',
    FAILED: '失败',
    CANCELED: '已取消',
  })[outcome] || outcome || '待确认'
}

function batchStatusLabel(status) {
  return ({
    PENDING: '等待执行',
    RUNNING: '核算中',
    SUCCESS: '处理完成',
    PARTIAL_FAILED: '部分失败',
    FAILED: '执行失败',
    CANCELED: '已取消',
  })[status] || status || '未开始'
}

async function refreshQuoteState(showMessage = true) {
  const scope = captureScope()
  checking.value = true
  try {
    const preparation = materials.refresh()
    const base = await fetchQuoteRequestDetail(scope.oaNo)
    if (!scope.isCurrent()) return
    detail.value = withQuoteItemWorkflow(base)
    await Promise.all([preparation, loadBatchProgress()])
    if (scope.isCurrent() && showMessage) ElMessage.success('报价、技术资料与成本状态已刷新')
  } catch (error) {
    if (scope.isCurrent()) ElMessage.error(error?.message || '刷新产品状态失败')
  } finally {
    if (scope.isCurrent()) checking.value = false
  }
}

function goBack() { router.push('/ingest/quote-requests') }
function openConfirmDialog() {
  confirmDialog.form.quoteScenario = detail.value.quoteScenario === 'UNKNOWN' ? '' : detail.value.quoteScenario || ''
  confirmDialog.form.businessUnitType = detail.value.businessUnitType || 'COMMERCIAL'
  confirmDialog.visible = true
}
async function submitClassification() {
  if (!confirmDialog.form.quoteScenario) return ElMessage.warning('请选择报价场景')
  confirming.value = true
  try {
    await confirmQuoteRequestClassification(oaNo.value, confirmDialog.form)
    confirmDialog.visible = false
    await loadDetail()
    ElMessage.success('分类已确认')
  } catch (error) { ElMessage.error(error?.message || '确认分类失败') }
  finally { confirming.value = false }
}

async function handleRowAction(row) {
  const action = row?.workflow?.nextAction
  if (action === 'RESOLVE_ELECTRONIC_DRAWING_MATERIAL') return openElectronicDrawingResolution(row)
  if (action === 'START_COSTING') return startCosting(row)
  if (action === 'RESTART_COSTING') return restartCosting(row)
  if (action === 'RETRY_COSTING') return submitSingleProductCosting(row, 'RETRY')
  if (action === 'VIEW_COSTING_RESULT') return openCostResultHistory(row)
  if (action === 'VIEW_COSTING_PROGRESS') return openCostingWorkbench(row, { tab: 'COST_RUN' })
  if (action === 'VIEW_COSTING_GAP') return openCostingGap(row)
}
function openElectronicDrawingResolution(row) {
  const taskId = row?.electronicDrawingWorkflowId
  if (!taskId) return ElMessage.warning('电子图库处理记录尚未准备好，请重新检查后再试')
  router.push({
    path: `/ingest/quote-requests/${encodeURIComponent(oaNo.value)}/items/${encodeURIComponent(row.id)}/electronic-drawing/${encodeURIComponent(taskId)}/material-resolution`,
    query: { accountingMonth: row.electronicDrawingAccountingMonth },
  })
}
function hasHistoricalCostResult(row) {
  return Boolean(row?.confirmedCostVersionId || row?.calcAt || row?.calcStatus === '已核算')
}

async function openCostResultHistory(row) {
  costResultDialog.visible = true
  costResultDialog.loading = true
  costResultDialog.itemId = row?.id || null
  costResultDialog.row = row || null
  costResultDialog.data = { results: [] }
  costResultDialog.selected = null
  costResultDialog.monthlyDetail = { partItems: [], costItems: [] }
  try {
    const response = await fetchQuoteCostResultHistory(oaNo.value, row.id)
    const results = (response?.results || []).map((result) => ({
      ...result,
      historyKey: `${result.resultType}-${result.sourceId}`,
    }))
    costResultDialog.data = { ...response, results }
    const selected = results.find((result) => result.defaultResult) || results[0] || null
    if (selected) await selectCostResult(selected)
  } catch (error) {
    ElMessage.error(error?.message || '获取成本结果失败')
  } finally {
    costResultDialog.loading = false
  }
}

async function selectCostResult(result) {
  costResultDialog.selected = result || null
  costResultDialog.monthlyDetail = { partItems: [], costItems: [] }
  if (result?.resultType !== 'MONTHLY_REPRICE' || !result?.sourceId) return
  costResultDialog.detailLoading = true
  try {
    costResultDialog.monthlyDetail = await fetchQuoteMonthlyCostResultDetail(
      oaNo.value,
      costResultDialog.itemId,
      result.sourceId,
    ) || { partItems: [], costItems: [] }
  } catch (error) {
    ElMessage.error(error?.message || '获取月度调价明细失败')
  } finally {
    costResultDialog.detailLoading = false
  }
}

function viewCostResult(result) {
  if (result?.resultType !== 'QUOTE_COST') return selectCostResult(result)
  if (!result.versionId || !costResultDialog.row) return
  costResultDialog.selected = result
  // Every saved version opens its saved result. The latest version must not enter
  // the preparation workspace and load all current BOM/price checks first.
  openSelectedQuoteCostResult()
}

function openSelectedQuoteCostResult() {
  const selected = costResultDialog.selected
  if (!selected?.versionId || !costResultDialog.row) return
  costResultDialog.visible = false
  openCostingWorkbench(costResultDialog.row, {
    tab: 'COST_RUN',
    versionId: selected.versionId,
    historyResult: 'quote',
    historyResultKind: selected.resultTypeLabel === '报价重新核算结果' ? 'recalculation' : 'original',
  })
}

function formatCostAmount(value) {
  if (value === null || value === undefined || value === '') return '-'
  const amount = Number(value)
  return Number.isFinite(amount)
    ? amount.toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 6 })
    : value
}

function costResultStatusLabel(status) {
  return ({ HISTORY: '历史有效', SUCCESS: '核算成功', CONFIRMED: '已审批发布' })[String(status || '').toUpperCase()] || status || '-'
}

function openCostingWorkbench(row, query = {}, state) {
  router.push({
    path: `/ingest/quote-requests/${encodeURIComponent(oaNo.value)}/items/${encodeURIComponent(row.id)}/costing`,
    query: { ...query, returnItemId: row.id },
    state,
  })
}
async function startCosting(row) {
  if (row?.workflow?.nextAction !== 'START_COSTING') return ElMessage.warning('当前产品尚未具备核算条件')
  return submitSingleProductCosting(row, 'USER_REQUEST')
}
async function restartCosting(row) {
  if (row?.workflow?.nextAction !== 'RESTART_COSTING') return ElMessage.warning('当前产品无需重新核算')
  return submitSingleProductCosting(row, 'INPUT_CHANGED')
}
async function submitSingleProductCosting(row, reason, periodMonth) {
  if (closedVersion(row)) return ElMessage.warning('本产品当月成本已结账')
  if (oemSavingId.value) return
  if (actionLoadingId.value) return
  const scope = captureScope()
  actionLoadingId.value = rowActionKey(row)
  try {
    if (!row.materialNo?.trim() && row.sunlModel?.trim() && reason !== 'ELECTRONIC_DRAWING_RESOLVED') {
      const { modelBomMatch } = await fetchQuoteCostingWorkbench(scope.oaNo, row.id)
      if (!scope.isCurrent()) return
      if (modelBomMatch?.candidates?.length > 1 && !modelBomMatch.selected) {
        openCostingWorkbench(row)
        return
      }
    }
    // 电子图库自动接续沿用已经采用的技术版本，不自动认可新补录内容。
    const options = { itemId: row.id, force: false, ...(periodMonth ? { periodMonth } : {}) }
    const outcome = reason === 'ELECTRONIC_DRAWING_RESOLVED' ? null : await materials.submit(options)
    if (reason !== 'ELECTRONIC_DRAWING_RESOLVED' && !outcome) return
    if (outcome) await drawingContinuation.remember(outcome, options)
    const result = reason === 'ELECTRONIC_DRAWING_RESOLVED'
      ? await submitQuoteProductCostRun(scope.oaNo, row.id, { reason }) : outcome?.product
    if (!scope.isCurrent()) return
    if (result?.monthlyPriceNotice) ElMessage.info({ message: result.monthlyPriceNotice, duration: 6000 })
    const choice = result?.errorCode === 'MATERIAL_CHOICE_REQUIRED' ? result : outcome?.checks?.find(check =>
      String(check.oaFormItemId) === String(row.id) && check.errorCode === 'MATERIAL_CHOICE_REQUIRED')
    if (choice) {
      ElMessage.error(choice.message)
      await loadDetail()
      return
    }
    if (outcome && !result) {
      const oemGap = outcome.checks?.find(check =>
        String(check.oaFormItemId) === String(row.id) && check.errorCode === 'OEM_RATE_MISSING')
      ElMessage.warning(oemGap?.message || outcome.preparation.message)
      await loadDetail()
      return
    }
    if (result?.pipelineStatus === 'SUCCESS') {
      ElMessage.success(result.reusedSuccess ? '当前结果已是最新，无需重复核算' : '本产品核算完成')
      if (reason === 'DRAWING_CONFIRMED') { await loadDetail(); return }
      openCostingWorkbench(row, { tab: 'COST_RUN' })
      return
    }
    if (result?.pipelineStatus === 'BLOCKED') {
      ElMessage.warning(result.message || '核算资料存在缺口，请按提示处理')
      openCostingWorkbench(row, {
        tab: costingStepTab(result.currentStep, result.errorCode),
        guide: 'costing-input-gap',
      })
      return
    }
    ElMessage.error(result?.message || '本产品核算失败，请重试')
    openCostingWorkbench(row, {
      tab: costingStepTab(result?.currentStep, result?.errorCode),
      guide: 'costing-input-gap',
    })
  } catch (error) { if (scope.isCurrent()) ElMessage.error(error?.message || '本产品核算失败') }
  finally { if (scope.isCurrent()) actionLoadingId.value = '' }
}

function openCostingGap(row) {
  openCostingWorkbench(row, {
    tab: costingStepTab(
      row?.costingWorkspace?.currentStep,
      row?.costingWorkspace?.lastErrorCode,
    ),
    guide: 'costing-input-gap',
  }, rememberQuoteGap(oaNo.value, row, user))
}
function costingStepTab(step, errorCode = '') {
  const normalized = String(step || '').toUpperCase()
  if (String(errorCode || '').toUpperCase() === 'FINANCE_BASE_PRICE_MISSING') return 'PRICE_PREPARE'
  if (normalized === 'PRICE_TYPE_CONFIRMATION') return 'PRICE_TYPE_CONFIRMATION'
  if (normalized === 'PRICE_PREPARE') return 'PRICE_SOURCE_SUPPLEMENT'
  if (normalized === 'COST_RUN') return 'COST_RUN'
  return 'PRODUCT_DETAIL'
}
function rowActionKey(row) { return `row:${row?.id || ''}` }
function operationType(action) { return action === 'VIEW_COSTING_GAP' ? 'warning' : 'primary' }
function rowClassName({ row }) {
  if (isDrawingReview(row)) return 'drawing-review-row'
  return String(route.query.itemId || '') === String(row.id) ? 'return-row' : ''
}
async function locateReturnRow() {
  if (!route.query.itemId) return
  await nextTick()
  const row = detail.value.items?.find((item) => String(item.id) === String(route.query.itemId))
  if (row) itemsTableRef.value?.setCurrentRow?.(row)
}

watch(oaNo, () => {
  choiceItemId.value = ''
  productSearch.value = ''
  showProductFields.value = false
  Object.keys(drawingStates).forEach(key => delete drawingStates[key])
  electronicDrawingContinuationHandled = false
  checking.value = false
  actionLoadingId.value = ''
  oemSavingId.value = ''
  detail.value = {}
  loadDetail()
})
onMounted(loadDetail)
</script>

<style scoped>
:global(.cost-review-prompt.el-message-box) { width: min(500px, 94vw); max-width: 94vw; }
:global(.cost-review-prompt .review-label) { margin-top: 16px; color: var(--el-text-color-primary); }
:global(.cost-review-prompt .el-textarea__inner) { min-height: 96px !important; }
.oem-cell { display: flex; flex-direction: column; align-items: center; gap: 4px; }
.oem-cell .el-select { width: 64px; }
.oem-aux-label { font-size: 12px; line-height: 18px; white-space: nowrap; }
.choice-alert { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; padding: 10px 16px; border: 1px solid #f7b3ad; border-radius: 6px; background: #fff5f4; color: #912018; font-size: 13px; }
.choice-alert strong { display: inline-flex; align-items: center; gap: 6px; font-size: 14px; }
.choice-alert .el-button, .choose-material, .choice-reason, .current-cost-metric--choosing b { color: #b42318; font-weight: 600; }
.choice-alert .el-button { margin-left: 0; text-decoration: underline; text-underline-offset: 3px; }
.choice-count { margin-left: 6px; padding: 1px 6px; border-radius: 5px; color: #b42318; background: #fee4e2; font-size: 12px; line-height: 18px; }
.choice-reason { display: flex; flex-direction: column; font-size: 12px; line-height: 1.6; }
.current-cost-summary { display: flex; align-items: center; flex-wrap: wrap; gap: 10px 24px; padding: 12px 16px; border: 1px solid #e4e9f1; border-radius: 6px; background: #fff; font-size: 13px; }
.current-cost-summary__title { font-size: 14px; font-weight: 600; color: #344054; }
.current-cost-summary--error .current-cost-summary__title { color: #b42318; }
.current-cost-summary__metrics { display: flex; flex-wrap: wrap; gap: 8px 20px; }
.current-cost-metric { color: #667085; white-space: nowrap; }
.current-cost-metric b { margin-left: 4px; font-size: 14px; color: #344054; font-variant-numeric: tabular-nums; }
.current-cost-metric--success b { color: #28734d; }
.current-cost-metric--waiting b, .current-cost-metric--stale b { color: #9b651b; }
.current-cost-metric--failed b { color: #b42318; }
.current-cost-summary__note { margin-left: auto; color: #7b8495; font-size: 12px; }
.product-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 14px; margin: 4px 0 12px; }
.product-search { width: 360px; max-width: 100%; }
.product-search-count { color: #697386; font-size: 13px; font-variant-numeric: tabular-nums; }
.product-fields-toggle { margin-left: auto; }
.product-fields-toggle[aria-expanded="true"] { color: #1f66b1; border-color: #a9c8eb; background: #f6faff; }
.batch-record { margin-bottom: 0; }
.batch-record > summary { cursor: pointer; padding: 3px 0; color: #697386; font-size: 13px; }
.items-table :deep(.drawing-review-row td.el-table__cell) { background: #fff9ef; }
.quote-page {
  display: flex;
  flex-direction: column;
  gap: 10px;
  color: #2f343d;
}

.quote-page > :deep(.costing-preparation) { margin: 0; }

.page-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 18px;
  border: 1px solid #e4e9f1;
  border-radius: 8px;
  background: #ffffff;
}

.page-head h1 {
  margin: 0;
  color: #182230;
  font-size: 21px;
  font-weight: 700;
}

.quote-heading { min-width: 0; }
.quote-title-line { display: flex; align-items: baseline; flex-wrap: wrap; gap: 12px; }
.product-count { color: #697386; font-size: 13px; font-variant-numeric: tabular-nums; }
.quote-identity { display: flex; flex-wrap: wrap; gap: 4px 16px; line-height: 1.6; }
.quote-number { font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.quote-customer { color: #344054; overflow-wrap: anywhere; }
.quote-oa-status { color: #697386; white-space: nowrap; }
.quote-oa-status strong { margin-left: 3px; color: #344054; font-weight: 500; }

.page-head p {
  margin: 6px 0 0;
  color: #697386;
  font-size: 13px;
}

.page-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
  flex-shrink: 0;
}

.page-actions :deep(.el-button) { margin-left: 0; }

.batch-progress {
  padding: 16px 18px;
  border: 1px solid #d8e5f3;
  border-radius: 10px;
  background: #f6faff;
}

.batch-progress__head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
  color: #344054;
}

.batch-progress__counts {
  margin-top: 10px;
  color: #667085;
  font-size: 13px;
}

.batch-progress__error {
  margin-top: 12px;
}

.quote-base-info {
  border: 1px solid #e4e9f1;
  border-radius: 8px;
  background: #ffffff;
}

.quote-base-info > summary {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 16px;
  cursor: pointer;
  list-style: none;
  border-radius: 8px;
}
.quote-base-info > summary::-webkit-details-marker { display: none; }
.quote-base-info > summary:hover { background: #f8fafc; }
.quote-base-info > summary:focus-visible { outline: 2px solid #409eff; outline-offset: 2px; }
.base-info-title { flex-shrink: 0; font-size: 14px; font-weight: 600; }
.base-info-preview { display: flex; flex-wrap: wrap; gap: 4px 18px; color: #697386; font-size: 13px; }
.base-info-toggle { display: inline-flex; align-items: center; gap: 8px; margin-left: auto; color: #697386; font-size: 13px; white-space: nowrap; }
.base-info-toggle::after { content: ''; width: 5px; height: 5px; border-right: 1px solid currentColor; border-bottom: 1px solid currentColor; transform: rotate(45deg) translateY(-2px); }
.quote-base-info .when-open,
.quote-base-info[open] .when-closed { display: none; }
.quote-base-info[open] .when-open { display: inline; }
.quote-base-info[open] .base-info-toggle::after { transform: rotate(225deg) translate(-1px, -1px); }
.quote-summary { margin: 0 16px 16px; overflow-x: auto; }

.quote-summary :deep(.el-descriptions__label) {
  color: #667085;
  font-weight: 600;
  background: #f8fafc !important;
}

.quote-summary :deep(.el-descriptions__content) {
  color: #344054;
  overflow-wrap: anywhere;
}

.detail-tabs {
  font-size: 14px;
  line-height: 1.5;
  padding: 0 18px 18px;
  border: 1px solid #e4e9f1;
  border-radius: 8px;
  background: #ffffff;
}

.detail-tabs > :deep(.el-tabs__header) {
  margin: 0 -18px 8px;
  padding: 0 18px;
  border-bottom: 1px solid #e4e9f1;
  background: #ffffff;
}

.detail-tabs > :deep(.el-tabs__header .el-tabs__nav-wrap::after) {
  display: none;
}

.detail-tabs > :deep(.el-tabs__header .el-tabs__item) {
  height: 44px;
  padding: 0 20px;
  color: #667085;
  font-weight: 600;
}

.detail-tabs > :deep(.el-tabs__header .el-tabs__item.is-active) {
  color: #1f66b1;
}

.detail-tabs > :deep(.el-tabs__header .el-tabs__active-bar) {
  height: 2px;
  background: #2f7dcc;
}

.state-message,
.history-description {
  color: #697386;
  font-size: 12px;
}

.items-table {
  width: 100%;
  overflow: hidden;
  border-radius: 4px;
}

.items-table :deep(th.el-table__cell) {
  height: 46px;
  color: #475467;
  font-weight: 600;
  background: #f8fafc;
}

.items-table :deep(td.el-table__cell) {
  padding: 8px 0;
}

.items-table :deep(.cell) { padding-left: 6px; padding-right: 6px; overflow-wrap: anywhere; }
.product-status-tag { height: auto; min-height: 23px; max-width: 100%; padding: 2px 6px; white-space: normal; }
.product-status-tag :deep(.el-tag__content) { line-height: 1.45; }
.product-drawing { margin-top: 5px; }
.cost-unit-note { color: #697386; font-size: 11px; line-height: 1.5; font-weight: 400; }
.division-scope { color: #335a86; font-size: 13px; }
.cost-sent { color: #267250; font-size: 12px; white-space: nowrap; }
.product-cost { color: #344054; font-weight: 600; white-space: nowrap; font-variant-numeric: tabular-nums; }

.items-table :deep(.el-table__empty-text) { width: 100%; }
.table-empty-message { margin: 0; padding: 24px 16px; color: #697386; font-size: 14px; line-height: 1.6; }

.product-seq {
  font-variant-numeric: tabular-nums;
}

.state-message {
  max-width: 320px;
  margin-top: 6px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.no-action {
  color: #98a2b3;
}

.row-actions {
  display: flex;
  align-items: center;
  gap: 2px 4px;
  flex-wrap: wrap;
}

.row-actions :deep(.el-button) { margin-left: 0; max-width: 100%; white-space: normal; text-align: left; line-height: 1.45; }
.row-actions :deep(.el-button.is-link) { min-height: 22px; padding-block: 0; }

.cost-result-guide,
.cost-result-list,
.cost-result-summary {
  margin-bottom: 16px;
}

.cost-result-layout {
  min-height: 220px;
}

.cost-result-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin: 18px 0 12px;
}

.cost-result-section-head div {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.cost-result-section-head span {
  color: #697386;
  font-size: 13px;
}

.monthly-result-detail h3 {
  margin: 18px 0 10px;
  color: #344054;
  font-size: 15px;
}

.history-summary {
  margin-bottom: 20px;
}

:deep(.el-table .return-row > td) {
  background: #eef6ff !important;
}

@media (max-width: 860px) {
  .page-head {
    align-items: flex-start;
    flex-direction: column;
  }
  .page-actions { justify-content: flex-start; }
  .base-info-preview { gap: 4px 12px; }
}
</style>
