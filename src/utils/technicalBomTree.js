import { technicalBomQuantity } from './technicalBomQuantity.js'

function generatedPaths(nodes) {
  return new Set(nodes.filter(node => node.rawMaterial).map(node => node.input.hierarchy + '.1'))
}

// 未建档零件用图号或用户确认的型号展示。内部结算标识仅用于保存和取价。
function displayCode(input, node, code = input.materialCode) {
  if (code && !/^(?:DRAWING|DRAW-P|DRAW-F|MODEL):/.test(code)) return code
  return node?.selection?.itemNo || input.drawing?.code || input.model || ''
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
      selection: node?.selection, rawMaterial: node?.rawMaterial,
      usage: technicalBomQuantity(input.drawing?.unitUsage),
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

export function uploadSelections(nodes, path, decision) {
  const selections = {}
  const changeSource = !!(decision?.materialCode || decision?.supplyMode)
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
