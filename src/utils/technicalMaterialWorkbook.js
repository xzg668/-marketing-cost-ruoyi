import { packageTemplate, packageCostSheet, packageInputSheet, packageWidths } from './technicalPackageSheet.js'
import { packageCodePlaceholder, packageItemKey, packageRow, systemPackageOrigin } from './technicalDataPackage.js'
import { solderRow } from './technicalDataSolder.js'

const layouts = {
  PACKAGE: packageTemplate,
  SOLDER: {
    sheet: '焊料明细',
    columns: ['焊料料号', '单件用量', '单位'],
    required: [0, 1, 2],
    conditional: [],
    help: ['红色 * 为必填。每行填完整料号和每件产品用量，单位填 kg。名称、图号由料品档案带出。'],
  },
}

function header(layout, index) {
  if (layout.required.includes(index)) return layout.columns[index] + ' *'
  if (layout.conditional.includes(index)) return layout.columns[index] + ' †'
  return layout.columns[index]
}

export async function materialWorkbook(type) {
  const XLSX = await import('xlsx')
  const layout = layouts[type]
  const { sheet, columns, help } = layout
  const book = XLSX.utils.book_new()
  const columnsRow = columns.map((_, index) => header(layout, index))
  const pkg = type === 'PACKAGE'
  const data = XLSX.utils.aoa_to_sheet(pkg ? [
    [sheet], ['母件底数 *', ''],
    ['在 B2 填母件底数，从第 5 行填写子件。料号为空或填「/」时，请补齐 † 列，按型号／图号取价。'],
    columnsRow,
  ] : [columnsRow])
  data['!cols'] = (pkg ? packageWidths : columns.map(() => 22)).map(wch => ({ wch }))
  if (pkg) {
    data['!merges'] = ['A1:F1', 'A3:F3'].map(XLSX.utils.decode_range)
    data['!rows'] = [28, 24, 23, 25].map(hpt => ({ hpt }))
  }
  XLSX.utils.book_append_sheet(book, data, sheet)
  const lines = pkg ? help : [...help, '从明细表第 2 行开始填写，料号请设为文本。填完后点「上传数据」，核对明细后保存草稿。']
  const instructions = XLSX.utils.aoa_to_sheet(lines.map(line => [line]))
  instructions['!cols'] = [{ wch: 95 }]
  XLSX.utils.book_append_sheet(book, instructions, '填写说明')
  return book
}

export async function materialWorkbookBytes(type) {
  const XLSX = await import('xlsx')
  const layout = layouts[type]
  const { CFB } = XLSX.default ?? XLSX
  const archive = CFB.read(new Uint8Array(XLSX.write(await materialWorkbook(type), { type: 'array', bookType: 'xlsx' })), { type: 'array' })
  const style = CFB.find(archive, '/xl/styles.xml')
  const sheet = CFB.find(archive, '/xl/worksheets/sheet1.xml')
  const decoder = new TextDecoder(), encoder = new TextEncoder()
  let fontIndex, styleIndex
  const styles = decoder.decode(style.content)
    .replace(/<fonts count="(\d+)">([\s\S]*?)<\/fonts>/, (_, count, entries) => {
      fontIndex = Number(count)
      return `<fonts count="${fontIndex + 1}">${entries}<font><b/><sz val="11"/><color rgb="FFC62828"/><name val="Calibri"/></font></fonts>`
    })
    .replace(/<cellXfs count="(\d+)">([\s\S]*?)<\/cellXfs>/, (_, count, entries) => {
      styleIndex = Number(count)
      return `<cellXfs count="${styleIndex + 1}">${entries}<xf numFmtId="0" fontId="${fontIndex}" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>`
    })
  const requiredCells = layout.required.map(index => XLSX.utils.encode_cell({ r: type === 'PACKAGE' ? 3 : 0, c: index }))
  if (type === 'PACKAGE') requiredCells.push('A2')
  const sheetXml = decoder.decode(sheet.content).replace(/<c r="([A-Z]+\d+)"(?= )/g, (start, address) =>
    requiredCells.includes(address) ? `${start} s="${styleIndex}"` : start)
  CFB.utils.cfb_add(archive, '/xl/styles.xml', encoder.encode(styles))
  CFB.utils.cfb_add(archive, '/xl/worksheets/sheet1.xml', encoder.encode(sheetXml))
  return CFB.write(archive, { fileType: 'zip', type: 'array', compression: true })
}

