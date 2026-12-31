import { currentTechnicalModule, currentTechnicalPresentation } from './technicalDataCurrentSources.js'
import { plateMaterialSummary } from './technicalDataPlateMaterial.js'

export function isTechnicalDataAdmin(user) {
  return user.username?.toLowerCase() === 'admin' && user.roles?.some(role => role.toLowerCase() === 'admin') === true
}

export const TECHNICAL_DATA_MODULES = Object.freeze([
  { code: 'PROFILE', label: '产品资料' },
  { code: 'DRAWING_BOM', label: '电子图库明细表' },
  { code: 'MANUFACTURING', label: '制造件原材料' },
  { code: 'PACKAGE', label: '包装' },
  { code: 'AUXILIARY', label: '辅料' },
  { code: 'SOLDER', label: '焊料' },
  { code: 'SALARY', label: '工资' },
  { code: 'NET_LOSS', label: '净损失率' },
  { code: 'PRICE', label: '价格' },
])

export const PRODUCT_PROPERTY_OPTIONS = Object.freeze(['标准品', '非标品'])

export function isJjbFeeProfile(product) {
  return findModule(product, 'PROFILE')?.requirementReasonCode === 'JJB_PRODUCT_FEES_REQUESTED'
}

export function validateTechnicalDataProfile(profile, product) {
  if (!isJjbFeeProfile(product) && !PRODUCT_PROPERTY_OPTIONS.includes(profile?.productProperty)) return '请选择产品属性'
  for (const [field, label] of [['unitMouldFee', '模具费'], ['unitCertificationFee', '认证费'], ['unitDepreciationFee', '折旧费'], ['unitToolingFee', '工装夹具费']]) {
    const text = String(profile?.[field] ?? '').trim()
    if (text === '/' || !text) continue
    if (!/^[0-9]{1,12}(\.[0-9]{1,6})?$/.test(text)) {
      return `${label}须为非负金额或 /，最多 12 位整数、6 位小数`
    }
  }
  if (!Number.isInteger(profile?.expectedVersion) || profile.expectedVersion < 0) return '当前数据版本无效，请刷新后重试'
  return ''
}

export function findModule(product, moduleType) {
  return product?.modules?.find((module) => module.moduleType === moduleType) || null
}

export function compressorPriceOnly(product) {
  return product?.modules?.some(row => row.requirementReasonCode === 'OEM_COMPRESSOR'
    || row.requirementReasonCode?.startsWith('OEM_COMPRESSOR_PRICE_'))
    && product.modules.every(row => row.moduleType === 'PRICE' || !row.required)
}

export function moduleName(code) {
  return TECHNICAL_DATA_MODULES.find(module => module.code === code)?.label || code
}

// 图库保留明细已取得的说明与查看入口；其他已满足的公共来源只展示结论。
export function isTechnicalModuleStatusOnly(product, code) {
  const module = findModule(product, code)
  if (code === 'PRICE' && currentTechnicalModule(product, code)?.state === 'ERROR') return false
  if (code === 'SOLDER' && module?.requirementReasonCode === 'BARE_GALLERY_MATERIAL_MISSING') {
    const current = currentTechnicalModule(product, code)
    if (current?.state === 'AVAILABLE' && current.reasonCode === 'BOM_SOLDER_AVAILABLE') return true
  }
  return module?.moduleStatus === 'NOT_REQUIRED' && module.sourceAvailability === 'AVAILABLE'
    && !module.requirementReasonCode?.startsWith('SHARED_MODULE_')
    && !(code === 'DRAWING_BOM' && module.requirementReasonCode === 'DRAWING_SOURCE_AVAILABLE')
}

// 草稿编号只说明有保存过的资料。重新核实中的草稿仍需由办理人保存。
export function hasConfirmedTechnicalInput(module) {
  return module?.currentVersionId != null
    && ['READY', 'RETURNED', 'FROZEN', 'SUBMITTED', 'APPROVED'].includes(module.moduleStatus)
}

