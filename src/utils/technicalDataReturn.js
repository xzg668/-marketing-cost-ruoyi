export const pendingReturn = result => ['PREPARED', 'SENDING', 'REJECT_READY', 'RETURN_FAILED', 'OA_ACCEPTED', 'UNKNOWN'].includes(result?.status)

export const canReviseReturnReason = (result, userId) => Boolean(result?.canRetry)
  && ['RETURN_FAILED', 'REJECT_READY'].includes(result.status)
  && Number(result.actorId) === Number(userId)

export function buildReturnReasons(rows, additions = [], reason = '') {
  const selected = rows.filter(row => row.selected).concat(additions.map(row => ({ ...row, reason })))
  if (!selected.length) throw new Error('请选择需要退回的产品')
  return selected.map(row => {
    const reason = row.reason?.trim()
    if (!reason) throw new Error(`请填写产品 ${row.productNo} 的退回原因`)
    if (reason.length > 500) throw new Error('退回原因不能超过500字')
    return { taskId: row.taskId, reason }
  })
}

export function returnMessage(result) {
  if (!result) return ''
  if (result.status === 'SUCCESS') return '产品退回成功，全部补录资料待修改后重新提交。'
  const step = result.step === 'REJECT' ? '流程退回' : '技术员回传'
  if (result.status === 'UNKNOWN') return result.step === 'PEOPLE'
    ? 'OA技术员更新结果尚未确认，资料仍为只读；原报价员核实OA更新成功后，可继续本次退回。'
    : `OA ${step}结果尚未确认，资料仍为只读；请核实原请求，勿重复退回。`
  if (result.status === 'REJECT_READY') return '技术员已回传，流程尚未退回，资料仍为只读；可继续本次退回。'
  if (result.status === 'RETURN_FAILED') return `技术员已回传，但流程退回未成功，资料仍为只读：${result.oaResult?.message || '请核实退回结果'}${result.oaResult?.errorCode ? `（${result.oaResult.errorCode}）` : ''}。OA处理后可继续原退回，或重新发起退回。`
  if (['PREPARED', 'SENDING', 'OA_ACCEPTED'].includes(result.status)) return '退回处理中，请刷新本次结果。'
  const code = result.oaResult?.errorCode
  return `${result.status === 'NOT_SENT' ? '退回未发送' : 'OA 未同意退回'}：${result.oaResult?.message || '请核实接口结果'}${code ? `（${code}）` : ''}`
}

export function groupReturnModules(modules) {
  const grouped = new Map()
  for (const { employeeNo, assigneeName, label } of modules) {
    if (!grouped.has(employeeNo)) grouped.set(employeeNo, { employeeNo, assigneeName, labels: [] })
    grouped.get(employeeNo).labels.push(label)
  }
  return [...grouped.values()]
}

// 技术员只能来自这次打开的原办理记录。按工号合并一人负责的多个产品，保留对应的提交版本。
export function returnOwners(rows) {
  const selected = rows.filter(row => row.selected)
  const owners = new Map()
  for (const row of selected.length ? selected : rows) {
    for (const module of row.modules) {
      if (!module.recipientId || !module.submissionId || !module.employeeNo) continue
      if (!owners.has(module.employeeNo)) owners.set(module.employeeNo, module)
    }
  }
  return [...owners.values()]
}

export async function loadReturnProducts(rows, fetchPage, canDispatch, currentRequest = () => true) {
  const { oaNo, accountingMonth } = rows[0] || {}
  if (!oaNo || !accountingMonth || rows.some(row => row.oaNo !== oaNo || row.accountingMonth !== accountingMonth)
      || !returnOwners(rows).length) return []
  const products = new Map()
  const size = 100
  for (let current = 1; ; current++) {
    const page = await fetchPage({ current, size, oaNo, accountingMonth, taskStatus: 'UNASSIGNED' })
    if (!currentRequest()) return []
    for (const row of page.records) {
      if (row.oaNo !== oaNo || row.accountingMonth !== accountingMonth || row.taskStatus !== 'UNASSIGNED'
          || row.assigneeUserId || !row.product?.oaFormItemId || !canDispatch(row)) continue
      const product = row.product
      products.set(product.oaFormItemId, {
        itemId: product.oaFormItemId, productNo: product.materialNo || product.sourceModel || product.sourceSpec,
        name: product.productName, model: product.sourceModel,
        modules: product.modules.filter(module => module.required).map(module => module.moduleType),
        selected: false,
      })
    }
    if (current * (page.size || size) >= page.total || !page.records.length) break
  }
  return [...products.values()]
}

export function buildReturnRequest(rows, requestKey, addition = null) {
  if (!rows.length || new Set(rows.map(row => row.formId)).size !== 1) throw new Error('请选择同一张 OA 单的产品')
  if (new Set(rows.map(row => row.accountingMonth)).size !== 1) throw new Error('请选择同一核算月份的产品')
  const selected = rows.filter(row => row.selected)
  if (!selected.length && !addition) throw new Error('请选择需要退回或追加的产品')
  if (selected.length > 100 || new Set(selected.map(row => row.taskId)).size !== selected.length) throw new Error('一次最多退回 100 个产品，产品不能重复')
  const targets = selected.map(row => {
    if (!row.reason?.trim()) throw new Error(`请填写产品 ${row.productNo} 的退回原因`)
    const modules = [...new Set(row.modules.map(module => module.moduleType))]
    if (!modules.length) throw new Error('产品退回范围已变化，请重新打开确认框')
    return { taskId: row.taskId, expectedTaskVersion: row.taskVersion, modules, reason: row.reason.trim() }
  })
  if (!addition) return { requestKey, targets }
  const { owner, products, reason } = addition
  const owners = returnOwners(rows)
  if (!owner || !owners.some(person => person.recipientId === owner.recipientId && person.submissionId === owner.submissionId)
      || (selected.length && owners.length !== 1)) throw new Error('请确认本次追加给哪位原技术员')
  if (!reason?.trim() || reason.trim().length > 500) throw new Error('请填写退回原因，最多 500 字')
  if (!products.length || products.length + targets.length > 100) throw new Error('请一次选择 1 至 100 个产品')
  if (new Set(products.map(row => row.itemId)).size !== products.length) throw new Error('追加产品不能重复')
  const checkFingerprints = Object.fromEntries(products.map(row => [row.itemId, row.fingerprint]))
  return { requestKey, targets, addition: { recipientId: owner.recipientId, submissionId: owner.submissionId,
    checkFingerprints, reason: reason.trim() } }
}
