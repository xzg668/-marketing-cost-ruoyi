import { isPublishedDrawingStage, drawingColumns, drawingDetailGroups, hasDrawingCode } from './drawingVerification.js'

// 接收证据、当前资料缺项和上次处理结果分别投影；不改变核算工作区或BOM就绪条件。
export function drawingReceipt(workspace, detail) {
  const task = workspace?.current
  if (task?.taskState !== 'RECEIVED' || !task.currentResultId
      || String(task.localTaskId) !== String(detail?.localTaskId)
      || String(task.currentResultId) !== String(detail?.resultId)
      || detail?.productDrawingNo !== task.drawingNo
      || !['DIRECT_ACCEPTED', 'MANUAL_CONFIRMED'].includes(detail?.adoption)) return null
  const group = drawingDetailGroups(detail.data, task.drawingNo, detail.productGroupKey).current
  if (!Array.isArray(group?.params?.items) || !group.params.items.length) return null
  return { receivedDetailCount: group.params.items.length, productGroupResolved: true,
    rows: group.params.items, drawingNo: task.drawingNo, receivedAt: detail.receivedAt }
}

export function resolvedDrawingMismatch(task) {
  return task?.taskState === 'RECEIVED' && task.consumptionState === 'FAILED'
    && task.productGroupResolved === true && Number.isInteger(task.receivedDetailCount)
    && task.receivedDetailCount > 0
    && /^已接收明细中没有本产品图号的有效行：/.test(task.errorMessage || '')
}

const drawingFormatError = '电子图库协议错误：'
const missingCodeLine = /^第 ([1-9][0-9]*) 行图号未填写$/

export function drawingCodeIssueResolved(workspace, drawing) {
  if (workspace?.workspaceStatus !== 'WAIT_BOM' || workspace.lastErrorCode !== 'BOM_MISSING'
      || !hasCurrentDrawingSource(drawing) || drawing.current.consumptionState !== 'COMPLETE') return false
  const prefix = `图号 ${drawing.current.drawingNo} `
  return workspace.lastErrorMessage?.startsWith(prefix)
    && missingCodeLine.test(workspace.lastErrorMessage.slice(prefix.length))
}

export function drawingFormatNotice(message) {
  return message?.startsWith(drawingFormatError) ? '接入的图库格式与标准格式不一致' : ''
}