export function isCompleteBomCovered(module) {
  return ['TECH_BOM_COVERED', 'TECH_BOM_MATERIALS_AVAILABLE', 'TECH_BOM_RELATIONS_AVAILABLE'].includes(module?.requirementReasonCode)
    && (!module.required || hasConfirmedTechnicalInput(module))
}

export function modulePresentation(product, moduleType, taskStatus) {
  const module = findModule(product, moduleType)
  if (!module) return { label: '待检查', type: 'warning' }
  if (module.required && (taskStatus === 'PARTIALLY_RETURNED' || product.productStatus === 'RETURNED')) return { label: '已退回，待重新提交', type: 'danger' }
  const states = {
    FROZEN: { label: '提交待确认', type: 'warning' },
    SUBMITTED: { label: '已提交', type: 'success' },
    APPROVED: { label: '已提交', type: 'success' },
    RETURNED: { label: '已退回', type: 'danger' },
  }
  if (states[module.moduleStatus]) return states[module.moduleStatus]
  const current = currentTechnicalPresentation(currentTechnicalModule(product, moduleType))
  if (current) return current
  if (['TECHNICAL_BOM_PRICE_SHARED', 'SHARED_MODULE_SUBMITTED'].includes(module.requirementReasonCode)) return { label: '已有资料', type: 'success' }
  if (['PRICE_SHARED_SAVED', 'SHARED_MODULE_SAVED', 'SHARED_MODULE_IN_PROGRESS'].includes(module.requirementReasonCode)) {
    return { label: '待核实补录', type: 'warning' }
  }
  if (module.sourceAvailability === 'ERROR') return { label: '检查失败', type: 'danger' }
  if (module.sourceAvailability === 'UNCONFIRMED') return { label: '待检查', type: 'warning' }
  if (isCompleteBomCovered(module)) return { label: '已有（来自BOM）', type: 'success' }
  if (module.moduleStatus === 'NOT_REQUIRED') return {
    label: module.sourceAvailability === 'AVAILABLE' && module.requirementReasonCode !== 'U9_ORIGINAL_AVAILABLE' ? '已有资料' : '无需补录', type: 'info',
  }
  if (module.moduleStatus === 'READY') return { label: '已填完整', type: 'success' }
  if (module.moduleStatus === 'EDITING') return { label: '草稿', type: 'warning' }
  return { label: '待补录', type: 'warning' }
}

// 未分派给当前人员只限制填写权限，不能把来源检查结论隐藏成横线。
export function unassignedModulePresentation(product, code) {
  const module = findModule(product, code)
  const state = modulePresentation(product, code)
  if (currentTechnicalModule(product, code) || !module || ['ERROR', 'UNCONFIRMED'].includes(module.sourceAvailability)) return state
  if (isCompleteBomCovered(module)) return state
  if (module.required && module.sourceAvailability === 'MISSING') {
    if (!module.assigneeUserId && module.requirementReasonCode !== 'JJB_PRODUCT_FEES_REQUESTED'
        && new Set(product.modules.map(row => row.assigneeUserId).filter(Boolean)).size === 1) {
      return { label: '原办理人补录', type: 'warning' }
    }
    return { label: module.assigneeUserId ? '其他人员负责' : '待分派补录', type: 'warning' }
  }
  return state
}

