import test from 'node:test'
import assert from 'node:assert/strict'
import { drawingRelationRows } from '../src/utils/technicalBomWorkbench.js'
import { editUsage, replaceRaw, usageChange, needsInput, usageProblem, usageGap } from '../src/utils/technicalMakePartUsage.js'

const row = { parentPath: '/P/ED:3/', originalMaterialNo: 'A', rawMaterialNo: 'A', grossWeightKg: 0.00044785,
  netWeightG: 0.0979, scraps: [{ materialNo: 'X', name: '铜废料' }], noScrap: false }
const sheet = { expectedVersion: 36, sourceVersionId: 316, sourceFingerprint: 'fp', sourceRevision: 'rev', lines: [row] }
test('图库已有下级默认不列为待补，按位置只列缺原料和未确定回收的用料', () => {
  const complete = Array.from({ length: 16 }, (_, i) => ({ ...row, parentPath: '/P/' + i, corrected: i < 12 }))
  assert.equal(complete.filter(needsInput).length, 0)
  const missingRaw = { ...row, rawMaterialNo: '', scraps: [] }
  const missingScrap = { ...row, scraps: [] }
  const chooseScrap = { ...row, scraps: [{ materialNo: 'X' }, { materialNo: 'Y' }] }
  const rows = [...complete, { ...row, noScrap: true, scraps: [] }, missingRaw, missingScrap, chooseScrap]
  assert.deepEqual(rows.filter(needsInput), [missingRaw, missingScrap, chooseScrap])
  assert.deepEqual(rows.filter(needsInput).map(usageGap), ['缺原材料', '缺回收废料', '请选择回收废料'])
  assert.equal(needsInput({ ...row, netLengthMm: null, netWeightG: null }), false)
})
test('单件净长选填，按毫米带出和清除，原行重量与计价用量不受影响', () => {
  const saved = { ...row, netLengthMm: '1.205e2' }
  const form = editUsage(saved)
  assert.equal(form.netLengthMm, '120.5')
  assert.equal(usageChange(sheet, saved, form).material.netLengthMm, '120.5')
  for (const input of ['0', '-2', '文字', 'Infinity']) {
    form.netLengthMm = input
    assert.match(usageProblem(form), /净长/)
  }
  form.netLengthMm = ''
  assert.equal(usageProblem(form), '')
  assert.equal(usageChange(sheet, saved, form).clearNetLength, true)
  assert.equal(usageChange(sheet, saved, form).material.netLengthMm, null)
  assert.equal(usageChange(sheet, row, editUsage(row)).material.netLengthMm, null)
  form.netLengthMm = '0.125'
  const changed = usageChange(sheet, saved, form)
  assert.equal(changed.clearNetLength, false)
  assert.equal(changed.material.grossWeightKg, '0.00044785')
  assert.equal(changed.material.netWeightG, '0.0979')
  assert.equal(changed.material.netLengthMm, '0.125')
})
test('完整树中同一条路径只显示一次，优先采用直接母件，不合并其他位置', () => {
  const child = { nodeKey: '/P/ED:1/ED:3/U9SRC:1/', materialCode: 'A' }
  const rows = drawingRelationRows([
    { state: 'U9_READY', sourceNodeId: 1, existingChildren: [{ ...child, parentNodeKey: '/P/ED:1/ED:3/' }] },
    { state: 'U9_READY', sourceNodeId: 3, existingChildren: [child] },
    { state: 'U9_READY', sourceNodeId: 4, existingChildren: [{ ...child, nodeKey: '/P/ED:1/ED:4/U9SRC:1/' }] },
  ])
  assert.deepEqual(rows.map(r => r.node.sourceNodeId), [3, 4])
})
test('已有用料无须再填，改净重只提交当前原料位置和版本', () => {
  assert.equal(needsInput(row), false)
  const form = editUsage(row)
  form.netWeightG = '0.12'
  const body = usageChange(sheet, row, form)
  assert.equal(body.lines, undefined)
  assert.equal(body.expectedVersion, 36)
  assert.equal(body.parentPath, row.parentPath)
  assert.equal(body.originalMaterialNo, 'A')
  assert.equal(body.material.scrapMaterialNo, 'X')
  assert.equal(body.material.grossWeightKg, '0.00044785')
  assert.equal(body.material.netWeightG, '0.12')
})
test('换料后带出新废料，清掉旧的手填废料和免填选择；多项不代选', () => {
  const form = editUsage(row)
  form.noScrap = true
  form.recovery = { scrapText: '旧' }
  replaceRaw(form, { materialNo: 'B', model: 'S2', scrapMappings: [{ materialNo: 'Y' }] })
  assert.equal(form.recovery.scrapMaterialNo, 'Y')
  assert.equal(form.noScrap, false)
  assert.equal(form.rawMaterialModel, 'S2')
  replaceRaw(form, { materialNo: 'C', scrapMappings: [{ materialNo: 'Z' }, { materialNo: 'Y' }] })
  assert.equal(form.recovery, null)
  assert.match(usageProblem(form), /废料/)
  replaceRaw(form, { materialNo: 'D', scrapStatus: 'NO_SCRAP_CONFIRMED', scrapMappings: [] })
  assert.equal(form.noScrap, true)
})
test('不需废料时不带旧料号，手填可重开；按千克和克比较毛净重', () => {
  const form = editUsage({ ...row, scraps: [{ materialNo: '废紫铜', entryMode: 'MANUAL' }] })
  assert.equal(form.recovery.scrapText, '废紫铜')
  form.noScrap = true
  assert.equal(usageProblem(form), '')
  const input = usageChange(sheet, row, form).material
  assert.equal(input.scrapText, undefined)
  assert.equal(input.scrapMaterialNo, undefined)
  assert.equal(input.noScrap, true)
  form.netWeightG = '0.45'
  assert.match(usageProblem(form), /毛重/)
  assert.equal(needsInput({ ...row, noScrap: true, scraps: [] }), false)
})

test('只提交本行明确改选的废料和型号，改回无需回收或换料后不能继承手填内容', () => {
  const form = editUsage({ ...row, rawModel: '旧型号',
    scraps: [{ materialNo: '临时废料', name: '临时废料', entryMode: 'MANUAL' }] })
  form.rawMaterialModel = '  修正型号  '
  const changed = usageChange(sheet, row, form)
  assert.equal(changed.explicitScrap, true)
  assert.equal(changed.material.rawMaterialModel, '修正型号')
  assert.equal(changed.material.scrapText, '临时废料')
  form.noScrap = true
  assert.equal(usageChange(sheet, row, form).explicitScrap, false)
  replaceRaw(form, { materialNo: 'C', model: '型号 C', scrapMappings: [{ materialNo: '新废料' }] })
  const switched = usageChange(sheet, row, form)
  assert.equal(switched.explicitScrap, false)
  assert.equal(switched.material.scrapText, undefined)
  assert.equal(switched.material.scrapMaterialNo, '新废料')
  assert.equal(switched.material.rawMaterialModel, '型号 C')
  assert.equal(usageChange(sheet, row, editUsage({ ...row, scraps: [{ materialNo: 'X', entryMode: 'SELECTED' }] })).explicitScrap, true)
})