export function drawingDataIssue(drawing) {
  const task = drawing?.current
  const receipt = drawing?.sourceReceipt
  if (!task?.drawingNo || !task.errorMessage) return null
  const formatNotice = task.taskState === 'FAILED' ? drawingFormatNotice(task.errorMessage) : ''
  if (formatNotice) {
    const detail = task.errorMessage.slice(drawingFormatError.length)
    const missingField = /^明细缺少字段 (\w+)$/.exec(detail)?.[1]
    const column = drawingColumns.find(([field]) => field === missingField)
    const reason = column ? `明细缺少「${column[1]}」字段`
      : detail === '明细必须包含固定九字段' ? '明细字段数量不符，标准格式应有 9 个字段' : detail
    return {
      code: 'DRAWING_FORMAT_MISMATCH', kind: 'DRAWING_DETAIL',
      noticeTitle: formatNotice,
      message: `图号 ${task.drawingNo} · ${reason}`,
      guidance: '请联系电子图库维护人员核对接入格式，修正后重新获取。',
    }
  }
  if (task.taskState !== 'RECEIVED' || task.consumptionState !== 'FAILED'
      || !task.productGroupResolved || !receipt?.rows?.length || receipt.drawingNo !== task.drawingNo
      || hasCurrentDrawingSource(drawing)) return null
  const prefix = `图号 ${task.drawingNo} `
  if (!task.errorMessage.startsWith(prefix)) return null
  const detail = task.errorMessage.slice(prefix.length)
  const duplicate = /^的层级序号重复：([0-9]+(?:\.[0-9]+)*)$/.exec(detail)
  const guidance = '请联系技术人员核对原图，图库明细更新后再核算。'
  // 原始行不删减。按本次参与组树的行说明重复序号，仍展示图库原行号。
  if (duplicate) {
    const number = duplicate[1]
    const matchingRows = receipt.rows.flatMap((row, index) => {
      if (!hasDrawingCode(row.code) || row.no?.replace(/\\[rn]|\s/g, '') !== number) return []
      const part = [row.name?.trim(), row.code?.trim()].filter(Boolean).join(' ')
      return [`第 ${index + 1} 行${part ? `（${part}）` : ''}`]
    })
    if (matchingRows.length < 2) return null
    return {
      code: 'DRAWING_HIERARCHY_DUPLICATE', kind: 'DRAWING_DETAIL',
      noticeTitle: '电子图库层级序号重复',
      message: `图号 ${task.drawingNo} 的层级序号 ${number} 重复，涉及${matchingRows.join('、')}。`,
      guidance,
    }
  }
  // 旧版因单行缺图号中断的结果可从原任务重试，无需重新取图。
  const match = missingCodeLine.exec(detail)
  if (!match && detail !== '的明细均无图号，无法生成计价树') return null
  if (!receipt.rows.some(row => hasDrawingCode(row.code))) return {
    code: 'DRAWING_NO_CODED_ROWS', kind: 'DRAWING_DETAIL',
    noticeTitle: '图库明细均无图号',
    message: '已接收的明细中没有可用于计价的图号，无法生成计价树。',
    guidance,
  }
  const row = match && receipt.rows[Number(match[1]) - 1]
  if (!row || hasDrawingCode(row.code)) return null
  const name = row.name?.replace(/\s+/g, ' ').trim()
  return {
    code: 'DRAWING_CODE_MISSING',
    kind: 'DRAWING_DETAIL',
    noticeTitle: '图库明细待继续处理',
    message: `第 ${match[1]} 行${name ? `「${name}」` : ''}缺少图号。`,
    guidance: '请在电子图库栏点击“继续处理”。系统会跳过无图号行，用其余明细生成计价树。',
  }
}

export function drawingIssueKind(code = '', message = '') {
  if (/LOAD_FAILED|QUERY_FAILED|READ_FAILED|SYSTEM_FAILED/.test(code)
      || /查询.*(?:失败|超时|异常|未取得明确结论)|读取.*(?:失败|超时)|连接.*(?:失败|超时)|返回空结果|续接失败，请按结果编号排查|系统未能从已有原始BOM生成本次计价BOM/.test(message)) return 'SYSTEM'
  if (code === 'SUPPLY_NEEDED') return 'DRAWING_SUPPLY'
  if (code === 'RECIPE_NEEDED') return 'RECIPE'
  if (code === 'WAIT_FINANCE') return 'MATERIAL_MATCH'
  if (/物料形态.*(?:未|待)|(?:未|待|先).*(?:确认|确定|选择).*形态|形态未确定/.test(message)) return 'MATERIAL_SHAPE'
  if (/MISSING_RAW|MANUFACTURING|MANUFACTURE_DETAIL/.test(code)
      || /制造件.*(?:原材料|毛重|净长|工艺|明细)|缺.*(?:毛重|净长)/.test(message)) return 'MANUFACTURING'
  if (/CHILD|PARENT|RELATION|STRUCTURE/.test(code)
      || /子件关系|下级.*(?:缺|未)|缺少.*(?:下级|子件|子BOM)|缺.*子BOM|缺少父项/.test(message)) return 'CHILD_RELATION'
  if (/MAPPING|UNMATCHED|AMBIGUOUS/.test(code) || /(?:匹配|选择|确认).*料号/.test(message)) return 'MATERIAL_MATCH'
  if (/数量|层级序号|图号分组|图号归属/.test(message)) return 'DRAWING_DETAIL'
  return 'BOM_DATA'
}

export function hasCurrentDrawingSource(drawing) {
  const task = drawing?.current
  return Boolean(drawing?.sourceVersionId && task?.taskState === 'RECEIVED' && task.currentResultId
    && String(task.currentResultId) === String(task.consumedResultId))
}

