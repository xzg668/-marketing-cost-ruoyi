import test from 'node:test'
import assert from 'node:assert/strict'
import { priceDraft, pricePayload, priceEntryPreview, otherPriceIssues, pricedRecoveries } from '../src/utils/technicalDataPrice.js'

test('unassigned form view uses actual gap units, excludes supplier review and contains no editable draft', () => {
  const gap = { gapType: 'MISSING_PRICE', gapMaterialCode: '332030278', materialName: '绝缘套', message: '未取得可用价格' }
  const check = { gaps: { records: [gap, gap,
    { gapType: 'MISSING_PRICE', gapMaterialCode: '201350625' },
    { gapType: 'MISSING_STRUCTURE', gapMaterialCode: 'OTHER' }] },
    supplierPriceReviews: [{ status: 'PENDING', scope: { materialCode: '201350625' } }] }
  const view = priceEntryPreview(check, { bomRows: [{ childCode: '332030278', unit: '只', priceOrgCode: '210' }] })
  assert.equal(view.editable, false)
  assert.equal(view.content, null)
  assert.deepEqual(view.requirements.issues, [])
  assert.equal(view.requirements.items.length, 1)
  assert.deepEqual([view.requirements.items[0].materialNo, view.requirements.items[0].unit, view.requirements.items[0].organizationCode], ['332030278', '只', '210'])
  assert.equal(view.requirements.items[0].unitPrice, null)
})

test('form view reports missing or ambiguous metadata instead of guessing a purchase unit or organization', () => {
  const check = { gaps: { records: [{ gapType: 'MISSING_PRICE', gapMaterialCode: 'M' }] } }
  for (const bomRows of [[], [{ childCode: 'M', unit: '只', priceOrgCode: '210' }, { childCode: 'M', unit: '千克', priceOrgCode: '220' }]]) {
    const view = priceEntryPreview(check, { bomRows })
    assert.equal(view.requirements.issues.length, 1)
    assert.equal(view.requirements.items[0].unit, '待核实单位')
    assert.equal(view.requirements.items[0].organizationCode, '待核实组织')
    assert.equal(view.editable, false)
  }
})

const requirements = [{ itemKey: 'x', status: 'MISSING' }, { itemKey: 'public', status: 'AVAILABLE' }]
test('owned source revision sends the edited input while an available public price stays read only', () => {
  const rows = [{ itemKey: 'source', status: 'REVISION' }, { itemKey: 'public', status: 'AVAILABLE' }]
  const draft = priceDraft({ entryMode: 'FIXED', unitPrice: '18.25' })
  assert.deepEqual(pricePayload({ source: draft, public: draft }, rows, 4, 'revision').items,
    [{ itemKey: 'source', entryMode: 'FIXED', notes: null, unitPrice: '18.25' }])
})
test('fixed payload excludes stale formula and reference and retains decimal text', () => {
  const draft = priceDraft({ entryMode: 'FIXED', unitPrice: '12.123456789', formula: 'old', reference: { id: 1 } })
  const payload = pricePayload({ x: draft }, requirements, 3, 'basis')
  assert.deepEqual(payload, { expectedVersion: 3, requirementsFingerprint: 'basis', items: [{ itemKey: 'x', entryMode: 'FIXED', notes: null, unitPrice: '12.123456789' }] })
})
test('reference sends source identity and current parameters without public supplier or formula edits', () => {
  const draft = priceDraft({ entryMode: 'REFERENCE', reference: { id: 9, fingerprint: 'ref', supplierName: 'original' }, formula: 'source', unitPrice: '12' })
  const item = pricePayload({ x: draft }, requirements, 0, 'basis').items[0]
  assert.equal(item.referenceId, 9); assert.equal(item.referenceFingerprint, 'ref')
  for (const field of ['supplierName', 'formula', 'unitPrice']) assert.equal(field in item, false)
})
test('manual formula stays text and zero differs from missing input', () => {
  const draft = priceDraft({ entryMode: 'MANUAL', formula: '铜价 + 加工费', parameters: { processFee: '0' } })
  const item = pricePayload({ x: draft }, requirements, 0, 'basis').items[0]
  assert.equal(item.formula, '铜价 + 加工费'); assert.equal(item.parameters.processFee, '0'); assert.equal(item.parameters.blankWeight, null)
  draft.parameters.processFee = 'NaN'
  assert.throws(() => pricePayload({ x: draft }, requirements, 0, 'basis'), /十进制/)
})

test('switching price entry methods retains each unfinished amount, formula and reference', async () => {
  const { priceDraft, switchPriceDraft } = await import('../src/utils/technicalDataPrice.js')
  const buffers = {}
  let draft = priceDraft({ entryMode: 'FIXED', unitPrice: '12.50', notes: '待确认' })
  draft = switchPriceDraft(draft, 'MANUAL', buffers)
  draft.formula = 'A + B'
  draft.parameters.netWeight = '0.12'
  draft = switchPriceDraft(draft, 'FIXED', buffers)
  assert.equal(draft.unitPrice, '12.50')
  assert.equal(draft.notes, '待确认')
  draft = switchPriceDraft(draft, 'MANUAL', buffers)
  assert.equal(draft.formula, 'A + B')
  assert.equal(draft.parameters.netWeight, '0.12')
})

