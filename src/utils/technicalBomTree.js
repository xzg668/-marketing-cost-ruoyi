import { partNumber } from './drawingPartIdentity.js'
import { technicalBomQuantity } from './technicalBomQuantity.js'

function generatedPaths(nodes) {
  const paths = new Map()
  for (const { input, selection, rawMaterial } of nodes) {
    if (rawMaterial) paths.set(input.hierarchy + '.1', 'RAW')
    selection?.components?.forEach((_, i) => paths.set(input.hierarchy + '.' + (i + 1), 'RECIPE'))
  }
  return paths
}

// 未建档零件用图号或用户确认的型号展示。内部结算标识仅用于保存和取价。
function displayCode(input, node, code = input.materialCode) {
  if (partNumber(code) && !/^(?:DRAWING|DRAW-P|DRAW-F|MODEL)[:#]/.test(code)) return code
  return partNumber(node?.selection?.itemNo) || partNumber(input.drawing?.code) || partNumber(input.model)
}

// 料号可以重复，只有原始层级能唯一标识这次用料。展示与编辑都保留原表顺序。
export function bomTree(rows, nodes = []) {
  const saved = new Map(nodes.map(node => [node.input.hierarchy, node]))
  const generated = generatedPaths(nodes)
  const byPath = new Map()
  const roots = []
  for (const input of rows) {
    const path = input.hierarchy
    const node = saved.get(path)
    byPath.set(path, {
      hierarchy: path, input, displayCode: displayCode(input, node), generated: generated.has(path), pending: node?.pending,
      selection: node?.selection, rawMaterial: node?.rawMaterial, component: generated.get(path) === 'RECIPE',
      usage: technicalBomQuantity(input.drawing?.unitUsage).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, ''),
      actual: technicalBomQuantity(node ? node.quantityPerParent : input.drawing ? null : input.quantity),
      unit: node?.purchasingUnit || input.unit,
    })
  }
  for (const [path, row] of byPath) {
    const index = path.lastIndexOf('.')
    const parent = index > 0 ? byPath.get(path.slice(0, index)) : null
    if (parent) (parent.children ||= []).push(row)
    else roots.push(row)
  }
  return roots
}

export function referenceQuantities(rows, nodes = []) {
  const generated = generatedPaths(nodes)
  return Object.fromEntries(rows.filter(row => !generated.has(row.hierarchy)).map(row => {
    if (!/^(?:\d+\.?\d*|\.\d+)$/.test(String(row.quantity))) throw new Error('每个子件用量须为非负数字，请检查层级 ' + row.hierarchy)
    return [row.hierarchy, row.quantity]
  }))
}

export function uploadSelections(nodes, path, decision, excluded = []) {
  const selections = {}
  const changeSource = !!(decision?.materialCode || decision?.supplyMode || decision?.components)
  for (const row of excluded) {
    if (row.component || changeSource && row.hierarchy.startsWith(path + '.')) continue
    selections[row.hierarchy] = { materialCode: row.materialCode }
  }
  for (const { input, selection } of nodes) {
    if (!selection || changeSource && input.hierarchy.startsWith(path + '.')) continue
    selections[input.hierarchy] = selection
  }
  if (path) selections[path] = changeSource ? decision : { ...selections[path], ...decision }
  return selections
}

// 复用制造件表单，临时行号仅供表单关联。保存接口按层级重新识别母件。
export function materialEditorState(state, path) {
  const node = state.bom.nodes.find(node => node.input.hierarchy === path)
  if (!node?.rawMaterial && node?.pending?.kind !== 'RAW') throw new Error('自制件已变化，请刷新 BOM')
  const { input, rawMaterial } = node
  const sourceNode = {
    sourceNodeId: rawMaterial?.parentSourceNodeId || 1, sourceSequence: path,
    name: input.name, drawingNo: input.drawing?.code || input.model, specification: input.material,
    quantityPerParent: input.quantity, sourceNetWeight: input.netWeight, sourceNetWeightUnit: input.netWeightUnit,
    parentMaterialNo: displayCode(input, node, node.resolvedMaterialCode), state: 'MISSING_RAW', existingChildren: [],
  }
  return {
    editable: true, expectedVersion: state.rowVersion, issues: [],
    adoptedNetWeightsG: state.adoptedNetWeightsG,
    source: { sourceVersionId: state.versionId, nodes: [sourceNode] },
    saved: { items: rawMaterial ? [rawMaterial] : [] },
  }
}

// 原始位置不重排，避免删掉 1.1 后把同料的 1.2 或 1.10 误当成旧行。
function nextChildPath(parent, paths) {
  let last = 0
  for (const path of paths) {
    const split = path.lastIndexOf('.')
    if ((split === -1 ? '' : path.slice(0, split)) === parent) last = Math.max(last, Number(path.slice(split + 1)))
  }
  return (parent ? parent + '.' : '') + (last + 1)
}

export function changeReference(source, { action, path, materialCode, manual, quantity }, occupied = []) {
  const key = action === 'ADD' ? nextChildPath(path, [...Object.keys(source.quantities), ...Object.keys(source.edits || {}), ...occupied]) : path
  const added = action === 'ADD' || source.edits?.[key]?.action === 'ADD'
  const outside = values => Object.fromEntries(Object.entries(values || {})
    .filter(([id]) => id !== key && !id.startsWith(key + '.')))
  const edits = outside(source.edits)
  const replacements = outside(source.replacements)
  const quantities = outside(source.quantities)
  if (action === 'REMOVE') {
    if (!added) edits[key] = { action }
  } else {
    quantities[key] = quantity
    if (!added && !manual) replacements[key] = materialCode
    else edits[key] = { action: added ? 'ADD' : 'REPLACE', ...(manual ? { manual } : { materialCode }) }
  }
  const result = { ...source, quantities }
  if (source.edits || Object.keys(edits).length) result.edits = edits
  if (Object.keys(replacements).length) result.replacements = replacements
  else delete result.replacements
  return result
}

// 只裁剪展示树，带上命中行的完整上级，保存仍使用全部明细。
export function filterBomTree(tree, keyword) {
  const query = keyword.trim().toLowerCase()
  if (!query) return tree
  function matches(rows) {
    const result = []
    for (const row of rows) {
      if ([row.displayCode, row.input.name, row.input.model, row.input.specification]
        .some(value => value?.toLowerCase().includes(query))) {
        result.push(row)
      } else if (row.children) {
        const children = matches(row.children)
        if (children.length) result.push({ ...row, children })
      }
    }
    return result
  }
  return matches(tree)
}