export function currentDrawingPublished(drawing) {
  return hasCurrentDrawingSource(drawing) && drawing.current.consumptionState === 'COMPLETE'
    && isPublishedDrawingStage(drawing.workflowStage)
}

const titles = {
  SYSTEM: '资料读取或处理异常', MANUFACTURING: '待补图库制造件明细', CHILD_RELATION: '待补子件关系',
  MATERIAL_MATCH: '待确认物料料号', DRAWING_DETAIL: '图纸明细待修正', BOM_DATA: '待完善BOM资料',
  MATERIAL_SHAPE: '待确认物料形态', DRAWING_SUPPLY: '待选择供货方式',
  RECIPE: '待确认配方组分和用量', QUANTITY: '待核对计价用量',
}

export function hasMultipleDrawingMaterials(row) {
  return row?.matchStatus === 'AMBIGUOUS' && ['SUPPLY_NEEDED', 'WAIT_FINANCE'].includes(row.processingState)
}

function currentResolution(drawing, resolution) {
  return hasCurrentDrawingSource(drawing) && String(resolution?.sourceVersionId) === String(drawing.sourceVersionId)
    && String(resolution?.productTaskId) === String(drawing.itemId)
    && resolution?.accountingMonth === drawing.accountingMonth
}

export function drawingMaterialsConfirmed(drawing, resolution) {
  return currentResolution(drawing, resolution) && resolution.complete === true
}

// 来源行均已判定时，办理人只需处理具体用量缺项或原有提交。
function restoredRelations(drawing, resolution) {
  if (!drawingMaterialsConfirmed(drawing, resolution)) return false
  const rows = (resolution.items || []).filter(row => row.processingState !== 'EXCLUDED')
  return rows.length > 0 && rows.every(row => !row.requiresAction
    && ['PURCHASE', 'DRAWING_READY', 'U9_READY', 'TECH_READY'].includes(row.processingState)
    && (row.pricingUsage?.issue || Number(row.pricingUsage?.quantity) > 0 && row.pricingUsage?.unit))
}

function supplyPhase(drawing, resolution) {
  if (!currentResolution(drawing, resolution) || !resolution.items?.some(row => row.matchStatus?.startsWith('TECH_'))) return null
  if (resolution.supplyStatus === 'EDITING' && restoredRelations(drawing, resolution)) return 'WAIT_SUBMISSION'
  if (resolution.supplyStatus === 'WAIT_APPROVAL') return 'WAIT_APPROVAL'
  return resolution.supplyStatus === 'ACCEPTED' && resolution.complete && resolution.bomComposed ? 'ACCEPTED' : null
}

function isMissingMonthlySnapshot(issue) {
  return issue.issueCode === 'MONTHLY_BOM_NOT_READY'
    && issue.message === '系统未能从已有原始BOM生成本次计价BOM，请联系管理员检查数据'
}

function isPendingMaterialSelection(issue) {
  return issue.issueCode === 'BOM_MISSING' && /^图纸明细已接收，仍有\s*\d+\s*个物料需要选择 U9 料号/.test(issue.message)
}

function needsCalculation(drawing, resolution, effectiveBom) {
  if (!drawingMaterialsConfirmed(drawing, resolution) || resolution.supplyStatus
      || effectiveBom.state !== 'BLOCKED' || effectiveBom.nodes?.length
      || !effectiveBom.blockIssues?.some(issue => isMissingMonthlySnapshot(issue) || isPendingMaterialSelection(issue))) return false
  const rows = resolution.items || []
  return rows.some(row => row.processingState !== 'EXCLUDED')
    && rows.every(row => !row.requiresAction && !row.matchStatus?.startsWith('TECH_')
      && ['PURCHASE', 'U9_READY', 'DRAWING_READY', 'EXCLUDED'].includes(row.processingState))
}

const pendingRowStates = ['MISSING_RAW', 'ERROR', 'WAIT_FINANCE', 'SUPPLY_NEEDED', 'RECIPE_NEEDED']

