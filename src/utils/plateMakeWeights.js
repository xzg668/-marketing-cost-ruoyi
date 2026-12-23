export const partFields = [
  { key: 'sequenceNo', label: '序号', max: 64 },
  { key: 'category', label: '大类', max: 128 },
  { key: 'processType', label: '加工类型', max: 128 },
  { key: 'partNo', label: '零件料号', max: 128 },
  { key: 'partName', label: '零部件名称', max: 255 },
  { key: 'partModel', label: '零部件型号', max: 255 },
  { key: 'materialNo', label: '原材料料号', max: 128 },
  { key: 'materialSpec', label: '原材料规格', max: 512 },
]

export const dimensionFields = [
  { key: 'length', label: '长度 L', unit: 'mm', required: true },
  { key: 'width', label: '宽度 W', unit: 'mm', required: true },
  { key: 'thickness', label: '厚度 t', unit: 'mm', required: true },
  { key: 'density', label: '材料密度', unit: 'g/cm³', required: true },
  { key: 'allowance', label: '加工余量' },
  { key: 'radius', label: '半径 R', unit: 'mm' },
  { key: 'pieces', label: '一出几' },
  { key: 'netVolume', label: '产品净体积', unit: 'cm³', required: true },
]

export const masses = [
  { key: 'grossWeight', label: '毛重', unit: 'kg' },
  { key: 'netWeight', label: '单只产品净重', unit: 'kg' },
  { key: 'scrapWeight', label: '废料净重', unit: 'kg' },
]

export const results = [
  ...masses,
  { key: 'grossVolume', label: '毛体积', unit: 'cm³' },
  { key: 'scrapVolume', label: '废料体积', unit: 'cm³' },
]

const fields = [...partFields, ...dimensionFields, ...results, { key: 'remark', label: '备注' }]

export function weightDetails(weight, before) {
  const current = { ...weight.input, ...weight }
  const previous = before && { ...before.input, ...before }
  return fields
    .filter(({ key }) => !previous || (current[key] ?? '') !== (previous[key] ?? ''))
    .map(({ key, label, unit }) => ({
      key,
      label: unit ? `${label}（${unit}）` : label,
      previous: previous?.[key] ?? '—',
      current: current[key] ?? '—',
    }))
}

export const dateTime = value => value?.replace('T', ' ').slice(0, 19) ?? '—'

export function canImportWeights(preview) {
  return Boolean(preview?.fingerprint && !preview.errors.length && (preview.inserted || preview.updated))
}