export function technicalModuleSummary(product, code) {
  const current = currentTechnicalModule(product, code)
  if (current) return current.message
  const module = findModule(product, code)
  if (!module) return '尚未检查本项资料'
  if (isCompleteBomCovered(module)) return '材料及用量随完整BOM核算，无需重复填写'
  if (module.sourceAvailability === 'ERROR') return module.requirementReason || '查询失败，请核实后重查'
  if (module.sourceAvailability === 'UNCONFIRMED') return module.requirementReason || '资料来源待确认'
  if (!module.required) return ({
    U9_ORIGINAL_AVAILABLE: 'U9 已有 BOM，本次无需补录',
    DRAWING_SOURCE_AVAILABLE: '已有电子图库明细表',
    MANUFACTURING_U9_SOURCE: '沿用已有原材料关系',
    SALARY_SOURCE_AVAILABLE: '沿用 CMS 工资',
    PACKAGE_SOURCE_AVAILABLE: '沿用已有包装',
    NET_LOSS_SOURCE_AVAILABLE: '沿用已有净损失率',
    PRICE_SOURCE_AVAILABLE: '已有可用价格',
    SHARED_MODULE_SUBMITTED: '已有共享资料',
  })[module.requirementReasonCode] || '本次无需补录'
  if (code === 'AUXILIARY' && module.requirementReasonCode?.startsWith('PLATE_VACUUM_')) {
    return onlyVacuumPower(module.requirementReasonCode) ? '确认真空炉用电及满炉数' : '辅料及真空炉用电'
  }
  if (code === 'SOLDER' && module.requirementReasonCode?.startsWith('PLATE_VACUUM_')) {
    const power = product?.supplementContent?.solder?.vacuum
    if (power) return power.required ? `真空炉用电 · 满炉数 ${power.quantity}` : '无需真空炉用电'
    return onlyVacuumPower(module.requirementReasonCode) ? '确认真空炉用电及满炉数' : '焊料及真空炉用电'
  }
  if (code === 'PACKAGE' && product?.supplementContent?.packaging?.entryMode === 'DIRECT_AMOUNT') {
    return '包装费 · 直接填写单件总额'
  }
  const count = module.itemCount > 0 ? ` ${module.itemCount} 项` : ''
  if (code === 'PRICE' && compressorPriceOnly(product)) return '整机固定不含税单价'
  const plateSummary = plateMaterialSummary(product?.profile?.plateMaterial)
  return ({ PROFILE: ['产品属性与单件费用', plateSummary].filter(Boolean).join(' · '), DRAWING_BOM: 'BOM资料待处理，查看当前来源',
    MANUFACTURING: `制造件${count} · 原材料、净长、毛重`, PACKAGE: `包装子件${count} · 按用量和单价汇总`,
    AUXILIARY: `辅料明细${count} · 参考 / 上传`, SOLDER: `焊料${count} · 单件用量`,
    SALARY: '直接人工 / 辅助人员工资', NET_LOSS: '参考产品 / 填写费率', PRICE: `价格${count} · 公式 / 固定价` })[code] || moduleName(code)
}

export function technicalEntryProgress(product, scope) {
  const modules = TECHNICAL_DATA_MODULES.map(({ code }) => findModule(product, code))
    .filter(module => module?.required && scope.includes(module.moduleType))
  const complete = modules.filter(module => ['READY', 'APPROVED', 'SUBMITTED', 'FROZEN'].includes(module.moduleStatus)).length
  return { total: modules.length, complete, remaining: modules.length - complete }
}

const rawPrompt = '请填写实际原材料料号并确认回收废料'
export function drawingRawIssue(node, code, basis) {
  const identity = value => String(value ?? '').trim().toUpperCase()
  const raw = identity(code)
  const name = node.name || node.evidence?.parentName || '自制件'
  const drawing = node.drawingNo || node.evidence?.parentDrawingNo
  if (raw && raw === identity(drawing)) return `${drawing} 是${name}的图号，${rawPrompt}`
  if (raw && raw === identity(node.parentMaterialNo)) return `${code} 是${name}自身料号，${rawPrompt}`
  if (basis === 'SPEC') return `${name}尚未指定原材料，${rawPrompt}`
  return ''
}

// 仅去重已在零件行展示的同一条文字。其他零件和合并的提示仍要展示。
export function isDrawingRawAlert(message, row) {
  return Boolean(message?.endsWith(rawPrompt) && message.indexOf(rawPrompt) === message.length - rawPrompt.length
    && message.includes(`（${row?.parentMaterialNo}）`)
    && row && drawingRawIssue(row, row.rawMaterialNo, row.evidence?.materialBasis))
}

// 旧版把图号或规格当作原料保存后，制造件仍会标为 READY。先让本人更正用料。
function needsDrawingRawCorrection(product) {
  const content = product?.supplementContent
  const part = findModule(product, 'MANUFACTURING')
  return part?.required && part.moduleStatus === 'READY' && !isCompleteBomCovered(part)
    && !content?.technicalBom && !part.sourceReference?.startsWith('TECH_SHARED:')
    && content?.manufacturing?.items?.some(row => row && drawingRawIssue(row, row.rawMaterialNo, row.evidence?.materialBasis))
}