test('technical purchase and processing fees display the entered identity instead of their price keys', async () => {
  const { drawingPriceLabel } = await import('../src/utils/technicalDataPrice.js')
  assert.equal(drawingPriceLabel('DRAW-F#9C9', '委外加工费 · PST2A-07001', 'PST2A-07001'), '委外加工费 · PST2A-07001')
  assert.equal(drawingPriceLabel('DRAW-P:ABC'), 'ABC')
  assert.equal(drawingPriceLabel('001', '规格'), '001')
})

test('OEM 压缩机按型号补固定价，旧公式不带入，普通物料保留公式选择', () => {
  const check = { gaps: { records: [{ gapType: 'MISSING_PRICE', materialName: '压缩机' }] } }
  const view = priceEntryPreview(check, { item: { oemCompressor: true, sunlModel: 'Driver set' },
    bomRows: [{ materialCode: '', unit: '件', priceOrgCode: '210' }] })
  const [row] = view.requirements.items
  assert.equal(row.specification, 'Driver set')
  const data = priceDraft({ entryMode: 'MANUAL', formula: '1 + 2' }, row)
  assert.equal(data.entryMode, 'FIXED')
  assert.equal(data.formula, '')
  data.unitPrice = '1250'
  assert.deepEqual(pricePayload({ [row.itemKey]: data }, [row], 2, 'current').items,
    [{ itemKey: row.itemKey, entryMode: 'FIXED', unitPrice: '1250', notes: null }])
  assert.throws(() => pricePayload({ [row.itemKey]: priceDraft() }, [row], 2, 'current'), /固定/)
  assert.equal(priceDraft().entryMode, 'REFERENCE')
})

test('未建档整件采购优先填固定不含税价，保留已选联动和其他料品的默认方式', () => {
  for (const materialNo of ['DRAW-P:试制绝缘垫 · S-泡棉', 'DRAW-P#902A']) {
    const purchase = { materialNo, status: 'MISSING' }
    assert.equal(priceDraft(undefined, purchase).entryMode, 'FIXED')
    assert.equal(priceDraft({ entryMode: 'MANUAL', formula: '1 + 2' }, purchase).entryMode, 'MANUAL')
    assert.equal(priceDraft({ entryMode: 'REFERENCE' }, purchase).entryMode, 'REFERENCE')
  }
  assert.equal(priceDraft(undefined, { materialNo: 'DRAW-F:零件' }).entryMode, 'REFERENCE')
  assert.equal(priceDraft(undefined, { materialNo: '301340017' }).entryMode, 'REFERENCE')
})

test('计价树的配方母行显示组分计价，保留真实图号和两个采购件的料号', async () => {
  const { materialIdentityLabel } = await import('../src/utils/technicalDataPrice.js')
  assert.equal(materialIdentityLabel({ materialCode: 'DRAWING:RECIPE:8', drawingNo: '/' }), '配方（按组分计价）')
  assert.equal(materialIdentityLabel({ materialCode: 'DRAWING:8', drawingNo: 'A/8' }), '图号：A/8')
  assert.equal(materialIdentityLabel({ materialCode: '301300203', materialSpec: 'UF-110-1AC' }), '301300203')
  assert.equal(materialIdentityLabel({ materialCode: '741300023' }), '741300023')
  assert.equal(materialIdentityLabel({ materialCode: 'DRAW-P:HJ9003' }), 'HJ9003')
})

test('回收废料缺价直接填固定单价，仍可切换公式并保留原草稿', () => {
  const row = { materialNo: '废不锈钢316L', unit: 'KG', roles: ['SCRAP'] }
  assert.equal(priceDraft(undefined, row).entryMode, 'FIXED')
  assert.equal(priceDraft({ entryMode: 'REFERENCE' }, row).entryMode, 'REFERENCE')
  assert.equal(priceDraft({ entryMode: 'MANUAL', formula: 'test' }, row).formula, 'test')
  assert.equal(priceDraft(undefined, { ...row, roles: ['RAW'] }).entryMode, 'REFERENCE')
})

test('明细和来源提示分别去重，其他任务的缺价必须保留，查看时不隐藏缺项', () => {
  const detail = '废不锈钢316L：尚未填写价格'
  const workspace = { requirements: { issues: ['请重新核对'] }, issuesByItemKey: { one: ['尚未填写价格'] },
    issues: ['请重新核对', detail, '零件B 的原资料尚未补齐，请在原任务完成'] }
  assert.deepEqual(otherPriceIssues(workspace, [{ itemKey: 'one', materialNo: '废不锈钢316L' }]), [workspace.issues[2]])
  assert.deepEqual(otherPriceIssues(workspace, []), [detail, workspace.issues[2]])
})
test('仅列技术确认后实际已取到的回收价，非回收用途、U9其他副产品、缺价或改成无废料都不显示', () => {
  const choice = { scrapChoice: { scrap: { materialNo: '301991071', name: '废不锈钢316L' } } }
  const priced = { itemKey: 'one', roles: ['SCRAP'], materialNo: '301991071', status: 'AVAILABLE', unitPrice: 17.522 }
  const rows = [priced, { ...priced, roles: ['PURCHASE'] }, { ...priced, materialNo: '301990444' }, { ...priced, status: 'MISSING' }]
  assert.deepEqual(pricedRecoveries(rows, [choice]), [{ ...priced, label: '301991071 · 废不锈钢316L' }])
  assert.deepEqual(pricedRecoveries(rows, [{ scrapChoice: { noScrap: true } }]), [])
  assert.deepEqual(pricedRecoveries(rows, [choice], [priced]), [])
})
