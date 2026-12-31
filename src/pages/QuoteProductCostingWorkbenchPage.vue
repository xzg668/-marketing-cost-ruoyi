<template>
  <div v-if="openingGap" class="page-head gap-entry" role="status">
    <div>
      <h1>单产品核算工作台</h1>
      <p>{{ [oaNo, openingGap.product, headerReadyForGap ? displayedPeriodMonth : openingGap.month].filter(Boolean).join(' / ') }}</p>
      <small>正在读取最新核算资料…</small>
    </div>
    <el-button :icon="ArrowLeft" @click="goBack">返回报价单</el-button>
  </div>
  <section class="costing-page" v-show="!openingGap || headerReadyForGap" :inert="openingGap ? true : undefined" v-loading="loading && !openingGap && !((readingProductBom || keepingDisplayedBom) && activeTab === 'PRODUCT_DETAIL')">
    <div v-show="!openingGap" class="page-head">
      <div>
        <h1>单产品核算工作台</h1>
        <p>{{ oaNo }} / {{ productIdentityLabel }} / 核算月份 {{ displayedPeriodMonth }}</p>
        <div class="costing-status" role="status">
          <span :class="{ 'costing-status--blocked': costingIssueVisible }">{{ costingStatusSummary }}</span>
          <el-button v-if="costingIssueVisible" link type="primary" @click="viewCostingIssue">
            {{ previousIssueResolved ? '查看说明' : hasPriceGaps ? '查看缺口' : '查看原因' }}
          </el-button>
          <el-button v-if="!historyViewMode && (materialState?.hasOrderSupplement || materialState?.hasSupplement || technicalBlockMessage)" link type="primary" @click="openProductSupplement">
            技术补录
          </el-button>
          <TechnicalBomOriginals :files="bomOriginals[itemId]" />
        </div>
        <p v-if="route.query.productFeeMonth && workbench.periodMonth && route.query.productFeeMonth !== workbench.periodMonth" class="gap-message">费用属于 {{ route.query.productFeeMonth }}，当前核算月份已变更。</p>
        <p v-if="costingNextAction" class="gap-message">{{ costingNextAction }}</p>
      </div>
      <div class="page-actions">
        <el-button @click="openQuoteDetails">报价资料</el-button>
        <el-button
          v-if="!historyViewMode"
          type="primary"
          :loading="costRunActionLoading"
          :disabled="loading || !quotationWritesAllowed || materialDisabled || feeReturnBlocked"
          @click="!feeReturnBlocked && submitProductCosting('USER_REQUEST')"
        >
          {{ productCostingActionLabel }}
        </el-button>
        <el-button v-else type="primary" plain @click="openCurrentCosting">
          进入当前核算
        </el-button>
        <el-button
          v-if="hasCostRunResult"
          type="success"
          plain
          :disabled="costRunActionLoading || costRunLoading"
          @click="openCostRunDetail()"
        >
          查看结果
        </el-button>
        <el-button :icon="ArrowLeft" @click="goBack">返回报价单</el-button>
        <el-button :icon="Refresh" :loading="loading || refreshingTabs" @click="refreshWorkbench">刷新</el-button>
      </div>
    </div>

    <el-alert v-if="pendingMaterialChoice" class="material-choice-alert" type="error" show-icon :closable="false"
      :title="`请先选择并保存${materialChoiceLabels(pendingMaterialChoice).join('、')}，再核算本产品`">
      <el-button link type="danger" @click="openMaterialChoices">去选择</el-button>
    </el-alert>

    <FinanceDirectWageEditor v-if="!historyViewMode && item.materialNo"
      :item-id="itemId" :product-code="item.materialNo" :month="displayedPeriodMonth" />

    <QuoteScrapMappingNotice
      v-if="currentDrawingWorkspace?.sourceVersionId"
      :key="[oaNo, itemId, displayedPeriodMonth, currentDrawingWorkspace.sourceVersionId, userStore.businessUnitType, userStore.userId].join('|')"
      :item-id="itemId" :month="displayedPeriodMonth" :revision="classificationRevision"
    />

    <el-alert v-if="!historyViewMode && costRunRepriceLocked" type="warning" show-icon
      :closable="false" :title="repriceLockMessage" />

    <el-drawer v-model="quoteDetailsVisible" title="报价资料" size="min(1100px, 100vw)" class="quote-details-drawer">
      <section class="section-block">
        <div class="section-head">
          <span>报价单信息</span>
          <small>{{ statusLabel('sourceType', header.sourceType) }} / {{ header.processName || header.processCode || '-' }}</small>
        </div>
        <el-descriptions class="detail-descriptions" :column="3" border>
          <el-descriptions-item label="报价单号">{{ header.oaNo || '-' }}</el-descriptions-item>
          <el-descriptions-item label="外部单号">{{ header.externalFormNo || '-' }}</el-descriptions-item>
          <el-descriptions-item label="报价场景">{{ statusLabel('quoteScenario', header.quoteScenario) }}</el-descriptions-item>
          <el-descriptions-item label="客户名称">{{ header.customer || '-' }}</el-descriptions-item>
          <el-descriptions-item label="申请日期">{{ header.applyDate || '-' }}</el-descriptions-item>
          <el-descriptions-item label="申请单位">{{ header.applicantUnit || '-' }}</el-descriptions-item>
          <el-descriptions-item label="申请部门">{{ header.applicantDept || '-' }}</el-descriptions-item>
          <el-descriptions-item label="申请处室">{{ header.applicantOffice || '-' }}</el-descriptions-item>
          <el-descriptions-item label="申请人">{{ header.applicantName || '-' }}</el-descriptions-item>
          <el-descriptions-item label="核算状态">
            <el-tag effect="plain" :type="costRunStatusTagType">
              {{ costRunWorkbenchStatusText }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="当前阻断步骤">
            {{ historyViewMode ? '-' : workflowStepLabel(workbench.workflowStatus?.currentBlockedStep) }}
          </el-descriptions-item>
          <el-descriptions-item label="最终是否招标（板换）">{{ header.boardTender === true ? '是' : header.boardTender === false ? '否' : '未填写，按否' }}</el-descriptions-item>
          <el-descriptions-item label="备注">{{ header.remark || '-' }}</el-descriptions-item>
        </el-descriptions>
      </section>

      <section class="section-block">
        <div class="section-head">
          <span>金属及基础价格</span>
        </div>
        <el-table :data="priceMatrixRows" border :show-header="false" class="price-matrix-table">
          <el-table-column prop="leftLabel" width="140" class-name="matrix-label" />
          <el-table-column min-width="180">
            <template #default="{ row }">{{ formatMoney(row.leftValue) }}</template>
          </el-table-column>
          <el-table-column prop="rightLabel" width="140" class-name="matrix-label" />
          <el-table-column min-width="180">
            <template #default="{ row }">{{ formatMoney(row.rightValue) }}</template>
          </el-table-column>
        </el-table>
      </section>

      <section class="section-block">
        <div class="section-head">
          <span>产品资料</span>
        </div>
        <el-table
          :data="currentItemRows"
          border
          stripe
          scrollbar-always-on
          row-key="id"
          class="current-item-table"
        >
          <el-table-column prop="seq" label="行号" width="72" fixed="left" />
          <el-table-column prop="materialNo" label="产品料号" min-width="160" fixed="left" show-overflow-tooltip />
          <el-table-column prop="productName" label="产品名称" min-width="160" show-overflow-tooltip />
          <el-table-column prop="sunlModel" label="三花型号" min-width="150" show-overflow-tooltip />
          <el-table-column prop="customerDrawing" label="客户图号" min-width="150" show-overflow-tooltip />
          <el-table-column prop="businessType" label="业务类型" width="120" />
          <el-table-column prop="packageType" label="包装类型" width="120" />
          <el-table-column prop="packageMethod" label="包装方式" width="130" />
          <el-table-column prop="packageComponentCode" label="包装组件" min-width="140" show-overflow-tooltip />
          <el-table-column prop="annualVolume" label="预计年用量" width="120" align="right" />
          <el-table-column prop="totalWithShip" label="含运费总价" width="120" align="right" />
          <el-table-column prop="totalNoShip" label="不含运费总价" width="130" align="right" />
          <el-table-column label="BOM 状态" width="150">
            <template #default>
              <el-tag effect="plain" :type="statusTagType('bomStatus', workbench.bomStatus?.bomStatus)">
                {{ statusLabel('bomStatus', workbench.bomStatus?.bomStatus) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="technicianName" label="技术员" width="120" />
          <template #empty>
            <el-empty description="暂无当前报价料号" />
          </template>
        </el-table>
      </section>
    </el-drawer>

    <el-dialog v-model="costingIssueDetailsVisible" :title="previousIssueResolved ? '核算状态说明' : '核算未完成'" width="min(720px, 90vw)">
      <p class="costing-issue-detail">{{ costingIssueDetail }}</p>
      <details v-if="drawingPreparation.applies && localWorkflowGuideText.includes('\n')" class="previous-costing-issue">
        <summary>本次核算缺项</summary>
        <p>{{ localWorkflowGuideText }}</p>
      </details>
      <details v-if="costingPreviousIssueDetail" class="previous-costing-issue">
        <summary>上次核算记录</summary>
        <p>{{ costingPreviousIssueDetail }}</p>
      </details>
      <template #footer>
        <el-button @click="costingIssueDetailsVisible = false">关闭</el-button>
      </template>
    </el-dialog>

    <AuxiliaryClassificationPanel v-if="!historyViewMode" ref="classificationPanel" :oa-no="oaNo" :item-id="itemId" :month="displayedPeriodMonth" :readonly="historyViewMode" :revision="classificationRevision" @classified="refreshWorkbench" />

    <DrawingVerificationPanel ref="drawingPanel" v-if="item.id && !item.oemCompressor && !historyViewMode && /^\d{4}-\d{2}$/.test(displayedPeriodMonth)" :oa-no="oaNo" :item-id="itemId"
      :accounting-month="displayedPeriodMonth" :readonly="!quotationWritesAllowed || header.oaWorkflow?.canCost === false || costRunActionLoading || hasRunningCostVersion"
      :hide-missing-hint="!!pendingTechnicalBom || presentedEffectiveBom.nodes.length > 0" @loading-change="drawingLoading = $event"
      :cost-version-id="storedCostingWorkspace.currentCostVersionId" :resolution-state="drawingResolution"
      :revision="classificationRevision" @state-change="onDrawingState" />

    <el-drawer v-model="drawingBomVisible" title="图库 BOM 与已保存的财务修正" size="90%" append-to-body destroy-on-close>
      <DrawingBomPreview v-if="drawingBomVisible && drawingBomAvailable" :oa-no="oaNo" :item-id="itemId"
        :product="item" :month="displayedPeriodMonth" :revision="drawingBomRevision" :supplement-enabled="!historyViewMode"
        :resolution-state="drawingResolution" :resolution-loading="drawingResolutionLoading" :resolution-error="drawingResolutionError" @saved="refreshAfterRecipe" />
    </el-drawer>

    <TechnicalCmsProductChoice v-if="!item.oemCompressor && !historyViewMode && hasCostRunPermission && !awaitingModelProduct && item.sunlModel && !item.materialNo"
      :item-id="itemId" :month="displayedPeriodMonth" :disabled="!quotationWritesAllowed || loading || costRunActionLoading"
      @saved="refreshWorkbench()" />

    <section v-if="awaitingModelProduct && !historyViewMode" class="section-block">
      <h3>选择型号 {{ workbench.modelBomMatch.model }} 对应的料号</h3>
      <el-table :data="workbench.modelBomMatch.candidates" row-key="materialCode" border>
        <el-table-column prop="materialCode" label="料号" />
        <el-table-column prop="name" label="品名" />
        <el-table-column prop="specification" label="规格" />
        <el-table-column prop="material" label="材质" />
        <el-table-column prop="model" label="型号" />
        <el-table-column v-if="canPrepareModel" width="110"><template #default="{ row }">
          <el-button link type="primary" :disabled="modelPreparing || !quotationWritesAllowed" @click="selectModelProduct(row.materialCode)">采用此料号</el-button>
        </template></el-table-column>
      </el-table>
    </section>

    <section v-if="!awaitingModelProduct || historyViewMode || costRunRepriceLocked" ref="workspaceRef" class="workspace-band section-block">
      <div v-if="displayedCostVersion.id" class="workspace-meta">
        <span class="workspace-version">
          <small>{{ currentCostingBlockText ? '最近成功版本' : '成本版本' }}</small>
          <strong>{{ displayedCostVersion.displayVersionNo || displayedCostVersion.versionNo || displayedCostVersion.costRunNo }}</strong>
        </span>
      </div>

      <el-tabs v-model="activeTab" class="costing-tabs" :before-leave="beforeWorkbenchTabLeave">
        <el-tab-pane v-for="(tab, index) in tabs" :key="tab.code" :name="tab.code" lazy>
          <template #label>
            <span class="tab-label">
              <span class="tab-index">{{ index + 1 }}</span>
              <span class="tab-copy">
                <span class="tab-name">{{ tab.name }}</span>
                <span class="tab-state" :class="`tab-state--${tabBadgeType(tab)}`">
                  {{ tabBadgeLabel(tab) }}
                </span>
              </span>
            </span>
          </template>

          <section v-if="isPriceSourceSupplementTab(tab.code) && !historyViewMode && technicalPriceCorrection?.items?.length" class="technical-price-correction">
            <el-alert type="warning" :closable="false" :title="`本产品有 ${technicalPriceCorrection.items.length} 项补录联动公式尚未形成可用价格，请下载核对后导入。`" />
            <p class="technical-price-correction__help">下载技术员填写的公式后，财务按联动价模板整理“联动价-部品6”和“影响因素10”两个业务 Sheet，核对公式与影响因素绑定，再预检、导入。请保留下载文件中的“补录说明”Sheet；只有导入后确认取价可用，才能继续核算。</p>
            <el-table :data="technicalPriceCorrection.items" border>
              <el-table-column prop="materialNo" label="料号" width="220" />
              <el-table-column prop="message" label="待处理原因" />
            </el-table>
            <div class="toolbar-actions">
              <el-button :disabled="!technicalPriceCorrection.canDownload" :loading="correctionDownloading" @click="downloadTechnicalFormulas">下载待修正公式</el-button>
              <el-button v-hasPermi="['price:linked-item:import']" type="primary" :disabled="!technicalPriceCorrection.canDownload" @click="openTechnicalPriceImport">导入修正结果</el-button>
            </div>
          </section>

          <div v-if="tab.code === 'PRODUCT_DETAIL' && compressorPending || isPriceSourceSupplementTab(tab.code) && compressorGap" class="action-panel">
            <div>
              <h2>OEM 压缩机整机取价</h2>
              <p>{{ item.materialNo || item.sunlModel || item.spec }} · {{ compressorGap ? '缺少整机价格，请在技术补录中填写固定不含税单价，生效后重新核算。' : '点击“核算本产品”获取整机单价，按压缩机 OEM 费率计算费用。' }}</p>
            </div>
            <el-button v-if="compressorGap && materialState?.hasSupplement" type="primary" @click="openDrawingPriceSupplement">去补录固定价</el-button>
          </div>
          <div
            v-else-if="tab.code === 'PRODUCT_DETAIL'"
            v-loading="effectiveBomPreparing"
            element-loading-text="正在生成报价物料明细"
            :inert="(readingProductBom && !keepingDisplayedBom) || undefined"
            class="product-detail-tab"
          >
            <div class="pricing-bom-summary">
              <div>
                <strong>{{ showRawDrawingPreview ? '图库明细（BOM待准备）' : showDrawingBomPreview ? '图库 BOM' : '计价 BOM' }}</strong>
                <span v-if="!showRawDrawingPreview && !showDrawingBomPreview">{{ presentedEffectiveBom.nodes.length }} 个节点</span>
              </div>
              <div class="pricing-bom-summary-status">
                <el-tag v-if="effectiveBomPreviewActive" type="warning" effect="light">
                  预览中 · 尚未保存
                </el-tag>
                <el-tag :type="keepingDisplayedBom ? 'info' : effectiveBomStateInfo.type" effect="plain">
                  {{ keepingDisplayedBom ? '正在更新 BOM' : effectiveBomStateInfo.label }}
                </el-tag>
                <span v-if="presentedEffectiveBom.alternativeSelections?.length">{{ effectiveAlternativeSummaryText }}</span>
              </div>
              <div v-if="!showDrawingBomPreview" class="toolbar-actions">
                <el-button v-if="drawingBomAvailable" type="primary" plain @click="drawingBomVisible = true">查看图库 BOM 修正</el-button>
                <el-button
                  v-if="alternativeFeatureEnabled"
                  v-hasPermi="['quote:costing:bom:alternative-select']"
                  type="warning"
                  plain
                  :loading="alternativeLoading"
                  :disabled="effectiveBomLoading || keepingDisplayedBom"
                  @click="openAlternativeDrawer"
                >
                  选择计价方案
                </el-button>
                <el-button size="small" :disabled="effectiveBomTreeData.length === 0" @click="expandBomTree">展开全部</el-button>
                <el-button size="small" :disabled="effectiveBomTreeData.length === 0" @click="collapseBomTree">收起全部</el-button>
              </div>
            </div>

            <el-alert
              v-if="isWaitingForBom() && presentedEffectiveBom.nodes.length > 0 && !effectiveBomCanPrepare(presentedEffectiveBom) && !drawingPreparation.applies"
              type="warning"
              show-icon
              :closable="false"
              class="inline-alert"
              title="本体 BOM 已展示，缺失资料请在技术补录工作台补齐；资料齐全后才能核算成本。"
            />

            <el-alert
              v-if="drawingPreparation.phase === 'WAIT_SUBMISSION'"
              type="info" show-icon :closable="false" class="inline-alert" :title="drawingPreparation.message"
            />
            <el-alert
              v-else-if="drawingPreparation.phase === 'RECALCULATE'"
              type="info" show-icon :closable="false" class="inline-alert"
              :title="!quotationWritesAllowed || materialDisabled || feeReturnBlocked ? materialState?.message || '图库料号已确认，请查看核算入口的办理条件' : `图库料号已确认。点击「${productCostingActionLabel}」检查剩余缺项。`"
            />
            <el-alert
              v-else-if="drawingPreparation.applies && (drawingPreparation.pendingImport || drawingPreparation.issues.length)"
              :type="drawingPreparation.type"
              show-icon
              :closable="false"
              class="inline-alert drawing-preparation-notice"
              :title="drawingPreparation.title"
            >
              <template #default>
                <ul v-if="drawingPreparation.issues.length" class="effective-bom-message-list">
                  <li v-for="issue in drawingPreparation.issues" :key="JSON.stringify([issue.kind, issue.sourcePath, issue.materialCode, issue.message])">
                    {{ [issue.sourcePath || issue.materialCode, issue.materialName, issue.message].filter(Boolean).join(' · ') }}
                  </li>
                </ul>
                <el-button v-if="drawingPreparation.type === 'error'" link type="primary" @click="refreshWorkbench">重新读取</el-button>
                <span v-else-if="drawingPreparation.dataIssue">{{ drawingPreparation.message }}</span>
                <span v-else-if="drawingPreparation.pendingImport && !drawingPreparation.issues.length">请点击电子图库栏的“继续处理”。</span>
              </template>
            </el-alert>
            <el-alert
              v-else-if="effectiveBomBlocked && !hierarchyRejected && !pendingTechnicalBom && !checkingBomSources && !drawingPreparation.phase && (!showDrawingBomPreview || storedCostingWorkspace.workspaceStatus === 'SYSTEM_FAILED')"
              type="error"
              show-icon
              :closable="false"
              class="inline-alert"
              title="本次计价 BOM 暂时无法生成，请处理以下数据问题。"
            >
              <template #default>
                <ul class="effective-bom-message-list">
                  <li v-for="issue in presentedEffectiveBom.blockIssues" :key="`${issue.issueCode}-${issue.materialCode}-${issue.sourcePath}`">
                    {{ issue.message || issue.issueCode }}<template v-if="issue.materialCode">（料号：{{ issue.materialCode }}）</template>
                  </li>
                </ul>
              </template>
            </el-alert>

            <el-alert
              v-if="presentedEffectiveBom.warnings.length > 0"
              type="warning"
              show-icon
              :closable="false"
              class="inline-alert"
              :title="presentedEffectiveBom.warnings.join('；')"
            />

            <DrawingBomPreview v-if="showDrawingBomPreview" :oa-no="oaNo" :item-id="itemId"
              :product="item" :month="displayedPeriodMonth" :revision="drawingBomRevision" :supplement-enabled="!historyViewMode"
              :resolution-state="drawingResolution" :resolution-loading="drawingResolutionLoading" :resolution-error="drawingResolutionError" @saved="refreshAfterRecipe" />
            <section v-else-if="showRawDrawingPreview" class="raw-drawing-preview" aria-label="已接收图库明细，计价BOM待准备">
              <p v-if="!drawingPreparation.dataIssue">尚未形成可核算的计价 BOM。请从已有结果继续准备，核对物料及下级资料。</p>
              <DrawingDetailRows :rows="currentDrawingWorkspace.sourceReceipt.rows" :max-height="380" />
            </section>
            <p v-else-if="checkingBomSources" class="empty-tip" role="status">正在读取 BOM 来源…</p>
            <el-alert v-else-if="pendingTechnicalBom && !effectiveBomLoading && !workbenchLoadError && hasProductIdentity"
              :type="pendingTechnicalBom.type" :title="pendingTechnicalBom.message" show-icon :closable="false" />
            <div v-else class="pricing-bom-designer">
              <div class="pricing-bom-tree-column">
            <div v-if="!historyViewMode && effectiveBomTreeData.length" class="bom-shape-batch">
              <el-button link type="primary" @click="openOrderMaterialShapes()">到本单多源物料形态统一调整</el-button>
            </div>
            <div class="bom-tree-panel" v-loading="effectiveBomLoading && !keepingDisplayedBom">
              <div v-if="workbenchLoadError" class="empty-tip">工作台读取失败：{{ workbenchLoadError }}</div>
              <div v-else-if="!hasProductIdentity" class="empty-tip">当前产品行无料号、型号和图号</div>
              <div v-else-if="effectiveBomTreeData.length === 0 && !effectiveBomLoading" class="empty-tip">
                <template v-if="effectiveBom.state === 'NOT_PREPARED'">
                  {{ costRunRepriceLocked ? '本产品尚无已准备的计价 BOM' : '本产品尚未生成本次计价 BOM，可先处理待办资料，再点击上方发起核算' }}
                </template>
                <template v-else>{{ effectiveBomBlocked ? '当前存在数据问题，暂时无法生成计价 BOM' : '暂无本次计价 BOM' }}</template>
              </div>
              <el-tree
                v-else
                ref="bomTreeRef"
                class="effective-bom-tree"
                :data="effectiveBomTreeData"
                :props="bomTreeProps"
                node-key="nodeKey"
                :indent="0"
                :default-expanded-keys="effectiveBomDefaultExpandedKeys"
                :expand-on-click-node="false"
                @node-click="openBomNodeDetail"
              >
                <template #default="{ data }">
                  <div
                    class="tree-node effective-tree-node"
                    :class="{
                      'effective-tree-parent': hasEffectiveBomChildren(data),
                      'effective-tree-root': isStructureRootNode(data),
                      'effective-tree-preview-change': isEffectiveBomPreviewChanged(data),
                      'multi-price-material': data.multiPriceSource,
                    }"
                  >
                    <div class="effective-node-main">

                      <span class="node-code">{{ materialIdentityLabel(data) }}</span>
                      <span class="node-name">{{ data.materialName || '' }}</span>
                      <span v-if="data.drawingUsage" class="node-qty drawing-amount">
                        图库数量 {{ data.drawingUsage.count }} × 单件计价用量 {{ data.drawingUsage.perPiece }} {{ data.drawingUsage.unit }}
                        <strong>= {{ data.qtyPerParent }} {{ data.drawingUsage.unit }}</strong>
                      </span>
                      <span v-else-if="!isStructureRootNode(data) && data.qtyPerParent != null" class="node-qty">× {{ data.qtyPerParent }}</span>
                      <el-tag
                        v-if="!isStructureRootNode(data)"
                        class="effective-shape-tag"
                        size="small"
                        :type="effectiveShapeInfo(data).type"
                        effect="light"
                        :disable-transitions="true"
                      >
                        {{ effectiveShapeInfo(data).label }}
                      </el-tag>
                      <template v-if="!historyViewMode && drawingPurchaseReviewPaths.has(data.sourceNodePath)">
                        <el-tag type="warning" size="small">疑似重复</el-tag>
                        <el-button v-if="canRemoveDrawingPurchase" link type="danger" size="small"
                          :disabled="removingDrawingPurchase" @click.stop="removeDrawingPurchase(data)">删除</el-button>
                      </template>
                      <el-button v-if="data.multiPriceSource && !historyViewMode" link type="primary"
                        @click.stop="openOrderMaterialShapes(data.materialCode)">本单统一形态</el-button>
                      <el-tag
                        v-if="effectiveAlternativeInfo(data)"
                        class="effective-alternative-tag"
                        size="small"
                        :type="effectiveAlternativeInfo(data).type"
                        effect="light"
                        :disable-transitions="true"
                      >
                        {{ effectiveAlternativeInfo(data).label }}
                      </el-tag>
                      <span v-if="hasEffectiveBomChildren(data)" class="node-child-count">
                        {{ data.children.length }} 个子项
                      </span>
                    </div>
                    <div v-if="shouldShowEffectiveNodeEvidence(data)" class="effective-node-evidence">
                      <span>规则：{{ effectiveShapeSourceText(data) }}</span>
                      <span v-if="effectiveSupplierText(data)">{{ effectiveSupplierText(data) }}</span>
                    </div>
                  </div>
                </template>
              </el-tree>
            </div>

              </div>

            </div>

            <QuoteBomAlternativeDrawer
              v-if="alternativeFeatureEnabled"
              v-model="alternativeDrawerVisible"
              :loading="alternativeLoading"
              :saving-group-key="alternativeSavingGroupKey"
              :previewing-group-key="alternativePreviewLoadingGroup"
              :summary="alternativeSummary"
              :can-select="canSelectAlternative"
              :lock-message="costRunRepriceLocked ? repriceLockMessage : ''"
              :histories="alternativeHistories"
              :history-loading-group="alternativeHistoryLoadingGroup"
              @save="saveAlternativeSelection"
              @preview="previewAlternativeSelection"
              @restore-preview="clearAlternativePreview"
              @cancel-preview="clearAlternativePreview"
              @load-history="loadAlternativeHistory"
            />
          </div>

          <DrawingMaterialProgress v-else-if="partialDrawing && partialSteps.includes(tab.code) && (isQuoteBomTab(tab.code) || !drawingPriceView)"
            :step="tab.code" :result="drawingMaterials" :loading="drawingResolutionLoading || drawingMaterialLoading"
            :error="drawingResolutionError || drawingMaterialError" :corrections="technicalPriceCorrection?.items || []"
            :can-supplement="router.getRoutes().some(item => item.path === '/collaboration/tasks')"
            @refresh="refreshDrawingMaterials" @supplement="openDrawingPriceSupplement">
            <el-button v-if="isQuoteBomTab(tab.code) && composedDrawingAwaitingRows"
              type="primary" plain :loading="effectiveBomPreparing" :disabled="!quotationWritesAllowed || effectiveBomBlocked || alternativeNeedsReview"
              @click="regenerateCurrentBom">按当前规则重新生成</el-button>
          </DrawingMaterialProgress>
          <div v-else-if="isQuoteBomTab(tab.code)" class="quote-bom-tab">
            <div class="quote-bom-toolbar">
              <div class="quote-bom-heading">
                <h2>报价物料明细</h2>
                <el-tag :type="tabBadgeType(tab)" effect="plain" size="small">{{ quoteBomWorkspaceStatusText }}</el-tag>
                <span class="quote-bom-count">{{ bomRows.length }} 条</span>
                <span v-if="alternativeFeatureEnabled && alternativeSummary.groupCount" class="quote-bom-count">
                  可替代组 {{ alternativeSummary.groupCount }} · 已选替代 {{ alternativeSummary.manualAlternativeCount ?? 0 }}
                </span>
              </div>
              <div class="toolbar-actions">
                <el-popover v-if="workbench.buildBatchId" placement="bottom-end" trigger="click" :width="340">
                  <template #reference><el-button link type="info" size="small">生成信息</el-button></template>
                  <div class="quote-bom-build-info">
                    <span>构建编号</span>
                    <code>{{ workbench.buildBatchId }}</code>
                  </div>
                </el-popover>
                <el-button
                  type="primary"
                  plain
                  :loading="effectiveBomPreparing"
                  :disabled="!quotationWritesAllowed || effectiveBomBlocked || alternativeNeedsReview"
                  @click="regenerateCurrentBom"
                >
                  按当前规则重新生成
                </el-button>
              </div>
            </div>

            <el-alert
              v-if="alternativeFeatureEnabled && alternativeReviewMessage"
              type="error"
              show-icon
              :closable="false"
              class="inline-alert alternative-review-alert"
              :title="alternativeReviewMessage"
            />

            <p v-if="tab.blockedReason" class="quote-bom-note">{{ tab.blockedReason }}</p>
            <p v-else-if="rollupDisplayRowCount > 0 || alternativeFeatureEnabled" class="quote-bom-note">
              <template v-if="rollupDisplayRowCount > 0">【】内为对应子件，不另增结算行。</template>
              <template v-if="alternativeFeatureEnabled">切换标准／替代料后，请重新生成明细。</template>
            </p>

            <TableTopScrollbar :table="workbenchTables.bom" :active="activeTab === tab.code" label="报价物料明细" />
            <el-table
              :ref="workbenchTableRefs.bom"
              :data="displayBomRows"
              border
              stripe
              scrollbar-always-on
              max-height="max(360px, calc(100vh - 320px))"
              row-key="displayKey"
              class="bom-table"
            >
              <el-table-column label="子件料号" min-width="220" fixed="left" show-overflow-tooltip>
                <template #default="{ row }"><span class="rollup-identity">{{ row.childCode || '-' }}</span></template>
              </el-table-column>
              <el-table-column label="品名" min-width="180" fixed="left" show-overflow-tooltip>
                <template #default="{ row }"><span class="rollup-identity">{{ row.childName || '-' }}</span></template>
              </el-table-column>
              <el-table-column label="规格" min-width="170" show-overflow-tooltip>
                <template #default="{ row }"><span class="rollup-identity">{{ row.childSpec || '-' }}</span></template>
              </el-table-column>
              <el-table-column label="型号" min-width="170" show-overflow-tooltip>
                <template #default="{ row }"><span class="rollup-identity">{{ row.childModel || '-' }}</span></template>
              </el-table-column>
              <el-table-column label="用量" width="140" align="right">
                <template #default="{ row }">{{ formatSnapshotDecimal(row.usageQty, 8) }}</template>
              </el-table-column>
              <el-table-column label="顶层用量" width="120" align="right">
                <template #default="{ row }">{{ formatSnapshotDecimal(row.qtyPerTop, 8) }}</template>
              </el-table-column>
              <el-table-column label="单位" width="100">
                <template #default="{ row }"><span class="rollup-identity">{{ row.unit || '-' }}</span></template>
              </el-table-column>
              <el-table-column label="材料属性" width="150" show-overflow-tooltip>
                <template #default="{ row }"><span class="rollup-identity">{{ row.materialAttribute || '-' }}</span></template>
              </el-table-column>
              <el-table-column label="形态属性" width="150" show-overflow-tooltip>
                <template #default="{ row }"><span class="rollup-identity">{{ row.shapeAttribute || '-' }}</span></template>
              </el-table-column>
              <template #empty>
                <el-empty description="暂无 BOM 行" />
              </template>
            </el-table>
          </div>

          <div v-else-if="isPriceTypeTab(tab.code)" class="price-type-tab" v-loading="priceTypeLoading || drawingMaterialLoading">
            <el-alert v-if="canReviewConfirmedFees && flatPriceTypeRows.length" :closable="false" type="info"
              title="可查看本批委外加工费的确认状态，财务确认后请重新核算。" />
            <div class="status-strip">
              <div class="metric">
                <span>BOM 行数</span>
                <strong>{{ priceTypeSummary.bomRowCount ?? '-' }}</strong>
              </div>
              <div class="metric">
                <span>采购件</span>
                <strong>{{ priceTypeSummary.normalCount ?? '-' }}</strong>
              </div>
              <div class="metric">
                <span>自制件</span>
                <strong>{{ priceTypeSummary.makePartCount ?? '-' }}</strong>
              </div>
              <div class="metric">
                <span>包装件</span>
                <strong>{{ priceTypeSummary.packageComponentCount ?? '-' }}</strong>
              </div>
              <div class="metric">
                <span>待检查来源</span>
                <strong>{{ priceTypeSummary.missingSourceCount ?? latestPriceType.gapCount ?? 0 }}</strong>
              </div>
              <div class="metric">
                <span>计价物料</span>
                <strong>{{ priceTypeSummary.priceableCount ?? latestPriceType.confirmedCount ?? 0 }}</strong>
              </div>
            </div>

            <div class="filter-bar">
              <el-radio-group v-model="priceTypeFilter" size="small">
                <el-radio-button value="ALL">全部</el-radio-button>
                <el-radio-button value="MISSING">待检查来源</el-radio-button>
                <el-radio-button value="NORMAL">采购件</el-radio-button>
                <el-radio-button value="MAKE_PART">自制件</el-radio-button>
                <el-radio-button value="PACKAGE">包装件</el-radio-button>
              </el-radio-group>
              <div class="toolbar-actions">
                <el-input
                  v-model="priceTypeKeyword"
                  clearable
                  placeholder="搜索料号 / 图号 / 品名"
                  class="search-control"
                />
                <el-button
                  :disabled="!drawingPriceView && isBlockedTab(tab)"
                  @click="openMaterialPriceTypePage"
                >
                  查看取价顺序
                </el-button>
              </div>
            </div>

            <TableTopScrollbar :table="workbenchTables.priceType" :active="activeTab === tab.code" label="取价来源" />
            <el-table :ref="workbenchTableRefs.priceType"
              :data="filteredPriceTypeRows"
              border
              stripe
              row-key="rowKey"
              scrollbar-always-on
              default-expand-all
              :tree-props="{ children: 'children' }"
              max-height="max(360px, calc(100vh - 320px))"
              class="price-type-table"
            >
              <el-table-column prop="materialCode" label="料号 / 图号" min-width="280" fixed="left" show-overflow-tooltip>
                <template #default="{ row }">
                  <span class="price-source-identity">
                    <span>{{ materialIdentityLabel(row) }}</span>
                    <span v-if="row.drawingNo" class="price-source-drawing">图号：{{ row.drawingNo }}</span>
                  </span>
                </template>
              </el-table-column>
              <el-table-column prop="materialName" label="品名" min-width="180" fixed="left" show-overflow-tooltip>
                <template #default="{ row }">{{ row.materialName || '-' }}</template>
              </el-table-column>
              <el-table-column label="对象类型" width="130">
                <template #default="{ row }">{{ row.outsourceProcessingFee ? '委外加工费' : priceTypeObjectLabel(row.objectType) }}</template>
              </el-table-column>
              <el-table-column prop="quantity" label="数量" width="110" align="right" />
              <el-table-column label="首选候选类型" width="150">
                <template #default="{ row }">
                  <el-tag :type="priceTypeTagType(row)" effect="plain">
                    {{ priceTypeDisplay(row) }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="候选来源" width="150" show-overflow-tooltip>
                <template #default="{ row }">{{ priceTypeSourceLabel(row) }}</template>
              </el-table-column>
              <el-table-column v-if="flatPriceTypeRows.some(row => row.outsourceProcessingFee)" label="委外加工费取价" min-width="285">
                <template #default="{ row }">
                  <div v-if="row.outsourceProcessingFee">
                    <div v-if="row.processingFeeUnitPrice != null">{{ canReviewConfirmedFees ? '当前候选' : '本次' }} {{ row.priceType }} {{ row.processingFeeUnitPrice }} 元/{{ row.processingFeeUnit }}</div>
                    <div v-for="option in row.processingFeeReview?.options || []" :key="`${option.type}:${option.taxBasis}`" :title="[option.supplierName, option.approval].filter(Boolean).join(' · ')">
                      {{ processingFeeSourceLabel(option.type) }} {{ option.unitPrice }} 元/{{ option.unit }}（{{ option.taxBasis === 'INCLUDED' ? '含税' : '未税' }}）
                    </div>
                    <div v-if="row.processingFeeReview?.confirmedType">已确认：{{ processingFeeSourceLabel(row.processingFeeReview.confirmedType) }}，跨月沿用</div>
                    <el-tag v-if="row.processingFeeReview?.requiresConfirmation" type="warning" effect="plain">{{ hasInquiryFee(row) ? '待确认加工费来源' : '待财务确认，暂不能核算' }}</el-tag>
                    <div v-if="!row.processingFeeReview?.confirmedType && row.nestedOutsourceProcessingFee && hasProcessingFeePriceDifference(row)">多层委外，请核对候选价格是否仅含本工序加工费</div>
                    <el-button v-if="canConfirmProcessingFee(row)" type="primary" link
                      @click="processingFeeEdit = row">{{ row.processingFeeReview.confirmedType ? '修改加工费来源' : '确认加工费来源' }}</el-button>
                  </div>
                </template>
              </el-table-column>
              <el-table-column label="状态" width="120">
                <template #default="{ row }">{{ priceTypeStatusLabel(row.typeStatus) }}</template>
              </el-table-column>
              <el-table-column prop="effectiveFrom" label="生效开始" width="120" />
              <el-table-column prop="effectiveTo" label="生效结束" width="120" />
              <el-table-column prop="message" label="原因" min-width="220" show-overflow-tooltip />
              <template #empty>
                <el-empty description="暂无取价来源结果" />
              </template>
            </el-table>
          </div>

          <div v-else-if="isPriceSourceSupplementTab(tab.code)" class="price-source-tab"
            v-loading="drawingMaterialLoading || pricePrepareLoading || autoPriceSourceChecking || costRunActionLoading"
            :element-loading-text="costRunActionLoading ? '正在检查资料并核算…' : '正在读取价格…'">
            <div class="action-panel">
              <div>
                <h2>价格源维护</h2>
                <p>{{ priceSourceSupplementText(tab) }}</p>
              </div>
              <div class="toolbar-actions">
                <el-button v-if="drawingPriceView && drawingPriceState.missing.length && router.getRoutes().some(item => item.path === '/collaboration/tasks')"
                  type="primary" plain @click="openDrawingPriceSupplement">去补录缺价</el-button>
                <el-button v-if="!historyViewMode" v-hasPermi="['cms:cost:import','cms:scrap-ref:import']"
                  :loading="scrapMappingConfirming" :disabled="!quotationWritesAllowed || isBlockedTab(tab) || autoPriceSourceChecking || pricePrepareActionLoading"
                  title="按核算月确认废料映射；下月优先采用 CMS，缺失时沿用已确认关系"
                  @click="confirmMonthScrapMappings">一键确认废料映射</el-button>
                <template v-if="exportablePriceGaps">
                  <el-button v-for="group in financeFileGroups" :key="group.label" :disabled="exportingGaps"
                    @click="exportPriceGaps(group)">导出{{ group.label }}</el-button>
                  <el-button v-if="financeGapGroups.some(group => group.label === '缺价格')"
                    v-hasPermi="['price:inquiry:import','price:inquiry:upload']" @click="openGapInquiry">去询价导入</el-button>
                </template>
                <el-button
                  v-if="drawingPriceView || !priceSourceChecked || priceSourceDetailsMissing || priceSourceCheckError || recoveryIssues.length"
                  type="primary"
                  :loading="pricePrepareActionLoading || autoPriceSourceChecking"
                  :disabled="!drawingPriceView && (!canCheckGapMaterials || isBlockedTab(tab))"
                  @click="drawingPriceView ? loadDrawingMaterials(true) : runPriceSourceCheck('价格源已重新检查', recoveryIssues.length > 0)"
                >
                  {{ pricePrepareActionLoading || autoPriceSourceChecking ? '自动检查中' : '重新检查价格源' }}
                </el-button>
                <el-button
                  v-else-if="priceSourceGapSummary.total > 0"
                  type="primary"
                  :disabled="isBlockedTab(tab)"
                  @click="openPriceSource(sourceMaintenanceGaps[0])"
                >
                  {{ isProcessingFeeConfirmationGap(sourceMaintenanceGaps[0]) ? '前往取价来源' : '去维护价格源' }}
                </el-button>
              </div>
            </div>

            <el-collapse v-if="sourceItems.length" class="price-check-details">
              <el-collapse-item :title="`查看本次取价明细（${sourceItems.length} 项）`" name="items">
                <p>展示本次检查取得的单价、数量和价格来源；未取到价格的物料保留为空，具体原因见说明。</p>
                <TableTopScrollbar :table="workbenchTables.priceCheck" :active="activeTab === tab.code" label="本次取价明细" />
                <el-table :ref="workbenchTableRefs.priceCheck" :data="sourceItems" border stripe max-height="max(360px, calc(100vh - 360px))" class="price-check-table">
                  <el-table-column prop="materialCode" label="料号" min-width="160" fixed="left" />
                  <el-table-column prop="materialName" label="物料名称" min-width="170" />
                  <el-table-column prop="quantity" label="数量" width="100" align="right" />
                  <el-table-column label="单价" width="130" align="right"><template #default="{ row }">{{ formatSnapshotDecimal(row.unitPrice, 8) }}</template></el-table-column>
                  <el-table-column label="金额" width="130" align="right"><template #default="{ row }">{{ formatSnapshotDecimal(row.amount, 8) }}</template></el-table-column>
                  <el-table-column label="价格来源" min-width="150"><template #default="{ row }">{{ ({ MONTHLY_PRICE: '月度物料取价', FIXED: '固定价', LINKED: '联动价', RANGE: '区间价' })[row.priceSource] || row.priceSource || '—' }}</template></el-table-column>
                  <el-table-column label="状态" min-width="160"><template #default="{ row }">{{ isSupplierRatioGap(row, sourceCheck.supplierPriceReviews || []) ? '供货比率待确认' : ({ READY: '已取到价格', WAIT_APPROVAL: '待审批', MISSING_PRICE: '未取到价格', FAILED: '检查失败' })[row.status] || row.status }}</template></el-table-column>
                  <el-table-column prop="message" label="说明" min-width="260" show-overflow-tooltip />
                </el-table>
              </el-collapse-item>
            </el-collapse>

            <el-alert v-if="!drawingPriceView && priceSourceCheckError" :title="priceSourceCheckError" type="error" show-icon :closable="false" class="inline-alert" />
            <el-alert v-else-if="recoveryIssues.length" type="warning" show-icon :closable="false" class="inline-alert"
              :title="recoveryIssues[0].message">
              <div v-for="(issue, index) in recoveryIssues.slice(1)" :key="index">{{ issue.message }}</div>
              <div>请按下方缺项明细补齐资料，再点击「重新检查价格源」。回收金额确定后才能生成最终价格。</div>
            </el-alert>

            <SupplierPriceReviewPanel
              :key="drawingPriceView ? drawingMaterialScope : undefined"
              :drawing="drawingPriceView ? { sourceVersionId: drawingPriceView.sourceVersionId, taskVersion: drawingPriceView.taskVersion } : undefined"
              :oa-no="oaNo"
              :item-id="itemId"
              :period-month="workbench.periodMonth"
              :reviews="sourceCheck.supplierPriceReviews || []"
              :gap-materials="sourceGaps"
              :materials="sourceCheck.supplierPriceReviewMaterials || []"
              :prepare-no="sourceCheck.oaScenario?.batch?.prepareNo || ''"
              :readonly="historyViewMode || costRunActionLoading || drawingMaterialLoading"
              :can-confirm="quotationWritesAllowed && hasCostRunPermission"
              @updated="completePriceSourceMaintenance"
              @refresh-gaps="refreshSupplierPriceSources"
            />
            <div v-if="exportablePriceGaps" class="source-gap-cards">
              <div v-for="group in financeGapGroups" :key="group.label" class="source-gap-card">
                <span>{{ group.label }}</span><strong>{{ group.count }}</strong>
              </div>
            </div>
            <div v-else-if="priceSourceGapSummary.all" class="source-gap-cards">
              <div class="source-gap-card">
                <span>待处理缺口</span>
                <strong>{{ priceSourceGapSummary.all }}</strong>
              </div>
              <div v-if="priceSourceGapSummary.fixed" class="source-gap-card">
                <span>固定采购价缺口</span>
                <strong>{{ priceSourceGapSummary.fixed }}</strong>
              </div>
              <div v-if="priceSourceGapSummary.settleFixed" class="source-gap-card">
                <span>结算固定价缺口</span>
                <strong>{{ priceSourceGapSummary.settleFixed }}</strong>
              </div>
              <div v-if="priceSourceGapSummary.settleLinked" class="source-gap-card">
                <span>结算联动价缺口</span>
                <strong>{{ priceSourceGapSummary.settleLinked }}</strong>
              </div>
              <div v-if="priceSourceGapSummary.linked" class="source-gap-card">
                <span>联动价缺口</span>
                <strong>{{ priceSourceGapSummary.linked }}</strong>
              </div>
              <div v-if="priceSourceGapSummary.range" class="source-gap-card">
                <span>区间价缺口</span>
                <strong>{{ priceSourceGapSummary.range }}</strong>
              </div>
              <div v-if="priceSourceGapSummary.ratioReview" class="source-gap-card">
                <span>供货比率待确认</span>
                <strong>{{ priceSourceGapSummary.ratioReview }}</strong>
              </div>
              <div v-if="priceSourceGapSummary.raw" class="source-gap-card">
                <span>原材料价格待处理</span>
                <strong>{{ priceSourceGapSummary.raw }}</strong>
              </div>
              <div v-if="priceSourceGapSummary.scrap" class="source-gap-card">
                <span>废料价格待处理</span>
                <strong>{{ priceSourceGapSummary.scrap }}</strong>
              </div>
              <div v-if="priceSourceGapSummary.make" class="source-gap-card">
                <span>制造件内部缺口</span>
                <strong>{{ priceSourceGapSummary.make }}</strong>
              </div>
              <div v-if="priceSourceGapSummary.scrapMapping" class="source-gap-card">
                <span>废料映射缺口</span>
                <strong>{{ priceSourceGapSummary.scrapMapping }}</strong>
              </div>
              <div v-if="priceSourceGapSummary.unresolved" class="source-gap-card">
                <span>其他未判定来源</span>
                <strong>{{ priceSourceGapSummary.unresolved }}</strong>
              </div>
            </div>

            <el-alert
              v-if="!drawingPriceView && isBlockedTab(tab)"
              type="warning"
              show-icon
              :closable="false"
              title="请先生成报价物料，再检查取价来源"
              class="inline-alert"
            />
            <el-alert
              v-else-if="!drawingPriceView && !priceSourceChecked && !recoveryIssues.length"
              type="warning"
              show-icon
              :closable="false"
              title="系统将自动检查价格源，完成后生成缺口清单"
              class="inline-alert"
            />
            <el-alert
              v-else-if="!drawingPriceView && priceSourceReady"
              type="success"
              show-icon
              :closable="false"
              title="价格源已齐全，可生成最终价格"
              class="inline-alert"
            />

            <el-alert v-for="issue in drawingPriceView?.issues || []" :key="issue" :title="issue"
              type="warning" :closable="false" class="inline-alert" />
            <section v-if="sourceMaintenanceGaps.length" class="source-gap-list" aria-label="价格源缺口">
              <div class="source-gap-list__heading">
                <strong>缺项明细</strong>
                <span>报价单 {{ oaNo }} · 核算月份 {{ displayedPeriodMonth }}</span>
              </div>
              <TableTopScrollbar :table="workbenchTables.sourceGaps" :active="activeTab === tab.code" label="价格源缺口" />
              <el-table :ref="workbenchTableRefs.sourceGaps"
                :data="sourceMaintenanceGapTree"
                row-key="gapTreeKey"
                default-expand-all
                border
                stripe
                scrollbar-always-on
                max-height="clamp(180px, 52dvh, 480px)"
                class="source-gap-table"
              >
                <el-table-column prop="gapMaterialCode" label="料号" min-width="170" fixed="left" show-overflow-tooltip>
                  <template #default="{ row }">{{ row.gapMaterialCode || row.materialCode || '-' }}</template>
                </el-table-column>
                <el-table-column prop="materialName" label="品名" min-width="180" fixed="left" show-overflow-tooltip>
                  <template #default="{ row }">{{ row.materialName || '-' }}</template>
                </el-table-column>
                <el-table-column prop="financeMaterial.model" label="型号" min-width="170" show-overflow-tooltip />
                <el-table-column prop="financeMaterial.material" label="材质" min-width="150" show-overflow-tooltip />
                <el-table-column label="价格类型" width="130">
                  <template #default="{ row }">{{ priceSourceGapTypeText(row) }}</template>
                </el-table-column>
                <el-table-column label="缺口类型" width="160" show-overflow-tooltip><template #default="{ row }">{{ isOutsourceRecoveryGap(row) ? row.displayGapType : financeGapLabel(row) || row.displayGapType || row.gapType }}</template></el-table-column>
                <el-table-column label="说明" min-width="260" show-overflow-tooltip><template #default="{ row }">{{ technicalFormulaReason(row, formulaReasons) || row.financeMaterial?.reason || row.displayMessage || row.message }}</template></el-table-column>
                <el-table-column label="建议处理" min-width="180" show-overflow-tooltip>
                  <template #default="{ row }">{{ technicalFormulaReason(row, formulaReasons) ? '财务核对并修正补录公式' : row.displayAction || priceSourceGapActionText(row) }}</template>
                </el-table-column>
                <el-table-column label="操作" width="260" fixed="right">
                  <template #default="{ row }">
                    <div v-if="!row.isGapContext" class="row-actions">
                      <template v-if="isMissingScrapMappingGap(row)">
                        <el-button link type="primary" @click="goSupplementScrapMapping(row)">
                          {{ row.reasonCode === 'OUTSOURCE_MAPPING_CONFLICT' ? '核对废料映射' : '补充废料映射' }}
                        </el-button>
                        <el-button
                          v-if="!drawingPriceView && canConfirmNoScrap(row)"
                          link
                          type="warning"
                          :loading="noScrapConfirming && currentNoScrapGap === row"
                          @click="openNoScrapConfirmDialog(row)"
                        >
                          确认无废料，按0处理
                        </el-button>
                        <el-tag v-else-if="isNoScrapConfirmed(row)" size="small" type="success" effect="plain">
                          已确认按0处理
                        </el-tag>
                      </template>
                      <span v-else-if="isOutsourceRecoveryGap(row)">{{ row.displayAction }}</span>
                      <el-button v-else link type="primary" @click="openPriceSource(row)">
                        {{ priceSourceGapButtonText(row) }}
                      </el-button>
                    </div>
                  </template>
                </el-table-column>
                <template #empty>
                  <el-empty description="暂无价格源缺口" />
                </template>
              </el-table>
            </section>
          </div>

          <div v-else-if="isPricePrepareTab(tab.code)" class="price-prepare-tab" v-loading="pricePrepareLoading">
            <div class="action-panel">
              <div>
                <h2>生成最终价格</h2>
                <p>一次生成财务基准与 OA 锁价两份明细，并自动计算材料金额差异</p>
              </div>
              <el-button
                type="primary"
                :loading="pricePrepareActionLoading"
                :disabled="!quotationWritesAllowed || isBlockedTab(tab)"
                @click="generatePricePrepare()"
              >
                生成最终价格
              </el-button>
            </div>

            <div class="status-strip price-compare-summary">
              <div class="metric">
                <span>财务 Cu 基准（元/公斤）</span>
                <strong>{{ financeCuNotSummarized ? '未汇总' : formatPrice(pricePrepare.financeCuPricePerKg) }}</strong>
              </div>
              <div class="metric">
                <span>OA 锁定 Cu（元/公斤）</span>
                <strong>{{ formatPrice(oaCuPricePerKg) }}</strong>
              </div>
              <div class="metric">
                <span>材料金额差异（OA - 财务）</span>
                <strong :class="differenceAmountClass(pricePrepareDifferenceSummary.amountDifference)">
                  {{ formatSignedMoney(pricePrepareDifferenceSummary.amountDifference) }}
                </strong>
              </div>
              <div class="metric">
                <span>差异明细</span>
                <strong>{{ pricePrepareDifferenceSummary.differentCount || 0 }} / {{ pricePrepareDifferenceSummary.totalCount || 0 }}</strong>
              </div>
            </div>

            <el-alert
              v-if="pricePrepareReady"
              type="success"
              show-icon
              :closable="false"
              title="最终价格已生成，可进入成本核算"
              class="inline-alert"
            />
            <el-alert
              v-else-if="technicalPricePreview"
              type="info"
              show-icon
              :closable="false"
              title="以下为本次试算价格。点击「核算本产品」后，系统会重新检查价格并计算成本。"
              class="inline-alert"
            />
            <el-alert
              v-else-if="oaPricePrepareReady"
              type="info"
              show-icon
              :closable="false"
              title="价格源检查已完成；点击“生成最终价格”后会自动生成财务与 OA 两份结果"
              class="inline-alert"
            />
            <el-alert
              v-else-if="pricePrepare.readiness?.message"
              type="warning"
              show-icon
              :closable="false"
              :title="pricePrepare.readiness.message"
              class="inline-alert"
            />

            <el-alert
              v-if="priceHistoryWarningText"
              type="warning"
              show-icon
              :closable="false"
              :title="priceHistoryWarningText"
              class="inline-alert"
            />

            <section v-if="boardPriceRows.length" class="section-block board-price-inputs">
              <h3>本次板换不锈钢基价</h3>
              <p>以下输入同时用于财务成本和客户铜价场景；原公式中的加工费、舍入与税价计算保持一致。</p>
              <TableTopScrollbar :table="workbenchTables.boardPrices" :active="activeTab === tab.code" label="板换不锈钢基价" />
              <el-table :ref="workbenchTableRefs.boardPrices" :data="boardPriceRows" border max-height="260">
                <el-table-column prop="materialCode" label="料号" min-width="150" />
                <el-table-column prop="grade" label="材质" width="110" />
                <el-table-column prop="value" label="含税基价" width="130" />
                <el-table-column prop="unit" label="单位" width="100" />
                <el-table-column prop="source" label="来源" min-width="150" />
                <el-table-column prop="finalTender" label="最终招标" width="100" />
                <el-table-column prop="financialMonth" label="财务来源月" width="130" />
              </el-table>
            </section>

            <el-tabs v-model="pricePrepareScenarioTab" class="price-scenario-tabs">
              <el-tab-pane label="财务基准" name="FINANCE">
                <div class="scenario-meta">
                  <span v-if="financeCuNotSummarized">财务 Cu 按各物料底稿取价，本批次未汇总</span>
                  <span v-else>Cu：{{ formatPrice(pricePrepare.financeCuPricePerKg) }} 元/公斤</span>
                  <el-popover v-if="financePrepareBatch.prepareNo" placement="bottom-end" trigger="click" :width="340">
                    <template #reference><el-button link type="info" size="small">批次信息</el-button></template>
                    <div class="quote-bom-build-info"><span>价格批次</span><code>{{ financePrepareBatch.prepareNo }}</code></div>
                  </el-popover>
                </div>
                <TableTopScrollbar :table="workbenchTables.finance" :active="activeTab === tab.code && pricePrepareScenarioTab === 'FINANCE'" label="财务基准价格" />
                <el-table :ref="workbenchTableRefs.finance" :data="financePricePrepareItems" border stripe scrollbar-always-on max-height="max(360px, calc(100vh - 360px))" class="prepare-detail-table">
                  <el-table-column prop="materialCode" label="料号 / 图号" min-width="170" fixed="left" show-overflow-tooltip>
                    <template #default="{ row }">{{ materialIdentityLabel(row) }}</template>
                  </el-table-column>
                  <el-table-column prop="materialName" label="品名" min-width="180" fixed="left" show-overflow-tooltip />
                  <el-table-column prop="itemType" label="类型" width="110" />
                  <el-table-column prop="quantity" label="数量" width="110" align="right" />
                  <el-table-column prop="unitPrice" label="单价" width="120" align="right">
                    <template #default="{ row }">{{ formatSnapshotDecimal(row.unitPrice, 8) }}</template>
                  </el-table-column>
                  <el-table-column prop="amount" label="金额" width="120" align="right">
                    <template #default="{ row }">{{ formatSnapshotDecimal(row.amount, 8) }}</template>
                  </el-table-column>
                  <el-table-column prop="priceSource" label="价格来源" min-width="160" show-overflow-tooltip />
                  <el-table-column label="价格有效性" min-width="300">
                    <template #default="{ row }">
                      <div class="price-validity-cell">
                        <el-tag v-if="isCarriedForwardPrice(row)" size="small" type="warning" effect="plain">
                          沿用历史价
                        </el-tag>
                        <span>{{ priceValidityText(row) }}</span>
                      </div>
                    </template>
                  </el-table-column>
                  <el-table-column prop="status" label="状态" width="100" />
                  <el-table-column prop="message" label="说明" min-width="220" show-overflow-tooltip />
                  <template #empty>
                    <el-empty description="暂无财务基准明细" />
                  </template>
                </el-table>
              </el-tab-pane>

              <el-tab-pane label="OA 锁价" name="OA">
                <div class="scenario-meta">
                  <span>Cu：{{ formatPrice(oaCuPricePerKg) }} 元/公斤</span>
                  <el-popover v-if="oaPrepareBatch.prepareNo || latestPrepare.prepareNo" placement="bottom-end" trigger="click" :width="340">
                    <template #reference><el-button link type="info" size="small">批次信息</el-button></template>
                    <div class="quote-bom-build-info"><span>价格批次</span><code>{{ oaPrepareBatch.prepareNo || latestPrepare.prepareNo }}</code></div>
                  </el-popover>
                </div>
                <TableTopScrollbar :table="workbenchTables.oa" :active="activeTab === tab.code && pricePrepareScenarioTab === 'OA'" label="OA锁价" />
                <el-table :ref="workbenchTableRefs.oa" :data="oaPricePrepareItems" border stripe scrollbar-always-on max-height="max(360px, calc(100vh - 360px))" class="prepare-detail-table">
                  <el-table-column prop="materialCode" label="料号 / 图号" min-width="170" fixed="left" show-overflow-tooltip>
                    <template #default="{ row }">{{ materialIdentityLabel(row) }}</template>
                  </el-table-column>
                  <el-table-column prop="materialName" label="品名" min-width="180" fixed="left" show-overflow-tooltip />
                  <el-table-column prop="itemType" label="类型" width="110" />
                  <el-table-column prop="quantity" label="数量" width="110" align="right" />
                  <el-table-column prop="unitPrice" label="单价" width="120" align="right">
                    <template #default="{ row }">{{ formatSnapshotDecimal(row.unitPrice, 8) }}</template>
                  </el-table-column>
                  <el-table-column prop="amount" label="金额" width="120" align="right">
                    <template #default="{ row }">{{ formatSnapshotDecimal(row.amount, 8) }}</template>
                  </el-table-column>
                  <el-table-column prop="priceSource" label="价格来源" min-width="160" show-overflow-tooltip />
                  <el-table-column label="价格有效性" min-width="300">
                    <template #default="{ row }">
                      <div class="price-validity-cell">
                        <el-tag v-if="isCarriedForwardPrice(row)" size="small" type="warning" effect="plain">
                          沿用历史价
                        </el-tag>
                        <span>{{ priceValidityText(row) }}</span>
                      </div>
                    </template>
                  </el-table-column>
                  <el-table-column prop="status" label="状态" width="100" />
                  <el-table-column prop="message" label="说明" min-width="220" show-overflow-tooltip />
                  <template #empty>
                    <el-empty description="暂无 OA 锁价明细" />
                  </template>
                </el-table>
              </el-tab-pane>

              <el-tab-pane label="差异对比" name="DIFFERENCE">
                <div class="scenario-meta difference-toolbar">
                  <span>同一料号按相同数量比较，差异口径为 OA - 财务</span>
                  <span class="difference-legend" aria-label="差异颜色说明"><span class="difference-positive">＋ 增加</span><span class="difference-negative">− 减少</span><span class="difference-zero">0 无差异</span></span>
                  <el-checkbox v-model="onlyDifferentPricePrepare" :disabled="differenceExporting">只看有差异</el-checkbox>
                  <el-button :loading="differenceExporting" :disabled="pricePrepareLoading || autoPriceSourceChecking || !visiblePricePrepareDifferences.length" @click="exportMaterialDifferences">导出Excel</el-button>
                </div>
                <TableTopScrollbar :table="workbenchTables.differences" :active="activeTab === tab.code && pricePrepareScenarioTab === 'DIFFERENCE'" label="材料差异对比" />
                <el-table :ref="workbenchTableRefs.differences" :data="visiblePricePrepareDifferences" border stripe scrollbar-always-on max-height="max(360px, calc(100vh - 360px))" class="prepare-detail-table">
                  <el-table-column prop="materialCode" label="料号 / 图号" min-width="160" fixed="left" show-overflow-tooltip>
                    <template #default="{ row }">{{ materialIdentityLabel(row) }}</template>
                  </el-table-column>
                  <el-table-column prop="materialName" label="品名" min-width="160" fixed="left" show-overflow-tooltip />
                  <el-table-column prop="materialModel" label="型号" min-width="175" show-overflow-tooltip />
                  <el-table-column prop="quantity" label="数量" width="90" align="right" />
                  <el-table-column prop="financeUnitPrice" label="财务单价" width="120" align="right">
                    <template #default="{ row }">{{ formatMoney(row.financeUnitPrice) }}</template>
                  </el-table-column>
                  <el-table-column prop="oaUnitPrice" label="OA 单价" width="120" align="right">
                    <template #default="{ row }">{{ formatMoney(row.oaUnitPrice) }}</template>
                  </el-table-column>
                  <el-table-column prop="unitPriceDifference" label="单价差异" width="120" align="right">
                    <template #default="{ row }"><span class="difference-value" :class="differenceAmountClass(row.unitPriceDifference)">{{ formatSignedMoney(row.unitPriceDifference) }}</span></template>
                  </el-table-column>
                  <el-table-column prop="financeAmount" label="财务金额" width="120" align="right">
                    <template #default="{ row }">{{ formatMoney(row.financeAmount) }}</template>
                  </el-table-column>
                  <el-table-column prop="oaAmount" label="OA 金额" width="120" align="right">
                    <template #default="{ row }">{{ formatMoney(row.oaAmount) }}</template>
                  </el-table-column>
                  <el-table-column prop="amountDifference" label="金额差异" width="120" align="right">
                    <template #default="{ row }"><span class="difference-value" :class="differenceAmountClass(row.amountDifference)">{{ formatSignedMoney(row.amountDifference) }}</span></template>
                  </el-table-column>
                  <el-table-column prop="differenceRate" label="差异率" width="100" align="right">
                    <template #default="{ row }"><span class="difference-value" :class="differenceAmountClass(row.differenceRate)">{{ formatPercent(row.differenceRate) }}</span></template>
                  </el-table-column>
                  <template #empty>
                    <el-empty description="暂无价格差异" />
                  </template>
                </el-table>
              </el-tab-pane>
            </el-tabs>

            <div v-if="pricePrepareGaps.length" class="subsection-head">
              <strong>价格生成缺口</strong>
              <span>{{ pricePrepareGaps.length }} 条待处理事项</span>
            </div>
            <TableTopScrollbar v-if="pricePrepareGaps.length" :table="workbenchTables.priceGaps" :active="activeTab === tab.code" label="价格生成缺口" />
            <el-table :ref="workbenchTableRefs.priceGaps" v-if="pricePrepareGaps.length" :data="pricePrepareGaps" border stripe scrollbar-always-on max-height="280" class="gap-table">
              <el-table-column prop="materialCode" label="来源料号" min-width="160" fixed="left" show-overflow-tooltip />
              <el-table-column prop="gapMaterialCode" label="缺口料号" min-width="160" show-overflow-tooltip />
              <el-table-column label="缺口类型" width="130"><template #default="{ row }">{{ row.displayGapType || row.gapType }}</template></el-table-column>
              <el-table-column label="处理动作" width="180"><template #default="{ row }">{{ row.displayAction || row.actionType }}</template></el-table-column>
              <el-table-column prop="actionTarget" label="处理入口" min-width="160" show-overflow-tooltip />
              <el-table-column prop="oaPushStatus" label="OA 状态" width="120" />
              <el-table-column label="说明" min-width="260" show-overflow-tooltip><template #default="{ row }">{{ row.displayMessage || row.message }}</template></el-table-column>
              <template #empty>
                <el-empty description="暂无价格生成缺口" />
              </template>
            </el-table>
          </div>

          <div v-else-if="isCostRunTab(tab.code)" class="cost-run-tab" v-loading="costRunLoading">
            <div class="action-panel">
              <div>
                <h2>{{ historyViewMode ? historyResultLabel : '成本核算' }}</h2>
                <p>{{ historyViewMode ? '按保存时的成本版本展示，不重新读取当前 BOM、价格或费率。' : costRunBlockingText }}</p>
              </div>
              <div v-if="!trialMode" class="toolbar-actions">
                <el-button
                  v-if="!historyViewMode"
                  type="primary"
                  :loading="costRunActionLoading"
                  :disabled="loading || !quotationWritesAllowed || materialDisabled || feeReturnBlocked"
                  @click="!feeReturnBlocked && submitProductCosting('USER_REQUEST')"
                >
                  {{ productCostingActionLabel }}
                </el-button>
                <el-button
                  :disabled="!hasCostRunResult"
                  @click="openCostRunDetail()"
                >
                  查看完整成本表
                </el-button>
                <el-button
                  :loading="costRunActionLoading"
                  :disabled="!displayedCostVersion.id"
                  @click="exportCostRun"
                >
                  导出 XLSX
                </el-button>
              </div>
            </div>

            <div v-if="!historyViewMode" class="condition-list">
              <el-tag :type="canStartCostRun ? 'success' : 'warning'" effect="plain">
                {{ auxiliaryClassificationNotice?.label || (canStartCostRun ? '可以核算' : '暂不可核算') }}
              </el-tag>
              <el-tag type="info" effect="plain">
                核算成功后自动生成正式版本
              </el-tag>
              <el-tag
                v-if="displayedCostVersion.dataQualityStatus"
                :type="displayedCostVersion.dataQualityStatus === 'COMPLETE' ? 'success' : 'warning'"
                effect="plain"
              >
                数据质量：{{ displayedCostVersion.dataQualityStatus === 'COMPLETE' ? '完整' : '有警告' }}
              </el-tag>
              <el-tag
                v-for="reason in costRunConditionReasons"
                :key="reason"
                type="danger"
                effect="plain"
              >
                {{ reason }}
              </el-tag>
            </div>

            <el-alert
              v-if="costRunError"
              class="inline-alert"
              type="error"
              show-icon
              :closable="false"
              :title="costRunError"
            />

            <el-alert
              v-if="displayedCostVersion.dataQualityStatus === 'WARNING'"
              class="inline-alert"
              type="warning"
              show-icon
              :closable="false"
              :title="`成本结果有 ${displayedCostVersion.dataQualityWarningCount || 0} 项需关注，请查看说明`"
            >
              <details v-if="displayedCostVersion.dataQualitySummary" :key="displayedCostVersion.id" class="quality-details">
                <summary>查看说明</summary>
                <p>{{ displayedCostVersion.dataQualitySummary }}</p>
              </details>
            </el-alert>

            <el-alert
              v-if="!historyViewMode && hasRunningCostVersion"
              class="inline-alert"
              type="warning"
              show-icon
              :closable="false"
              title="存在旧的未完成试算，请重新核算生成成功版本"
            />

            <el-button v-if="costRun.sheet && !trialMode" size="small" @click="openSavedPricingBom">查看本版本计价树</el-button>
            <el-dialog v-model="savedPricingBomVisible" title="本版本计价树（只读）" width="85%">
              <el-tree :data="savedPricingBomTree" node-key="nodeKey" default-expand-all :props="bomTreeProps">
                <template #default="{ data }">
                  <span :class="{ 'multi-price-material': data.multiPriceSource }">{{ data.materialCode }} {{ data.materialName }} × {{ data.qtyPerTop }} · {{ effectiveShapeInfo(data).label }}</span>
                </template>
              </el-tree>
            </el-dialog>
            <TableTopScrollbar v-if="costRun.sheet" class="cost-sheet-top-scroll" :table="workbenchTables.sheet" :active="activeTab === tab.code" label="成本一览表" viewport-selector=".jjb-scroll" content-selector=".jjb-table" />
            <JjbSheet :ref="workbenchTableRefs.sheet" v-if="costRun.sheet" :sheet="costRun.sheet"
              :can-supplement-fees="(quotationWritesAllowed || historyViewMode) && costRun.sheet.identity?.pricingMonth === displayedPeriodMonth
                && String(costRun.sheet.identity?.oaFormItemId) === itemId && costRun.sheet.identity?.oaNo === oaNo"
              :can-edit-shape="canSelectAlternative && !historyViewMode"
              @trial-mode="trialMode = $event" @trace="openSheetTrace" @edit-shape="editShapeFromSheet" />

            <div class="subsection-head"><strong>成本版本</strong><span>{{ costRunVersions.length }} 条</span><span v-if="trialMode">以下均为正式核算结果，切换版本将清除本次试算。</span></div>
            <TableTopScrollbar :table="workbenchTables.versions" :active="activeTab === tab.code" label="成本版本" />
            <el-table :ref="workbenchTableRefs.versions"
              :data="costRunVersions"
              border
              stripe
              scrollbar-always-on
              row-key="id"
              :row-class-name="costVersionRowClass"
              max-height="max(280px, calc(100vh - 360px))"
              class="cost-version-table"
            >
              <el-table-column prop="displayVersionNo" label="成本版本" min-width="190" fixed="left" show-overflow-tooltip>
                <template #default="{ row }">
                  <div class="version-cell">
                    <div class="version-title-line">
                      <strong :title="row.costRunNo || ''">{{ row.displayVersionNo || row.versionNo || row.costRunNo || '-' }}</strong>
                      <el-tag v-if="row.id === selectedCostRunVersionId" size="small" type="primary" effect="plain">
                        当前展示
                      </el-tag>
                    </div>
                  </div>
                </template>
              </el-table-column>
              <el-table-column label="状态" width="120">
                <template #default="{ row }">
                  <el-tag effect="plain" :type="costVersionStatusTagType(row)">
                    {{ row.displayStatus || costVersionStatusText(row) }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="最终成本" width="130" align="right">
                <template #default="{ row }">{{ typeof row.finalQuoteAmount === 'string' ? savedMoney(row.finalQuoteAmount) : '历史未记录' }}</template>
              </el-table-column>
              <el-table-column prop="partItemCount" label="部品行数" width="100" align="right" />
              <el-table-column prop="costItemCount" label="费用项数" width="100" align="right" />
              <el-table-column label="核算完成时间" min-width="170">
                <template #default="{ row }">{{ formatDateTime(row.trialFinishedAt) }}</template>
              </el-table-column>
              <el-table-column label="版本完成时间" min-width="170">
                <template #default="{ row }">{{ formatDateTime(row.confirmedAt) }}</template>
              </el-table-column>
              <el-table-column prop="confirmedBy" label="核算人" width="110" show-overflow-tooltip>
                <template #default="{ row }">{{ row.confirmedBy || '-' }}</template>
              </el-table-column>
              <el-table-column label="操作" width="390" fixed="right">
                <template #default="{ row }">
                  <div class="row-actions">
                    <el-button
                      link
                      type="primary"
                      :loading="costRunLoading && row.id === selectedCostRunVersionId"
                      :disabled="row.id === selectedCostRunVersionId"
                      @click="selectCostRunVersion(row)"
                    >
                      查看本版本
                    </el-button>
                    <el-button
                      v-if="!trialMode"
                      link
                      type="primary"
                      :disabled="!row.canViewSheet"
                      @click="openCostRunDetail(row)"
                    >
                      查看一览表
                    </el-button>
                    <el-button
                      v-if="!trialMode"
                      link
                      type="primary"
                      :disabled="!row.canViewTrace"
                      @click="openCostRunTrace(row)"
                    >
                      核算底稿
                    </el-button>
                    <el-button
                      v-if="!trialMode"
                      link
                      type="primary"
                      :loading="costRunActionLoading"
                      :disabled="!row.id"
                      @click="exportCostRun(row)"
                    >
                      导出 XLSX
                    </el-button>
                  </div>
                </template>
              </el-table-column>
              <template #empty>
                <el-empty description="暂无成本核算版本，请先开始核算" />
              </template>
            </el-table>

          </div>
        </el-tab-pane>
      </el-tabs>
    </section>

    <el-dialog v-model="noScrapConfirmDialogVisible" title="确认无废料，按0处理" width="560px">
      <el-alert
        class="no-scrap-impact-alert"
        type="warning"
        show-icon
        :closable="false"
        title="确认后该料号在当前核算月份废料抵扣按 0 处理，系统会自动重新检查价格源。"
      />
      <el-descriptions :column="1" border class="no-scrap-context">
        <el-descriptions-item label="OA单号">{{ noScrapConfirmContext.oaNo || '-' }}</el-descriptions-item>
        <el-descriptions-item label="顶层产品">{{ noScrapConfirmContext.topProductCode || '-' }}</el-descriptions-item>
        <el-descriptions-item label="子项料号">{{ noScrapConfirmContext.materialNo || '-' }}</el-descriptions-item>
        <el-descriptions-item label="业务单元">{{ noScrapConfirmContext.businessUnitType || '-' }}</el-descriptions-item>
        <el-descriptions-item label="核算月份">{{ noScrapConfirmContext.periodMonth || '-' }}</el-descriptions-item>
      </el-descriptions>
      <el-form :model="noScrapConfirmForm" label-width="86px">
        <el-form-item label="确认原因" required>
          <el-input
            v-model="noScrapConfirmForm.confirmReason"
            type="textarea"
            :rows="4"
            maxlength="200"
            show-word-limit
            placeholder="请输入确认原因"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="noScrapConfirmDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="noScrapConfirming" @click="submitNoScrapConfirm">
          确认按0处理
        </el-button>
      </template>
    </el-dialog>

    <CostRunTraceDrawer
      v-model="traceDrawerVisible"
      :cost-run-no="traceVersion?.costRunNo || ''"
      :saved-sheet="costRun.sheet"
      :initial-trace="traceVersion?.initialTrace || null"
      :version-no="traceVersion?.displayVersionNo || traceVersion?.versionNo || ''"
      @cost-saved="showSavedLaborCost"
    />

    <BomNodeDetailDrawer v-model="bomNodeDrawerVisible" :node="selectedBomNode" />
    <MaterialSpecialPricePanel v-if="processingFeeEdit" :processing-fee="processingFeeEdit"
      :quote="{ oaNo, itemId, periodMonth: workbench.periodMonth, bomBuildBatchId: priceType.bomBuildBatchId }"
      @saved="onProcessingFeeSaved" @closed="processingFeeEdit = null" />
  </section>
</template>

<script setup>
import FinanceDirectWageEditor from '../components/FinanceDirectWageEditor.vue'
import { useQuoteMaterialChoices, materialChoiceLabels } from '../composables/useQuoteMaterialChoices'
import { costingGapMessage, takeQuoteGap } from '../utils/quoteCostingGapEntry'
import { checkTechnicalDataSources } from '../api/technicalDataTasks'
import { fetchQuoteCostingPreparation, prepareQuoteCosting, fetchDrawingVerificationWorkspace, fetchElectronicDrawingMaterialResolution } from '../api/quoteRequests'
import { acceptedDrawingInputs, checkedDrawingSteps, drawingPriceProgress, drawingCodeIssueResolved, drawingFormatNotice, drawingPreparationView, currentDrawingPublished, hasCurrentDrawingSource } from '../utils/drawingPreparation'
import { drawingInputChanged } from '../utils/drawingVerification'
import DrawingDetailRows from '../components/quotation/DrawingDetailRows.vue'
import { useDrawingCostingContinuation } from '../composables/useDrawingCostingContinuation'
import { useQuoteCostingPreparation } from '../composables/useQuoteCostingPreparation'
import { currentSupplementWorkspace, productSupplement, currentPriceGaps, currentPriceGapCount, technicalPriceCorrectionHint, technicalFormulaReason, priceGapLabel, isMaterialLinkageGap } from '../utils/technicalDataGaps'
import TechnicalCmsProductChoice from '../components/technical-data/TechnicalCmsProductChoice.vue'
import AuxiliaryClassificationPanel from '../components/technical-data/AuxiliaryClassificationPanel.vue'
import DrawingVerificationPanel from '../components/quotation/DrawingVerificationPanel.vue'
import DrawingMaterialProgress from '../components/quotation/DrawingMaterialProgress.vue'
import QuoteScrapMappingNotice from '../components/quotation/QuoteScrapMappingNotice.vue'
import { fetchQuoteDrawingMaterials } from '../api/technicalDataTasks'
import DrawingBomPreview from '../components/quotation/DrawingBomPreview.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowReactive, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowLeft, Refresh } from '@element-plus/icons-vue'
import BomNodeDetailDrawer from '../components/BomNodeDetailDrawer.vue'
import BasePagination from '../components/BasePagination.vue'
import CostRunTraceDrawer from '../components/CostRunTraceDrawer.vue'
import { feeActorKey, takeFeeCostingClick } from '../utils/quoteProductFeeEntry'
import JjbSheet from '../components/JjbSheet.vue'
import MaterialSpecialPricePanel from '../components/MaterialSpecialPricePanel.vue'
import { savedMoney } from '../utils/jjbSheet'
import QuoteBomAlternativeDrawer from '../components/QuoteBomAlternativeDrawer.vue'
import TableTopScrollbar from '../components/TableTopScrollbar.vue'
import { useUserStore } from '../store/modules/user'
import TechnicalBomOriginals from '../components/technical-data/TechnicalBomOriginals.vue'
import { useTechnicalBomOriginals } from '../composables/useTechnicalBomOriginals'
import {
  confirmQuoteScrapMappings,
  fetchQuoteGapMaterials,
  exportQuoteCostRunVersion,
  fetchQuoteBomAlternativeGroups,
  fetchQuoteBomAlternativeFeatureStatus,
  fetchQuoteBomAlternativeHistory,
  fetchQuoteCostRun,
  fetchQuoteCostingWorkbench,
  fetchQuoteRequestDetail,
  fetchQuoteMaterialChoices,
  prepareQuoteModelProduct,
  fetchQuoteEffectiveBom,
  removeQuoteDrawingPurchase,
  fetchQuotePricePrepare,
  fetchQuotePriceTypeRecognition,
  generateQuotePricePrepare,
  prepareQuoteEffectiveBomCosting,
  previewQuoteEffectiveBomAlternative,
  selectQuoteBomAlternative,
  fetchSavedPricingBom,
  submitQuoteProductCostRun,
} from '../api/quoteRequests'
import { downloadAuthenticatedBlob } from '../utils/auxiliaryClassification'
import { confirmPricePrepareNoScrap } from '../api/pricePrepare'
import {
  alternativeErrorMessage,
  alternativeReviewWarning,
  alternativeSelectionDisabled,
  canSelectQuoteBomAlternative,
  formatAlternativeRebuildSummary,
} from '../utils/quoteBomAlternativeUtils'
import { expandQuoteBomDisplayRows, buildPriceSourceDisplayRows } from '../utils/quoteCostingBomRows'
import {
  buildQuoteEffectiveBomTree,
  effectiveAlternativeNodeMeta,
  usesTechnicalBom,
  canPrepareTechnicalBom,
  technicalBomWait,
  effectiveBomCanPrepare,
  costingBomMatchesPreparedBuild,
  effectiveBomStateMeta,
  effectiveShapeMeta,
  effectiveShapeSourceLabel,
  effectiveNodeEvidenceVisible,
  effectiveSupplierEvidence,
  emptyQuoteEffectiveBom,
  normalizeQuoteEffectiveBom,
  workbenchCanLoadPriceType,
  workbenchHasCurrentCostingBom,
  isEffectiveBomNotPreparedError,
} from '../utils/quoteEffectiveBom'
import { formatDateTime, statusLabel, statusTagType, currentCostingBlockLabel, oemRateGapMessage, boardPricingRows } from '../utils/quoteRequestWorkbench'
import {
  countCarriedForwardPrices,
  isCarriedForwardPrice,
  priceValidityText,
} from '../utils/pricePrepareDisplay'
import {
  differenceAmountClass,
  formatSnapshotDecimal,
} from './quoteCuCostingUtils'

import { materialIdentityLabel } from '../utils/technicalDataPrice'
import { materialDifferenceWorkbook, materialDifferenceFilename } from '../utils/materialDifferenceExport'
import { saveWorkbook } from '../utils/workbookTransfer'
import SupplierPriceReviewPanel from '../components/SupplierPriceReviewPanel.vue'
import { isOutsourceRecoveryGap, isSupplierRatioGap, isMissingScrapMappingGap, priceSourceGapKind, summarizePriceSourceGaps, buildPriceSourceGapTree } from '../utils/priceSourceGaps'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()

const oaNo = computed(() => String(route.params.oaNo || ''))
const itemId = computed(() => String(route.params.itemId || ''))
const historyVersionId = computed(() => {
  const value = Number(route.query.versionId)
  return Number.isInteger(value) && value > 0 ? value : null
})
const historyViewMode = computed(() => route.query.historyResult === 'quote' && Boolean(historyVersionId.value))
// 返回报价单时路由会先清空产品编号，停止产品范围的资料查询。
const preparationOaNo = computed(() => !historyViewMode.value && itemId.value ? oaNo.value : '')
const materials = useQuoteCostingPreparation(preparationOaNo, {
  fetch: (number) => fetchQuoteCostingPreparation(number, { itemId: Number(itemId.value) }),
  submit: prepareQuoteCosting,
}, computed(() => `${preparationOaNo.value}:${itemId.value}`), { refreshOnScopeChange: false })
const { state: materialState, checks: materialChecks, error: materialError, disabled: materialDisabled } = materials
const drawingContinuation = useDrawingCostingContinuation(computed(() => `${oaNo.value}:${itemId.value}:${historyVersionId.value || ''}`), {
  fetchDrawing: (_, productId, month) => fetchDrawingVerificationWorkspace(oaNo.value, productId, month),
  sessionKey: () => `${userStore.userId}:${userStore.businessUnitType}:${oaNo.value}:${itemId.value}:${historyVersionId.value || ''}`,
  resume: () => submitProductCosting('DRAWING_CONFIRMED'),
  onError: error => ElMessage.warning(error?.message || '图纸已确认，请按当前状态继续核算'),
})
let drawingRevision = 0
const drawingWorkspace = ref(null)
const drawingPanel = ref(null)
async function refreshAfterRecipe() {
  // 保存产生新来源，先由图库栏刷新版本，再让 onDrawingState 按原有流程更新各步。
  drawingBomVisible.value = false
  await drawingPanel.value?.refresh()
}
const drawingLoading = ref(false)
async function onDrawingState(workspace) {
  const previous = drawingWorkspace.value
  drawingWorkspace.value = workspace
  const changed = drawingInputChanged(previous, workspace)
  if (quotationWritesAllowed.value && !route.query.productFeeMonth) await drawingContinuation.accept(workspace)
  if (!changed) return
  const shown = workbench.value
  // 成本页已读取这版已发布的图库 BOM，其他步骤在打开时读取。
  if (isCostRunTab(activeTab.value) && inputTabsNeedRefresh.value && currentDrawingPublished(workspace)
      && shown.costingWorkspace?.workspaceStatus === 'SUCCESS'
      && shown.header?.oaNo === workspace.oaNo && String(shown.item?.id) === String(workspace.itemId)
      && shown.periodMonth === workspace.accountingMonth && shown.bomStatus?.bomSource === 'ELECTRONIC_DRAWING_BOM'
      && shown.bomStatus.syncBatchId === `SUPPLEMENT_VERSION:${workspace.sourceVersionId}`) return
  drawingRevision++
  if (previous.current.localTaskId !== workspace.current.localTaskId || hierarchyRejected.value) {
    activeTab.value = 'PRODUCT_DETAIL'
    drawingBomVisible.value = false
    clearEffectiveBom()
    resetCurrentInputTabs()
    resetCostRunResult()
    priceSourceCheckError.value = ''
  }
  await refreshWorkbench()
}
// 历史入口同时承载首次报价和后续重新核算，必须把两类结果明确区分，避免用户误认版本。
const historyResultLabel = computed(() => (
  route.query.historyResultKind === 'recalculation' ? '报价重新核算结果' : '原报价结果'
))
const classificationPanel = ref(null)
const classificationRevision = ref(0)
const loading = ref(false)
const readingProductBom = ref(false)
const keepingDisplayedBom = ref(false)
const priceTypeDeferred = ref(false)
const refreshingTabs = ref(false)
const activeTab = ref('PRODUCT_DETAIL')
const quoteDetailsVisible = ref(false)
async function openQuoteDetails() {
  if (historyViewMode.value) {
    const no = oaNo.value, id = itemId.value, version = historyVersionId.value
    const current = () => no === oaNo.value && id === itemId.value && version === historyVersionId.value
    try {
      const quote = await fetchQuoteRequestDetail(no)
      if (!current()) return
      const product = quote.items?.find(row => String(row.id) === id)
      if (!product) throw new Error('报价资料中未找到本产品')
      workbench.value = { header: quote, item: product, bomStatus: product.bomStatus }
    } catch (error) {
      if (current()) ElMessage.error(error?.message || '读取报价资料失败')
      return
    }
  }
  quoteDetailsVisible.value = true
}
const costingIssueDetailsVisible = ref(false)
const workspaceRef = ref(null)
const bomTreeRef = ref(null)
const effectiveBom = ref(emptyQuoteEffectiveBom())
const effectiveBomPreview = ref(null)
const effectiveBomLoading = ref(false)
const effectiveBomPreparing = ref(false)
const bomNodeDrawerVisible = ref(false)
const selectedBomNode = ref(null)
const alternativeDrawerVisible = ref(false)
const alternativeFeatureEnabled = ref(false)
const alternativeLoading = ref(false)
const alternativeSavingGroupKey = ref('')
const alternativePreviewLoadingGroup = ref('')
let alternativePreviewRequestId = 0
const alternativeHistoryLoadingGroup = ref('')
const alternativeHistories = ref({})
const alternativeSummary = ref(emptyAlternativeSummary())
const priceTypeLoading = ref(false)
const priceType = ref(emptyPriceTypeResponse())
const processingFeeEdit = ref(null)
function hasInquiryFee(row) {
  return row.processingFeeReview?.options?.some(option => option.type === 'INQUIRY_FIXED' && option.inquiryRuleId)
}
function canConfirmProcessingFee(row) {
  if (drawingPriceView.value || !quotationWritesAllowed.value || !row.materialCode || !row.priceOrgCode || !row.processingFeeReview) return false
  return userStore.permissions.includes('*:*:*') || userStore.permissions.includes('base:material-price-type:edit')
    || (hasCostRunPermission.value && header.value?.oaWorkflow?.canCost !== false && hasInquiryFee(row))
}
async function onProcessingFeeSaved() {
  await Promise.all([loadPriceType(), loadPricePrepare(false)])
}
const priceTypeFilter = ref('ALL')
const priceTypeKeyword = ref('')
const pricePrepareLoading = ref(false)
const pricePrepareActionLoading = ref(false)
const pricePrepareScenarioTab = ref('FINANCE')
const onlyDifferentPricePrepare = ref(true)
const differenceExporting = ref(false)
let differenceExportDisposed = false
onBeforeUnmount(() => { differenceExportDisposed = true })
async function exportMaterialDifferences() {
  if (differenceExporting.value || !visiblePricePrepareDifferences.value.length) return
  const current = pricePrepare.value
  const owner = `${oaNo.value}|${itemId.value}|${workbench.value.periodMonth}|${userStore.userId}|${userStore.businessUnitType}`
  const onlyDifferent = onlyDifferentPricePrepare.value
  differenceExporting.value = true
  try {
    const XLSX = await import('xlsx')
    if (differenceExportDisposed || current !== pricePrepare.value || owner !== `${oaNo.value}|${itemId.value}|${workbench.value.periodMonth}|${userStore.userId}|${userStore.businessUnitType}`) return
    const data = { ...current, oaNo: oaNo.value, topProductCode: costingProductCode.value, periodMonth: workbench.value.periodMonth }
    saveWorkbook(XLSX, materialDifferenceWorkbook(XLSX, data, { onlyDifferent }), materialDifferenceFilename(data))
    ElMessage.success(`已导出 ${visiblePricePrepareDifferences.value.length} 条材料对比明细`)
  } catch (error) {
    ElMessage.error(error?.message || '材料差异导出失败，请重试')
  } finally { differenceExporting.value = false }
}

const autoPriceSourceChecking = ref(false)
const priceSourceCheckError = ref('')
const returnPriceSourceRefreshing = ref(false)
const autoPriceSourceCheckedKey = ref('')
const noScrapConfirmDialogVisible = ref(false)
const noScrapConfirming = ref(false)
const currentNoScrapGap = ref(null)
const noScrapConfirmContext = ref(emptyNoScrapConfirmContext())
const noScrapConfirmForm = ref({ confirmReason: '' })
const pricePrepare = ref(emptyPricePrepareResponse())
const costRunLoading = ref(false)
const costRunActionLoading = ref(false)
const trialMode = ref(false)
const costRun = ref(emptyCostRunResponse())
const costRunError = ref('')
const repriceLockMessage = '本报价单所属业务单元正在月度调价，可查看已有资料和成本结果。业务总监确认调价后可继续报价。'
const selectedCostRunVersionId = ref(null)
const traceDrawerVisible = ref(false)
const traceVersion = ref(null)
const localWorkflowGuideText = ref('')
const workbenchLoadError = ref('')
let initializingWorkbench = false
const inputTabsNeedRefresh = ref(false)
const workbench = ref({
  header: {},
  item: {},
  bomRows: [],
  tabs: [],
  workflowStatus: {},
})

const header = computed(() => workbench.value.header || {})
const item = computed(() => workbench.value.item || {})
const bomOriginals = useTechnicalBomOriginals(userStore, () => workbench.value.item ? [itemId.value] : [])
const bomRows = computed(() => Array.isArray(workbench.value.bomRows) ? workbench.value.bomRows : [])
const workbenchTables = shallowReactive({})
const workbenchTableRefs = Object.fromEntries(
  ['bom', 'priceType', 'priceCheck', 'sourceGaps', 'boardPrices', 'finance', 'oa', 'differences', 'priceGaps', 'sheet', 'versions']
    .map(key => [key, instance => { workbenchTables[key] = instance }]),
)
const displayBomRows = computed(() => expandQuoteBomDisplayRows(bomRows.value))
const rollupDisplayRowCount = computed(
  () => displayBomRows.value.filter((row) => row.rollupDisplay).length,
)
const currentItemRows = computed(() => item.value?.id ? [item.value] : [])
const supplement = computed(() => historyViewMode.value ? null
  : productSupplement(materialState.value, itemId.value, workbench.value.periodMonth))
const submittedPriceModule = computed(() => supplement.value?.status === 'SUBMITTED'
  && supplement.value.requiredModules?.includes('PRICE'))
const storedCostingWorkspace = computed(() => workbench.value.costingWorkspace || {})
const costingWorkspace = computed(() => currentSupplementWorkspace(
  storedCostingWorkspace.value, supplement.value, materialState.value?.canRecheckSupplement))
const compressorGap = computed(() => item.value.oemCompressor && !historyViewMode.value
  && costingWorkspace.value.workspaceStatus === 'WAIT_PRICE' && costingWorkspace.value.lastErrorCode === 'PRICE_MISSING'
  && materialState.value?.hasSupplement && !costingWorkspace.value.canRecheckSupplement && !previousPriceIssueResolved.value
  && (!pricePrepareGaps.value.length || pricePrepareGaps.value.every(row => row.gapType === 'MISSING_PRICE' && row.reasonCode === 'MISSING')))
const compressorPending = computed(() => item.value.oemCompressor && !historyViewMode.value
  && !presentedEffectiveBom.value.nodes.length && !workbenchLoadError.value
  && presentedEffectiveBom.value.blockIssues.every(issue => issue.issueCode === 'OEM_COMPRESSOR_CHECK_REQUIRED'))
const submittedGapResolved = computed(() => supplement.value?.status === 'SUBMITTED'
  && costingWorkspace.value.workspaceStatus === 'READY'
  && ['WAIT_TECH_DATA', 'WAIT_PRICE'].includes(workbench.value.costingWorkspace?.workspaceStatus))
const costingProductCode = computed(() => (
  historyViewMode.value ? costRun.value.productCode || costRun.value.resultHeader?.productCode || ''
    : costingWorkspace.value.productCode || item.value.materialNo || ''
))
const hasProductIdentity = computed(() => Boolean(
  item.value.materialNo || item.value.sunlModel || item.value.customerDrawing,
))
const productIdentityLabel = computed(() => (
  historyViewMode.value ? costingProductCode.value.replace(/^(MODEL|DRAWING|SPEC):/, '') || '-'
    : item.value.materialNo || item.value.sunlModel || item.value.customerDrawing || '-'
))
const latestPriceType = computed(() => workbench.value.latestPriceTypeRecognition || {})
const latestPrepare = computed(() => {
  const generated = pricePrepare.value.generatedResult || {}
  return {
    ...(workbench.value.latestPricePrepare || {}),
    ...Object.fromEntries(Object.entries(generated).filter(([, value]) => value !== undefined && value !== null && value !== '')),
  }
})
const canSelectAlternative = computed(() => canSelectQuoteBomAlternative(userStore.permissions))
const alternativeNeedsReview = computed(() =>
  Boolean(alternativeSummary.value.reviewRequired)
  || (alternativeSummary.value.groups || []).some(
    (group) => group?.reviewRequired
      || String(group?.selectionStatus || '').toUpperCase() === 'STALE',
  ))
const alternativeReviewMessage = computed(() => alternativeReviewWarning({
  ...alternativeSummary.value,
  reviewRequired: alternativeNeedsReview.value,
}))
const quoteBomWorkspaceStatusText = computed(() => {
  if (technicalBomSteps.value.QUOTE_BOM) return technicalBomSteps.value.QUOTE_BOM.label
  const status = String(costingWorkspace.value.workspaceStatus || '').toUpperCase()
  if (status === 'STALE') return '规则或选择已变化，待重算'
  if (status === 'WAIT_BOM') return drawingPreparation.value.phase === 'ACCEPTED' || effectiveBomCanPrepare(effectiveBom.value) ? '待生成报价物料' : '待准备 BOM'
  if (bomRows.value.length > 0) return '已生成'
  return '待生成'
})
const tabs = computed(() => {
  const serverTabs = Array.isArray(workbench.value.tabs) ? workbench.value.tabs : []
  const normalizedTabs = serverTabs.length > 0 ? serverTabs : [
    { code: 'PRODUCT_DETAIL', name: '产品明细', status: 'READY' },
    { code: 'QUOTE_BOM', name: '报价物料明细', status: 'PENDING' },
    { code: 'PRICE_TYPE_CONFIRMATION', name: '取价来源', status: 'BLOCKED', blockedReason: '请先生成报价物料' },
    { code: 'PRICE_PREPARE', name: '最终价格生成', status: 'BLOCKED', blockedReason: '请先生成报价物料' },
    { code: 'COST_RUN', name: '成本核算', status: 'BLOCKED', blockedReason: '请先生成最终价格' },
  ]
  const byCode = new Map(normalizedTabs.map((tab) => [normalizeTabCode(tab.code), tab]))
  const priceTypeTab = buildTab(byCode, 'PRICE_TYPE_CONFIRMATION', '取价来源')
  const pricePrepareTab = buildTab(byCode, 'PRICE_PREPARE', '最终价格生成')
  if (historyViewMode.value) {
    return [{ ...buildTab(byCode, 'COST_RUN', '成本核算'), status: 'DONE', blockedReason: '' }]
  }
  return [
    buildTab(byCode, 'PRODUCT_DETAIL', '产品明细'),
    buildTab(byCode, 'QUOTE_BOM', '报价物料明细'),
    priceTypeTab,
    buildPriceSourceSupplementTab(priceTypeTab, pricePrepareTab),
    pricePrepareTab,
    buildTab(byCode, 'COST_RUN', '成本核算'),
  ]
})
const metalRows = computed(() => [
  { key: 'copperPrice', label: '铜价', value: header.value.copperPrice },
  { key: 'zincPrice', label: '锌价', value: header.value.zincPrice },
  { key: 'aluminumPrice', label: '铝价', value: header.value.aluminumPrice },
  { key: 'steelPrice', label: '钢价', value: header.value.steelPrice },
  { key: 'silverPrice', label: '银价', value: header.value.silverPrice },
  { key: 'goldPrice', label: '金价', value: header.value.goldPrice },
  { key: 'sus304Price', label: 'SUS304（元/吨）', value: header.value.sus304Price },
  { key: 'sus316lPrice', label: 'SUS316（元/吨）', value: header.value.sus316lPrice },
  { key: 'otherMaterial', label: '其他材料', value: header.value.otherMaterial },
  { key: 'baseShipping', label: '基准运费', value: header.value.baseShipping },
])
const boardPriceRows = computed(() => boardPricingRows(financePricePrepareItems.value))
const priceMatrixRows = computed(() => {
  const rows = []
  for (let index = 0; index < metalRows.value.length; index += 2) {
    const left = metalRows.value[index] || {}
    const right = metalRows.value[index + 1] || {}
    rows.push({
      leftLabel: left.label || '',
      leftValue: left.value,
      rightLabel: right.label || '',
      rightValue: right.value,
    })
  }
  return rows
})
const bomTreeProps = {
  label: 'materialCode',
  children: 'children',
}
const presentedEffectiveBom = computed(() => effectiveBomPreview.value || effectiveBom.value)
const currentDrawingWorkspace = computed(() => !historyViewMode.value && !item.value.oemCompressor
  && drawingWorkspace.value?.oaNo === oaNo.value
  && String(drawingWorkspace.value?.itemId) === String(itemId.value)
  && drawingWorkspace.value?.accountingMonth === displayedPeriodMonth.value ? drawingWorkspace.value : null)
const hierarchyRejected = computed(() => currentDrawingWorkspace.value?.current?.errorCode === 'DRAWING_HIERARCHY_INVALID')
const pendingTechnicalBom = computed(() => historyViewMode.value || item.value.oemCompressor ? null : technicalBomWait(presentedEffectiveBom.value, {
  workspace: costingWorkspace.value, bomStatus: workbench.value.bomStatus, drawing: currentDrawingWorkspace.value,
  deferred: inputTabsNeedRefresh.value && !loading.value,
}))
const checkingBomSources = computed(() => !historyViewMode.value && !pendingTechnicalBom.value
  && costingWorkspace.value.workspaceStatus === 'WAIT_BOM' && costingWorkspace.value.lastErrorCode === 'BOM_MISSING'
  && !presentedEffectiveBom.value.nodes.length && !workbenchLoadError.value
  && (loading.value || drawingLoading.value && !currentDrawingWorkspace.value))
const drawingResolution = ref(null), drawingResolutionLoading = ref(false), drawingResolutionError = ref('')
let drawingResolutionRead = 0
const drawingPreparation = computed(() => drawingPreparationView({
  drawing: currentDrawingWorkspace.value, effectiveBom: presentedEffectiveBom.value,
  resolution: drawingResolution.value,
  supplement: productSupplement(materialState.value, itemId.value, displayedPeriodMonth.value),
  readError: currentDrawingWorkspace.value?.receiptReadError || drawingResolutionError.value,
  historyView: historyViewMode.value,
}))
const showRawDrawingPreview = computed(() => drawingPreparation.value.pendingImport
  && !presentedEffectiveBom.value.nodes.length)
const drawingBomVisible = ref(false)
const drawingBomAvailable = computed(() => !historyViewMode.value
  && String(drawingWorkspace.value?.itemId) === String(itemId.value)
  && drawingWorkspace.value?.accountingMonth === displayedPeriodMonth.value
  && drawingWorkspace.value?.current?.taskState === 'RECEIVED'
  && hasCurrentDrawingSource(currentDrawingWorkspace.value))
const showDrawingBomPreview = computed(() => !inputTabsNeedRefresh.value
  && drawingBomAvailable.value && !presentedEffectiveBom.value.nodes.length)
watch(() => [route.query.drawingBom, drawingBomAvailable.value], ([requested, available]) => {
  if (!available) drawingBomVisible.value = false
  else if (requested === '1') drawingBomVisible.value = true
}, { immediate: true })
const drawingBomRevision = computed(() => `${drawingWorkspace.value?.sourceVersionId}:${drawingWorkspace.value?.workflowStage}:${classificationRevision.value}`)
const effectiveBomPreviewActive = computed(() => Boolean(effectiveBomPreview.value))
const effectiveBomTreeData = computed(() => buildQuoteEffectiveBomTree(presentedEffectiveBom.value.nodes))
const drawingPurchaseReviewPaths = computed(() => new Set(presentedEffectiveBom.value.drawingPurchaseReviewPaths || []))
const effectiveBomDefaultExpandedKeys = computed(() => effectiveBomTreeData.value.map((node) => node.nodeKey))
// 旧成本待重算时，只有服务端核实当前图的两套价格后才保留前五步完成状态。
const freshDrawingPrices = computed(() => {
  const workspace = storedCostingWorkspace.value
  const flow = workbench.value.workflowStatus
  return !historyViewMode.value && workspace.workspaceStatus === 'STALE' && workspace.staleReasonCode === 'SOURCE_CHANGED'
    && flow?.currentBlockedStep === 'COST_RUN' && flow.pricePrepareStatus === 'DONE'
    && !!workspace.currentPrepareNo && workspace.currentPrepareNo === latestPrepare.value.prepareNo
    && latestPrepare.value.status === 'SUCCESS' && !currentMissingSourceCount() && !currentPriceSourceGapCount()
})
const effectiveBomStateInfo = computed(() => {
  if (freshDrawingPrices.value || inputTabsNeedRefresh.value && costingWorkspace.value.workspaceStatus === 'SUCCESS') {
    return { label: '已就绪', type: 'success' }
  }
  if (drawingPreparation.value.phase) return { label: drawingPreparation.value.phaseLabel, type: 'info' }
  if (drawingPreparation.value.applies && (drawingPreparation.value.pendingImport || drawingPreparation.value.issues.length))
    return { label: drawingPreparation.value.type === 'error' || drawingPreparation.value.dataIssue
        ? drawingPreparation.value.title : drawingPreparation.value.pendingImport ? '待继续准备BOM' : '待补齐BOM资料',
      type: drawingPreparation.value.type === 'error' ? 'danger' : 'warning' }
  if (drawingPreparation.value.published && showDrawingBomPreview.value) return { label: '图库 BOM 已发布', type: 'success' }
  if (showDrawingBomPreview.value) return { label: '待完善图库资料', type: 'warning' }
  if (String(costingWorkspace.value.workspaceStatus || '').toUpperCase() === 'STALE') {
    return { label: '待重算', type: 'warning' }
  }
  if (pendingTechnicalBom.value) return pendingTechnicalBom.value
  return effectiveBomStateMeta(presentedEffectiveBom.value.state)
})
const effectiveBomBlocked = computed(() => (
  presentedEffectiveBom.value.state === 'BLOCKED'
  || presentedEffectiveBom.value.state === 'ERROR'
))
const currentTechnicalTree = computed(() => !historyViewMode.value && !effectiveBomPreviewActive.value
  && usesTechnicalBom(effectiveBom.value, workbench.value))
const pricingBomReadyForNextStep = computed(() => workbenchCanLoadPriceType(workbench.value)
  || (freshDrawingPrices.value && workbenchHasCurrentCostingBom(workbench.value)))
const canReviewConfirmedFees = computed(() => {
  const workspace = workbench.value.costingWorkspace
  return !freshDrawingPrices.value && workspace?.workspaceStatus === 'STALE' && workspace.staleReasonCode === 'SOURCE_CHANGED'
    && workbenchHasCurrentCostingBom(workbench.value)
    && bomRows.value.some(row => row.settlementRowType === 'OUTSOURCED_PROCESS_FEE')
})
const effectiveAlternativeGroupKeys = computed(() => new Set(
  presentedEffectiveBom.value.alternativeSelections
    .map((selection) => String(selection?.alternativeGroupKey || '').trim())
    .filter(Boolean),
))
const effectiveAlternativeSummaryText = computed(() => {
  const selections = presentedEffectiveBom.value.alternativeSelections || []
  if (selections.length === 0) return '无候选组'
  const pending = pendingMaterialChoice.value?.alternatives.length
  if (pending && !effectiveBomPreviewActive.value) return `${pending} 组标准／替代料待选择`
  const alternativeCount = selections.filter(
    (selection) => String(selection?.selectedChildType || '').toUpperCase() === 'ALTERNATIVE',
  ).length
  return alternativeCount > 0
    ? `${selections.length} 组，已选替代 ${alternativeCount} 组`
    : `${selections.length} 组，均使用标准料`
})
const effectiveBomPreviewChangedNodeKeys = computed(() => {
  if (!effectiveBomPreview.value) return new Set()
  const currentByKey = new Map(
    effectiveBom.value.nodes.map((node) => [String(node?.nodeKey || ''), effectiveNodeSignature(node)]),
  )
  return new Set(
    effectiveBomPreview.value.nodes
      .filter((node) => currentByKey.get(String(node?.nodeKey || '')) !== effectiveNodeSignature(node))
      .map((node) => String(node?.nodeKey || '')),
  )
})
// 第三、四步共用原有的树、缺项和导出。图库明细只读，不写入第五步的正式价格批次。
const drawingPriceView = computed(() => partialDrawing.value && !historyViewMode.value && !drawingMaterialError.value
  && drawingMaterials.value?.priceType && drawingMaterials.value?.priceCheck ? drawingMaterials.value : null)
const sourceTypes = computed(() => drawingPriceView.value?.priceType ?? priceType.value)
const sourceCheck = computed(() => drawingPriceView.value?.priceCheck ?? pricePrepare.value)
const sourceItems = computed(() => sourceCheck.value.items?.records ?? [])
const sourceGaps = computed(() => drawingPriceView.value
  ? currentPriceGaps(sourceCheck.value.gaps.records, supplement.value) : pricePrepareGaps.value)
const priceTypeSummary = computed(() => sourceTypes.value.summary || {})
const flatPriceTypeRows = computed(() => flattenRows(sourceTypes.value.rows || []))
const missingCandidateSourceRows = computed(() => flatPriceTypeRows.value.filter((row) => isMissingCandidateSourceRow(row)))
const priceTypeDisplayRows = computed(() => buildPriceSourceDisplayRows(sourceTypes.value.rows || []))
const filteredPriceTypeRows = computed(() => filterTreeRows(priceTypeDisplayRows.value))
const pricePrepareItems = computed(() => Array.isArray(pricePrepare.value.items?.records) ? pricePrepare.value.items.records : [])
const oaPrepareBatch = computed(() => pricePrepare.value.oaScenario?.batch || {})
const financeCuNotSummarized = computed(() => !!financePrepareBatch.value.prepareNo && pricePrepare.value.financeCuPricePerKg == null)
const financePrepareBatch = computed(() => pricePrepare.value.financeScenario?.batch || {})
const oaPricePrepareItems = computed(() => {
  const rows = pricePrepare.value.oaScenario?.items?.records
  return Array.isArray(rows) ? rows : pricePrepareItems.value
})
const financePricePrepareItems = computed(() => {
  const rows = pricePrepare.value.financeScenario?.items?.records
  return Array.isArray(rows) ? rows : []
})
const previewBomPrices = computed(() => currentTechnicalTree.value
  || (effectiveBom.value.nodes[0]?.sourceBomType === 'E_DRAWING'
    && storedCostingWorkspace.value.workspaceStatus === 'BOM_READY' && !storedCostingWorkspace.value.currentPrepareNo))
const technicalPricePreview = computed(() => previewBomPrices.value && !financePrepareBatch.value.prepareNo
  && pricePrepare.value.readiness?.status === 'READY' && financePricePrepareItems.value.length > 0)
const oaCarriedForwardPriceCount = computed(() => countCarriedForwardPrices(oaPricePrepareItems.value))
const financeCarriedForwardPriceCount = computed(() => countCarriedForwardPrices(financePricePrepareItems.value))
const priceHistoryWarningText = computed(() => {
  const oaCount = oaCarriedForwardPriceCount.value
  const financeCount = financeCarriedForwardPriceCount.value
  if (oaCount <= 0 && financeCount <= 0) return ''
  const scopes = []
  if (oaCount > 0) scopes.push(`OA 锁价 ${oaCount} 项`)
  if (financeCount > 0) scopes.push(`财务基准 ${financeCount} 项`)
  return `${scopes.join('、')}沿用最近一次已审批价格；不阻断核算，请财务后续更新价格审批。`
})
const pricePrepareDifferences = computed(() => Array.isArray(pricePrepare.value.differences) ? pricePrepare.value.differences : [])
const visiblePricePrepareDifferences = computed(() => onlyDifferentPricePrepare.value
  ? pricePrepareDifferences.value.filter((row) => row?.different)
  : pricePrepareDifferences.value)
const pricePrepareDifferenceSummary = computed(() => pricePrepare.value.differenceSummary || {})
const oaCuPricePerKg = computed(() => normalizeCuPricePerKg(header.value.copperPrice))
const pricePrepareGaps = computed(() => currentPriceGaps(pricePrepare.value.gaps?.records, supplement.value))
// 进入第 4 步前先展示工作台识别到的缺项。检查完成后只用本轮结果，补齐后不再显示旧提示。
const recoveryIssues = computed(() => {
  if (historyViewMode.value) return []
  if (drawingPriceView.value || autoPriceSourceCheckedKey.value === priceSourceAutoCheckKey()) return sourceGaps.value.filter(isOutsourceRecoveryGap)
  return latestPriceType.value.priceInputIssues || []
})
const sourceMaintenanceGaps = computed(() => sourceGaps.value.filter(row => row.financeMaterial
  ? row.financeMaterial.category !== '缺供货比率' : !isSupplierRatioGap(row, sourceCheck.value.supplierPriceReviews || [])))
const sourceMaintenanceGapTree = computed(() => buildPriceSourceGapTree(sourceMaintenanceGaps.value,
  drawingPriceView.value?.materials ?? (effectiveBom.value.nodes?.length ? effectiveBom.value.nodes : bomRows.value)))
const priceSourceGapSummary = computed(() => summarizePriceSourceGaps(sourceGaps.value, sourceCheck.value.supplierPriceReviews || []))
const oaPricePrepareReady = computed(() => {
  const readiness = pricePrepare.value.readiness || {}
  const gapCount = Number(readiness.gapCount ?? pricePrepareGaps.value.length)
  return readiness.status === 'READY' && gapCount === 0 && !recoveryIssues.value.length
})
const financePricePrepareReady = computed(() => (
  financePrepareBatch.value.status === 'SUCCESS'
  && Number(financePrepareBatch.value.gapCount || 0) === 0
  && financePricePrepareItems.value.length > 0
))
const pricePrepareReady = computed(() => oaPricePrepareReady.value && financePricePrepareReady.value)
const priceSourceChecked = computed(() => {
  const readiness = pricePrepare.value.readiness || {}
  const status = String(readiness.status || '').toUpperCase()
  if (status && status !== 'NOT_PREPARED') return true
  return Boolean(latestPrepare.value.prepareNo || pricePrepareItems.value.length || pricePrepareGaps.value.length)
})
const priceSourceDetailsMissing = computed(() => Number(pricePrepare.value.readiness?.gapCount) > 0 && !pricePrepareGaps.value.length)
const priceSourceReady = computed(() => priceSourceChecked.value && oaPricePrepareReady.value && priceSourceGapSummary.value.total === 0)
const oemRateGap = computed(() => oemRateGapMessage(costingWorkspace.value))
const checkedCurrentPrices = computed(() => !historyViewMode.value
  && priceSourceReady.value && pricingBomReadyForNextStep.value
  && autoPriceSourceCheckedKey.value === priceSourceAutoCheckKey()
  && !priceSourceCheckError.value && !workbenchLoadError.value && !materialError.value && !costRunError.value
  && materialState.value?.canCost === true
  && !loading.value && !refreshingTabs.value && !inputTabsNeedRefresh.value
  && !pricePrepareLoading.value && !autoPriceSourceChecking.value && !pricePrepareActionLoading.value
  && !costRunActionLoading.value && !hasRunningCostVersion.value)
// 价格源检查不校验三项费用率，不能据此清除 OEM 费率缺口。
const previousPriceIssueResolved = computed(() => checkedCurrentPrices.value
  && costingWorkspace.value.workspaceStatus === 'WAIT_PRICE' && !oemRateGap.value)
const previousDrawingIssueResolved = computed(() => composedDrawingAwaitingRows.value
  && effectiveBomCanPrepare(effectiveBom.value) && drawingCodeIssueResolved(costingWorkspace.value, currentDrawingWorkspace.value))
const previousIssueResolved = computed(() => previousPriceIssueResolved.value || previousDrawingIssueResolved.value)
const costRunRepriceLocked = computed(() => workbench.value.quotationBlockedByReprice === true)
const quotationWritesAllowed = computed(() => !historyViewMode.value && !workbenchLoadError.value
  && workbench.value.header?.oaNo === oaNo.value && String(workbench.value.item?.id) === itemId.value
  && workbench.value.quotationBlockedByReprice === false)
const choiceDetail = computed(() => quotationWritesAllowed.value
  ? { oaNo: oaNo.value, items: [item.value], monthClose: header.value.monthClose, oaWorkflow: header.value.oaWorkflow } : {})
const { choicesByItem } = useQuoteMaterialChoices(choiceDetail,
  computed(() => [userStore.userId, userStore.businessUnitType, oaNo.value, itemId.value].join('|')),
  number => fetchQuoteMaterialChoices(number, itemId.value))
const pendingMaterialChoice = computed(() => choicesByItem.value.get(itemId.value))
function openMaterialChoices() {
  const tab = pendingMaterialChoice.value.alternatives.length ? 'bom-alternatives' : 'material-shapes'
  router.push({ path: `/ingest/quote-requests/${encodeURIComponent(oaNo.value)}`,
    query: { tab, choiceItemId: itemId.value, itemId: itemId.value } })
}
const removingDrawingPurchase = ref(false)
const canRemoveDrawingPurchase = computed(() => quotationWritesAllowed.value && !effectiveBomPreviewActive.value)
const technicalBlockMessage = computed(() => costingWorkspace.value.workspaceStatus === 'WAIT_TECH_DATA'
  ? costingWorkspace.value.lastErrorMessage || '请完成技术补录后核算' : '')
const canStartCostRun = computed(() => !technicalBlockMessage.value && Boolean(costRun.value.canStartTrial)
  && (inputTabsNeedRefresh.value || pricePrepareReady.value) && quotationWritesAllowed.value)
const costRunBlockingText = computed(() => {
  if (costRunRepriceLocked.value) {
    return repriceLockMessage
  }
  if (auxiliaryClassificationNotice.value) return auxiliaryClassificationNotice.value.message
  if (technicalBlockMessage.value) return technicalBlockMessage.value
  if (pendingTechnicalBom.value) return pendingTechnicalBom.value.message
  const reasons = costRun.value.blockingReasons || []
  if (reasons.length > 0) return displayBusinessText(reasons.join('；'))
  return 'BOM、价格类型、最终价格均通过后可开始核算'
})
const costRunVersions = computed(() => {
  const rows = Array.isArray(costRun.value.versions) ? costRun.value.versions : []
  const sourceRows = rows.length > 0 ? rows : [
    costRun.value.latestTrial,
    costRun.value.latestConfirmed,
    costRun.value.currentDisplayVersion,
  ].filter((row, index, list) => row?.id && list.findIndex((candidate) => candidate?.id === row.id) === index)
  return sourceRows.map(normalizeCostVersionRow)
})
const hasRunningCostVersion = computed(() => costRunVersions.value.some((row) => ['RUNNING', 'TRIAL'].includes(row?.status)))
const currentSuccessVersion = computed(() =>
  costRunVersions.value.find((row) => row?.currentConfirmed)
  || costRun.value.latestConfirmed
  || null
)
const productCostingActionLabel = computed(() => (
  currentSuccessVersion.value?.id ? '重新核算本产品' : '核算本产品'
))
const hasStaleCostVersion = computed(() => costRunVersions.value.some((row) => row?.stale))
// 补录树初次试算尚未生成最终价格批次。只在本次取价检查确实通过后替换通用的“受阻”。
const approvedBomReady = computed(() => technicalPricePreview.value && checkedCurrentPrices.value
  && costingWorkspace.value.workspaceStatus === 'BOM_READY' && !costRunRepriceLocked.value
  && !currentSuccessVersion.value?.id)
// 上传辅料的财务归类独立于技术补录，以本单本款当月的归类面板为准。
const auxiliaryClassificationNotice = computed(() => {
  const status = classificationPanel.value?.status
  if (!['PENDING', 'CLASSIFIED'].includes(status) || historyViewMode.value || currentSuccessVersion.value?.id
      || costRunRepriceLocked.value || materialState.value?.canCost === false || supplement.value?.status !== 'SUBMITTED') return null
  const workspace = workbench.value.costingWorkspace
  if (workspace?.lastErrorCode && workspace.lastErrorCode !== 'TECH_DATA_AUXILIARY_CLASSIFICATION_MISSING') return null
  if (!approvedBomReady.value && !(submittedGapResolved.value && workspace?.workspaceStatus === 'WAIT_TECH_DATA')) return null
  if (status === 'CLASSIFIED') {
    // 归类已确认，核算前工作台仍保留上一次的归类缺口。
    return workspace?.lastErrorCode === 'TECH_DATA_AUXILIARY_CLASSIFICATION_MISSING'
      ? { label: '待核算', type: 'info', summary: '辅料已归类，待核算', message: '辅料已归类，请点击“核算本产品”重新检查并核算。' }
      : null
  }
  return { label: '待财务归类', type: 'warning', summary: '辅料待财务归类', message: '请由财务在上方“辅料归类”中确认二级科目，再核算本产品。' }
})
const costRunConditionReasons = computed(() => {
  const reasons = costRun.value.blockingReasons || []
  return auxiliaryClassificationNotice.value
    ? reasons.filter(reason => reason !== '请先完成技术补录，再生成最终价格')
    : reasons
})
// 首次核算前，正式价格批次尚未创建。步骤提示与页头使用同一次补录试算结果。
const technicalBomSteps = computed(() => {
  if (historyViewMode.value || hasRunningCostVersion.value || costRunActionLoading.value) return {}
  if (checkingBomSources.value) {
    const reading = { label: '读取中', type: 'info' }
    return { PRODUCT_DETAIL: reading, QUOTE_BOM: reading, COST_RUN: reading }
  }
  if (pendingTechnicalBom.value) {
    const wait = { label: '待 BOM 生效', type: 'info' }
    const steps = { QUOTE_BOM: wait, COST_RUN: pendingTechnicalBom.value }
    if (!currentPriceSourceGapCount()) steps.PRICE_PREPARE = wait
    return steps
  }
  const costStep = auxiliaryClassificationNotice.value
  if (!approvedBomReady.value) return costStep ? { COST_RUN: costStep } : {}
  return {
    PRICE_SOURCE_SUPPLEMENT: { label: '已齐全', type: 'success' },
    PRICE_PREPARE: { label: '已试算', type: 'success' },
    COST_RUN: costStep || { label: '可核算', type: 'success' },
  }
})
const currentCostingBlockText = computed(() => acceptedDrawingReady.value || approvedBomReady.value
  || costingWorkspace.value.canRecheckSupplement ? '' : checkingBomSources.value ? '正在读取 BOM 来源…' : previousPriceIssueResolved.value
  ? `当前价格源已齐全，可${currentSuccessVersion.value?.id ? '重新' : '继续'}核算`
  : previousDrawingIssueResolved.value ? '图库 BOM 已组好，待重新核算'
  : pendingTechnicalBom.value?.summary || currentCostingBlockLabel({
  historyView: historyViewMode.value,
  workspaceStatus: costingWorkspace.value.workspaceStatus,
  oemRateGap: oemRateGap.value,
  overallStatus: submittedGapResolved.value ? 'READY' : workbench.value.workflowStatus?.overallStatus,
}))
const costRunWorkbenchStatusText = computed(() => {
  if (historyViewMode.value && displayedCostVersion.value.id) {
    return `历史结果 ${displayedPeriodMonth.value}`
  }
  const confirmedVersionNo =
    currentSuccessVersion.value?.displayVersionNo || currentSuccessVersion.value?.versionNo
  if (hasRunningCostVersion.value && confirmedVersionNo) {
    return '正在重新核算'
  }
  if (hasRunningCostVersion.value) return '正在核算'
  if (currentCostingBlockText.value) return currentCostingBlockText.value
  if (confirmedVersionNo) {
    return `核算成功 ${confirmedVersionNo}`
  }
  if (hasStaleCostVersion.value) return '历史版本需重新核算'
  return header.value.calcStatus || '未核算'
})
const costRunStatusTagType = computed(() => {
  if (historyViewMode.value) return 'info'
  if (currentCostingBlockText.value) return 'warning'
  if (hasRunningCostVersion.value) return 'warning'
  if (currentSuccessVersion.value?.id) return 'success'
  if (hasStaleCostVersion.value) return 'info'
  return statusTagType('calcStatus', header.value.calcStatus || '未核算')
})
const displayedCostVersion = computed(() => costRun.value.currentDisplayVersion || {})
const displayedPeriodMonth = computed(() => (
  historyViewMode.value
    ? displayedCostVersion.value.pricingMonth || displayedCostVersion.value.resultPeriod || '-'
    : workbench.value.periodMonth || '-'
))
// 图库组树与生成正式报价物料是两步。只预览本次图库版本，已有正式明细继续走原工作台。
const composedDrawingAwaitingRows = computed(() => {
  const root = effectiveBom.value.nodes[0]
  const version = currentDrawingWorkspace.value?.sourceVersionId
  if (root?.sourceBomType !== 'E_DRAWING' || !version || effectiveBomPreviewActive.value || bomRows.value.length) return false
  const batch = root.sourceBomBatchId || ''
  return batch.startsWith(`ED_DRAFT:${version}:`) || batch === `SUPPLEMENT_VERSION:${version}`
})
const partialDrawing = computed(() => !pricingBomReadyForNextStep.value && !inputTabsNeedRefresh.value
  && drawingBomAvailable.value && (showDrawingBomPreview.value || composedDrawingAwaitingRows.value))
let pendingPartialPricesFor = null
function loadPartialBomPrices() {
  pendingPartialPricesFor = workbench.value
  return readPartialPricesWhenReady()
}
function readPartialPricesWhenReady() {
  const scope = pendingPartialPricesFor
  if (!scope || !(partialDrawing.value || submittedPriceModule.value)) return
  pendingPartialPricesFor = null
  if (scope !== workbench.value || historyViewMode.value || scope.header?.oaNo !== oaNo.value
      || String(scope.item?.id) !== String(itemId.value)) return
  return loadPricePrepare(false)
}
// 图库回执与 BOM 并行返回；收到当前产品的图库后补读一次价格，第一步可先展示。
watch([partialDrawing, submittedPriceModule], readPartialPricesWhenReady)

watch(() => [oaNo.value, itemId.value, displayedPeriodMonth.value, historyViewMode.value,
  currentDrawingWorkspace.value?.sourceVersionId, currentDrawingWorkspace.value?.workflowStage,
  currentDrawingWorkspace.value?.current?.consumedResultId, classificationRevision.value,
  presentedEffectiveBom.value.state, presentedEffectiveBom.value.nodes.length,
  presentedEffectiveBom.value.blockIssues.length, drawingBomVisible.value, partialDrawing.value], async () => {
  const id = ++drawingResolutionRead, state = currentDrawingWorkspace.value
  drawingResolution.value = null; drawingResolutionError.value = ''; drawingResolutionLoading.value = false
  if (!hasCurrentDrawingSource(state)) return
  if (effectiveBomCanPrepare(presentedEffectiveBom.value) && !drawingBomVisible.value && !partialDrawing.value) return
  drawingResolutionLoading.value = true
  try {
    const result = await fetchElectronicDrawingMaterialResolution(state.itemId, state.accountingMonth)
    if (id !== drawingResolutionRead) return
    if (String(result.sourceVersionId) !== String(state.sourceVersionId)
        || String(result.productTaskId) !== String(state.itemId)
        || result.accountingMonth !== state.accountingMonth || result.taskVersion == null) throw new Error('BOM资料版本已变化，请刷新后核对')
    drawingResolution.value = result
  } catch (error) {
    if (id === drawingResolutionRead) drawingResolutionError.value = error?.message || 'BOM资料读取失败，请重试'
  } finally { if (id === drawingResolutionRead) drawingResolutionLoading.value = false }
}, { immediate: true })
onBeforeUnmount(() => { drawingResolutionRead++ })

const partialSteps = ['QUOTE_BOM', 'PRICE_TYPE_CONFIRMATION', 'PRICE_SOURCE_SUPPLEMENT']
const drawingMaterials = ref(null), drawingMaterialLoading = ref(false), drawingMaterialError = ref('')
const acceptedDrawing = computed(() => partialDrawing.value && composedDrawingAwaitingRows.value
  && !materialError.value && !workbenchLoadError.value && acceptedDrawingInputs(
    drawingResolution.value, supplement.value, effectiveBomCanPrepare(effectiveBom.value)))
const acceptedSteps = computed(() => acceptedDrawing.value && !drawingMaterialError.value
  ? checkedDrawingSteps(drawingMaterials.value, materialState.value?.canCost === true && !costRunRepriceLocked.value
      && !hasRunningCostVersion.value && (workbench.value.costingWorkspace == null
        || ['WAIT_BOM', 'WAIT_TECH_DATA', 'WAIT_PRICE', 'READY'].includes(storedCostingWorkspace.value.workspaceStatus))) : {})
const acceptedDrawingReady = computed(() => Boolean(acceptedSteps.value.COST_RUN))
const drawingPriceState = computed(() => drawingPriceProgress(drawingMaterials.value?.demands))
const drawingMaterialScope = computed(() => partialDrawing.value && drawingResolution.value ? JSON.stringify([oaNo.value, itemId.value,
  displayedPeriodMonth.value, drawingResolution.value.sourceVersionId, drawingResolution.value.taskVersion,
  classificationRevision.value, userStore.businessUnitType, userStore.userId]) : '')
let drawingMaterialRequest = 0
async function loadDrawingMaterials(recheck = false) {
  if (!drawingMaterialScope.value || !acceptedDrawing.value && !partialSteps.includes(activeTab.value)) return
  const prices = acceptedDrawing.value || activeTab.value !== 'QUOTE_BOM'
  if (!recheck && drawingMaterials.value && (!prices || drawingMaterials.value.pricesChecked)) return
  const request = ++drawingMaterialRequest
  const scope = drawingMaterialScope.value
  const { sourceVersionId, taskVersion } = drawingResolution.value
  drawingMaterialError.value = ''; drawingMaterialLoading.value = true
  try {
    const result = await fetchQuoteDrawingMaterials(itemId.value, {
      oaNo: oaNo.value, accountingMonth: displayedPeriodMonth.value, sourceVersionId, taskVersion, prices,
    })
    if (request !== drawingMaterialRequest || drawingMaterialScope.value !== scope) return
    if (String(result.itemId) !== itemId.value || result.month !== displayedPeriodMonth.value
        || String(result.sourceVersionId) !== String(sourceVersionId) || result.taskVersion !== taskVersion
        || !Array.isArray(result.materials) || !Array.isArray(result.demands) || prices && !result.pricesChecked)
      throw Error('图库资料已更新，请重新检查')
    drawingMaterials.value = result
  } catch (cause) {
    if (request === drawingMaterialRequest) drawingMaterialError.value = cause?.message || '物料检查失败，请重试'
  } finally { if (request === drawingMaterialRequest) drawingMaterialLoading.value = false }
}
function refreshDrawingMaterials() { return refreshWorkbench() }
function openDrawingPriceSupplement() {
  router.push({ path: '/collaboration/tasks', query: { oaNo: oaNo.value, oaFormItemId: itemId.value,
    accountingMonth: displayedPeriodMonth.value, focusModule: 'PRICE', returnTab: 'PRICE_SOURCE_SUPPLEMENT' } })
}
watch([drawingMaterialScope, activeTab, acceptedDrawing], ([scope, tab, accepted], [previousScope, previousTab, wasAccepted] = []) => {
  if (scope !== previousScope || accepted !== wasAccepted) {
    drawingMaterialRequest++; drawingMaterials.value = null; drawingMaterialError.value = ''; drawingMaterialLoading.value = false
  }
  if (!drawingMaterialLoading.value || tab !== 'QUOTE_BOM' && previousTab === 'QUOTE_BOM') void loadDrawingMaterials()
}, { immediate: true })
onBeforeUnmount(() => { drawingMaterialRequest++ })
function partialTabLabel(code) {
  if (drawingResolutionError.value || drawingMaterialError.value) return '待重新检查'
  if (code === 'QUOTE_BOM') return drawingMaterials.value ? `已列 ${drawingMaterials.value.materials.length} 条` : '查看已确定项'
  if (!drawingMaterials.value?.pricesChecked) return code === 'PRICE_TYPE_CONFIRMATION' ? '可查来源' : '可查缺价'
  if (drawingPriceView.value) {
    const count = code === 'PRICE_TYPE_CONFIRMATION' ? priceTypeSummary.value.missingSourceCount : sourceGaps.value.length
    if (count) return `缺 ${count} 项`
    if (code === 'PRICE_TYPE_CONFIRMATION') return '已识别'
  }
  if (code === 'PRICE_SOURCE_SUPPLEMENT') return drawingPriceState.value.label
  return '已查部分物料'
}

const costPartRows = computed(() => (costRun.value.partItems || []).map((row, index) => ({
  key: `PART-${row.bomRowId || row.partCode || index}`,
  partName: row.partName || '-',
  partCode: row.partCode || '-',
  partDrawingNo: row.partDrawingNo || '-',
  unitPrice: row.unitPrice,
  partQty: row.partQty,
  amount: row.amount,
  material: row.material || '-',
  shapeAttr: row.shapeAttr || '-',
  priceSource: row.priceSource || row.priceType || '-',
  remark: row.remark || row.costElement || '',
})))
const hasCostRunResult = computed(() =>
  Boolean(costRun.value.resultHeader)
  || Boolean(costRun.value.currentDisplayVersion?.id)
  || costRunVersions.value.some((row) => row?.canViewSheet)
  || costPartRows.value.length > 0
)
const inputGapGuideVisible = computed(() => route.query.guide === 'costing-input-gap')
const initialGap = ref(null)
const openingGap = computed(() => loading.value && inputGapGuideVisible.value && !historyViewMode.value ? initialGap.value : null)
const headerReadyForGap = computed(() => workbench.value.header?.oaNo === oaNo.value && String(workbench.value.item?.id) === itemId.value)
const workflowGuideVisible = computed(() =>
  !historyViewMode.value
  && !acceptedDrawingReady.value && !approvedBomReady.value
  && !submittedGapResolved.value && !costingWorkspace.value.canRecheckSupplement
  && (!currentSuccessVersion.value?.id || ['WAIT_TECH_DATA', 'WAIT_BOM', 'WAIT_PRICE_TYPE', 'WAIT_PRICE', 'SYSTEM_FAILED']
    .includes(costingWorkspace.value.workspaceStatus))
  && (inputGapGuideVisible.value || Boolean(localWorkflowGuideText.value))
)
const workflowGuideText = computed(() => localWorkflowGuideText.value || inputGapGuideText.value)
const costingIssueVisible = computed(() => !historyViewMode.value && Boolean(
  materialError.value || workflowGuideVisible.value || currentCostingBlockText.value
  || materialState.value?.canCost === false,
))
const hasPriceGaps = computed(() => !materialError.value && !historyViewMode.value && !oemRateGap.value
  && (['WAIT_PRICE', 'PRICE_BLOCKED', 'PRICE_ERROR'].includes(costingWorkspace.value.workspaceStatus)
    || (costingWorkspace.value.workspaceStatus === 'STALE' && pricePrepareGaps.value.some(isMaterialLinkageGap)))
  && currentPriceSourceGapCount() > 0)
const costingStatusSummary = computed(() => {
  if (historyViewMode.value) return `${historyResultLabel.value} · 只读`
  if (materialError.value) return '资料状态读取失败'
  if (costRunActionLoading.value || hasRunningCostVersion.value) return '正在核算'
  if (pendingMaterialChoice.value) return '待选择物料'
  if (hierarchyRejected.value) return '图库层级错误，待技术重新上传'
  if (compressorPending.value && !compressorGap.value && !costingWorkspace.value.currentCostVersionId
      && ['STALE', ''].includes(costingWorkspace.value.workspaceStatus || '')) return '按整机单价核算'
  if (drawingPreparation.value.phase) return drawingPreparation.value.phaseLabel
  if (materialState.value?.canCost === false) return supplement.value?.status === 'WAIT_APPROVAL' ? '待领导审批' : '暂不能核算'
  if (costingWorkspace.value.canRecheckSupplement) return costingWorkspace.value.lastErrorMessage
  if (auxiliaryClassificationNotice.value) return auxiliaryClassificationNotice.value.summary
  if (acceptedDrawingReady.value || approvedBomReady.value) return '补录资料已生效，可核算本产品'
  if (acceptedDrawing.value && !costRunRepriceLocked.value && isWaitingForBom())
    return drawingMaterialError.value ? '补录资料已生效，取价检查失败' : '补录资料已生效，待核对取价'
  if (drawingPreparation.value.applies && drawingPreparation.value.issues.length) {
    return drawingPreparation.value.type === 'error' || drawingPreparation.value.dataIssue ? drawingPreparation.value.title : 'BOM待处理'
  }
  if (drawingPreparation.value.applies && drawingPreparation.value.pendingImport) return drawingPreparation.value.title
  if (submittedGapResolved.value) return '补录已提交，待核算'
  if (showDrawingBomPreview.value && !drawingPreparation.value.published) return '图库明细已接收，待完善物料后继续核算'
  if (compressorGap.value) return '缺少整机固定价，待补录'
  if (hasPriceGaps.value) return priceGapLabel(currentPriceSourceGapCount(), pricePrepareGaps.value, formulaReasons.value)
  if (costingWorkspace.value.workspaceStatus === 'WAIT_TECH_DATA') return '待补齐技术资料'
  return costRunWorkbenchStatusText.value
})
const costingNextAction = computed(() => {
  if (pendingMaterialChoice.value || historyViewMode.value || costRunActionLoading.value || hasRunningCostVersion.value
      || materialError.value || workbenchLoadError.value || materialState.value?.canCost === false) return ''
  const { applies, type, phase, pendingImport, issues, dataIssue, message } = drawingPreparation.value
  if (hasPriceGaps.value && !phase && !pendingImport && !issues?.length && technicalPriceCorrection.value?.items?.length) {
    return technicalPriceCorrectionHint(technicalPriceCorrection.value.items)
  }
  if (!applies || type === 'error') return ''
  if (phase === 'RECALCULATE') return `点击「${productCostingActionLabel.value}」继续。`
  if (phase === 'WAIT_SUBMISSION') return '请在原补录任务提交供货方式。'
  if (phase) return ''
  if (dataIssue) return message
  if (issues.some(issue => issue.kind === 'RECIPE')) return '在图库 BOM 点「填写配方用量」，选一款参考成品或手填。'
  if (issues.some(issue => issue.kind === 'MATERIAL_MATCH')) return '先确认下方 BOM 中的待选料号。'
  if (pendingImport) return '请在电子图库查看明细处理进度。'
  return issues.length ? '请处理下方 BOM 中的待办。' : ''
})
const costingPreviousIssueDetail = computed(() => previousIssueResolved.value
  ? costingWorkspace.value.lastErrorMessage || localWorkflowGuideText.value : '')
const costingIssueDetail = computed(() => hierarchyRejected.value ? currentDrawingWorkspace.value.current.errorMessage
  : drawingPreparation.value.applies
  && (drawingPreparation.value.phase || drawingPreparation.value.pendingImport || drawingPreparation.value.issues.length)
  ? [drawingPreparation.value.message, ...drawingPreparation.value.issues.map(issue => [issue.title, issue.materialCode, issue.message].filter(Boolean).join(' · '))].join('\n')
  : previousIssueResolved.value
  ? `${currentCostingBlockText.value}。${currentSuccessVersion.value?.id ? '已有历史成功结果，本次尚未更新成本。' : '本次尚未生成成功成本。'}`
  : materialError.value
  || (materialState.value?.canCost === false ? materialState.value.message : '')
  || pendingTechnicalBom.value?.message
  || localWorkflowGuideText.value || oemRateGap.value || costingWorkspace.value.lastErrorMessage
  || materialChecks.value.find(row => !['READY', 'SUCCESS'].includes(row.pipelineStatus))?.message
  || workflowGuideText.value)

async function viewCostingIssue() {
  if (!hasPriceGaps.value) {
    costingIssueDetailsVisible.value = true
    return
  }
  activeTab.value = 'PRICE_SOURCE_SUPPLEMENT'
  await nextTick()
  workspaceRef.value?.scrollIntoView({ block: 'start', behavior: 'smooth' })
}
const inputGapGuideText = computed(() => {
  const workspaceStatus = String(costingWorkspace.value.workspaceStatus || '').toUpperCase()
  const blockedStep = normalizeTabCode(workbench.value.workflowStatus?.currentBlockedStep)
  if (drawingPreparation.value.phase) return drawingPreparation.value.message
  if (workspaceStatus === 'WAIT_TECH_DATA') {
    return costingWorkspace.value.lastErrorMessage || '当前月份缺少已审核生效的技术资料，请由产品技术处理后重新核算'
  }
  if (workspaceStatus === 'WAIT_BOM' || blockedStep === 'QUOTE_BOM') {
    if (previousDrawingIssueResolved.value) return currentCostingBlockText.value
    if (drawingPreparation.value.applies && (drawingPreparation.value.pendingImport || drawingPreparation.value.issues.length)) return drawingPreparation.value.message
    return storedCostingWorkspace.value.lastErrorMessage || '当前产品缺少可核算 BOM，请由产品技术补录后重新核算本产品'
  }
  const missingSourceCount = currentMissingSourceCount()
  if (missingSourceCount > 0) {
    return `发起核算发现 ${missingSourceCount} 项待检查来源，请检查取价组织及价格源后重新准备`
  }
  const gapCount = currentPriceSourceGapCount()
  if (gapCount > 0) {
    return `发起核算发现 ${gapCount} 项价格源缺口，请在“价格源维护”中查看缺口明细并维护价格`
  }
  return '发起核算未完成，请按工作台当前阻断步骤处理后继续'
})

const modelPreparing = ref(false)
const hasCostRunPermission = computed(() => userStore.permissions?.some(p => ['*:*:*', 'ingest:quote:cost-run:execute'].includes(p)))
const canCheckGapMaterials = computed(() => hasCostRunPermission.value || (userStore.roles?.includes('finance_reviewer')
  && userStore.permissions?.includes('ingest:quote:list')))
const exportingGaps = ref(false)
const exportablePriceGaps = computed(() => !historyViewMode.value && !drawingMaterialLoading.value
  && (drawingPriceView.value || (!priceSourceCheckError.value && !pricePrepareLoading.value
    && !autoPriceSourceChecking.value && !isBlockedTab(currentPriceSourceTab())))
  && sourceCheck.value.oaNo === oaNo.value && String(sourceCheck.value.oaFormItemId) === itemId.value
  && sourceCheck.value.periodMonth === workbench.value.periodMonth
  && sourceGaps.value.length > 0 && sourceGaps.value.every(row => row.financeMaterial))
function financeGapLabel(row) {
  if (!row.financeMaterial) return ''
  if (isMissingScrapMappingGap(row) && (row.actionMaterialNo || row.gapMaterialCode)) return '缺废料关系'
  return { '缺废料映射': '其他待处理', '其他缺项': '其他待处理' }[row.financeMaterial.category] || row.financeMaterial.category
}
const financeGapGroups = computed(() => {
  if (!exportablePriceGaps.value) return []
  const groups = []
  for (const label of ['缺价格', '未采用联动价', '缺废料关系', '缺供货比率', '其他待处理']) {
    const rows = sourceGaps.value.filter(row => financeGapLabel(row) === label
      && !(label === '缺废料关系' && isNoScrapConfirmed(row)))
    if (rows.length) {
      const count = new Set(rows.map(row => JSON.stringify([row.financeMaterial.organization,
        row.actionMaterialNo || row.gapMaterialCode || row.materialCode || row.financeMaterial.reason]))).size
      groups.push({ label, rows, count })
    }
  }
  return groups
})
const financeFileGroups = computed(() => financeGapGroups.value.filter(group => group.label !== '缺供货比率'))
async function exportPriceGaps(group) {
  if (exportingGaps.value || !financeFileGroups.value.includes(group)) return
  const result = sourceCheck.value
  const isCurrent = () => exportablePriceGaps.value && result === sourceCheck.value
  exportingGaps.value = true
  try {
    const [XLSX, { buildQuoteGapWorkbook, buildScrapGapWorkbook, buildOtherGapWorkbook }] = await Promise.all([
      import('xlsx'), import('../utils/quoteGapWorkbook'),
    ])
    if (!isCurrent()) return
    const link = target => new URL(router.resolve(target).href, window.location.origin).href
    let book
    if (group.label === '缺价格') book = buildQuoteGapWorkbook(XLSX, group.rows, link(gapInquiryRoute()))
    else if (group.label === '缺废料关系') book = buildScrapGapWorkbook(XLSX, group.rows, link({ path: '/base/cms-cost/material-scrap-refs' }))
    else book = buildOtherGapWorkbook(XLSX, group.rows, group.label)
    saveWorkbook(XLSX, book, `${group.label}_${oaNo.value}_${itemId.value}_${result.periodMonth}.xlsx`)
  } catch (error) { if (isCurrent()) ElMessage.error(error.message || '缺项物料导出失败') }
  finally { exportingGaps.value = false }
}
function gapInquiryRoute() {
  return { path: '/price/inquiry', query: { gapMonth: workbench.value.periodMonth } }
}
function openGapInquiry() {
  router.push(gapInquiryRoute())
}
const feeCostingStarting = ref(false)
const feeReturnBlocked = computed(() => Boolean(route.query.productFeeMonth)
  && (feeCostingStarting.value || !hasCostRunPermission.value || route.query.productFeeMonth !== workbench.value.periodMonth))
const canPrepareModel = computed(() => hasCostRunPermission.value && header.value?.oaWorkflow?.canCost !== false)
const awaitingModelProduct = computed(() => workbench.value.modelBomMatch?.candidates?.length > 1 && !workbench.value.modelBomMatch.selected)
async function selectModelProduct(code) {
  if (modelPreparing.value || !canPrepareModel.value || !quotationWritesAllowed.value) return
  const scope = workbench.value
  const match = workbench.value.modelBomMatch
  modelPreparing.value = true
  try {
    await prepareQuoteModelProduct(oaNo.value, itemId.value, { month: match.month, model: match.model, materialCode: code })
    await loadWorkbench({ resetTab: true })
  } catch (error) {
    if (!applyQuotationLock(error, scope)) ElMessage.error(error?.message || '准备所选料号的 BOM 失败')
  } finally {
    modelPreparing.value = false
  }
}

async function loadWorkbench(options = {}) {
  const { resetTab = false, loadChildren = true, costResultOnly = false, revealInputsEarly = false } = options
  if (!oaNo.value || !itemId.value) return
  const no = oaNo.value, id = itemId.value, history = historyViewMode.value
  const revision = drawingRevision
  const current = () => no === oaNo.value && id === itemId.value && history === historyViewMode.value && revision === drawingRevision
  workbenchLoadError.value = ''
  if (workbench.value.item?.id && String(workbench.value.item.id) !== String(itemId.value)) {
    workbench.value = { header: {}, item: {}, bomRows: [], tabs: [], workflowStatus: {} }
  }
  keepingDisplayedBom.value = options.keepCurrentTree === true && !history && !effectiveBomPreviewActive.value
    && effectiveBom.value.nodes.length > 0 && effectiveBom.value.oaNo === no
    && String(effectiveBom.value.oaFormItemId) === id && effectiveBom.value.costPeriodMonth === workbench.value.periodMonth
  readingProductBom.value = false
  priceTypeDeferred.value = false
  loading.value = true
  try {
    if (history) {
      activeTab.value = 'COST_RUN'
      clearEffectiveBom()
      resetCurrentInputTabs()
      await loadCostRun(false)
      return
    }
    if (costResultOnly) {
      // The successful submit already refreshed material readiness. Show the saved result
      // without waiting for BOM, price recognition and price evidence on unopened tabs.
      inputTabsNeedRefresh.value = true
      const headerRequest = fetchQuoteCostingWorkbench(oaNo.value, itemId.value)
      const resultRequest = workbench.value.periodMonth
        ? loadCostRun(false)
        : headerRequest.then(header => loadCostRun(false, header.periodMonth))
      const [nextWorkbench] = await Promise.all([headerRequest, resultRequest])
      if (current()) workbench.value = nextWorkbench
      return
    }
    if (!keepingDisplayedBom.value) clearEffectiveBom()
    const preparationRead = materials.refresh()
    const nextWorkbench = await fetchQuoteCostingWorkbench(no, id)
    if (!current()) return
    if (keepingDisplayedBom.value && (nextWorkbench.periodMonth !== workbench.value.periodMonth
        || nextWorkbench.buildBatchId !== workbench.value.buildBatchId
        || nextWorkbench.modelBomMatch?.selected !== workbench.value.modelBomMatch?.selected)) {
      keepingDisplayedBom.value = false
      clearEffectiveBom()
    }
    workbench.value = nextWorkbench
    if (nextWorkbench.modelBomMatch && awaitingModelProduct.value && !costRunRepriceLocked.value) {
      await preparationRead
      if (!current()) return
      if (keepingDisplayedBom.value) clearEffectiveBom()
      resetCurrentInputTabs()
      return
    }
    const match = nextWorkbench.modelBomMatch
    if (match?.selected && canPrepareModel.value && quotationWritesAllowed.value && (!match.saved || !nextWorkbench.buildBatchId)) {
      await preparationRead
      if (!current()) return
      await prepareAndReload(() => prepareQuoteModelProduct(no, id, { month: match.month, model: match.model, materialCode: match.selected }))
      if (!current()) return
    }
    if (resetTab || !activeTab.value) {
      activeTab.value = 'PRODUCT_DETAIL'
    }
    readingProductBom.value = revealInputsEarly && activeTab.value === 'PRODUCT_DETAIL'
    await loadEffectiveBom()
    await preparationRead
    if (!current()) return
    readingProductBom.value = false
    keepingDisplayedBom.value = false
    // 只为本单已审批且尚无明细的技术树准备第 2、3 步。正式取价与出成本仍由经办人发起。
    if (canPrepareTechnicalBom(effectiveBom.value, workbench.value) && quotationWritesAllowed.value
        && canPrepareModel.value && !materialDisabled.value && !effectiveBomPreviewActive.value) {
      await prepareAndReload(() => prepareQuoteEffectiveBomCosting(no, id))
      if (!current()) return
    }
    if (quotationWritesAllowed.value && isWaitingForBom() && nextWorkbench.costingWorkspace?.workspaceStatus === 'WAIT_BOM'
        && !nextWorkbench.costingWorkspace.currentBomBuildBatchId && !nextWorkbench.costingWorkspace.currentCostVersionId
        && effectiveBomCanPrepare(effectiveBom.value) && effectiveBom.value.nodes[0]?.sourceBomType === 'U9'
        && hasCostRunPermission.value) {
      await prepareAndReload(() => checkTechnicalDataSources(id, nextWorkbench.periodMonth))
      if (!current()) return
    }
    if (isWaitingForBom() && !costRunRepriceLocked.value) {
      const bom = effectiveBom.value
      const workspace = nextWorkbench.costingWorkspace
      const showRefreshReason = workspace?.staleReasonCode === 'DRAWING_REFRESH'
        && workspace.lastErrorCode === 'VALIDATION_FAILED' && workspace.lastErrorMessage
        && bom.blockIssues.every(issue => issue.issueCode === 'DRAWING_VERIFICATION_REQUIRED')
      if (!bom.nodes.length && bom.state !== 'ERROR' && (!bom.blockIssues.length || showRefreshReason)) applyStoredBomGap()
      resetCurrentInputTabs()
      resetCostRunResult()
      await loadPartialBomPrices()
      applyInputGapGuide()
      return
    }
    if (loadChildren) {
      const deferSources = revealInputsEarly && activeTab.value === 'PRODUCT_DETAIL'
      const inputReads = refreshAllTabData(deferSources)
      if (revealInputsEarly) loading.value = false
      await inputReads
      inputTabsNeedRefresh.value = false
    }
    applyInputGapGuide()
  } catch (error) {
    if (!current()) return
    workbenchLoadError.value = error?.message || '获取核算工作台失败'
    if (!costResultOnly) {
      clearEffectiveBom('ERROR')
      effectiveBom.value.blockIssues = [{ issueCode: 'WORKBENCH_LOAD_FAILED', message: workbenchLoadError.value }]
    }
    ElMessage.error(workbenchLoadError.value)
  } finally {
    if (current()) {
      readingProductBom.value = false
      keepingDisplayedBom.value = false
      loading.value = false
      if (!costResultOnly && loadChildren && !historyViewMode.value) await ensurePriceSourceChecked()
    }
  }
}

function isWaitingForBom() {
  const status = String(storedCostingWorkspace.value.workspaceStatus || '').toUpperCase()
  const step = String(storedCostingWorkspace.value.currentStep || '').toUpperCase()
  return (status === 'WAIT_BOM' || (status === 'SYSTEM_FAILED' && step === 'QUOTE_BOM'))
    && !pricingBomReadyForNextStep.value
}

function applyStoredBomGap() {
  const message = storedCostingWorkspace.value.lastErrorMessage || '当前产品缺少可核算 BOM'
  effectiveBom.value = normalizeQuoteEffectiveBom({
    state: 'BLOCKED',
    productCode: costingProductCode.value,
    costPeriodMonth: workbench.value.periodMonth || '',
    blockIssues: [{
      issueCode: storedCostingWorkspace.value.lastErrorCode || 'BOM_MISSING',
      message,
    }],
  })
}

let refreshInFlight
async function refreshWorkbench() {
  const scope = JSON.stringify([oaNo.value, itemId.value, historyVersionId.value, drawingRevision])
  if (refreshInFlight?.scope === scope) return refreshInFlight.request
  const request = refreshCurrentWorkbench()
  refreshInFlight = { scope, request }
  try { await request }
  finally { if (refreshInFlight?.request === request) refreshInFlight = null }
}
async function refreshCurrentWorkbench() {
  classificationRevision.value++
  autoPriceSourceCheckedKey.value = ''
  await loadWorkbench({ resetTab: false, loadChildren: true,
    revealInputsEarly: activeTab.value === 'PRODUCT_DETAIL' && !inputGapGuideVisible.value,
    keepCurrentTree: activeTab.value === 'PRODUCT_DETAIL' && !inputGapGuideVisible.value })
  if (isPriceTypeTab(activeTab.value) && canReviewConfirmedFees.value) await loadPriceType(false)
  if (!historyViewMode.value) await ensurePriceSourceChecked()
}

async function refreshAllTabData(deferSources = false) {
  if (effectiveBom.value.state === 'NOT_PREPARED') {
    resetCurrentInputTabs()
    await Promise.all([loadCostRun(false), loadPartialBomPrices()])
    return
  }
  refreshingTabs.value = true
  priceTypeDeferred.value = deferSources && pricingBomReadyForNextStep.value
  if (priceTypeDeferred.value) priceType.value = emptyPriceTypeResponse()
  await Promise.allSettled([
    loadAlternativeFeatureStatus(false).then(() => alternativeFeatureEnabled.value
      ? loadAlternativeGroups(false) : undefined),
    pricingBomReadyForNextStep.value && !deferSources ? loadPriceType(false) : Promise.resolve(),
    loadPricePrepare(false),
    loadCostRun(false),
  ])
  refreshingTabs.value = false
}

function resetCurrentInputTabs() {
  pendingPartialPricesFor = null
  pricePrepareReadRequest++
  pricePrepareLoading.value = false
  alternativeFeatureEnabled.value = false
  alternativeSummary.value = emptyAlternativeSummary()
  priceType.value = emptyPriceTypeResponse()
  pricePrepare.value = emptyPricePrepareResponse()
}

async function loadAlternativeFeatureStatus(showError = true) {
  // 当前计价树已按实际来源解析替代组；图库树没有替代组时无需再查 U9 正式 BOM。
  if (!oaNo.value || !itemId.value
      || !effectiveBom.value.alternativeSelections?.length
      || ['NO_BOM', 'ENTRY_PENDING'].includes(workbench.value.bomStatus?.bomStatus)) {
    alternativeFeatureEnabled.value = false
    alternativeDrawerVisible.value = false
    clearAlternativePreview()
    alternativeSummary.value = emptyAlternativeSummary()
    return
  }
  try {
    const status = await fetchQuoteBomAlternativeFeatureStatus(
      oaNo.value,
      itemId.value,
    )
    alternativeFeatureEnabled.value = status?.enabled === true
  } catch (error) {
    alternativeFeatureEnabled.value = false
    if (showError) {
      ElMessage.error(error?.message || '获取标准/替代功能状态失败')
    }
  }
  if (!alternativeFeatureEnabled.value) {
    alternativeDrawerVisible.value = false
    clearAlternativePreview()
    alternativeSummary.value = emptyAlternativeSummary()
  }
}

async function loadAlternativeGroups(showError = true) {
  if (!alternativeFeatureEnabled.value) {
    alternativeSummary.value = emptyAlternativeSummary()
    return
  }
  if (!oaNo.value || !itemId.value || !workbench.value.periodMonth) {
    alternativeSummary.value = emptyAlternativeSummary()
    return
  }
  alternativeLoading.value = true
  try {
    alternativeSummary.value = await fetchQuoteBomAlternativeGroups(oaNo.value, itemId.value, {
      periodMonth: workbench.value.periodMonth,
    }) || emptyAlternativeSummary()
  } catch (error) {
    alternativeSummary.value = emptyAlternativeSummary()
    if (showError) {
      ElMessage.error(alternativeErrorMessage(error) || '获取标准/替代组失败')
    }
  } finally {
    alternativeLoading.value = false
  }
}

async function openAlternativeDrawer() {
  if (!alternativeFeatureEnabled.value) return
  clearAlternativePreview()
  alternativeDrawerVisible.value = true
  await loadAlternativeGroups()
  if (canSelectAlternative.value) {
    await Promise.allSettled(
      (alternativeSummary.value.groups || []).map((group) =>
        loadAlternativeHistory(group, false)),
    )
  }
}

async function previewAlternativeSelection({ group, selectedMaterialCode }) {
  if (!quotationWritesAllowed.value) return
  const groupKey = String(group?.alternativeGroupKey || '').trim()
  const materialCode = String(selectedMaterialCode || '').trim()
  if (!groupKey || !materialCode || !workbench.value.periodMonth) return
  const requestId = ++alternativePreviewRequestId
  alternativePreviewLoadingGroup.value = groupKey
  try {
    const result = await previewQuoteEffectiveBomAlternative(
      oaNo.value,
      itemId.value,
      {
        periodMonth: workbench.value.periodMonth,
        alternativeGroupKey: groupKey,
        selectedMaterialCode: materialCode,
      },
    )
    if (requestId !== alternativePreviewRequestId) return
    effectiveBomPreview.value = normalizeQuoteEffectiveBom(result)
  } catch (error) {
    if (requestId !== alternativePreviewRequestId) return
    effectiveBomPreview.value = null
    ElMessage.error(alternativeErrorMessage(error) || '计价方案预览失败')
  } finally {
    if (requestId === alternativePreviewRequestId) {
      alternativePreviewLoadingGroup.value = ''
    }
  }
}

function clearAlternativePreview() {
  alternativePreviewRequestId += 1
  alternativePreviewLoadingGroup.value = ''
  effectiveBomPreview.value = null
}

async function loadAlternativeHistory(group, showError = true) {
  const groupKey = group?.alternativeGroupKey
  if (!groupKey || !workbench.value.periodMonth || !canSelectAlternative.value) return
  alternativeHistoryLoadingGroup.value = groupKey
  try {
    const rows = await fetchQuoteBomAlternativeHistory(
      oaNo.value,
      itemId.value,
      groupKey,
      { periodMonth: workbench.value.periodMonth },
    )
    alternativeHistories.value = {
      ...alternativeHistories.value,
      [groupKey]: Array.isArray(rows) ? rows : [],
    }
  } catch (error) {
    if (showError) ElMessage.error(alternativeErrorMessage(error))
  } finally {
    if (alternativeHistoryLoadingGroup.value === groupKey) {
      alternativeHistoryLoadingGroup.value = ''
    }
  }
}

async function saveAlternativeSelection({ group, selectedMaterialCode }) {
  if (!alternativeFeatureEnabled.value || !quotationWritesAllowed.value) return
  const scope = workbench.value
  if (!group?.alternativeGroupKey || !selectedMaterialCode) return
  if (alternativeSelectionDisabled({
    canSelect: canSelectAlternative.value,
    summary: alternativeSummary.value,
    group,
  })) {
    ElMessage.warning(
      alternativeReviewMessage.value
      || '当前不能修改标准/替代选择',
    )
    return
  }

  alternativeSavingGroupKey.value = group.alternativeGroupKey
  try {
    const selectionBody = {
      periodMonth: workbench.value.periodMonth,
      selectedMaterialCode,
      expectedSelectionVersion: group.selectionVersion,
      expectedBuildBatchId: group.sourceBuildBatchId || workbench.value.buildBatchId,
      selectionRemark: '产品明细页面选择标准/替代件',
    }
    const result = await selectQuoteBomAlternative(
      oaNo.value,
      itemId.value,
      group.alternativeGroupKey,
      selectionBody,
    )
    clearAlternativePreview()
    await refreshAfterAlternativeSelection()
    await loadAlternativeHistory(
      alternativeSummary.value.groups?.find(
        (candidate) => candidate.alternativeGroupKey === group.alternativeGroupKey,
      ) || group,
      false,
    )
    ElMessage.success(formatAlternativeRebuildSummary(result))
    await offerImmediateRecalculation()
  } catch (error) {
    if (applyQuotationLock(error, scope)) return
    const message = alternativeErrorMessage(error)
    ElMessage.error(message)
    if (/ALT_SELECTION_CONFLICT|ALT_SOURCE_STALE/.test(String(error?.message || ''))) {
      await loadAlternativeGroups(false)
    }
  } finally {
    alternativeSavingGroupKey.value = ''
  }
}

async function refreshAfterAlternativeSelection() {
  autoPriceSourceCheckedKey.value = ''
  await loadWorkbench({ resetTab: false, loadChildren: true })
}

async function offerImmediateRecalculation() {
  if (!quotationWritesAllowed.value) return
  try {
    await ElMessageBox.confirm(
      '当前产品的核算输入已变化，是否立即重新核算？',
      '规则保存成功',
      {
        confirmButtonText: '立即重新核算',
        cancelButtonText: '稍后处理',
        type: 'success',
      },
    )
  } catch {
    return
  }
  await submitProductCosting('RULE_CHANGED')
}

function applyQuotationLock(error, scope) {
  if (error?.resultCode !== 423) return false
  if (workbench.value === scope) workbench.value = { ...scope, quotationBlockedByReprice: true }
  return true
}

// 调价可能在读取工作台后开始。遇到写入门禁时保留已读结果，继续加载可查看的资料。
async function prepareAndReload(action) {
  const scope = workbench.value
  try {
    await action()
  } catch (error) {
    if (applyQuotationLock(error, scope)) return
    throw error
  }
  if (workbench.value !== scope) return
  const next = await fetchQuoteCostingWorkbench(scope.header.oaNo, scope.item.id)
  if (workbench.value === scope) workbench.value = next
}

function applyInputGapGuide() {
  if (route.query.guide !== 'costing-input-gap') return
  if (!pricingBomReadyForNextStep.value) {
    activeTab.value = 'PRODUCT_DETAIL'
    return
  }
  const missingSourceCount = currentMissingSourceCount()
  if (missingSourceCount > 0) {
    priceTypeFilter.value = 'MISSING'
    activeTab.value = 'PRICE_TYPE_CONFIRMATION'
    return
  }
  const gapCount = currentPriceSourceGapCount()
  if (gapCount > 0) {
    activeTab.value = 'PRICE_SOURCE_SUPPLEMENT'
    return
  }
  const blockedStep = normalizeTabCode(workbench.value.workflowStatus?.currentBlockedStep)
  activeTab.value = blockedStep || 'COST_RUN'
}

async function applyRouteTab() {
  const requestedTab = normalizeTabCode(route.query.tab)
  if (!requestedTab) return false
  const exists = tabs.value.some((tab) => normalizeTabCode(tab.code) === requestedTab)
  if (!exists) return false
  activeTab.value = requestedTab
  return true
}

async function refreshAfterAction(successText) {
  await loadWorkbench({ resetTab: false, loadChildren: true })
  if (successText) ElMessage.success(successText)
}

function currentMissingSourceCount() {
  return Number(priceTypeSummary.value.missingSourceCount ?? latestPriceType.value.gapCount ?? missingCandidateSourceRows.value.length)
}

function currentPriceSourceGapCount() {
  const count = currentPriceGapCount(pricePrepare.value.readiness?.gapCount,
    pricePrepare.value.gaps?.records, supplement.value)
  return Math.max(count, recoveryIssues.value.length)
}

function guidePriceTypeAfterBomBuild() {
  activeTab.value = 'PRICE_TYPE_CONFIRMATION'
  const missingSourceCount = currentMissingSourceCount()
  if (missingSourceCount > 0) {
    priceTypeFilter.value = 'MISSING'
    localWorkflowGuideText.value = `报价物料明细已生成，系统发现 ${missingSourceCount} 项待检查来源，请检查取价组织及价格源`
    ElMessage.warning(localWorkflowGuideText.value)
    return
  }
  priceTypeFilter.value = 'ALL'
  localWorkflowGuideText.value = '报价物料明细已生成，候选来源已识别，可继续准备价格'
  ElMessage.success(localWorkflowGuideText.value)
}

async function loadPriceType(showError = true) {
  if (!oaNo.value || !itemId.value) return
  const confirmedFeesOnly = canReviewConfirmedFees.value
  const { periodMonth, buildBatchId } = workbench.value
  const no = oaNo.value, id = itemId.value
  priceTypeLoading.value = true
  try {
    const response = await fetchQuotePriceTypeRecognition(no, id, { periodMonth })
    if (no !== oaNo.value || id !== itemId.value || periodMonth !== workbench.value.periodMonth
        || buildBatchId !== workbench.value.buildBatchId) return
    if (!confirmedFeesOnly) {
      priceType.value = response
      return
    }
    if (!canReviewConfirmedFees.value) return
    // 待重算时仍可处理同批 BOM 中待确认的加工费。
    const rows = response.bomBuildBatchId === buildBatchId
      ? flattenRows(response.rows || []).filter(row => row.outsourceProcessingFee
        && (row.processingFeeReview?.confirmedType || row.processingFeeReview?.requiresConfirmation || hasInquiryFee(row)))
      : []
    priceType.value = { bomBuildBatchId: buildBatchId, summary: {}, rows: rows.map(row => ({ ...row, children: [] })) }
  } catch (error) {
    priceType.value = emptyPriceTypeResponse()
    if (showError) ElMessage.error(error?.message || '获取取价来源结果失败')
  } finally {
    priceTypeLoading.value = false
  }
}

// 补价返回、供货比率导入和人工确认共用此入口；普通查询、刷新不触发核算。
async function completePriceSourceMaintenance(result, continueCosting = true) {
  if (historyViewMode.value || costRunActionLoading.value
    || result?.oaNo !== oaNo.value || String(result?.oaFormItemId) !== itemId.value
    || result?.periodMonth !== workbench.value.periodMonth) return
  pricePrepare.value = result
  if (continueCosting && quotationWritesAllowed.value && result.readiness?.status === 'READY') {
    await submitProductCosting()
    return
  }
  await loadWorkbench({ resetTab: false, loadChildren: false })
  await loadCostRun(false)
  activeTab.value = 'PRICE_SOURCE_SUPPLEMENT'
}

let pricePrepareReadRequest = 0
async function loadPricePrepare(showError = true) {
  if (!oaNo.value || !itemId.value || historyViewMode.value) return
  const request = ++pricePrepareReadRequest
  const no = oaNo.value, id = itemId.value, month = workbench.value.periodMonth
  const current = () => request === pricePrepareReadRequest && !historyViewMode.value
    && no === oaNo.value && id === itemId.value && month === workbench.value.periodMonth
  pricePrepareLoading.value = true
  try {
    const checkTechnical = previewBomPrices.value && pricingBomReadyForNextStep.value && canCheckGapMaterials.value
    const result = checkTechnical
      ? await fetchQuoteGapMaterials(no, id, { periodMonth: month, includeFinanceComparison: true })
      : await fetchQuotePricePrepare(no, id, { periodMonth: month })
    if (!current()) return
    pricePrepare.value = result
    autoPriceSourceCheckedKey.value = checkTechnical ? priceSourceAutoCheckKey() : ''
  } catch (error) {
    if (!current()) return
    pricePrepare.value = emptyPricePrepareResponse()
    if (showError) ElMessage.error(error?.message || '获取最终价格生成失败')
  } finally {
    if (request === pricePrepareReadRequest) pricePrepareLoading.value = false
  }
}

let costRunReadRequest = 0
let pendingSavedCostRun = null
async function loadCostRun(showError = true, periodMonth = workbench.value.periodMonth) {
  const request = ++costRunReadRequest
  if (!oaNo.value || !itemId.value) return
  costRunLoading.value = true
  costRunError.value = ''
  try {
    const params = historyViewMode.value
      ? { versionId: historyVersionId.value }
      : { periodMonth }
    const response = await fetchQuoteCostRun(oaNo.value, itemId.value, params)
    if (request !== costRunReadRequest) return
    await applyCostRunResponse(response)
  } catch (error) {
    if (request !== costRunReadRequest) return
    const message = error?.message || '获取成本核算失败'
    resetCostRunResult()
    costRunError.value = message
    if (showError) ElMessage.error(message)
  } finally {
    if (request === costRunReadRequest) costRunLoading.value = false
  }
}

function applyCostRunResponse(response) {
  costRun.value = response || emptyCostRunResponse()
  selectedCostRunVersionId.value = costRun.value.currentDisplayVersion?.id ?? null
  costRunError.value = ''
}

function resetCostRunResult() {
  costRun.value = emptyCostRunResponse()
  selectedCostRunVersionId.value = null
}

async function selectCostRunVersion(row) {
  if (!row?.id || row.id === selectedCostRunVersionId.value) return
  const request = ++costRunReadRequest
  costRunLoading.value = true
  costRunError.value = ''
  selectedCostRunVersionId.value = row.id
  try {
    const response = await fetchQuoteCostRun(oaNo.value, itemId.value, {
      versionId: row.id,
    })
    if (request !== costRunReadRequest) return
    await applyCostRunResponse(response)
  } catch (error) {
    if (request !== costRunReadRequest) return
    const message = error?.message || '获取历史成本版本失败'
    costRunError.value = message
    selectedCostRunVersionId.value = displayedCostVersion.value.id ?? null
    ElMessage.error(message)
  } finally {
    if (request === costRunReadRequest) costRunLoading.value = false
  }
}

function goBack() {
  router.push({
    path: `/ingest/quote-requests/${encodeURIComponent(oaNo.value)}`,
    query: { itemId: route.query.returnItemId || itemId.value },
  })
}

function openCurrentCosting() {
  router.replace({
    path: route.path,
    query: { tab: 'COST_RUN', returnItemId: route.query.returnItemId || itemId.value },
  })
}

let effectiveBomRead = 0
function clearEffectiveBom(state = '') {
  effectiveBomRead++
  effectiveBomLoading.value = false
  clearAlternativePreview()
  effectiveBom.value = emptyQuoteEffectiveBom(state)
  selectedBomNode.value = null
  bomNodeDrawerVisible.value = false
}

async function loadEffectiveBom(showError = true) {
  if (!oaNo.value || !itemId.value) {
    clearEffectiveBom()
    return
  }
  const read = ++effectiveBomRead, no = oaNo.value, id = itemId.value, version = historyVersionId.value
  const current = () => read === effectiveBomRead && no === oaNo.value && id === itemId.value
    && version === historyVersionId.value
  effectiveBomLoading.value = true
  try {
    const response = await fetchQuoteEffectiveBom(no, id, { suppressErrorToast: true })
    if (current()) effectiveBom.value = normalizeQuoteEffectiveBom(response)
  } catch (error) {
    if (!current()) return
    if (isEffectiveBomNotPreparedError(error)) {
      clearEffectiveBom('NOT_PREPARED')
      return
    }
    const message = error?.message || '查询最终有效 BOM 失败'
    effectiveBom.value = normalizeQuoteEffectiveBom({
      state: 'ERROR',
      blockIssues: [{ issueCode: 'EFFECTIVE_BOM_LOAD_FAILED', message }],
    })
    if (showError) ElMessage.error(message)
  } finally {
    if (read === effectiveBomRead) effectiveBomLoading.value = false
  }
}

async function removeDrawingPurchase(node) {
  if (!canRemoveDrawingPurchase.value || removingDrawingPurchase.value) return
  const no = oaNo.value, id = itemId.value, variant = effectiveBom.value.effectiveVariantHash
  removingDrawingPurchase.value = true
  try {
    const updated = await removeQuoteDrawingPurchase(no, id,
      { sourcePath: node.sourceNodePath, expectedVariantHash: variant })
    if (no !== oaNo.value || id !== itemId.value) return
    effectiveBom.value = normalizeQuoteEffectiveBom(updated)
    autoPriceSourceCheckedKey.value = ''
    await loadWorkbench({ resetTab: false, loadChildren: true, keepCurrentTree: true })
    ElMessage.success('已删除计价物料行')
  } catch (error) {
    ElMessage.error(error?.message || '删除计价物料失败')
  } finally {
    removingDrawingPurchase.value = false
  }
}

function openOrderMaterialShapes(materialCode = '') {
  if (historyViewMode.value) return
  router.push({ name: 'ingest-quote-request-detail', params: { oaNo: oaNo.value }, query: { tab: 'material-shapes', ...(materialCode ? { materialCode } : {}) } })
}

const savedPricingBomVisible = ref(false), savedPricingBomTree = ref([])
async function openSavedPricingBom() {
  const version = costRun.value.sheet?.identity?.versionId
  if (!version) return
  try {
    const saved = await fetchSavedPricingBom(oaNo.value, itemId.value, version)
    if (!saved?.nodes?.length) { ElMessage.info('此历史版本未保存计价树快照'); return }
    savedPricingBomTree.value = buildQuoteEffectiveBomTree(saved.nodes)
    savedPricingBomVisible.value = true
  } catch (error) { ElMessage.error(error?.message || '版本计价树读取失败') }
}

async function editShapeFromSheet(row) {
  if (historyViewMode.value || !row.multiPriceSource || !canSelectAlternative.value) return
  openOrderMaterialShapes(row.code)
}

async function preparePricingBomForNextStep(force = false) {
  if (!quotationWritesAllowed.value) return false
  const scope = workbench.value
  if (pricingBomReadyForNextStep.value && !force) return true
  if (effectiveBomPreparing.value) return false
  if (!effectiveBomCanPrepare(effectiveBom.value)) {
    ElMessage.warning(effectiveBomBlocked.value
      ? '请先处理本次计价 BOM 的数据问题'
      : '本次计价 BOM 尚未准备好')
    return false
  }
  effectiveBomPreparing.value = true
  try {
    const prepared = await prepareQuoteEffectiveBomCosting(oaNo.value, itemId.value)
    await loadWorkbench({ resetTab: false, loadChildren: true })
    if (!costingBomMatchesPreparedBuild(prepared, workbench.value)) {
      ElMessage.error('本次计价 BOM 自动生成失败，请联系管理员检查')
      return false
    }
    ElMessage.success('已按当前计价 BOM 生成报价物料明细')
    return true
  } catch (error) {
    if (!applyQuotationLock(error, scope)) ElMessage.error(error?.message || '生成报价物料明细失败')
    return false
  } finally {
    effectiveBomPreparing.value = false
  }
}

async function regenerateCurrentBom() {
  if (await preparePricingBomForNextStep(true)) {
    guidePriceTypeAfterBomBuild()
  }
}

function openBomNodeDetail(node) {
  selectedBomNode.value = node
  bomNodeDrawerVisible.value = true
}

function expandBomTree() {
  setBomTreeExpanded(true)
}

function collapseBomTree() {
  setBomTreeExpanded(false)
}

function setBomTreeExpanded(expanded) {
  // 此树位于 v-for 生成的标签页内，Vue 会把同名模板 ref 收集成数组；取当前真实的 ElTree 实例。
  const tree = Array.isArray(bomTreeRef.value)
    ? bomTreeRef.value.find((candidate) => candidate?.getNode)
    : bomTreeRef.value
  if (!tree?.getNode) return
  const roots = effectiveBomTreeData.value
  const visitNode = (node) => {
    if (!node) return
    if (expanded) node.expand()
    // 折叠节点的子节点可能尚未渲染，不能再按 key 逐个 getNode；从公开 Node.childNodes 递归才完整。
    const childNodes = Array.isArray(node.childNodes) ? node.childNodes : []
    childNodes.forEach(visitNode)
    if (!expanded) node.collapse()
  }
  roots.forEach((data) => {
    const key = data?.nodeKey
    visitNode(key ? tree.getNode(key) : null)
  })
}

function effectiveShapeInfo(node) {
  return effectiveShapeMeta(node?.effectiveMaterialShape)
}

function isStructureRootNode(node) {
  return node?.shapeResolutionSource === 'STRUCTURE_ROOT'
}

function effectiveNodeSignature(node) {
  return [
    node?.parentNodeKey,
    node?.materialCode,
    node?.effectiveMaterialShape,
    node?.alternativeChildType,
    node?.shapeResolutionSource,
  ].map((value) => String(value ?? '')).join('|')
}

function isEffectiveBomPreviewChanged(node) {
  return effectiveBomPreviewChangedNodeKeys.value.has(String(node?.nodeKey || ''))
}

function hasEffectiveBomChildren(node) {
  return Array.isArray(node?.children) && node.children.length > 0
}

function effectiveAlternativeInfo(node) {
  return effectiveAlternativeNodeMeta(node, effectiveAlternativeGroupKeys.value)
}

function shouldShowEffectiveNodeEvidence(node) {
  return !isStructureRootNode(node) && effectiveNodeEvidenceVisible(node)
}

function effectiveShapeSourceText(node) {
  return effectiveShapeSourceLabel(node?.shapeResolutionSource)
}

function effectiveSupplierText(node) {
  return effectiveSupplierEvidence(node)
}

function openMaterialPriceTypePage() {
  const first = missingCandidateSourceRows.value[0] || {}
  router.push({
    path: '/base/map',
    query: {
      materialCode: first.materialCode || '',
      priceOrgCode: first.priceOrgCode || '',
      oaNo: oaNo.value,
      oaFormItemId: itemId.value,
      productCode: costingProductCode.value,
      periodMonth: workbench.value.periodMonth || '',
      returnTo: route.fullPath,
    },
  }).catch(() => {
    ElMessage.info('请到价格源管理下的物料价格类型对照查看取价顺序')
  })
}

async function generatePricePrepare(successText = '最终价格已生成') {
  if (!quotationWritesAllowed.value) return false
  const scope = workbench.value
  pricePrepareActionLoading.value = true
  try {
    await generateQuotePricePrepare(oaNo.value, itemId.value, {
      periodMonth: workbench.value.periodMonth,
    })
    await refreshAfterAction(successText)
    return true
  } catch (error) {
    if (!applyQuotationLock(error, scope)) ElMessage.error(error?.message || '生成最终价格失败')
    return false
  } finally {
    pricePrepareActionLoading.value = false
  }
}

const scrapMappingConfirming = ref(false)
async function confirmMonthScrapMappings() {
  if (scrapMappingConfirming.value || !quotationWritesAllowed.value) return
  const scope = priceSourceAutoCheckKey()
  const month = workbench.value.periodMonth
  scrapMappingConfirming.value = true
  try {
    const result = await confirmQuoteScrapMappings(oaNo.value, itemId.value, month)
    if (scope !== priceSourceAutoCheckKey() || historyViewMode.value) return
    const summary = `${month} 新确认 ${result.confirmed} 项，其中 U9 补录 ${result.u9Added} 项，之前已确认 ${result.alreadyConfirmed} 项`
    if (result.unresolved?.length) ElMessage.warning(`${summary}。需人工核对：${result.unresolved.join('、')}`)
    else ElMessage.success(summary)
    await runPriceSourceCheck('', true)
  } catch (error) {
    if (scope === priceSourceAutoCheckKey()) ElMessage.error(error?.message || '确认废料映射失败')
  } finally {
    scrapMappingConfirming.value = false
  }
}

// 确认已提交但技术资料仍缺失，只刷新来源识别和当前缺口，不再生成价格或发起成本核算。
function refreshSupplierPriceSources() {
  if (drawingPriceView.value) return loadDrawingMaterials(true)
  return Promise.all([loadPriceType(false), runPriceSourceCheck('', true)])
}

async function runPriceSourceCheck(successText = '价格源已自动检查', refreshCandidates = false) {
  if (!canCheckGapMaterials.value || pricePrepareActionLoading.value || autoPriceSourceChecking.value) {
    return false
  }
  autoPriceSourceChecking.value = true
  priceSourceCheckError.value = ''
  try {
    const scope = priceSourceAutoCheckKey()
    const result = await fetchQuoteGapMaterials(oaNo.value, itemId.value, {
      periodMonth: workbench.value.periodMonth,
      refreshCandidates,
      ...(previewBomPrices.value ? { includeFinanceComparison: true } : {}),
    })
    if (scope !== priceSourceAutoCheckKey() || historyViewMode.value) return false
    pricePrepare.value = result
    if (successText) ElMessage.success(successText)
    return pricePrepare.value
  } catch (error) {
    priceSourceCheckError.value = error?.message || '检查价格源失败，请重新检查'
    ElMessage.error(priceSourceCheckError.value)
    return false
  } finally {
    autoPriceSourceChecking.value = false
  }
}

function currentPriceSourceTab() {
  return tabs.value.find((tab) => normalizeTabCode(tab.code) === 'PRICE_SOURCE_SUPPLEMENT')
}

function priceSourceAutoCheckKey() {
  return [
    oaNo.value,
    itemId.value,
    workbench.value.periodMonth || '',
    workbench.value.buildBatchId || '',
  ].join('|')
}

async function ensurePriceSourceChecked() {
  if (activeTab.value !== 'PRICE_SOURCE_SUPPLEMENT' || loading.value || refreshingTabs.value || pricePrepareLoading.value) return
  if (route.query.refreshPriceSource === '1' || returnPriceSourceRefreshing.value || costRunActionLoading.value) return
  const tab = currentPriceSourceTab()
  if (partialDrawing.value || isBlockedTab(tab)) return
  const checkKey = priceSourceAutoCheckKey()
  if (autoPriceSourceCheckedKey.value === checkKey) return
  const checked = await runPriceSourceCheck('价格源已自动检查')
  if (checked) {
    autoPriceSourceCheckedKey.value = checkKey
  }
}

function priceSourceReturnTo() {
  const url = new URL(route.fullPath || '/', 'http://local')
  url.searchParams.set('tab', 'PRICE_SOURCE_SUPPLEMENT')
  url.searchParams.set('refreshPriceSource', '1')
  return `${url.pathname}${url.search}${url.hash}`
}

async function refreshPriceSourceFromReturn() {
  if (route.query.refreshPriceSource !== '1' || returnPriceSourceRefreshing.value) return
  const tab = currentPriceSourceTab()
  const fromTechnicalImport = route.query.technicalPriceReturn === '1'
  if (!fromTechnicalImport && !partialDrawing.value && isBlockedTab(tab)) return
  returnPriceSourceRefreshing.value = true
  activeTab.value = 'PRICE_SOURCE_SUPPLEMENT'
  const query = { ...route.query }
  delete query.refreshPriceSource
  delete query.technicalPriceReturn
  query.tab = 'PRICE_SOURCE_SUPPLEMENT'
  await router.replace({ path: route.path, query }).catch(() => {})
  try {
    autoPriceSourceCheckedKey.value = ''
    if (fromTechnicalImport || partialDrawing.value) {
      await refreshWorkbench()
      return
    }
    const result = await runPriceSourceCheck('', true)
    if (result) {
      autoPriceSourceCheckedKey.value = priceSourceAutoCheckKey()
      await completePriceSourceMaintenance(result)
    }
  } finally {
    returnPriceSourceRefreshing.value = false
  }
}

const technicalPriceCorrection = computed(() => pricePrepare.value.technicalPriceCorrection)
const formulaReasons = computed(() => new Map((technicalPriceCorrection.value?.items || [])
  .filter(item => item.materialNo && item.message)
  .map(item => [item.materialNo, item.message])))
const correctionDownloading = ref(false)
async function downloadTechnicalFormulas() {
  const correction = technicalPriceCorrection.value
  if (!correction?.canDownload || correctionDownloading.value) return
  correctionDownloading.value = true
  try {
    const params = new URLSearchParams({ periodMonth: correction.periodMonth, technicalVersionId: correction.technicalVersionId })
    await downloadAuthenticatedBlob(`/api/v1/quote-requests/${encodeURIComponent(oaNo.value)}/items/${itemId.value}/price-prepare/technical-formulas/export?${params}`, '待修正联动公式.xlsx')
  } catch (error) { ElMessage.error(error.message || '下载待修正公式失败') }
  finally { correctionDownloading.value = false }
}
function openTechnicalPriceImport() {
  const correction = technicalPriceCorrection.value
  if (!correction?.canDownload || historyViewMode.value) return
  router.push({ path: '/price/linked/result', query: {
    oaNo: correction.oaNo, oaFormItemId: String(correction.oaFormItemId),
    pricingMonth: correction.periodMonth, businessUnitType: correction.businessUnitType,
    technicalVersionId: String(correction.technicalVersionId), returnTo: priceSourceReturnTo(),
  } })
}

function openProductSupplement() {
  // 返回核算时才需要产品行。工作台按本单和核算月列出全部待补产品。
  router.push({ path: '/collaboration/tasks', query: {
    oaNo: oaNo.value, accountingMonth: displayedPeriodMonth.value,
    returnItemId: String(itemId.value), returnTab: activeTab.value,
  } })
}

function openPriceSource(row) {
  if (row?.isGapContext) return
  if (technicalFormulaReason(row, formulaReasons.value)) {
    workspaceRef.value?.querySelector('.technical-price-correction')?.scrollIntoView({ block: 'center' })
    return
  }
  if (isProcessingFeeConfirmationGap(row)) {
    activeTab.value = 'PRICE_TYPE_CONFIRMATION'
    return
  }
  if (row?.gapType === 'PRICE_SOURCE_ERROR') {
    ElMessage.info(row.message || '请先核实已有价格来源，再重新检查取价')
    return
  }
  const kind = priceSourceGapKind(row)
  if (kind === 'SCRAP_MAPPING') {
    ElMessage.info('该缺口请在缺口行选择“补充废料映射”或“确认无废料，按0处理”')
    return
  }
  const paths = {
    RAW_PRICE: '/collaboration/tasks',
    SCRAP_PRICE: '/price/scrap',
    FIXED: '/price/fixed',
    SETTLE_FIXED: '/price/settlement',
    SETTLE_LINKED: '/price/settlement',
    LINKED: '/price/linked/result',
    RANGE: '/price/range',
  }
  const path = paths[kind]
  if (!path) {
    ElMessage.info('该缺口未返回可维护价格源类型，请重新检查价格源或按说明处理')
    return
  }
  const materialCode = row?.gapMaterialCode || row?.materialCode || ''
  const pricingMonth = workbench.value.periodMonth || ''
  router.push({
    path,
    query: {
      materialCode,
      pricingMonth,
      periodMonth: pricingMonth,
      oaNo: oaNo.value,
      oaFormItemId: itemId.value,
      productCode: costingProductCode.value,
      businessUnitType: priceSourceBusinessUnitType(row),
      returnTo: priceSourceReturnTo(),
    },
  }).catch(() => {
    ElMessage.info('请到价格源管理下维护对应价格源')
  })
}

function goSupplementScrapMapping(row) {
  const materialCode = actionMaterialNo(row)
  router.push({
    path: '/base/cms-cost/material-scrap-refs',
    query: materialCode ? { materialCode } : {},
  }).catch(() => {
    ElMessage.info('请到基础数据下维护 CMS 回收废料映射')
  })
}

function openNoScrapConfirmDialog(row) {
  const materialNo = actionMaterialNo(row)
  const periodMonth = actionPeriodMonth(row)
  const businessUnitType = priceSourceBusinessUnitType(row)
  if (!materialNo) {
    ElMessage.warning('缺少无废料确认的料号')
    return
  }
  if (!periodMonth) {
    ElMessage.warning('缺少核算月份，无法确认无废料')
    return
  }
  if (!businessUnitType) {
    ElMessage.warning('缺少业务单元，无法确认无废料')
    return
  }
  currentNoScrapGap.value = row
  noScrapConfirmContext.value = {
    oaNo: row?.oaNo || oaNo.value,
    topProductCode: row?.topProductCode || costingProductCode.value,
    materialNo,
    materialName: row?.gapMaterialName || row?.materialName || '',
    businessUnitType,
    periodMonth,
  }
  noScrapConfirmForm.value = { confirmReason: '' }
  noScrapConfirmDialogVisible.value = true
}

async function submitNoScrapConfirm() {
  const reason = String(noScrapConfirmForm.value.confirmReason || '').trim()
  if (!reason) {
    ElMessage.warning('请输入确认原因')
    return
  }
  const row = currentNoScrapGap.value
  const context = noScrapConfirmContext.value
  if (!row || !context.materialNo || !context.businessUnitType || !context.periodMonth) {
    ElMessage.error('缺少无废料确认上下文，请刷新后重试')
    return
  }
  noScrapConfirming.value = true
  try {
    await confirmPricePrepareNoScrap({
      businessUnitType: context.businessUnitType,
      materialNo: context.materialNo,
      materialName: context.materialName,
      effectiveFromMonth: context.periodMonth,
      confirmReason: reason,
      sourceOaNo: context.oaNo,
      sourceGapId: row?.id,
    })
    noScrapConfirmDialogVisible.value = false
    autoPriceSourceCheckedKey.value = ''
    const checked = await runPriceSourceCheck('无废料已确认，价格源已刷新')
    if (checked) {
      autoPriceSourceCheckedKey.value = priceSourceAutoCheckKey()
    } else {
      await loadPricePrepare(false)
    }
  } catch (error) {
    ElMessage.error(error?.message || '确认无废料失败')
  } finally {
    noScrapConfirming.value = false
  }
}

function priceSourceSupplementText(tab) {
  if (drawingPriceView.value) {
    if (sourceCheck.value.supplierPriceReviewMaterials.some(row => row.quickRatios && !row.quickRatios.highestSupplierCode))
      return '可直接选择供应商，也可导入供货比率'
    if (sourceGaps.value.length) return '请根据缺口行的价格类型维护对应价格源'
    return drawingPriceState.value.packaging.length ? '包装已填写单价，审批通过后生效' : '当前已检查的物料没有待补价格。'
  }
  if (isBlockedTab(tab)) {
    return tab.blockedReason || '请先生成报价物料，再检查取价来源'
  }
  if (recoveryIssues.value.length) return '委外废料回收资料待补齐'
  if (pricePrepare.value.supplierPriceReviews?.some(row => row.scope?.priceType === 'SRM_PURCHASE')) {
    return pricePrepare.value.supplierPriceReviewMaterials?.some(row => row.quickRatios && !row.quickRatios.highestSupplierCode)
      ? '可直接选择供应商，也可导入供货比率。价格补齐后自动继续核算'
      : '请财务补齐供货比率后重新核算'
  }
  if (pricePrepare.value.supplierPriceReviews?.some(row => row.status !== 'FALLBACK_HIGH')) {
    return '请确认是否有供货比率新增审核，价格补齐后自动继续核算'
  }
  if (pricePrepareGaps.value.some(isProcessingFeeConfirmationGap)) {
    return '委外加工费有多个可用来源，请财务在「取价来源」确认后再核算。'
  }
  if (pricePrepareGaps.value.some(isMaterialLinkageGap)) {
    return '请财务补录联动价格表。已补录仍提示时，请核对该物料的已采用月价。'
  }
  if (priceSourceGapSummary.value.total > 0) {
    return '请根据缺口行的价格类型维护对应价格源'
  }
  if (!priceSourceChecked.value) {
    return '系统将自动检查价格源；如果价格源已维护完整，会同时生成最终价格'
  }
  if (!priceSourceReady.value) {
    return pricePrepare.value.readiness?.message || '本次价格尚未就绪，请查看缺口并补齐资料'
  }
  return '价格源已齐全，可生成最终价格'
}

function priceSourceGapTypeText(row) {
  const type = row?.priceType
  if (row.isGapContext) return type || ''
  if (row.gapType === 'OUTSOURCE_WEIGHT') return '委外回收重量'
  if (isMaterialLinkageGap(row)) return '联动价'
  if (isMissingScrapMappingGap(row)) return '废料映射'
  if (priceSourceGapKind(row) === 'RAW_PRICE') return '原材料'
  if (priceSourceGapKind(row) === 'SCRAP_PRICE') return '废料'
  if (type) return type
  const labels = {
    FIXED: '固定采购价',
    SETTLE_FIXED: '结算固定价',
    SETTLE_LINKED: '结算联动价',
    LINKED: '联动价',
    RANGE: '区间价',
    MAKE: '自制件',
    SCRAP_MAPPING: '废料映射',
    UNRESOLVED: '暂无可用来源',
  }
  return labels[priceSourceGapKind(row)] || '-'
}

function priceSourceGapActionText(row) {
  if (row?.isGapContext) return ''
  if (row?.gapType === 'PRICE_SOURCE_ERROR') return '先处理已有价格的供货或来源问题，再重新检查取价'
  const materialCode = row?.gapMaterialCode || row?.materialCode || ''
  if (isMissingScrapMappingGap(row)) {
    const actionCode = actionMaterialNo(row) || materialCode
    const label = isNoScrapConfirmed(row)
      ? '已确认无废料，重新检查后按0处理'
      : '补充废料映射；如确无废料可确认按0处理'
    return actionCode ? `${label}：${actionCode}` : label
  }
  const labels = {
    RAW_PRICE: '核对原材料价格；确无可用价格时在补录工作台补价',
    SCRAP_PRICE: '维护实际缺价废料的价格',
    FIXED: '维护固定采购价价格源',
    SETTLE_FIXED: '维护结算固定价价格源',
    SETTLE_LINKED: '维护结算联动价及重量',
    LINKED: '维护联动价结果',
    RANGE: '维护区间价价格源',
    MAKE: '自制件价格由原材料/废料价格生成，请按缺口说明处理',
    UNRESOLVED: '当前取价顺序下无可用价格，请查看缺口原因并维护适用价格源',
  }
  const label = labels[priceSourceGapKind(row)] || labels.UNRESOLVED
  return materialCode ? `${label}：${materialCode}` : label
}

function priceSourceGapButtonText(row) {
  if (technicalFormulaReason(row, formulaReasons.value)) return '查看待修正公式'
  if (isProcessingFeeConfirmationGap(row)) return '前往取价来源'
  if (row?.gapType === 'PRICE_SOURCE_ERROR') return '查看来源问题'
  const labels = {
    RAW_PRICE: '去补录工作台',
    SCRAP_PRICE: '去维护废料价格',
    FIXED: '去维护固定采购价',
    SETTLE_FIXED: '去维护结算固定价',
    SETTLE_LINKED: '去维护结算联动价',
    LINKED: '去维护联动价',
    RANGE: '去维护区间价',
    MAKE: '查看说明',
    SCRAP_MAPPING: '处理废料映射',
    UNRESOLVED: '查看说明',
  }
  return labels[priceSourceGapKind(row)] || labels.UNRESOLVED
}

function isProcessingFeeConfirmationGap(row) {
  return row?.reasonCode === 'OUTSOURCE_FEE_CONFIRMATION_REQUIRED'
}

function emptyNoScrapConfirmContext() {
  return {
    oaNo: '',
    topProductCode: '',
    materialNo: '',
    materialName: '',
    businessUnitType: '',
    periodMonth: '',
  }
}

function actionMaterialNo(row) {
  return row?.actionMaterialNo || row?.gapMaterialCode || row?.materialCode || ''
}

function actionPeriodMonth(row) {
  return row?.periodMonth || row?.priceMonth || row?.effectiveFromMonth || workbench.value.periodMonth || ''
}

function priceSourceBusinessUnitType(row) {
  return row?.businessUnitType
    || item.value.businessUnitType
    || header.value.businessUnitType
    || workbench.value.businessUnitType
    || ''
}

function noScrapConfirmation(row) {
  return row?.noScrapConfirmation || {}
}

function noScrapConfirmationStatus(row) {
  return row?.noScrapConfirmationStatus
    || row?.confirmationStatus
    || row?.noScrapStatus
    || noScrapConfirmation(row).status
    || (row?.noScrapConfirmationId ? 'ACTIVE' : '')
}

function isNoScrapConfirmed(row) {
  return noScrapConfirmationStatus(row) === 'ACTIVE'
}

function canConfirmNoScrap(row) {
  return isMissingScrapMappingGap(row)
    && !isOutsourceRecoveryGap(row)
    && row?.canConfirmNoScrap !== false
    && !isNoScrapConfirmed(row)
}

async function submitProductCosting(reason = 'USER_REQUEST') {
  if (costRunActionLoading.value || historyViewMode.value) return
  if (!quotationWritesAllowed.value) return
  const scope = workbench.value
  const product = itemId.value, order = oaNo.value
  localWorkflowGuideText.value = ''
  costRunActionLoading.value = true
  costRunError.value = ''
  try {
    const checkMaterials = ['USER_REQUEST', 'DRAWING_CONFIRMED'].includes(reason)
    const outcome = checkMaterials
      ? await materials.submit({ itemId: Number(itemId.value), periodMonth: workbench.value.periodMonth }) : null
    if (checkMaterials && !outcome) return
    if (outcome) await drawingContinuation.remember(outcome, { itemId: Number(itemId.value), periodMonth: workbench.value.periodMonth })
    const result = checkMaterials
      ? outcome.product || outcome.checks?.find(check => String(check.oaFormItemId) === itemId.value)
      : await submitQuoteProductCostRun(oaNo.value, itemId.value, { periodMonth: workbench.value.periodMonth, reason })
    classificationRevision.value++
    if (result?.pipelineStatus === 'SUCCESS') {
      activeTab.value = 'COST_RUN'
      await loadWorkbench({ costResultOnly: true })
    } else {
      await loadWorkbench({ resetTab: false, loadChildren: true })
    }
    if (order !== oaNo.value || product !== itemId.value || historyViewMode.value || scope.periodMonth !== workbench.value.periodMonth) return
    if (result?.monthlyPriceNotice) ElMessage.info({ message: result.monthlyPriceNotice, duration: 6000 })
    if (outcome && !result) {
      localWorkflowGuideText.value = outcome.preparation.message
      ElMessage.warning(outcome.preparation.message)
      return
    }
    if (result?.pipelineStatus === 'SUCCESS') {
      localWorkflowGuideText.value = ''
      activeTab.value = 'COST_RUN'
      if (costRunError.value || workbenchLoadError.value) {
        ElMessage.warning('本产品已核算完成，结果页面读取失败，请刷新查看')
        return
      }
      const nextQuery = { ...route.query, tab: 'COST_RUN' }
      delete nextQuery.guide
      delete nextQuery.productFeeMonth
      await router.replace({ query: nextQuery })
      ElMessage.success(result.reusedSuccess ? '当前结果已是最新，无需重复核算' : '本产品核算完成并生成成功版本')
      return
    }
    if (result?.errorCode === 'MATERIAL_CHOICE_REQUIRED') {
      ElMessage.error(result.message)
      return
    }
    localWorkflowGuideText.value = costingGapMessage(result)
    activeTab.value = productCostingResultTab(result?.currentStep)
    if (result?.pipelineStatus === 'BLOCKED') {
      let notice = result.message
      if (result.currentStep === 'QUOTE_BOM') {
        const issue = drawingPreparation.value.type === 'warning' && drawingPreparation.value.dataIssue
        if (issue && notice === currentDrawingWorkspace.value?.current?.errorMessage) notice = issue.noticeTitle
        else notice = drawingFormatNotice(notice) || notice
      }
      ElMessage.warning(notice || '核算未完成，请查看缺口')
      return
    }
    costRunError.value = localWorkflowGuideText.value
    ElMessage.error(costRunError.value)
  } catch (error) {
    if (applyQuotationLock(error, scope)) return
    costRunError.value = error?.message || '开始核算失败'
    ElMessage.error(costRunError.value)
  } finally {
    costRunActionLoading.value = false
    if (!historyViewMode.value) await ensurePriceSourceChecked()
  }
}

function productCostingResultTab(step) {
  const normalized = normalizeTabCode(step)
  if (normalized === 'PRICE_PREPARE') return 'PRICE_SOURCE_SUPPLEMENT'
  if (normalized === 'PRICE_TYPE_CONFIRMATION') return 'PRICE_TYPE_CONFIRMATION'
  if (normalized === 'COST_RUN') return 'COST_RUN'
  return 'PRODUCT_DETAIL'
}

async function exportCostRun(row = null) {
  const versionId = row?.id || displayedCostVersion.value.id
  if (!versionId) return
  costRunActionLoading.value = true
  try {
    await exportQuoteCostRunVersion(oaNo.value, itemId.value, versionId)
  } catch (error) {
    ElMessage.error(error?.message || '导出成本核算失败')
  } finally {
    costRunActionLoading.value = false
  }
}

function openCostRunDetail(row = null) {
  if (!oaNo.value || !costingProductCode.value) {
    ElMessage.error('缺少 OA 单号或产品身份')
    return
  }
  const displayVersion = row || costRun.value.currentDisplayVersion || costRun.value.latestTrial || {}
  if (!displayVersion.costRunNo) {
    ElMessage.error('当前成本版本缺少核算单号')
    return
  }
  const productCode = costRun.value.resultHeader?.productCode || costingProductCode.value
  const savedHeader = costRun.value.sheet?.header
  router.push({
    name: 'cost-run-detail',
    params: { oaNo: oaNo.value, itemId: itemId.value },
    query: {
      customer: savedHeader?.customerName || header.value.customer || '',
      productName: costRun.value.resultHeader?.productName || savedHeader?.productName || item.value.productName || '',
      productModel: costRun.value.resultHeader?.productModel || savedHeader?.productModel || item.value.sunlModel || item.value.spec || '',
      productCode,
      materialCode: productCode,
      customerDrawing: savedHeader?.customerDrawing || item.value.customerDrawing || '',
      costRunNo: displayVersion.costRunNo || '',
      versionNo: displayVersion.versionNo || displayVersion.costRunNo || '',
      versionId: displayVersion.id,
    },
  })
}

function openSheetTrace(row) {
  traceVersion.value = { ...displayedCostVersion.value, initialTrace: { rowKey: row.key, partItemId: row.partItemIds?.[0], costItemId: row.costItemIds?.[0], costCode: row.code } }
  traceDrawerVisible.value = true
}

async function showSavedLaborCost(costing) {
  if (costing.oaNo !== oaNo.value || String(costing.oaFormItemId) !== itemId.value) return
  const saved = costing.savedCostRun
  const matchesVersion = String(saved?.sheet?.identity?.versionId) === String(costing.costVersionId)
    && String(saved?.currentDisplayVersion?.id) === String(costing.costVersionId)
  if (historyViewMode.value) {
    if (matchesVersion) pendingSavedCostRun = saved
    await router.replace({ query: { ...route.query, tab: 'COST_RUN', versionId: costing.costVersionId,
      historyResultKind: 'recalculation' } })
    return
  }
  activeTab.value = 'COST_RUN'
  if (matchesVersion) {
    ++costRunReadRequest
    inputTabsNeedRefresh.value = true
    applyCostRunResponse(saved)
    costRunLoading.value = false
    traceDrawerVisible.value = false
    return
  }
  await loadWorkbench({ costResultOnly: true })
}

async function openCostRunTrace(row) {
  if (!row?.costRunNo) {
    ElMessage.error('当前成本版本缺少核算单号')
    return
  }
  traceVersion.value = row
  traceDrawerVisible.value = true
}

function formatMoney(value) {
  if (value === null || value === undefined || value === '') return '-'
  return Number.isFinite(Number(value)) ? Number(value).toLocaleString('zh-CN') : value
}

function formatPrice(value) {
  return formatSnapshotDecimal(value, 3)
}

function formatSignedMoney(value) {
  if (value === null || value === undefined || value === '') return '-'
  const number = Number(value)
  const formatted = formatMoney(value)
  return Number.isFinite(number) && number > 0 ? `+${formatted}` : formatted
}

function formatPercent(value) {
  if (value === null || value === undefined || value === '') return '-'
  return `${formatSnapshotDecimal(value, 2)}%`
}

function normalizeCuPricePerKg(value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(String(value).replaceAll(',', ''))
  if (!Number.isFinite(number)) return value
  return number > 1000 ? number / 1000 : number
}

function normalizeTabCode(code) {
  const value = String(code || '')
  const aliases = {
    QUOTE_PRODUCT_BOM: 'QUOTE_BOM',
    PRODUCT_PRICE_TYPE: 'PRICE_TYPE_CONFIRMATION',
    PRICE_MANAGEMENT: 'PRICE_TYPE_CONFIRMATION',
    PRICE_PREPARATION: 'PRICE_PREPARE',
    COST_ACCOUNTING: 'COST_RUN',
  }
  return aliases[value] || value
}

function buildTab(byCode, code, name) {
  const tab = byCode.get(code) || {}
  return {
    ...tab,
    code,
    name,
    status: tab.status || 'PENDING',
  }
}

function buildPriceSourceSupplementTab(priceTypeTab, prepareTab) {
  const gapCount = currentPriceSourceGapCount()
  const priceTypeStatus = priceTypeTab?.status || 'BLOCKED'
  if (priceTypeStatus !== 'DONE') {
    return {
      code: 'PRICE_SOURCE_SUPPLEMENT',
      name: '价格源维护',
      status: 'BLOCKED',
      blockedReason: '请先生成报价物料',
    }
  }
  if (gapCount > 0) {
    return {
      code: 'PRICE_SOURCE_SUPPLEMENT',
      name: '价格源维护',
      status: 'PARTIAL',
      blockedReason: `存在 ${gapCount} 项价格源缺口`,
    }
  }
  const hasGeneratedPrice = prepareTab?.status === 'DONE'
  if (!priceSourceChecked.value) {
    return {
      code: 'PRICE_SOURCE_SUPPLEMENT',
      name: '价格源维护',
      status: 'PENDING',
      blockedReason: '系统将按取价顺序检查价格源',
    }
  }
  return {
    code: 'PRICE_SOURCE_SUPPLEMENT',
    name: '价格源维护',
    status: hasGeneratedPrice ? 'DONE' : 'READY',
    blockedReason: hasGeneratedPrice ? '' : '可按取价顺序检查价格源并生成最终价格',
  }
}

function isQuoteBomTab(code) {
  return normalizeTabCode(code) === 'QUOTE_BOM'
}

function isPriceTypeTab(code) {
  return normalizeTabCode(code) === 'PRICE_TYPE_CONFIRMATION'
}

function isPriceSourceSupplementTab(code) {
  return normalizeTabCode(code) === 'PRICE_SOURCE_SUPPLEMENT'
}

function isPricePrepareTab(code) {
  return normalizeTabCode(code) === 'PRICE_PREPARE'
}

function isCostRunTab(code) {
  return normalizeTabCode(code) === 'COST_RUN'
}

function isBlockedTab(tab) {
  return tab?.status === 'BLOCKED'
}

function beforeWorkbenchTabLeave() {
  // 切换页签只负责浏览；生成/重算必须由用户点击明确按钮触发。
  return true
}

function tabBadgeLabel(tab) {
  if (compressorPending.value && tab.code === 'PRODUCT_DETAIL') return '整机取价'
  const code = normalizeTabCode(tab?.code)
  if (code === 'PRICE_SOURCE_SUPPLEMENT' && technicalPriceCorrection.value?.items?.length)
    return `待财务导入 ${technicalPriceCorrection.value.items.length} 项`
  if (technicalBomSteps.value[code]) return technicalBomSteps.value[code].label
  if (acceptedSteps.value[code]) return acceptedSteps.value[code].label
  if (partialDrawing.value && partialSteps.includes(code)) return partialTabLabel(code)
  if (freshDrawingPrices.value || inputTabsNeedRefresh.value && costingWorkspace.value.workspaceStatus === 'SUCCESS') {
    const completedLabels = {
      PRODUCT_DETAIL: '已就绪', QUOTE_BOM: '已生成', PRICE_TYPE_CONFIRMATION: '已识别',
      PRICE_SOURCE_SUPPLEMENT: '已齐全', PRICE_PREPARE: '已生成',
    }
    if (completedLabels[code]) return completedLabels[code]
  }
  if (code === 'PRODUCT_DETAIL') {
    if (drawingPreparation.value.type === 'warning' && drawingPreparation.value.dataIssue?.code === 'DRAWING_FORMAT_MISMATCH')
      return '图库格式待检查'
    return effectiveBomStateInfo.value.label
  }
  if (code === 'QUOTE_BOM') {
    if (drawingPreparation.value.applies && (drawingPreparation.value.pendingImport || drawingPreparation.value.dataIssue)) return '待BOM准备'
    if (drawingPreparation.value.phase === 'ACCEPTED' || isWaitingForBom() && effectiveBomCanPrepare(presentedEffectiveBom.value)) return '待生成报价物料'
    if (isWaitingForBom()) return '待准备 BOM'
    if (showDrawingBomPreview.value) return '待生成计价明细'
    const workspaceStatus = String(costingWorkspace.value.workspaceStatus || '').toUpperCase()
    if (workspaceStatus === 'STALE') return '待重算'
    if (workspaceStatus === 'WAIT_BOM') return '缺 BOM'
    if (bomRows.value.length > 0) return '已生成'
    return '待生成'
  }
  if (code === 'PRICE_TYPE_CONFIRMATION') {
    const missingSourceCount = currentMissingSourceCount()
    if (missingSourceCount > 0) return `缺 ${missingSourceCount} 项`
    return tab?.status === 'DONE' ? '已识别' : '待识别'
  }
  if (code === 'PRICE_SOURCE_SUPPLEMENT') {
    const gapCount = currentPriceSourceGapCount()
    if (isBlockedTab(tab)) return '待价格类型'
    if (gapCount > 0) return `缺 ${gapCount} 项`
    if (!priceSourceChecked.value) return '自动检查'
    if (previousPriceIssueResolved.value || technicalPricePreview.value) return '已齐全'
    if (tab?.status === 'DONE') return '已齐全'
    return '自动检查'
  }
  if (code === 'PRICE_PREPARE') {
    if (technicalPricePreview.value) return '已试算'
    if (recoveryIssues.value.length) return '待第 4 步补齐'
    if (tab?.status === 'STALE' && latestPrepare.value.status === 'SUCCESS') return '已生成（需更新）'
    const gapCount = currentPriceSourceGapCount()
    if (gapCount > 0) return `缺 ${gapCount} 项`
    if (tab?.status === 'DONE' && pricePrepareReady.value) return '已生成'
    return isBlockedTab(tab) ? '未就绪' : '待生成'
  }
  if (code === 'COST_RUN') {
    if (historyViewMode.value && displayedCostVersion.value.id) return '历史结果'
    const versionNo = currentSuccessVersion.value?.displayVersionNo || currentSuccessVersion.value?.versionNo
    if (hasRunningCostVersion.value && versionNo) return '正在重新核算'
    if (hasRunningCostVersion.value) return '正在核算'
    if (recoveryIssues.value.length && !currentSuccessVersion.value?.id) return '待生成价格'
    if (currentCostingBlockText.value) return currentSuccessVersion.value?.id ? '已核算（需更新）' : '待重新核算'
    // 当前无阻断时，保留已确认成功版本，不受旧步骤 PENDING 标记影响。
    if (currentSuccessVersion.value?.id && versionNo) return '核算成功'
    if (isBlockedTab(tab)) return '未就绪'
    return '待核算'
  }
  return tabStatusLabel(tab?.status)
}

function tabBadgeType(tab) {
  if (compressorPending.value && tab.code === 'PRODUCT_DETAIL') return 'info'
  const code = normalizeTabCode(tab?.code)
  if (code === 'PRICE_SOURCE_SUPPLEMENT' && technicalPriceCorrection.value?.items?.length) return 'warning'
  if (technicalBomSteps.value[code]) return technicalBomSteps.value[code].type
  if (acceptedSteps.value[code]) return acceptedSteps.value[code].type
  if (drawingPriceView.value && (code === 'PRICE_TYPE_CONFIRMATION' || code === 'PRICE_SOURCE_SUPPLEMENT'))
    return (code === 'PRICE_TYPE_CONFIRMATION' ? priceTypeSummary.value.missingSourceCount : sourceGaps.value.length) ? 'danger' : 'info'
  if (partialDrawing.value && partialSteps.includes(code))
    return code === 'PRICE_SOURCE_SUPPLEMENT' && (drawingPriceState.value.missing.length || drawingPriceState.value.finance.length) ? 'warning' : 'info'
  if (freshDrawingPrices.value && code !== 'COST_RUN') return 'success'
  if (code === 'PRODUCT_DETAIL') {
    return effectiveBomStateInfo.value.type
  }
  if (code === 'QUOTE_BOM') {
    if (drawingPreparation.value.phase || isWaitingForBom() && effectiveBomCanPrepare(presentedEffectiveBom.value)) return 'info'
    if (drawingPreparation.value.applies && (drawingPreparation.value.pendingImport || drawingPreparation.value.issues.length)) return drawingPreparation.value.type === 'error' ? 'danger' : 'warning'
    if (isWaitingForBom()) return 'danger'
    if (showDrawingBomPreview.value) return 'warning'
    const workspaceStatus = String(costingWorkspace.value.workspaceStatus || '').toUpperCase()
    if (workspaceStatus === 'WAIT_BOM') return 'danger'
    if (workspaceStatus === 'STALE') return 'warning'
    return bomRows.value.length > 0 ? 'success' : 'info'
  }
  if (code === 'PRICE_TYPE_CONFIRMATION') return currentMissingSourceCount() > 0 ? 'danger' : (tab?.status === 'DONE' ? 'success' : 'warning')
  if (code === 'PRICE_SOURCE_SUPPLEMENT') {
    if (isBlockedTab(tab)) return 'info'
    if (currentPriceSourceGapCount() > 0) return 'danger'
    if (!priceSourceChecked.value) return 'warning'
    if (previousPriceIssueResolved.value) return 'success'
    return tab?.status === 'DONE' ? 'success' : 'warning'
  }
  if (code === 'PRICE_PREPARE') {
    if (currentPriceSourceGapCount() > 0 || isBlockedTab(tab)) return 'warning'
    return tab?.status === 'DONE' && pricePrepareReady.value ? 'success' : 'warning'
  }
  if (code === 'COST_RUN') {
    if (historyViewMode.value && displayedCostVersion.value.id) return 'info'
    if (currentCostingBlockText.value) return 'warning'
    if (hasRunningCostVersion.value) return 'warning'
    if (currentSuccessVersion.value?.id) return 'success'
    return isBlockedTab(tab) ? 'info' : 'warning'
  }
  return tabStatusType(tab?.status)
}

function tabStatusLabel(status) {
  const labels = {
    READY: '就绪',
    PENDING: '待处理',
    BLOCKED: '阻断',
    PARTIAL: '部分完成',
    DONE: '已完成',
    STALE: '需更新',
  }
  return labels[status] || status || '-'
}

function tabStatusType(status) {
  const types = {
    READY: 'success',
    PENDING: 'warning',
    BLOCKED: 'danger',
    PARTIAL: 'warning',
    DONE: 'success',
    STALE: 'info',
  }
  return types[status] || 'info'
}

function normalizeCostVersionRow(row) {
  if (!row) return {}
  const status = String(row?.status || '').toUpperCase()
  const currentConfirmed = Boolean(row?.currentConfirmed)
  const inProgress = ['RUNNING', 'TRIAL'].includes(status)
  const canViewSheet = row?.canViewSheet ?? Boolean(row?.id && row?.costRunNo)
  const canViewTrace = row?.canViewTrace ?? (!inProgress && Boolean(row?.costRunNo))
  return {
    ...row,
    status,
    displayVersionNo: row?.displayVersionNo || row?.versionNo || row?.costRunNo || '-',
    displayStatus: row?.displayStatus || costVersionStatusText({ ...row, currentConfirmed }),
    canConfirm: false,
    canViewSheet,
    canViewTrace,
    currentConfirmed,
    stale: row?.stale ?? (!inProgress && !currentConfirmed),
  }
}

function costVersionRowClass({ row }) {
  return row?.id === selectedCostRunVersionId.value ? 'selected-version-row' : ''
}

function costVersionStatusText(row) {
  const status = String(row?.status || '').toUpperCase()
  if (status === 'RUNNING') return '核算中'
  if (status === 'TRIAL') return '旧试算未完成'
  if (row?.currentConfirmed) return '当前成功'
  if (['HISTORY', 'VOIDED', 'STALE'].includes(status) || row?.stale) return '历史版本'
  if (['SUCCESS', 'CONFIRMED'].includes(status)) return '核算成功'
  return status || '-'
}

function costVersionStatusTagType(row) {
  const status = String(row?.status || '').toUpperCase()
  if (['RUNNING', 'TRIAL'].includes(status)) return 'warning'
  if (row?.currentConfirmed) return 'success'
  if (['SUCCESS', 'CONFIRMED'].includes(status)) return 'success'
  if (row?.stale || ['HISTORY', 'VOIDED', 'STALE'].includes(status)) return 'info'
  return 'info'
}

function workflowStepLabel(step) {
  const labels = {
    QUOTE_BOM: '报价物料明细',
    PRICE_TYPE_CONFIRMATION: '取价来源',
    PRICE_SOURCE_SUPPLEMENT: '价格源维护',
    PRICE_PREPARE: '最终价格生成',
    COST_RUN: '成本核算',
  }
  return labels[step] || '-'
}

function displayBusinessText(text) {
  return String(text || '').replaceAll('价格准备', '最终价格生成')
}

function emptyPriceTypeResponse() {
  return {
    summary: {},
    rows: [],
  }
}

function emptyAlternativeSummary() {
  return {
    periodMonth: '',
    groupCount: 0,
    manualAlternativeCount: 0,
    reviewRequired: false,
    groups: [],
  }
}

function emptyPricePrepareResponse() {
  return {
    readiness: {},
    batches: { records: [] },
    items: { records: [] },
    gaps: { records: [] },
    oaScenario: { batch: null, items: { records: [] } },
    financeScenario: { batch: null, items: { records: [] } },
    differences: [],
    differenceSummary: {},
  }
}

function emptyCostRunResponse() {
  return {
    latestTrial: null,
    latestConfirmed: null,
    currentDisplayVersion: null,
    versions: [],
    resultHeader: null,
    partItems: [],
    costItems: [],
    canStartTrial: false,
    canConfirm: false,
    blockingReasons: [],
  }
}

function flattenRows(rows, out = []) {
  rows.forEach((row) => {
    out.push(row)
    flattenRows(row.children || [], out)
  })
  return out
}

function filterTreeRows(rows) {
  return rows.map((row) => {
    const children = filterTreeRows(row.children || [])
    const selfMatched = priceTypeRowMatched(row)
    if (!selfMatched && children.length === 0) return null
    return { ...row, children }
  }).filter(Boolean)
}

function priceTypeRowMatched(row) {
  const keyword = String(priceTypeKeyword.value || '').trim().toLowerCase()
  const keywordMatched = !keyword ||
    String(row.materialCode || '').toLowerCase().includes(keyword) ||
    String(row.drawingNo || '').toLowerCase().includes(keyword) ||
    String(row.materialName || '').toLowerCase().includes(keyword)
  if (!keywordMatched) return false
  if (priceTypeFilter.value === 'ALL') return true
  if (priceTypeFilter.value === 'MISSING') return isMissingCandidateSourceRow(row)
  if (priceTypeFilter.value === 'NORMAL') return row.objectType === 'NORMAL' || row.objectType === 'PURCHASE'
  if (priceTypeFilter.value === 'MAKE_PART') return ['MAKE_PARENT', 'MAKE_RAW', 'MAKE_SCRAP', 'MAKE_NO_SCRAP', 'MAKE_PART'].includes(row.objectType)
  if (priceTypeFilter.value === 'PACKAGE') return ['PACKAGE_PARENT', 'PACKAGE_CHILD', 'PACKAGE', 'PACKAGE_COMPONENT'].includes(row.objectType)
  return true
}

function isPriceableTypeRow(row) {
  return row && !['MAKE_PARENT', 'PACKAGE_PARENT', 'MAKE_NO_SCRAP'].includes(row.objectType)
}

function isMissingCandidateSourceRow(row) {
  return isPriceableTypeRow(row) && (!row.priceType || ['NO_SOURCE', 'SCOPE_MISSING'].includes(row.typeStatus))
}

function priceTypeStatusLabel(status) {
  const labels = {
    RECOGNIZED: '已识别',
    WAIT_APPROVAL: '待审批',
    NO_SOURCE: '暂无候选来源',
    SCOPE_MISSING: '缺取价范围',
    CHILD_GAP: '子项待检查',
  }
  return labels[status] || status || '-'
}

function priceTypeObjectLabel(objectType) {
  const labels = {
    NORMAL: '采购件',
    PURCHASE: '采购件',
    MAKE_PARENT: '自制件',
    MAKE_RAW: '原材料',
    MAKE_SCRAP: '废料',
    MAKE_NO_SCRAP: '无废料确认',
    PACKAGE_PARENT: '包装组件',
    PACKAGE_CHILD: '包装子件',
    PACKAGE: '包装组件',
    PACKAGE_COMPONENT: '包装子件',
  }
  return labels[objectType] || objectType || '-'
}

function processingFeeSourceLabel(type) {
  return ({ FIXED: 'SRM 固定价', ORDER: '订单价', INQUIRY_FIXED: '询价-固定价' })[type] || type
}

function hasProcessingFeePriceDifference(row) {
  const options = row.processingFeeReview?.options || []
  return options.some((option, index) => options.slice(index + 1).some(other =>
    option.taxBasis === other.taxBasis && Number(option.unitPrice) !== Number(other.unitPrice)))
}

function priceTypeSourceLabel(row) {
  const source = row?.priceTypeSource || row?.sourceText
  const labels = {
    FORMAL_PRICE_SOURCE: '公共价源',
    TECHNICAL_SUPPLEMENT: '技术补录',
    MAKE_PARENT: '自制件生成',
    MAKE_RAW: '自制件生成',
    MAKE_SCRAP: '自制件生成',
    MAKE_NO_SCRAP: '人工确认',
    PACKAGE_PARENT: '包装结构',
    PACKAGE_CHILD: '包装结构',
    NORMAL: 'BOM明细',
  }
  return labels[source] || source || '-'
}

function priceTypeDisplay(row) {
  if (row?.priceType) return row.priceType
  if (row?.objectType === 'MAKE_PARENT') return '自制件价格'
  if (row?.objectType === 'MAKE_NO_SCRAP') return '按0处理'
  if (row?.objectType === 'PACKAGE_PARENT') return '包装组件价格'
  return '缺失'
}

function priceTypeTagType(row) {
  if (row?.typeStatus === 'WAIT_APPROVAL') return 'warning'
  if (row?.objectType === 'MAKE_PARENT' || row?.objectType === 'PACKAGE_PARENT') return 'warning'
  return row?.priceType ? 'success' : 'danger'
}

async function initializeWorkbench() {
  const entry = inputGapGuideVisible.value && !historyViewMode.value
    ? takeQuoteGap(window.history.state?.quoteGapEntry, oaNo.value, itemId.value, userStore) : null
  initialGap.value = entry
  initializingWorkbench = true
  try {
    const resultEntry = !historyViewMode.value && isCostRunTab(route.query.tab)
    if (resultEntry) {
      activeTab.value = 'COST_RUN'
      void materials.refresh()
    }
    const requestedTab = normalizeTabCode(route.query.tab)
    const firstStep = !inputGapGuideVisible.value && (!requestedTab || requestedTab === 'PRODUCT_DETAIL')
    await loadWorkbench({ resetTab: true, loadChildren: true, costResultOnly: resultEntry, revealInputsEarly: firstStep })
    await applyRouteTab()
    if (historyViewMode.value) return
    if (isPriceTypeTab(activeTab.value) && canReviewConfirmedFees.value) await loadPriceType(false)
    await refreshPriceSourceFromReturn()
    await ensurePriceSourceChecked()
  } finally {
    if (initialGap.value === entry) initialGap.value = null
    initializingWorkbench = false
  }
}

watch([oaNo, itemId, displayedPeriodMonth, historyVersionId], () => { localWorkflowGuideText.value = '' })

watch([oaNo, itemId, historyVersionId], () => {
  ++costRunReadRequest
  const saved = pendingSavedCostRun
  pendingSavedCostRun = null
  const identity = saved?.sheet?.identity
  if (identity?.oaNo === oaNo.value && String(identity.oaFormItemId) === itemId.value
      && String(identity.versionId) === String(historyVersionId.value)) {
    applyCostRunResponse(saved)
    costRunLoading.value = false
    traceDrawerVisible.value = false
    return
  }
  inputTabsNeedRefresh.value = false
  resetCostRunResult()
  initializeWorkbench()
})

watch(activeTab, async (tabCode) => {
  if (isPriceTypeTab(tabCode) && priceTypeDeferred.value) {
    priceTypeDeferred.value = false
    await loadPriceType(false)
    return
  }
  if (!initializingWorkbench && !loading.value && !historyViewMode.value
      && !isCostRunTab(tabCode) && inputTabsNeedRefresh.value && !refreshingTabs.value) {
    await loadWorkbench({ resetTab: false, loadChildren: true, revealInputsEarly: true })
    ensurePriceSourceChecked()
    return
  }
  if (
    !initializingWorkbench
    && isPriceTypeTab(tabCode)
    && (pricingBomReadyForNextStep.value || canReviewConfirmedFees.value)
    && !priceTypeLoading.value
    && !refreshingTabs.value
  ) {
    // 第三步是当前 BOM 的实时只读投影。每次重新进入都取最新结果，
    // 避免页面仍展示 worker 重建 BOM 前留在内存中的旧批次或空品名。
    await loadPriceType(false)
  }
  ensurePriceSourceChecked()
})

watch(() => route.query.tab, async () => {
  await applyRouteTab()
  ensurePriceSourceChecked()
})

watch(() => route.query.refreshPriceSource, () => {
  refreshPriceSourceFromReturn()
})

// Returning by router mounts a fresh screen. A tab held open during technical approval
// or an administrator's submission must also reread this product's tree and six steps.
let leftProductPage = false
let supplementPoll
let pollingSupplement = false
async function checkPendingSupplement() {
  const before = supplement.value
  if (!before || before.status === 'SUBMITTED' || document.hidden || pollingSupplement
      || loading.value || costRunActionLoading.value || effectiveBomPreviewActive.value) return
  pollingSupplement = true
  try {
    await materials.refresh()
    if (before.taskId === supplement.value?.taskId && before.status !== supplement.value.status)
      await refreshWorkbench()
  } finally { pollingSupplement = false }
}
function resumeProductPage(event) {
  if (document.visibilityState === 'hidden') { leftProductPage = true; return }
  if (!leftProductPage && !event.persisted) return
  leftProductPage = false
  if (historyViewMode.value || initializingWorkbench || !oaNo.value || !itemId.value) return
  void refreshWorkbench()
}
onMounted(() => {
  supplementPoll = window.setInterval(checkPendingSupplement, 30000)
  document.addEventListener('visibilitychange', resumeProductPage)
  window.addEventListener('pageshow', resumeProductPage)
})
onBeforeUnmount(() => {
  window.clearInterval(supplementPoll)
  document.removeEventListener('visibilitychange', resumeProductPage)
  window.removeEventListener('pageshow', resumeProductPage)
})
onMounted(async () => {
  const entry = router.currentRoute.value, actor = feeActorKey(userStore)
  const requested = takeFeeCostingClick(entry, actor)
  feeCostingStarting.value = requested
  const sameEntry = () => router.currentRoute.value === entry && actor === feeActorKey(userStore)
  try {
    await initializeWorkbench()
    if (!requested || !sameEntry()) return
    if (!materialState.value) await materials.refresh()
    if (!sameEntry()) return
    if (quotationWritesAllowed.value && hasCostRunPermission.value && !materialDisabled.value
        && !hasRunningCostVersion.value && !costRunActionLoading.value
        && canPrepareModel.value && entry.query.productFeeMonth === workbench.value.periodMonth) {
      await submitProductCosting('USER_REQUEST')
    } else {
      ElMessage.warning('本产品当前暂不能发起核算，请核对工作台的月份、办理权限及资料状态')
    }
  } finally { feeCostingStarting.value = false }
})
</script>

<style scoped>
.gap-entry { margin-bottom: 12px; }
.gap-message { white-space: pre-line; overflow-wrap: anywhere; }
.bom-shape-batch { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; margin: 0 0 12px; }
.quality-details summary { cursor: pointer; }
.quality-details p { margin: 8px 0 0; overflow-wrap: anywhere; }
.previous-costing-issue { margin-top: 16px; padding-top: 12px; border-top: 1px solid #ebeef3; color: #697386; }
.previous-costing-issue summary { cursor: pointer; font-size: 13px; }
.previous-costing-issue p { margin: 10px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; }
.costing-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  color: #2f343d;
}

.page-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 20px;
  border: 1px solid #e4e9f1;
  border-radius: 4px;
  background: #ffffff;
}

.page-head h1 {
  margin: 0;
  font-size: 21px;
  font-weight: 700;
  color: #182230;
  letter-spacing: 0.01em;
}

.page-head p {
  margin: 6px 0 0;
  color: #697386;
  font-size: 13px;
}

.costing-status {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 10px;
  color: #606266;
  font-size: 13px;
}

.costing-status--blocked { color: #a15c14; }
.costing-status .el-button { margin: 0; padding: 0; }
.costing-issue-detail { margin: 0; line-height: 1.7; white-space: pre-line; overflow-wrap: anywhere; }
.quote-details-drawer .section-block + .section-block { margin-top: 16px; }

.page-actions,
.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.inline-alert {
  margin: 0;
  border-radius: 8px;
}

.costing-page :deep(.el-table) {
  overflow: hidden;
  border-radius: 8px;
}

.costing-page :deep(.el-table th.el-table__cell) {
  height: 44px;
  color: #475467;
  font-weight: 650;
  background: #f8fafc;
}

.costing-page :deep(.el-table td.el-table__cell) {
  padding: 10px 0;
}

.costing-page :deep(.el-alert__title) {
  font-weight: 600;
}

.section-block {
  overflow: hidden;
  border: 1px solid #e4e9f1;
  border-radius: 4px;
  background: #ffffff;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 44px;
  padding: 0 18px;
  border-bottom: 1px solid #e8ecf2;
  background: #fbfcfe;
}

.section-head span {
  color: #2f343d;
  font-size: 14px;
  font-weight: 650;
}

.section-head small {
  color: #697386;
  font-size: 12px;
}

.detail-descriptions,
.current-item-table,
.price-matrix-table {
  width: 100%;
}

.section-block :deep(.el-descriptions__body),
.section-block :deep(.el-table) {
  border-radius: 0;
}

.section-block :deep(.el-descriptions__table),
.section-block :deep(.el-table__inner-wrapper::before) {
  border-top: 0;
}

.price-matrix-table :deep(.matrix-label) {
  background: #f7f9fc;
  color: #606773;
  font-weight: 650;
}

.workspace-band {
  display: flex;
  flex-direction: column;
}

.workspace-meta {
  display: flex;
  align-items: center;
  gap: 0;
  min-height: 58px;
  padding: 0 18px;
  flex-wrap: wrap;
  border-bottom: 1px solid #e8ecf2;
  background: #fbfcfe;
}

.workspace-meta > span {
  display: inline-grid;
  grid-template-columns: auto auto;
  align-items: center;
  gap: 8px;
  min-height: 28px;
  padding: 0 18px;
  border-right: 1px solid #e1e6ee;
}

.workspace-meta > span:first-child {
  padding-left: 0;
}

.workspace-meta > span:last-child {
  border-right: 0;
}

.workspace-meta small {
  color: #8490a1;
  font-size: 12px;
}

.workspace-meta strong {
  color: #344054;
  font-size: 14px;
  font-weight: 650;
}

.workspace-version strong {
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.costing-tabs {
  padding: 0 18px 18px;
  background: #ffffff;
}

.costing-tabs > :deep(.el-tabs__header) {
  margin: 0 -18px 18px;
  padding: 0 18px;
  border-bottom: 1px solid #e4e9f1;
  background: #ffffff;
}

.costing-tabs > :deep(.el-tabs__header .el-tabs__nav-prev),
.costing-tabs > :deep(.el-tabs__header .el-tabs__nav-next) {
  display: none;
}

.costing-tabs > :deep(.el-tabs__header .el-tabs__nav-scroll) {
  overflow-x: auto;
  scrollbar-width: none;
}

.costing-tabs > :deep(.el-tabs__header .el-tabs__nav-wrap) {
  padding: 0;
}

.costing-tabs > :deep(.el-tabs__header .el-tabs__nav-wrap::after) {
  display: none;
}

.costing-tabs > :deep(.el-tabs__header .el-tabs__nav) {
  display: grid;
  grid-template-columns: repeat(6, minmax(170px, 1fr));
  width: 100%;
  min-width: 1020px;
  box-sizing: border-box;
  background: #ffffff;
  overflow: hidden;
}

.costing-tabs > :deep(.el-tabs__header .el-tabs__active-bar) {
  display: none;
}

.costing-tabs > :deep(.el-tabs__header .el-tabs__item) {
  justify-content: flex-start;
  min-width: 0;
  height: 58px;
  padding: 0 16px;
  border-bottom: 2px solid transparent;
  color: #475467;
  transition: background-color 0.16s ease, color 0.16s ease;
}

.costing-tabs > :deep(.el-tabs__header .el-tabs__item:last-child) {
  border-right: 0;
}

.costing-tabs > :deep(.el-tabs__header .el-tabs__item:hover) {
  color: #2563a8;
  background: #f3f7fc;
}

.costing-tabs > :deep(.el-tabs__header .el-tabs__item.is-active) {
  color: #1f66b1;
  border-bottom-color: #1f66b1;
}

.tab-label {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-width: 0;
}

.tab-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  color: #667085;
  font-size: 12px;
  font-weight: 700;
}

.costing-tabs > :deep(.el-tabs__header .el-tabs__item.is-active) .tab-index {
  color: #1f66b1;
}

.tab-copy {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 7px;
  min-width: 0;
}

.tab-name {
  color: inherit;
  font-size: 14px;
  font-weight: 650;
  line-height: 1;
  white-space: nowrap;
}

.tab-state {
  max-width: 100%;
  overflow: hidden;
  color: #667085;
  font-size: 12px;
  font-weight: 400;
  line-height: 16px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tab-state--success { color: #32805c; }
.tab-state--warning { color: #9a6b1a; }
.tab-state--danger { color: #bd4545; }

@media (max-width: 1280px) {
  .costing-tabs > :deep(.el-tabs__header .el-tabs__nav) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    min-width: 0;
  }

  .costing-tabs > :deep(.el-tabs__header .el-tabs__item:nth-last-child(3n + 1)) {
    border-right: 0;
  }

  .costing-tabs > :deep(.el-tabs__header .el-tabs__item:nth-last-child(-n + 3)) {
    border-top: 1px solid #e4e9f1;
  }
}

.tab-toolbar,
.action-panel {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-bottom: 14px;
  padding: 0 0 12px;
  border-bottom: 1px solid #e4e9f1;
  background: #fff;
}

.tab-toolbar strong,
.action-panel h2 {
  display: block;
  margin: 0;
  color: #2f343d;
  font-size: 16px;
  font-weight: 650;
}

.tab-toolbar span,
.action-panel p,
.subsection-head span {
  display: block;
  margin-top: 4px;
  color: #697386;
  font-size: 13px;
}

.status-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 20px;
  margin-bottom: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid #e4e9f1;
}

.quote-bom-tab {
  min-width: 0;
}

.quote-bom-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px 20px;
  padding: 0 0 12px;
  border-bottom: 1px solid #e4e9f1;
}

.quote-bom-heading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  min-width: 0;
}

.quote-bom-heading h2 {
  margin: 0 4px 0 0;
  color: #2f343d;
  font-size: 16px;
  font-weight: 650;
  line-height: 28px;
}

.quote-bom-count,
.quote-bom-note,
.quote-bom-build-info {
  color: #697386;
  font-size: 13px;
  line-height: 1.6;
}

.quote-bom-note {
  margin: 8px 0 10px;
}

.quote-bom-build-info code {
  display: block;
  margin-top: 6px;
  color: #475467;
  font-size: 12px;
  overflow-wrap: anywhere;
  user-select: all;
}

.quote-bom-tab > .bom-table { margin-top: 10px; }
.quote-bom-tab .table-top-scroll + .bom-table { margin-top: 0; }

.source-gap-list {
  container-type: inline-size;
  width: 100%;
}

.source-gap-list__heading {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 16px;
  margin-bottom: 6px;
  overflow-wrap: anywhere;
}

.source-gap-list__heading span {
  color: #697386;
  font-size: 13px;
}

@container (max-width: 720px) {
  .source-gap-table :deep(.el-table-fixed-column--left),
  .source-gap-table :deep(.el-table-fixed-column--right) {
    position: static !important;
  }

  .source-gap-table :deep(.el-table-fixed-column--left::before),
  .source-gap-table :deep(.el-table-fixed-column--right::before) {
    display: none;
  }
}

.source-gap-cards {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
  margin: 12px 0;
}

.source-gap-card {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  padding-right: 18px;
  border-right: 1px solid #e4e9f1;
}

.source-gap-card span {
  color: #697386;
  font-size: 13px;
}

.source-gap-card strong {
  font-variant-numeric: tabular-nums;
  color: #2f343d;
  font-size: 14px;
  font-weight: 650;
  line-height: 1.2;
}

.metric {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  padding: 4px 20px 4px 0;
  border-right: 1px solid #e4e9f1;
}

.metric:last-child,
.source-gap-card:last-child { border-right: 0; padding-right: 0; }

.metric span {
  color: #697386;
  font-size: 13px;
}

.metric strong {
  color: #2f343d;
  font-size: 16px;
  font-weight: 650;
  line-height: 1.2;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}

.price-compare-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.price-compare-summary .metric { flex-direction: column; align-items: flex-start; gap: 4px; }

.price-validity-cell {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #697386;
  line-height: 1.4;
}

.price-compare-summary .metric strong.difference-positive {
  color: #c92a3b;
}

.price-compare-summary .metric strong.difference-negative {
  color: #15803d;
}

.price-compare-summary .metric strong.difference-zero {
  color: #697386;
}

.price-scenario-tabs {
  margin-top: 14px;
}

.price-scenario-tabs :deep(.el-tabs__header) {
  margin: 0 0 12px;
  padding: 0;
  border: 0;
  background: transparent;
}

.price-scenario-tabs :deep(.el-tabs__nav-wrap) {
  padding: 0;
}

.price-scenario-tabs :deep(.el-tabs__nav) {
  display: flex;
  gap: 24px;
  width: auto;
  min-width: 0;
}

.price-scenario-tabs :deep(.el-tabs__item) {
  justify-content: center;
  height: 36px;
  padding: 0 4px;
  color: #667085;
  font-weight: 600;
}

.price-scenario-tabs :deep(.el-tabs__item:last-child) {
  border-right: 0;
}

.price-scenario-tabs :deep(.el-tabs__item.is-active) {
  color: #1f66b1;
}

.scenario-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  min-height: 34px;
  color: #697386;
  font-size: 12px;
}

.difference-toolbar {
  min-height: 38px;
}

.filter-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.search-control {
  width: 260px;
}

.bom-table,
.price-type-table,
.prepare-detail-table,
.gap-table,
.source-gap-table,
.cost-version-table {
  width: 100%;
}

.rollup-identity {
  white-space: pre-line;
  line-height: 1.45;
}

.price-source-identity {
  display: inline-flex;
  flex-direction: column;
  gap: 3px;
  max-width: calc(100% - 24px);
  vertical-align: middle;
}

.price-source-drawing {
  color: #7a8597;
  font-size: 12px;
  line-height: 1.5;
  white-space: normal;
  overflow-wrap: anywhere;
}

.product-detail-tab {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.pricing-bom-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 0 0 12px;
  border-bottom: 1px solid #e4e9f1;
  flex-wrap: wrap;
}

.pricing-bom-summary > div,
.pricing-bom-summary-status {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.pricing-bom-summary span {
  color: #697386;
  font-size: 13px;
}

.pricing-bom-summary strong { font-size: 16px; font-weight: 650; }
.cost-sheet-top-scroll { margin: 0 8px; }

.pricing-bom-summary-status {
  justify-content: flex-end;
  flex-wrap: wrap;
}

.effective-bom-message-list {
  margin: 8px 0 0;
  padding-left: 20px;
}

.effective-bom-message-list li + li {
  margin-top: 4px;
}
.raw-drawing-preview > p { color: #667085; line-height: 1.6; }

.pricing-bom-designer {
  display: block;
  min-width: 0;
}

.pricing-bom-tree-column {
  display: flex;
  flex-direction: column;
  gap: 0;
  min-width: 0;
}

.bom-tree-panel {
  min-height: 360px;
  max-height: calc(100vh - 360px);
  overflow: auto;
  padding: 12px;
  border: 1px solid #e4e9f1;
  border-radius: 8px;
  background: #ffffff;
}

.empty-tip {
  color: #909399;
  text-align: center;
  padding: 40px 0;
}

.tree-node {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 2px 0;
}

.effective-tree-node {
  align-items: flex-start;
  flex-direction: column;
  gap: 3px;
  width: max-content;
  max-width: calc(100% - 8px);
  padding: 5px 6px;
  border-radius: 6px;
  line-height: 1.4;
  white-space: normal;
}

.effective-bom-tree :deep(.el-tree-node__content) {
  height: auto;
  min-height: 32px;
  align-items: flex-start;
  width: max-content;
  min-width: 100%;
  padding-right: 10px;
  border-radius: 6px;
  box-sizing: border-box;
}

.effective-bom-tree :deep(.el-tree-node__content:hover),
.effective-bom-tree :deep(.el-tree-node:focus > .el-tree-node__content) {
  background: #f7f9fc;
}

.effective-bom-tree :deep(.el-tree-node__expand-icon) {
  flex-shrink: 0;
  margin-top: 8px;
  color: #8290a3;
}

.effective-bom-tree :deep(.el-tree-node__children) {
  overflow: visible;
  margin-left: 11px;
  padding-left: 17px;
  border-left: 1px solid #d8e1ec;
}

.effective-bom-tree :deep(.el-tree-node__children > .el-tree-node) {
  position: relative;
}

.effective-bom-tree :deep(.el-tree-node__children > .el-tree-node::before) {
  position: absolute;
  z-index: 1;
  top: 16px;
  left: -17px;
  width: 15px;
  border-top: 1px solid #d8e1ec;
  content: '';
}

.effective-bom-tree :deep(.el-tree-node__children > .el-tree-node:last-child::after) {
  position: absolute;
  z-index: 0;
  top: 17px;
  bottom: 0;
  left: -18px;
  width: 2px;
  background: #ffffff;
  content: '';
}

.effective-tree-parent {
  margin: 1px 0;
}

.effective-tree-parent .node-code,
.effective-tree-parent .node-name {
  color: #26364a;
  font-weight: 600;
}

.effective-tree-root {
  margin-bottom: 5px;
  padding: 7px 10px;
  border: 1px solid #dbe8f7;
  border-left: 3px solid #4d8fd8;
  border-radius: 7px;
  background: #f5f9fe;
}

.effective-tree-preview-change {
  box-shadow: inset 3px 0 0 #e6a23c;
  background: #fff9ef;
}

.node-child-count {
  color: #8a97a8;
  font-size: 11px;
}

.effective-node-main :deep(.el-tag) {
  height: 22px;
  padding: 0 8px;
  border: 0;
  border-radius: 5px;
  font-weight: 500;
  line-height: 22px;
}

.effective-shape-tag.el-tag--primary {
  color: #3f73ad;
  background: #eaf2fb;
}

.effective-shape-tag.el-tag--success {
  color: #4d865e;
  background: #edf7ef;
}

.effective-shape-tag.el-tag--warning {
  color: #a66b22;
  background: #fff4e5;
}

.effective-alternative-tag {
  color: #7256b8;
  background: #f2effb;
}

.effective-node-main,
.effective-node-evidence {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.effective-node-evidence {
  color: #7f8b9c;
  font-size: 11px;
}

.node-code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 13px;
  color: #303133;
}

.node-name {
  font-size: 13px;
  color: #606266;
}

.drawing-amount.node-qty {
  color: #52667e;
  font-variant-numeric: tabular-nums;
}
.drawing-amount strong { color: #24578a; font-weight: 600; }
.node-qty {
  font-size: 12px;
  color: #909399;
}

.subsection-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 38px;
  margin-top: 14px;
  color: #2f343d;
}

.condition-list {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.no-scrap-impact-alert,
.no-scrap-context {
  margin-bottom: 14px;
}

.version-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.version-cell strong {
  color: #1f2937;
  font-size: 13px;
  font-weight: 650;
  line-height: 1.25;
}

.version-cell span {
  color: #697386;
  font-size: 12px;
  line-height: 1.25;
}

.version-title-line {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.cost-version-table :deep(.selected-version-row > td.el-table__cell) {
  background: #f0f7ff !important;
}

.row-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.difference-legend { display: inline-flex; align-items: center; gap: 14px; font-size: 13px; }
.difference-value { display: inline-block; padding: 2px 6px; border-radius: 4px; font-weight: 600; }
.difference-value.difference-positive { background: #fff1f0; }
.difference-value.difference-negative { background: #edf9f0; }
.difference-positive { color: #c92a3b; }

.difference-negative {
  color: #15803d;
}

.difference-zero {
  color: #697386;
}

.version-strip {
  display: grid;
  grid-template-columns: 1.4fr repeat(4, minmax(120px, 1fr));
  margin-bottom: 12px;
}

.trial-strip {
  border: 1px solid #f0c98d;
  background: #fff9ef;
}

.confirm-strip {
  border: 1px solid #b7d4ff;
  background: #f4f8ff;
}

.version-item {
  min-height: 58px;
  padding: 10px 12px;
  border-right: 1px solid rgba(0, 0, 0, 0.08);
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 4px;
}

.version-item:last-child {
  border-right: 0;
}

.version-item span {
  color: #697386;
  font-size: 12px;
}

.version-item strong {
  color: #2f343d;
  font-size: 14px;
  font-weight: 650;
  word-break: break-all;
}

.cost-run-empty {
  border: 1px dashed #d8dfe9;
  background: #fff;
}

.cost-result-panel {
  display: grid;
  grid-template-columns: 1.4fr 1fr 1fr auto;
  align-items: center;
  gap: 16px;
  padding: 18px 20px;
  border: 1px solid #cfe0ff;
  background: #fff;
  box-shadow: inset 4px 0 0 #5b9cff;
}

.cost-result-panel span {
  display: block;
  color: #697386;
  font-size: 13px;
}

.cost-result-panel strong {
  display: block;
  margin-top: 6px;
  color: #1f2937;
  font-size: 18px;
  font-weight: 700;
  word-break: break-all;
}

.cost-result-actions {
  display: flex;
  justify-content: flex-end;
}

.empty-sheet {
  color: #909399;
}

.drawer-control {
  width: 100%;
}

.drawer-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

@media (max-width: 860px) {
  .price-compare-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .page-head,
  .tab-toolbar,
  .action-panel,
  .filter-bar {
    align-items: flex-start;
    flex-direction: column;
  }

  .toolbar-actions {
    justify-content: flex-start;
  }

  .version-strip {
    grid-template-columns: 1fr;
  }

  .search-control {
    width: 100%;
  }
}
.multi-price-material { background: #fff4d6; border-radius: 4px; }
</style>