// 顺序只来自九模块定义；本人权限和本次实际缺口均由服务端返回。
export function nextTechnicalModule(product, workflow, currentCode = null, scope = workflow?.editableModules || []) {
  const candidates = TECHNICAL_DATA_MODULES.filter(({ code }) => {
    const module = findModule(product, code)
    return module?.required && scope.includes(code)
      && canEditTechnicalModule(workflow, code, module.moduleStatus)
      && (['PENDING', 'EDITING', 'RETURNED'].includes(module.moduleStatus)
        || code === 'MANUFACTURING' && needsDrawingRawCorrection(product))
  })
  const currentIndex = TECHNICAL_DATA_MODULES.findIndex(module => module.code === currentCode)
  return candidates.find(module => TECHNICAL_DATA_MODULES.indexOf(module) > currentIndex)?.code
    || candidates.find(module => module.code !== currentCode)?.code || null
}

export function taskStatusLabel(status) {
  return ({
    UNASSIGNED: '待分派',
    PENDING: '待处理',
    IN_PROGRESS: '处理中',
    PREPARED: '提交待确认',
    SUBMITTED: '已提交',
    RETURN_PENDING: '退回待确认',
    PARTIALLY_RETURNED: '已退回，待重新提交',
    APPROVED: '已提交',
    CANCELLED: '已作废',
  })[status] || status || '-'
}

export function taskStatusType(status) {
  if (['SUBMITTED', 'APPROVED'].includes(status)) return 'success'
  if (status === 'PARTIALLY_RETURNED') return 'danger'
  if (status === 'CANCELLED') return 'info'
  if (status === 'IN_PROGRESS') return 'primary'
  return 'warning'
}

// 使用服务端当前人员权限，并再次约束已冻结模块的页面操作。
export function canEditTechnicalModule(workflow, moduleType, moduleStatus) {
  return Boolean(workflow?.editableModules?.includes(moduleType)
    && ['PENDING', 'EDITING', 'READY', 'RETURNED'].includes(moduleStatus))
}

// 未分派行只有报价产品身份；不能把它作为技术任务 ID 打开或提交。
export function workbenchRowKey(row) {
  return row.taskId ? `task:${row.taskId}` : `quote:${row.product.oaFormItemId}:${row.accountingMonth}`
}

const reusableSource = source => ['SUBMITTED', 'APPROVED'].includes(source.status)

// 已生效的补录只覆盖对应模块，不能抵消同款产品的其他缺项。
function remainingModules(modules, sources) {
  const shared = new Set((sources || []).filter(source => reusableSource(source)
    || ['ERROR', 'SOURCE_CHANGED'].includes(source.status)).map(source => source.moduleType))
  return modules.filter(module => module.required && !shared.has(module.moduleType))
}

export function canDispatchWorkbenchRow(row) {
  if (!row || row.sourceSystem === 'QUOTE_ADMIN_DIRECT') return false
  if (row.taskStatus === 'UNASSIGNED') return remainingModules(row.product.modules, row.sourceCheck?.sharedModules).length > 0
  if (row.redispatchRecipientId) return true
  // 原产品由一位技术员办理，退回后在原表单补齐，不再发起第二次分派。
  const owners = new Set(row.product.modules.map(module => module.assigneeUserId).filter(Boolean))
  if (owners.size === 1 && row.product.modules.some(module =>
    isAdditionalDispatchModule(module) && module.requirementReasonCode !== 'JJB_PRODUCT_FEES_REQUESTED')) return false
  return ['PENDING', 'SUBMITTED', 'APPROVED'].includes(row.taskStatus)
    && row.product.modules.some(isAdditionalDispatchModule)
}

const isAdditionalDispatchModule = module => module.required && module.assigneeUserId == null
  && module.currentVersionId == null && module.moduleStatus === 'PENDING'
  && module.sourceAvailability === 'MISSING'