export function drawingPreparationIssues({ drawing, effectiveBom = {}, resolution, supplement,
  readError = '', historyView = false } = {}) {
  if (historyView) return []
  const result = [], seen = new Set()
  function add(issue) {
    if (!issue.message) return
    const kind = issue.kind || drawingIssueKind(issue.code, issue.message)
    const key = JSON.stringify([kind, issue.materialCode || '', issue.sourcePath || '', issue.message])
    if (seen.has(key)) return
    seen.add(key)
    result.push({ ...issue, kind, title: titles[kind], type: kind === 'SYSTEM' ? 'error' : 'warning',
      action: ['MATERIAL_MATCH', 'DRAWING_DETAIL', 'QUANTITY', 'RECIPE'].includes(kind) ? 'RESOLVE' : kind === 'SYSTEM' ? 'RETRY'
        : kind === 'MATERIAL_SHAPE' ? 'SHAPE' : 'TECHNICAL' })
  }
  if (readError) add({ code: 'READ_FAILED', message: readError, kind: 'SYSTEM' })
  const dataIssue = !readError && effectiveBom.state !== 'ERROR' && !effectiveBom.nodes?.length
    ? drawingDataIssue(drawing) : null
  if (dataIssue) add(dataIssue)
  const phase = supplyPhase(drawing, resolution)
  const calculate = needsCalculation(drawing, resolution, effectiveBom)
  const restored = restoredRelations(drawing, resolution)
  const pendingRecipes = resolution?.items?.filter(row => row.processingState === 'RECIPE_NEEDED') || []
  const onlyRecipes = pendingRecipes.length > 0 && !resolution.items.some(row =>
    row.processingState !== 'RECIPE_NEEDED' && (row.requiresAction || row.pricingUsage?.issue || pendingRowStates.includes(row.processingState)))
  const currentDetailedGaps = currentResolution(drawing, resolution)
    && resolution?.items?.some(row => row.pricingUsage?.issue || row.requiresAction || pendingRowStates.includes(row.processingState))
  for (const issue of effectiveBom.blockIssues || []) {
    if (dataIssue && (issue.message === drawing.current.errorMessage
        || effectiveBom.state === 'BLOCKED' && isMissingMonthlySnapshot(issue))) continue
    if (!readError && resolvedDrawingMismatch(drawing?.current)
        && issue.message === drawing.current.errorMessage) continue
    // 本次待消费或同版明细已给出具体缺项时，通用“未生成”不再充当异常原因。
    if (!readError && (phase || currentDetailedGaps || calculate
        || resolvedDrawingMismatch(drawing?.current) && !hasCurrentDrawingSource(drawing))
        && effectiveBom.state === 'BLOCKED' && !effectiveBom.nodes?.length
        && isMissingMonthlySnapshot(issue)) continue
    if (!readError && (phase || calculate || currentDetailedGaps) && effectiveBom.state === 'BLOCKED' && !effectiveBom.nodes?.length
        && (resolution.complete || onlyRecipes) && isPendingMaterialSelection(issue)) continue
    if (currentDetailedGaps && onlyRecipes && effectiveBom.state === 'BLOCKED'
        && issue.message?.includes('配方各组分')) continue
    add({ ...issue, code: issue.issueCode || '', kind: effectiveBom.state === 'ERROR' ? 'SYSTEM' : undefined })
  }
  const rows = resolution?.items || []
  const bySequence = new Map(rows.map(row => [row.sourceSequence, row]))
  function sourcePath(row) {
    const path = [], visited = new Set()
    for (let current = row; current && !visited.has(current.sourceSequence); current = bySequence.get(current.parentSourceSequence)) {
      visited.add(current.sourceSequence)
      path.unshift(current.processingState === 'RECIPE_NEEDED' ? current.sourceName
        : current.resolvedMaterialCode || current.drawingCode || current.sourceName)
    }
    return path.filter(Boolean).join(' → ')
  }
  for (const row of rows) {
    if (row.processingState === 'EXCLUDED' || phase === 'WAIT_APPROVAL'
        && row.processingState === 'MISSING_RAW' && !row.requiresAction && (resolution.complete || row.matchStatus?.startsWith('TECH_'))) continue
    if (row.pricingUsage?.issue && currentResolution(drawing, resolution)) add({
      kind: 'QUANTITY', message: row.pricingUsage.issue, materialCode: row.resolvedMaterialCode || row.drawingCode,
      materialName: row.sourceName, sourcePath: sourcePath(row) })
    if (row.processingState === 'RECIPE_NEEDED') add({ code: row.processingState, kind: 'RECIPE',
      message: row.processingMessage || '请在下方填写配方用量，可从其他成品带入后修改。', sourcePath: sourcePath(row) })
    else if (hasMultipleDrawingMaterials(row) || row.requiresAction && row.processingState !== 'SUPPLY_NEEDED') add({ code: 'MAPPING_PENDING', kind: 'MATERIAL_MATCH',
      message: hasMultipleDrawingMaterials(row) ? '存在多个料号，请确认本行采用的 U9 料号' : row.processingMessage || '未唯一匹配到料品档案，请确认对应料号',
      materialCode: row.resolvedMaterialCode || row.drawingCode, materialName: row.sourceName, sourcePath: sourcePath(row) })
    else if (pendingRowStates.includes(row.processingState)) add({
      code: row.processingState, message: row.processingMessage || '此节点资料尚未完善',
      materialCode: row.resolvedMaterialCode || row.drawingCode, materialName: row.sourceName, sourcePath: sourcePath(row) })
  }
  for (const module of supplement?.pendingModules || []) {
    const code = typeof module === 'string' ? module : module.moduleType
    if ((phase || restored) && ['MANUFACTURING', 'DRAWING_BOM'].includes(code)) continue
    if (code === 'MANUFACTURING' && onlyRecipes && currentDetailedGaps) continue
    if (code === 'MANUFACTURING' && !result.some(issue => ['MANUFACTURING', 'DRAWING_SUPPLY'].includes(issue.kind)))
      add({ code, message: '本产品制造件原材料、毛重、净长等明细尚未完成提交或生效，请核对技术补录资料。' })
    if (code === 'DRAWING_BOM' && !result.some(issue => issue.kind === 'DRAWING_DETAIL'))
      add({ code, kind: 'DRAWING_DETAIL', message: '电子图库明细的确认或补录尚未完成，请核对图纸明细资料。' })
  }
  return result
}

