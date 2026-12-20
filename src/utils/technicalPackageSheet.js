// 填写模板和费用明细的前六列相同。G、I 和合计仅供试算，上传时只读业务输入。
export const packageTemplate = {
  sheet: '包装明细',
  columns: ['子件料号', '名称', '型号／图号', '规格', '子件原始用量', '单位'],
  required: [4],
  conditional: [1, 2, 5],
  help: [
    'B2 填母件底数，E 列填整批子件原始用量。两项必填，最多保留 8 位小数，超出部分四舍五入。',
    '有料号时可只填料号和用量，缺少的名称、单位由料品档案带出。料号请设为文本，保留前导零。',
    '无料号时请填写带 † 的名称、型号／图号和单位，系统按型号／图号查价。',
    '从第 5 行开始填写。上传后可下载包装费用明细，在本月单价列补齐缺价，再上传并核对后保存。',
  ],
}
export const packageCostSheet = '包装费用明细'
export const packagePriceColumn = '本月单价（元）'
export const packageOriginColumn = '下载时单价来源'
export const packageTotalLabel = '包装费合计（元／件）'
export const packageWidths = [19, 25, 23, 21, 18, 10]
const baseLabel = '本次母件底数'

const normalize = value => String(value ?? '').normalize('NFKC').replace(/\s/g, '').replace(/[＊*†]$/, '')

// 旧模板每行可填写底数。新版两种表均在 B2 填一次，按列名映射，保留旧版换列及空样式列兼容。
export function packageInputSheet(sheet, isCost, XLSX) {
  const modern = isCost || sheet.A1?.v === packageTemplate.sheet || normalize(sheet.A2?.v) === '母件底数'
  const header = modern ? 4 : 1
  const [code, name, model, specification, quantity, unit] = packageTemplate.columns
  const labels = [baseLabel, code, quantity, unit, name, model, specification]
  if (isCost) labels.push(packagePriceColumn)
  const required = modern ? labels.slice(1) : labels
  const names = new Map(required.map(label => [normalize(label), label]))
  if (isCost) names.set(packageOriginColumn, packageOriginColumn)
  const positions = new Map()
  for (const address of Object.keys(sheet)) {
    const match = /^([A-Z]+)(\d+)$/.exec(address)
    if (!match || Number(match[2]) !== header) continue
    const label = names.get(normalize(sheet[address].v))
    if (!label) continue
    if (positions.has(label)) throw new Error(`第 ${header} 行重复列「${label}」，请只保留一列`)
    positions.set(label, match[1])
  }
  for (const label of required) {
    if (!positions.has(label)) throw new Error(`第 ${header} 行缺少模板列「${label}」`)
  }
  if (modern && normalize(sheet.A2?.v) !== '母件底数') throw new Error('第 2 行缺少「母件底数」，请使用下载的原表')
  const end = XLSX.utils.decode_range(sheet['!fullref'] || sheet['!ref']).e.r + 1
  if (end - header > (isCost ? 501 : 500)) throw new Error('明细最多 500 行')
  const rows = []
  let total = false
  for (let line = header + 1; line <= end; line++) {
    const cells = labels.map(label => positions.has(label) ? sheet[positions.get(label) + line] : undefined)
    if (isCost && sheet['A' + line]?.v === packageTotalLabel) {
      if (total || cells.slice(2).some(hasValue)) throw new Error('请核对第 ' + line + ' 行合计，合计行不能包含明细')
      total = true
      continue
    }
    if (!cells.some(hasValue)) continue
    if (total) throw new Error('合计行后还有明细，请将全部明细放在合计行之前')
    if (modern) cells[0] = sheet.B2
    const origin = positions.has(packageOriginColumn) ? sheet[positions.get(packageOriginColumn) + line]?.v : undefined
    rows.push({ line, cells, origin })
  }
  if (rows.length > 500) throw new Error('明细最多 500 行')
  return { rows, labels, modern, firstLine: header + 1 }
}

function hasValue(cell) {
  return cell?.f || cell?.t === 'e' || String(cell?.v ?? '').trim() !== ''
}