export function canReturnRow(row) {
  if (row.sourceSystem === 'QUOTE_ADMIN_DIRECT') return false
  return Boolean(row.taskId && (['RETURN_PENDING', 'PARTIALLY_RETURNED'].includes(row.taskStatus)
    || row.product.modules.some(module => module.required && ['SUBMITTED', 'APPROVED'].includes(module.moduleStatus))))
}

// 只有整批都能办理时，才提供普通分派或普通退回。混选用原任务退回，未分派产品按报价明细追加。
export function workbenchBatch(rows) {
  const returns = rows.filter(canReturnRow)
  if (rows.every(canDispatchWorkbenchRow)) {
    return { mode: 'dispatch', dispatch: rows, returns: returns.length === rows.length ? returns : [], additions: [] }
  }
  if (returns.length === rows.length) return { mode: 'return', dispatch: [], returns, additions: [] }

  const additions = rows.filter(row => !canReturnRow(row))
  let issue = ''
  if (rows.some(row => !row.oaNo || row.oaNo !== rows[0].oaNo)) issue = '退回和追加须在同一张 OA 单上办理，请按单据分别勾选。'
  else if (rows.some(row => !row.accountingMonth || row.accountingMonth !== rows[0].accountingMonth)) issue = '核算月份不同，请按月份分别勾选。'
  else if (!returns.length || additions.some(row => row.taskStatus !== 'UNASSIGNED' || row.assigneeUserId
    || !row.product.oaFormItemId || !canDispatchWorkbenchRow(row))) {
    issue = '只能追加未分派且仍有缺口的产品。请刷新后将已分派产品分开办理。'
  }
  return { mode: 'mixed', dispatch: [], returns, additions, issue }
}

export function dispatchFailureMessage(result, redispatch = false) {
  if (redispatch) {
    if (['REJECTED', 'NOT_SENT'].includes(result?.status)) {
      const code = result.errorCode ? `（${result.errorCode}）` : ''
      return `${result.message || '分派未成功'}${code}。已分派产品的原负责人和已保存草稿不变，请核对 OA 当前节点和办理人。`
    }
    return `${result?.message || '分派结果尚未确认'}。请等待 OA 确认，不要重复分派。`
  }
  if (result?.status === 'REJECTED' && String(result.errorCode) === '1200504') {
    return `${result.message || 'OA 拒绝分派'}（1200504）。请先核对 OA 当前节点和办理人，勿重复提交。给原技术员补派漏选产品时，可勾选其已提交的产品，点「退回选中资料」后选「只追加产品」。`
  }
  return result?.message || 'OA 分派结果尚未确认，请核实原流程。'
}

export function dispatchPreviewModules({ check, dispatchModuleTypes }) {
  const gaps = remainingModules(check?.modules || [], check?.sharedModules)
  return dispatchModuleTypes ? gaps.filter(module => dispatchModuleTypes.includes(module.moduleType)) : gaps
}

// 首次分派与退回追加都以本次复查为准。来源核验失败、已变更时保留原拦截。
export function canDispatchCheckedRow(row) {
  if (row.redispatchRecipientId) return !row.error && !!row.check?.fingerprint
  return !row.error && dispatchPreviewModules(row).length > 0
    && (row.check.sharedModules || []).every(reusableSource)
}

export function firstRequiredTechnicalModule(product) {
  return TECHNICAL_DATA_MODULES.find(({ code }) => findModule(product, code)?.required)?.code || null
}

export function workbenchDispatchRow(row) {
  const product = { id: row.product.oaFormItemId, oaNo: row.oaNo, materialNo: row.product.materialNo,
    productName: row.product.productName, sunlModel: row.product.sourceModel,
    costingWorkspace: { periodMonth: row.accountingMonth } }
  if (row.redispatchRecipientId) {
    return { ...product, redispatchRecipientId: row.redispatchRecipientId,
      assigneeUserId: row.assigneeUserId, assigneeName: row.assigneeName,
      dispatchModuleTypes: row.product.modules.filter(module => module.required).map(module => module.moduleType) }
  }
  return { ...product, dispatchModuleTypes: row.taskStatus === 'UNASSIGNED' ? null
      : row.product.modules.filter(isAdditionalDispatchModule).map(module => module.moduleType) }
}

