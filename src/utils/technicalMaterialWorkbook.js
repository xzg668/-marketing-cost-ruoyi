import { packageRow } from './technicalDataPackage.js'
import { solderRow } from './technicalDataSolder.js'

const layouts = {
  PACKAGE: {
    sheet: '包装明细',
    columns: ['本次母件底数', '子件料号', '子件原始用量', '单位', '名称', '型号／图号', '规格'],
    required: [0, 2],
    conditional: [3, 4, 5],
    help: ['红色 * 为必填。母件底数只需填在首条明细，子件原始用量填写整批用量。',
      '有料号时填完整料号，按料品档案带出其他资料。无料号时，带 † 的名称、型号／图号和单位必填。按型号／图号查价，缺价请到价格模块补录。',
      '母件底数和子件原始用量最多保留 8 位小数，超出部分四舍五入。'],
  },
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
  const data = XLSX.utils.aoa_to_sheet([columns.map((_, index) => header(layout, index))])
  data['!cols'] = columns.map(() => ({ wch: 22 }))
  XLSX.utils.book_append_sheet(book, data, sheet)
  const instructions = XLSX.utils.aoa_to_sheet([...help, '从明细表第 2 行开始填写，料号请设为文本。填完后点「上传数据」，核对明细后保存草稿。'].map(line => [line]))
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
  const requiredCells = layout.required.map(index => XLSX.utils.encode_cell({ r: 0, c: index }))
  const sheetXml = decoder.decode(sheet.content).replace(/<c r="([A-Z]+1)"(?= )/g, (start, address) =>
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

// Only the named packaging columns belong to the import. Excel/WPS may retain styles well beyond them.
function packageColumns(sheet, layout, XLSX) {
  const positions = new Map()
  const normalize = value => String(value ?? '').normalize('NFKC').replace(/\s/g, '').replace(/[＊*†]$/, '')
  const names = new Map(layout.columns.map(label => [normalize(label), label]))
  for (const address of Object.keys(sheet)) {
    if (!/^[A-Z]+1$/.test(address)) continue
    const label = names.get(normalize(sheet[address].v))
    if (!label) continue
    if (positions.has(label)) throw new Error('第 1 行重复列「' + label + '」，请只保留一列')
    positions.set(label, XLSX.utils.decode_cell(address).c)
  }
  return layout.columns.map(label => {
    if (!positions.has(label)) throw new Error('第 1 行缺少模板列「' + label + '」')
    return positions.get(label)
  })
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

export async function readMaterialWorkbook(type, file, lookup) {
  const XLSX = await import('xlsx')
  const layout = layouts[type], pkg = type === 'PACKAGE'
  if (!/\.xlsx$/i.test(file.name) || !file.size || file.size > 5 * 1024 * 1024) throw new Error('请上传 5 MB 以内的 .xlsx 数据文件')
  const book = XLSX.read(await file.arrayBuffer(), { type: 'array', sheetRows: 502, sheets: [layout.sheet] })
  const sheet = book.Sheets[layout.sheet]
  if (!sheet || !sheet['!ref']) throw new Error('缺少工作表「' + layout.sheet + '」')
  const range = XLSX.utils.decode_range(sheet['!fullref'] || sheet['!ref'])
  const columns = pkg ? packageColumns(sheet, layout, XLSX) : layout.columns.map((_, i) => i)
  if (!pkg && (range.e.c !== layout.columns.length - 1 || range.s.c !== 0 || range.s.r !== 0
      || !layout.columns.every((label, i) => [label, header(layout, i)].includes(sheet[XLSX.utils.encode_cell({ r: 0, c: i })]?.v))))
    throw new Error('第 1 行表头与' + layout.sheet + '模板不一致，请使用下载的模板')
  if (range.e.r > 500) throw new Error('明细最多 500 行')
  const items = [], seen = new Set(), adjustments = []
  const lookups = new Map()
  function find(code) {
    if (!lookups.has(code)) lookups.set(code, Promise.resolve().then(() => lookup(code)))
    return lookups.get(code)
  }
  let parentBaseQuantity = ''
  async function readRow(r) {
    function fail(c, message) { throw new Error('第 ' + (r + 1) + ' 行「' + layout.columns[c] + '」' + message) }
    const cells = columns.map(c => sheet[XLSX.utils.encode_cell({ r, c })])
    if (cells.every(cell => !cell?.f && String(cell?.v ?? '').trim() === '')) return null
    const values = cells.map((cell, c) => {
      if (cell?.f || cell?.t === 'e') fail(c, '请填写具体数值或文本')
      return String(cell?.v ?? '').trim()
    })
    const codeColumn = pkg ? 1 : 0, code = values[codeColumn]
    if (cells[codeColumn]?.t === 'n' && (!Number.isSafeInteger(cells[codeColumn].v) || code.length > 15 || cells[codeColumn].w !== code))
      fail(codeColumn, '请将料号设为文本并重新填写，避免丢失数字或前导零')
    const quantityColumn = pkg ? 2 : 1
    function quantity(c, digits) {
      const cell = cells[c]
      const value = cell?.t === 'n' ? cell.v.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 }) : values[c]
      if (pkg) {
        const rounded = packageQuantity(value)
        if (rounded === null) fail(c, '四舍五入后须为正数，最多 12 位整数、8 位小数')
        if (/[1-9]/.test((value.split('.')[1] || '').slice(8))) {
          adjustments.push({ line: r + 1, column: layout.columns[c], value, rounded })
        }
        return rounded
      }
      if (!new RegExp('^\\d{1,12}(\\.\\d{1,' + digits + '})?$').test(value) || !/[1-9]/.test(value)) fail(c, '须为正数，最多 12 位整数、' + digits + ' 位小数')
      return value
    }
    const qty = quantity(quantityColumn, 11)
    let row
    if (pkg) {
      const base = values[0] || !parentBaseQuantity ? quantity(0, 8) : parentBaseQuantity
      const normalize = n => n.replace(/^0+(?=\d)/, '').replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '')
      if (parentBaseQuantity && normalize(base) !== normalize(parentBaseQuantity)) fail(0, '与前面行的底数不一致')
      parentBaseQuantity = base
      if (code && values[3] && values[4]) {
        row = packageRow({ componentMaterialNo: code, unit: values[3], componentName: values[4],
          componentModel: values[5], componentSpec: values[6], evidence: { kind: 'UPLOAD_CODE' } })
      } else if (code) {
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
    } else {
      if (!code) fail(0, '不能为空')
      if (!['kg', '公斤', '千克'].includes(values[2].toLowerCase())) fail(2, '须填写 kg')
      let result
      try { result = await find(code) } catch (error) { fail(0, error.message) }
      if (!['FOUND', 'NO_DRAWING'].includes(result.status) || !result.material?.fingerprint) fail(0, result.message || '无有效焊料档案')
      row = solderRow({ materialNo: result.material.materialNo, name: result.material.name, drawingNo: result.material.drawingNo,
        quantityPerProduct: qty, evidence: { material: result.material, bom: null, sourceQuantityKg: null } })
    }
    const key = pkg ? JSON.stringify([row.componentMaterialNo || row.componentModel, row.componentSpec, row.unit]) : row.materialNo.toUpperCase()
    return { key, row, fail, codeColumn }
  }
  // Limit simultaneous catalog requests and report the first invalid row in workbook order.
  const batchSize = 6
  for (let start = 1; start <= range.e.r; start += batchSize) {
    const batch = await Promise.allSettled(Array.from({ length: Math.min(batchSize, range.e.r - start + 1) },
      (_, index) => readRow(start + index)))
    for (const result of batch) {
      if (result.status === 'rejected') throw result.reason
      if (!result.value) continue
      const { key, row, fail, codeColumn } = result.value
      if (seen.has(key)) fail(codeColumn, '明细重复，请合并用量')
      seen.add(key)
      items.push(row)
    }
  }
  if (!items.length) throw new Error('请从第 2 行起填写至少一条明细')
  return pkg ? { parentBaseQuantity, source: null, items, adjustments: adjustments.sort((a, b) => a.line - b.line) } : { reference: null, items }
}
