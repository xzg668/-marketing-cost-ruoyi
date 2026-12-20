import { inquiryMaterialValue, markInquiryMaterial } from './inquiryMaterial.js'
import { createWorkbook, excelCell } from './workbookTransfer.js'

function addIndex(XLSX, book, entries) {
  const index = XLSX.utils.aoa_to_sheet([['家用询价导出 V1', '料号', '规格', '来源版本ID', '格式'], ...entries])
  XLSX.utils.book_append_sheet(book, index, '询价导出索引')
  book.Workbook ||= {}
  book.Workbook.Sheets = book.SheetNames.map(name => ({ name, Hidden: name === '询价导出索引' ? 1 : 0 }))
  return book
}

function indexRow(sheet, price, mode) {
  return [sheet, price.materialCode || '', price.specification || '', String(price.id), mode]
}

// 已归档的原稿可能使用任意页签名。按填写模板的固定列定位表头，再保留原始行号和公式坐标。
function detailHeaderRow(XLSX, sheet, definition) {
  const normalize = value => typeof value === 'string' ? value.replace(/\s+/g, '').replace(/％/g, '%') : ''
  const fixed = [1, 2, 4, 5, 6]
  for (const address in sheet) {
    if (!/^A[1-9]\d*$/.test(address) || normalize(sheet[address]?.v).replace(/^[*＊]/, '') !== definition.templateColumns[0].label) continue
    const row = Number(address.slice(1))
    if (!fixed.every(col => normalize(sheet[XLSX.utils.encode_col(col) + row]?.v) === definition.templateColumns[col].label)) continue
    const range = XLSX.utils.decode_range(sheet['!ref'])
    let rates = 0
    for (let col = 0; col <= range.e.c; col++) {
      const name = normalize(sheet[XLSX.utils.encode_col(col) + row]?.v)
      if (name === '两项费用比例' || name === '两项费用比例%') rates++
    }
    if (rates === 1) return row
  }
  return null
}

export async function createHouseholdExport(XLSX, definition, sources, readOriginal, isCurrent = () => true) {
  const entries = []
  if (sources.reduce((count, row) => count + row.originalRows.length, 0) > 10000)
    throw new Error('家用询价每次最多导入10000行，请缩小导出范围')
  if (!readOriginal || !sources.length) {
    const rows = sources.flatMap(({ price, originalRows }) => {
      entries.push(indexRow(definition.sheet, price, 'WEIGHTS'))
      return originalRows.map(({ weights }) => ({ ...price, materialCode: inquiryMaterialValue(price), ...weights }))
    })
    return addIndex(XLSX, createWorkbook(XLSX, definition, rows), entries)
  }
  const batches = new Map()
  for (const source of sources) {
    const batch = source.price.importBatchId
    if (!batches.has(batch)) batches.set(batch, [])
    batches.get(batch).push(source)
  }
  const book = XLSX.utils.book_new()
  for (const batch of batches.values()) {
    if (!isCurrent()) throw new Error('查询范围已变化，请重新导出')
    const bytes = await readOriginal(batch[0].price.id)
    const archive = XLSX.read(bytes, { type: 'array', cellNF: true, cellStyles: true, sheetStubs: true })
    const headers = new Map()
    for (const name of archive.SheetNames) {
      const header = detailHeaderRow(XLSX, archive.Sheets[name], definition)
      if (header !== null) headers.set(name, header)
    }
    const groups = new Map()
    for (const source of batch) {
      const name = source.worksheetName || (headers.size === 1 && headers.keys().next().value)
      if (!headers.has(name)) throw new Error('原稿明细表与已保存的来源不一致，请核对导入记录')
      if (!groups.has(name)) groups.set(name, [])
      groups.get(name).push(source)
    }
    for (const [name, group] of groups) {
      const sourceSheet = archive.Sheets[name]
      const range = XLSX.utils.decode_range(sourceSheet['!ref'])
      const headerRow = headers.get(name)
      const sheet = {}, selected = new Set()
      let sheetName = name
      for (let n = 2; ['询价导出索引', ...book.SheetNames].some(existing => existing.toLowerCase() === sheetName.toLowerCase()); n++)
        sheetName = name.slice(0, 26) + '（' + n + '）'
      for (const { price, originalRows } of group) {
        entries.push(indexRow(sheetName, price, 'ORIGINAL'))
        for (const { sourceRow } of originalRows) {
          if (sourceRow <= headerRow || sourceRow > range.e.r + 1 || selected.has(sourceRow - 1))
            throw new Error('原稿行号与查询结果不一致，请重新导出')
          selected.add(sourceRow - 1)
        }
      }
      const includeRow = row => row < headerRow || selected.has(row)
      for (const address in sourceSheet) {
        if (address.startsWith('!')) continue
        const row = XLSX.utils.decode_cell(address).r
        if (includeRow(row) && sourceSheet[address].t !== 'z') sheet[address] = { ...sourceSheet[address] }
      }
      sheet['!ref'] = XLSX.utils.encode_range({ r: 0, c: 0 }, { r: Math.max(headerRow - 1, ...selected), c: range.e.c })
      if (sourceSheet['!cols']) sheet['!cols'] = sourceSheet['!cols']
      if (sourceSheet['!rows']) sheet['!rows'] = sourceSheet['!rows'].map((style, row) => includeRow(row) ? style : undefined)
      sheet['!merges'] = (sourceSheet['!merges'] || []).filter(merge => {
        for (let row = merge.s.r; row <= merge.e.r; row++) if (!includeRow(row)) return false
        return true
      })
      // 旧原件的 A 列可能为空或 #N/A。只补本次选中行的可编辑副本。
      for (const { price, originalRows } of group) {
        if (!price.materialCode) {
          for (const { sourceRow } of originalRows) sheet['A' + sourceRow] = excelCell(price.specification)
        }
      }
      sheet['A' + headerRow] = { t: 's', v: definition.templateColumns[0].label }
      XLSX.utils.book_append_sheet(book, sheet, sheetName)
      markInquiryMaterial(book, sheetName, headerRow)
    }
  }
  return addIndex(XLSX, book, entries)
}