export function onlyVacuumPower(reason) {
  return ['PLATE_VACUUM_ONLY', 'PLATE_VACUUM_KEEP_AUXILIARY', 'PLATE_VACUUM_KEEP_SOLDER'].includes(reason)
}

// 制造件或包装已填好的旧任务或失败检查，在打开时检查一次；成功结果不随普通刷新重算。
// 待查价时由查价事务一起处理，已有价格结论的旧待办也要复核本人尚未提交的焊料。
export function needsGalleryDraftReview(product, editableModules = []) {
  const manufacturing = findModule(product, 'MANUFACTURING')
  if (editableModules.includes('MANUFACTURING') && manufacturing?.required && !manufacturing.currentVersionId
    && manufacturing.moduleStatus === 'PENDING' && manufacturing.requirementReasonCode === 'DRAWING_RECIPE_NEEDED') return true
  if (!editableModules.includes('SOLDER')) return false
  const solder = findModule(product, 'SOLDER')
  return solder?.required && solder.requirementReasonCode === 'BARE_GALLERY_MATERIAL_MISSING'
    && ['PENDING', 'EDITING', 'READY'].includes(solder.moduleStatus)
    && !needsBomPriceCheck(product, editableModules)
}

export function needsBomPriceCheck(product, editableModules = []) {
  if (editableModules.includes('MANUFACTURING') && needsDrawingRawCorrection(product)) return false
  const price = findModule(product, 'PRICE')
  const technicalBom = product?.supplementContent?.technicalBom
  const sources = ['DRAWING_BOM', 'MANUFACTURING', 'PACKAGE', 'SOLDER']
  if (technicalBom) sources.push('AUXILIARY')
  const inputs = (product?.modules || []).filter(row => row.required && sources.includes(row.moduleType)
    && !onlyVacuumPower(row.requirementReasonCode))
  const saved = inputs.every(hasConfirmedTechnicalInput)
  if (price?.sourceReference?.startsWith('TECH_SHARED:')) return false
  // 旧待办改过用料，价格仍停在上次退回。未动用料时不替办理人确认原价。
  if (price?.moduleStatus === 'RETURNED' && price.required) {
    return editableModules.includes('PRICE') && price.currentVersionId != null
      && saved && inputs.some(row => row.moduleStatus === 'READY')
  }
  // 本轮无需分派时，价格页可能只能看到上轮送审版本，查价仍按本轮用料。
  const previousPrice = price?.required === false && ['RETURNED', 'SUBMITTED', 'APPROVED'].includes(price.moduleStatus)
  if (!previousPrice && !['PENDING', 'NOT_REQUIRED', 'EDITING', 'READY'].includes(price?.moduleStatus)) return false
  if (!['PRICE_BOM_NOT_READY', 'MANUFACTURING_PRICE_MISSING', 'TECHNICAL_BOM_PRICE_FAILED',
        'TECHNICAL_BOM_PRICE_WAITING'].includes(price.requirementReasonCode)) return false
  // 即使本次只改产品资料，仍可用原先已保存的退回用料恢复失败的查价。
  if (technicalBom || inputs.some(row => row.moduleStatus === 'RETURNED') || price.requirementReasonCode === 'TECHNICAL_BOM_PRICE_WAITING') {
    return saved && inputs.some(row => editableModules.includes(row.moduleType)
      && (row.moduleType !== 'DRAWING_BOM' || technicalBom))
  }
  const ready = editableModules.includes('PACKAGE') && findModule(product, 'PACKAGE')?.moduleStatus === 'READY'
    || editableModules.includes('MANUFACTURING') && findModule(product, 'MANUFACTURING')?.moduleStatus === 'READY'
    || editableModules.includes('DRAWING_BOM') && product?.supplementContent?.technicalBom && findModule(product, 'DRAWING_BOM')?.moduleStatus === 'READY'
  return Boolean(ready)
}
