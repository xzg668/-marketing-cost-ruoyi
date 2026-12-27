// 见机表3 的父件型号、编码、规格沿用父件名称的字体。保留各格自己的边框和对齐。
export async function formatJjbExport(file) {
  const XLSX = await import('xlsx')
  const { CFB } = XLSX.default ?? XLSX
  const zip = CFB.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' })
  const read = path => new TextDecoder().decode(CFB.find(zip, path).content)
  const sheet = read('/xl/worksheets/sheet1.xml')
  const styles = read('/xl/styles.xml')
  const nameStyle = sheet.match(/<c r="A4" s="(\d+)"/)?.[1]
  const cellXfs = styles.match(/<cellXfs count="\d+">(.*?)<\/cellXfs>/s)
  if (!nameStyle || !cellXfs) return file

  const fonts = styles.match(/<font\b[^>]*\/>|<font\b[^>]*>.*?<\/font>/gs)
  const formats = cellXfs[1].match(/<xf\b[^>]*\/>|<xf\b[^>]*>.*?<\/xf>/gs)
  const fontId = index => formats[index].match(/fontId="(\d+)"/)[1]
  const nameFont = fontId(nameStyle)
  const added = []
  // 样式可能与其他行、计算明细共用。只给这三格引用新样式，不改原样式。
  const updated = sheet.replace(/<c r="(D4|A5|D5)" s="(\d+)"/g, (cell, address, index) => {
    if (!fonts[fontId(index)].includes('rgb="FFFF0000"')) return cell
    const format = formats[index].replace(/fontId="\d+"/, `fontId="${nameFont}"`)
    if (!added.includes(format)) added.push(format)
    return `<c r="${address}" s="${formats.length + added.indexOf(format)}"`
  })
  if (!added.length) return file

  const updatedStyles = styles.replace(cellXfs[0],
    `<cellXfs count="${formats.length + added.length}">${cellXfs[1]}${added.join('')}</cellXfs>`)
  CFB.utils.cfb_add(zip, '/xl/styles.xml', new TextEncoder().encode(updatedStyles))
  CFB.utils.cfb_add(zip, '/xl/worksheets/sheet1.xml', new TextEncoder().encode(updated))
  return new Blob([CFB.write(zip, { type: 'array', fileType: 'zip', compression: true })], { type: file.type })
}
