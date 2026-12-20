import { packageTemplate, packageCostSheet, packagePriceColumn, packageOriginColumn, packageTotalLabel, packageWidths } from './technicalPackageSheet.js'

const priceFormat = '0.00######'
const amountFormat = '0.000000'
const quantityFormat = '0.0#######'

function number(value, z) {
  return value == null || value === '' ? { t: 's', v: '' } : { t: 'n', v: Number(value), z }
}

function calculated(value, z, formula) {
  return { ...number(value, z), f: formula }
}

export async function packageCostWorkbookBytes({ base, summary, oaNo, month, product }) {
  const XLSX = await import('xlsx')
  const { utils } = XLSX
  const data = [
    [packageCostSheet],
    ['母件底数', number(base, quantityFormat), '报价单', oaNo || '—', '', '产品', product || '—', '核算月份', month || '—'],
    ['修改底数、用量或 H 列后可重新上传。请核对并保存，本单包装补录价经确认后生效。'],
    [...packageTemplate.columns, '每产品用量', packagePriceColumn, '单件金额（元）', packageOriginColumn],
  ]
  for (const { row, perProduct, price, amount, origin } of summary.rows) {
    const n = data.length + 1
    data.push([row.uploadedCode || row.fromMaterialMaster ? row.componentMaterialNo : '', row.componentName, row.componentModel, row.componentSpec,
      number(row.quantity, quantityFormat), row.unit,
      calculated(perProduct, quantityFormat, 'IF(AND(ISNUMBER(E' + n + '),E' + n + '>0,ISNUMBER($B$2),$B$2>0),ROUND(E' + n + '/$B$2,8),"")'),
      number(price, priceFormat),
      calculated(amount, amountFormat, 'IF(AND(ISNUMBER(G' + n + '),G' + n + '>0,ISNUMBER(H' + n + '),H' + n + '>=0),ROUND(G' + n + '*H' + n + ',6),"")'), origin])
  }
  const range = 'I5:I' + data.length, last = data.length + 1
  const total = calculated(summary.total, amountFormat, 'IF(COUNT(' + range + ')=ROWS(' + range + '),ROUND(SUM(' + range + '),6),"待补齐")')
  if (summary.total == null) Object.assign(total, { v: '待补齐', z: amountFormat })
  data.push([packageTotalLabel, '', '', '', '', '', '', '', total])
  const sheet = utils.aoa_to_sheet(data)
  sheet['!cols'] = [...packageWidths, 19, 18, 19, 18].map(wch => ({ wch }))
  sheet['!rows'] = data.map((_, i) => ({ hpt: [30, 25, 23, 27][i] || (i === last - 1 ? 28 : 22) }))
  sheet['!merges'] = ['A1:J1', 'D2:E2', 'A3:J3', 'A' + last + ':H' + last].map(utils.decode_range)
  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, packageCostSheet)
  const bytes = XLSX.write(book, { type: 'array', bookType: 'xlsx' })
  return styleWorkbook(XLSX.default ?? XLSX, bytes, last, summary.rows)
}

// Retain the workbook's own number formats when applying header, editable and total styles.
function styleWorkbook({ CFB }, bytes, last, rows) {
  const zip = CFB.read(new Uint8Array(bytes), { type: 'array' })
  const read = name => new TextDecoder().decode(CFB.find(zip, '/xl/' + name).content)
  const write = (name, xml) => CFB.utils.cfb_add(zip, '/xl/' + name, new TextEncoder().encode(xml))
  let styles = read('styles.xml')
  function append(tag, entries) {
    const opening = styles.match(new RegExp('<' + tag + ' count="([0-9]+)">'))
    const start = Number(opening[1])
    styles = styles.replace(opening[0], '<' + tag + ' count="' + (start + entries.length) + '">')
      .replace('</' + tag + '>', entries.join('') + '</' + tag + '>')
    return start
  }
  const font = append('fonts', ['FFFFFF', '155C82', '163D58'].map((color, i) =>
    '<font>' + (i === 1 ? '' : '<b/>') + '<sz val="11"/><color rgb="FF' + color + '"/><name val="微软雅黑"/></font>'))
  const fill = append('fills', ['176895', 'E8F5FF', 'EAF1F5'].map(color =>
    '<fill><patternFill patternType="solid"><fgColor rgb="FF' + color + '"/><bgColor indexed="64"/></patternFill></fill>'))
  const formats = [...styles.match(/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/)[1].matchAll(/<xf [^>]*numFmtId="(\d+)"/g)]
  const offset = append('cellXfs', [0, 1, 2].flatMap(i => formats.map(([, fmt]) =>
    '<xf numFmtId="' + fmt + '" fontId="' + (font + i) + '" fillId="' + (fill + i)
      + '" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1" applyAlignment="1"><alignment vertical="center"/></xf>')))
  write('styles.xml', styles)
  write('worksheets/sheet1.xml', read('worksheets/sheet1.xml').replace(/<c r="([A-J])(\d+)"([^>]*)>/g, (cell, col, row, attrs) => {
    const n = Number(row)
    const editable = n === 2 && col === 'B' || n >= 5 && (col === 'E' || col === 'H' && rows[n - 5]?.canEnter)
    const band = n === 1 || n === 4 ? 0 : n === last ? 2 : editable ? 1 : null
    if (band === null) return cell
    const original = Number(attrs.match(/ s="(\d+)"/)?.[1] || 0)
    const style = offset + band * formats.length + original
    return '<c r="' + col + row + '" s="' + style + '"' + attrs.replace(/ s="\d+"/, '') + '>'
  }))
  return CFB.write(zip, { fileType: 'zip', type: 'array', compression: true })
}

export async function downloadPackageCosts(options) {
  const blob = new Blob([await packageCostWorkbookBytes(options)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = [packageCostSheet, options.oaNo, options.product, options.month].filter(Boolean).join('_') + '.xlsx'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