export async function downloadMaterialWorkbook(type) {
  const blob = new Blob([await materialWorkbookBytes(type)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = layouts[type].sheet + '填写模板.xlsx'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function packageMasterRow(option) {
  return packageRow({ componentMaterialNo: option.materialNo, componentName: option.name, componentModel: option.model,
    componentSpec: option.specification, unit: option.unit, evidence: { kind: 'MATERIAL_MASTER' } })
}
export async function exactPackageMaterial(lookup, code) {
  const exact = (await lookup(code)).filter(option => option.materialNo === code)
  if (exact.length !== 1) throw new Error('未找到唯一匹配的子件料号')
  return exact[0]
}

// Round decimal digits, including exact half-way cases, without converting text quantities to binary floats.
function packageQuantity(value) {
  if (!/^\d{1,12}(\.\d+)?$/.test(value)) return null
  const [whole, fraction = ''] = value.split('.')
  const scaled = BigInt(whole + fraction.slice(0, 8).padEnd(8, '0')) + (fraction[8] >= '5' ? 1n : 0n)
  if (scaled === 0n || scaled >= 100000000000000000000n) return null
  const digits = String(scaled).padStart(9, '0')
  return (digits.slice(0, -8) + '.' + digits.slice(-8)).replace(/\.?0+$/, '')
}

function solderInputSheet(sheet, layout, XLSX) {
  const range = XLSX.utils.decode_range(sheet['!fullref'] || sheet['!ref'])
  const address = (r, c) => XLSX.utils.encode_cell({ r, c })
  if (range.e.c !== layout.columns.length - 1 || range.s.c !== 0 || range.s.r !== 0
      || !layout.columns.every((label, i) => [label, header(layout, i)].includes(sheet[address(0, i)]?.v)))
    throw new Error('第 1 行表头与' + layout.sheet + '模板不一致，请使用下载的模板')
  if (range.e.r > 500) throw new Error('明细最多 500 行')
  const rows = Array.from({ length: range.e.r }, (_, i) => ({
    line: i + 2, cells: layout.columns.map((_, c) => sheet[address(i + 1, c)]),
  }))
  return { rows, labels: layout.columns, firstLine: 2 }
}

const numericText = cell => cell?.t === 'n'
  ? cell.v.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 })
  : String(cell?.v ?? '').trim()

export async function readMaterialWorkbook(type, file, lookup, context = {}) {
  const XLSX = await import('xlsx')
  const layout = layouts[type], pkg = type === 'PACKAGE'
  if (!/\.xlsx$/i.test(file.name) || !file.size || file.size > 5 * 1024 * 1024) throw new Error('请上传 5 MB 以内的 .xlsx 数据文件')
  const names = pkg ? [layout.sheet, packageCostSheet] : [layout.sheet]
  // 未计算过的公式没有缓存值。保留单元格才能区分未算公式与用户主动清空的单价。
  const book = XLSX.read(await file.arrayBuffer(), { type: 'array', sheetRows: pkg ? 506 : 502, sheets: names, sheetStubs: pkg })
  const sheets = names.filter(name => book.Sheets[name]?.['!ref'])
  if (sheets.length > 1) throw new Error('请只保留「包装明细」或「包装费用明细」中的一张工作表')
  const sheet = book.Sheets[sheets[0]]
  if (!sheet) throw new Error('缺少工作表「' + names.join('」或「') + '」')
  const isCost = sheets[0] === packageCostSheet
  if (context.financeAdjustment && !isCost) throw new Error('请上传当前产品下载的「包装费用明细」')
  if (isCost) {
    for (const [cell, label, expected] of [['D2', '报价单', context.oaNo], ['G2', '产品', context.product], ['I2', '核算月份', context.month]]) {
      if (expected && String(sheet[cell]?.v ?? '').trim() !== String(expected).trim())
        throw new Error(`包装费用明细的${label}与当前页面不一致，请核对后上传`)
    }
  }
  const { rows, labels, modern, firstLine } = pkg ? packageInputSheet(sheet, isCost, XLSX) : solderInputSheet(sheet, layout, XLSX)
  const items = [], seen = new Set(), adjustments = []
  const lookups = new Map()
  function find(code) {
    if (!lookups.has(code)) lookups.set(code, Promise.resolve().then(() => lookup(code)))
    return lookups.get(code)
  }
  let parentBaseQuantity = ''
  async function readRow({ line, cells, origin }) {
    const lineOf = c => modern && c === 0 ? 2 : line
    function fail(c, message) { throw new Error('第 ' + lineOf(c) + ' 行「' + labels[c] + '」' + message) }
    if (cells.every(cell => !cell?.f && String(cell?.v ?? '').trim() === '')) return null
    const values = cells.map((cell, c) => {
      if (cell?.f || cell?.t === 'e') fail(c, '请填写具体数值或文本，不支持公式或错误值')
      return String(cell?.v ?? '').trim()
    })
    const codeColumn = pkg ? 1 : 0, code = values[codeColumn]
    if (cells[codeColumn]?.t === 'n' && (!Number.isSafeInteger(cells[codeColumn].v) || code.length > 15 || cells[codeColumn].w !== code))
      fail(codeColumn, '请将料号设为文本并重新填写，避免丢失数字或前导零')
    const quantityColumn = pkg ? 2 : 1
    function quantity(c, digits) {
      const value = numericText(cells[c])
      if (pkg) {
        const rounded = packageQuantity(value)
        if (rounded === null) fail(c, '四舍五入后须为正数，最多 12 位整数、8 位小数')
        if (/[1-9]/.test((value.split('.')[1] || '').slice(8))) {
          adjustments.push({ line: lineOf(c), column: labels[c], value, rounded })
        }
        return rounded
      }
      if (!new RegExp('^\\d{1,12}(\\.\\d{1,' + digits + '})?$').test(value) || !/[1-9]/.test(value)) fail(c, '须为正数，最多 12 位整数、' + digits + ' 位小数')
      return value
    }
    const qty = quantity(quantityColumn, 11)
    let row
    if (pkg) {
      if (!parentBaseQuantity || !modern && values[0]) {
        const base = quantity(0, 8)
        if (parentBaseQuantity && base !== parentBaseQuantity) fail(0, '与前面行的底数不一致')
        parentBaseQuantity = base
      }
      const placeholder = packageCodePlaceholder(code)
      if ((!code || placeholder) && (!values[5] || packageCodePlaceholder(values[5]))) {
        fail(5, '无有效料号，请填写型号／图号')
      }
      if (code && values[3] && values[4]) {
        row = packageRow({ componentMaterialNo: code, unit: values[3], componentName: values[4],
          componentModel: values[5], componentSpec: values[6], evidence: { kind: 'UPLOAD_CODE' } })
      } else if (isCost && (!values[3] || !values[4])) {
        fail(values[3] ? 4 : 3, '请保留费用明细中的原子件资料')
      } else if (code && !placeholder) {
        let material
        try { material = await exactPackageMaterial(find, code) } catch (error) { fail(1, error.message) }
        row = packageMasterRow(material)
        if (values[3] && values[3] !== row.unit) fail(3, '须与料品档案单位「' + row.unit + '」一致')
        if (!row.unit || !row.componentName) fail(1, '料品档案缺少名称或单位')
      } else {
        for (const c of [3, 4, 5]) if (!values[c]) fail(c, '无料号子件必须填写')
        row = packageRow({ unit: values[3], componentName: values[4], componentModel: values[5], componentSpec: values[6] })
      }
      row.quantity = qty
      if (isCost && values[7]) {
        const price = numericText(cells[7])
        if (!/^\d+(\.\d+)?$/.test(price)) fail(7, '请填写正数，缺价可留空')
        // J 列记的是下载时的来源，不能用它丢弃用户更新的 H 列。
        if (systemPackageOrigin(origin)) row.uploadedUnitPrice = price
        else row.confirmedUnitPrice = price
      }
    } else {
      if (!code) fail(0, '不能为空')
      if (!['kg', '公斤', '千克'].includes(values[2].toLowerCase())) fail(2, '须填写 kg')
      let result
      try { result = await find(code) } catch (error) { fail(0, error.message) }
      if (!['FOUND', 'NO_DRAWING'].includes(result.status) || !result.material?.fingerprint) fail(0, result.message || '无有效焊料档案')
      row = solderRow({ materialNo: result.material.materialNo, name: result.material.name, drawingNo: result.material.drawingNo,
        quantityPerProduct: qty, evidence: { material: result.material, bom: null, sourceQuantityKg: null } })
    }
    const key = pkg ? packageItemKey(row) : row.materialNo.toUpperCase()
    return { key, row, fail, codeColumn }
  }
  // Limit simultaneous catalog requests and report the first invalid row in workbook order.
  const batchSize = 6
  for (let start = 0; start < rows.length; start += batchSize) {
    const batch = await Promise.allSettled(rows.slice(start, start + batchSize).map(readRow))
    for (const result of batch) {
      if (result.status === 'rejected') throw result.reason
      if (!result.value) continue
      const { key, row, fail, codeColumn } = result.value
      if (seen.has(key)) fail(codeColumn, '明细重复，请合并用量')
      seen.add(key)
      items.push(row)
    }
  }
  if (!items.length) throw new Error(`请从第 ${firstLine} 行起填写至少一条明细`)
  if (!pkg) return { reference: null, items }
  const form = { parentBaseQuantity, source: null, items, adjustments: adjustments.sort((a, b) => a.line - b.line) }
  if (isCost) form.reportLines = rows.map(({ line, origin }) => ({ line, origin }))
  return form
}