export function drawingPreparationView({ drawing, effectiveBom = {}, resolution, supplement,
  readError = '', historyView = false } = {}) {
  const task = drawing?.current
  const received = !historyView && task?.taskState === 'RECEIVED'
    && task.productGroupResolved === true && task.receivedDetailCount > 0
  const issues = drawingPreparationIssues({ drawing, effectiveBom, resolution, supplement, readError, historyView })
  const dataIssue = issues.find(issue => issue.noticeTitle)
  const hasError = issues.some(issue => issue.type === 'error')
  const pendingImport = received && !hasCurrentDrawingSource(drawing) && !effectiveBom.nodes?.length
  const bomReady = effectiveBom.state === 'DRAFT' && effectiveBom.nodes?.length > 0 && !effectiveBom.blockIssues?.length
  const published = !historyView && currentDrawingPublished(drawing)
  const supply = !historyView && !issues.length && effectiveBom.state !== 'ERROR' && !effectiveBom.nodes?.length
    ? supplyPhase(drawing, resolution) : null
  const recalculate = !historyView && !issues.length && needsCalculation(drawing, resolution, effectiveBom)
  const phase = recalculate ? 'RECALCULATE' : published && supply === 'ACCEPTED' ? null : supply
  const phaseLabel = recalculate ? '料号已确认，待核算' : phase === 'WAIT_SUBMISSION' ? '图库用量已齐，待提交供货选择' : phase === 'WAIT_APPROVAL' ? '待领导审批' : phase === 'ACCEPTED' ? '已确认，待生成计价 BOM' : ''
  const phaseMessage = phase === 'WAIT_SUBMISSION' ? '已按还原料号取得用量。请在原技术任务核实并提交已选的供货方式，无需重新填写 BOM。'
    : phase === 'WAIT_APPROVAL' ? '技术补录已提交，待领导审批。' : phase === 'ACCEPTED'
    ? '图库 BOM 已组好，补录资料已确认，待生成本次计价 BOM。' : recalculate ? '请核算本产品，系统会按已确认的料号检查剩余缺项。' : ''
  return { received, pendingImport, issues, phase, phaseLabel, published, dataIssue,
    applies: !historyView && !bomReady && (dataIssue || received || hasCurrentDrawingSource(drawing))
      && (!published || Boolean(phase) || issues.length > 0 || effectiveBom.state === 'ERROR'),
    type: hasError ? 'error' : 'warning',
    title: phaseLabel || (hasError ? '资料读取或处理异常' : dataIssue ? dataIssue.noticeTitle
      : issues.length ? `BOM资料待处理（${issues.length}项）` : pendingImport ? '图库明细已接收，待继续准备BOM' : 'BOM资料待检查'),
    message: phaseMessage || (dataIssue && !hasError ? dataIssue.guidance
      : issues.length ? '请按下列具体缺项处理，已有明细和结构已保留；资料齐全后才能核算成本。'
      : pendingImport ? '尚未完成本次BOM资料检查，请点击电子图库栏的“继续处理”，检查料号、子件关系及制造件明细。'
      : '已有图库明细已保留，请继续核对BOM资料。'),
  }
}

