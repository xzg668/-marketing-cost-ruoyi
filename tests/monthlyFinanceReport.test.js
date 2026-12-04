import test from 'node:test'
import assert from 'node:assert/strict'
import { fixedFields, monthFields, differenceFields, cell, differenceCell, fixedCell, financeRowNote } from '../src/utils/financeReport.js'

test('成品和各类部品使用财务各自的固定列及两月栏目', () => {
  assert.deepEqual(fixedFields('FINISHED').map(f=>f.label),['父件编码','父件名称','父件型号','父件规格','计量单位','生效时间','首次报价 OA 单号','变化'])
  assert.equal(monthFields('FINISHED').length,11)
  assert.equal(fixedFields('MAKE').some(f=>f.label==='用量'),false)
  assert.deepEqual(monthFields('MAKE').map(f=>f.key),['BASIS','MATERIAL','DIRECT_LABOR','TOTAL'])
  assert.deepEqual(monthFields('OUTSOURCE').map(f=>f.key),['TOTAL'])
  assert.equal(differenceFields('FINISHED',['MATERIAL','LOSS']).length,4)
  assert.equal(differenceFields('MAKE',[]).length,4)
})
test('工资空白，零分母，缺月及子件顺序在页面保持原意', () => {
  const row={material:{code:'201290416'},children:[{code:'A',model:null},{code:'B',model:'B-02'}],
    firstQuotedAt:'2026-12-02T09:50:17',baseline:{amounts:{TOTAL:'2.876106'},lossRate:'0.0123'},
    differences:{TOTAL:{amount:'2.876106',rate:null,state:'ZERO_BASE'},MATERIAL:{state:'MISSING_MONTH'}}}
  assert.equal(fixedCell(row,'childrenCodes'),'A\nB')
  assert.equal(fixedCell(row,'childrenModels'),'\nB-02')
  assert.equal(fixedCell(row,'firstQuotedAt'),'2026-12-02 09:50:17')
  assert.equal(cell(row.baseline,'DIRECT_LABOR'),'')
  assert.equal(cell(row.baseline,'TOTAL'),'2.876106')
  assert.equal(cell(row.baseline,'lossRate'),'1.23%')
  assert.equal(differenceCell({differences:{TOTAL:{rate:'0E-10'}}},'TOTAL','rate'),'0.00%')
  assert.equal(cell({amounts:{TOTAL:'2.5E+1'}},'TOTAL'),'25.000000')
  assert.equal(differenceCell(row,'TOTAL','rate'),'—')
  assert.equal(differenceCell(row,'MATERIAL','amount'),'—')
  assert.equal(differenceCell(row,'DIRECT_LABOR','amount'),'')
  assert.equal(cell({amounts:{TOTAL:'9007199254740999.100001'}},'TOTAL'),'9007199254740999.100001')
})

test('缺少子件型号只显示空格，核算缺项的说明保留在相应料号', () => {
  const metadata = '子件 301220243 缺少型号'
  assert.equal(financeRowNote([metadata]), '')
  assert.equal(financeRowNote(undefined), '')
  assert.equal(financeRowNote([metadata,'保存的部品单价为空']), '保存的部品单价为空')
  assert.equal(financeRowNote(['缺少当月财务首档电解铜依据','保存的部品单价为空']),
    '缺少当月财务首档电解铜依据。保存的部品单价为空')
  assert.equal(fixedCell({change:'该月未核算'},'change'),'该月未核算')
})
