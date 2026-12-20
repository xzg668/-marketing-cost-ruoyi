// 导入文件必须填料号列。仅有型号的历史来源在可重导的副本中补齐，原件和取价标识不变。
export const inquiryModelHint = '只有型号时，请在料号列和规格型号列填写同一个型号。'
export const inquiryMaterialNote = '料号必填。' + inquiryModelHint

export function markInquiryMaterial(book, sheetName, headerRow) {
  book.requiredAsterisks ??= {}
  book.requiredAsterisks[sheetName] = ['A' + headerRow]
  book.redRequiredLabels = true
}

export const inquiryMaterialValue = source => source.materialCode || source.specification

export const inquiryMaterialLabel = source => inquiryMaterialValue(source) || '—'