// OA 回到核算节点和管理员直提都由服务端给出同一份已生效结论。
// 工作区可能仍保存上一次缺 BOM 的结果，当前页只展示此次实际检查。
export function acceptedDrawingInputs(resolution, supplement, bomReady) {
  return Boolean(bomReady && resolution?.complete && resolution.bomComposed
    && resolution.supplyStatus === 'ACCEPTED' && supplement?.status === 'SUBMITTED'
    && supplement.pendingModules?.length === 0)
}

// 包装待批只作进度提示，不能作为可核算单价，也不应再次引导补录。
export function drawingPriceProgress(demands = []) {
  const entries = rows => [...new Map(rows.map(row => [row.entryKey, row])).values()]
  const missing = entries(demands.filter(row => row.requiresEntry))
  const packaging = entries(demands.filter(row => row.reason === 'PACKAGE_PRICE_ENTERED'))
  const finance = entries(demands.filter(row => ['WAIT_FINANCE_SOURCE', 'WAIT_FINANCE_RATIO'].includes(row.status)))
  const label = missing.length ? `待补 ${missing.length} 项`
    : finance.length && finance.every(row => row.status === 'WAIT_FINANCE_RATIO') ? `缺供货比率 ${finance.length} 项`
      : finance.length ? `待确认 ${finance.length} 项` : '已查部分物料'
  return { missing, packaging, finance, label }
}

export function checkedDrawingSteps(result, canCost) {
  if (!result?.materials?.length) return {}
  const steps = { QUOTE_BOM: { label: `已确定 ${result.materials.length} 条`, type: 'success' } }
  if (!result.pricesChecked || !result.demands?.length) return steps
  const available = result.demands.filter(row => row.status === 'AVAILABLE' && row.unitPrice != null).length
  const total = result.demands.length
  const ready = available === total && !result.issues?.length
  const progress = drawingPriceProgress(result.demands)
  steps.PRICE_TYPE_CONFIRMATION = { label: `可取价 ${available}/${total} 项`, type: ready ? 'success' : 'warning' }
  steps.PRICE_SOURCE_SUPPLEMENT = { label: ready ? '价格已齐全'
    : progress.missing.length || progress.finance.length ? progress.label : '待核对价格来源',
    type: ready ? 'success' : 'warning' }
  if (ready && canCost) {
    steps.PRICE_PREPARE = { label: '待核算时生成', type: 'info' }
    steps.COST_RUN = { label: '可核算', type: 'success' }
  }
  return steps
}
