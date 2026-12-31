import { inquiryMaterialNote, markInquiryMaterial } from './inquiryMaterial.js'
import { inquiryTemplateRows, writeInquiryWorkbook } from './inquiryWorkbook.js'
import { PLATE_MATERIAL_OPTIONS } from './technicalDataPlateMaterial.js'
import { sourceColumns } from './workbookSourceColumns.js'
import { scrapExample, scrapLinkedPrice, settlementBasePrice, settlementExample, settlementLinkedPrice, workbookExamples } from './workbookExamples.js'
const c = (field, label, type = 'text', help = '', example = '') => ({ field, label, type, help, example })
const columns = entries => entries.map(entry => c(...entry))
const define = (title, sheet, entries, notes = [], purpose = '') => ({ title, sheet, columns: columns(entries), notes, purpose })
const formula = (sheet, address, expression, value = 0) => { sheet[address] = { t: 'n', f: expression, v: value, z: '0.############' } }

export const workbookDefinitions = {
  materials: define('物料资料', '物料资料', [
    ['materialCode','物料编码','text','必填，按文本填写'],['materialName','物料名称'],['itemSpec','规格'],['itemModel','型号'],
    ['drawingNo','图号'],['shapeAttr','物料形态属性'],['material','材质'],['theoreticalWeightG','理论重量g','number'],
    ['netWeightKg','单品净重kg','number'],['bizUnit','属生产事业部'],['productionDept','生产部门'],['productionWorkshop','生产车间'],
  ]),
  bom: define('手工BOM', 'BOM明细', [
    ['bomCode','BOM编码'],['itemCode','料号'],['itemName','名称'],['itemSpec','规格'],['itemModel','型号'],
    ['bomLevel','层级','number'],['parentCode','父件'],['shapeAttr','形态属性'],['bomQty','BOM用量','number'],['material','材质'],
  ]),
  manufacture: define('制造费用率', '制造费用', [
    ['businessDivision','事业部'],['productCategory','产品大类'],['productCode','料号'],['productName','产品名称'],
    ['productModel','产品型号'],['productSpec','产品规格'],['feeRate','制造费用率','percent','按百分比填写，例如10%','10%'],['remark','备注'],
  ], ['导入年度在页面选择；同一年度原有更新规则保持。']),
  department: define('部门经费率', '部门经费率', [
    ['businessDivision','事业部'],['expenseSubject','费用科目'],['budgetAmount','预算费用','number'],['totalWorkMinutes','总工时','number'],
    ['planRate','计划（元/分钟）','number'],['upliftRatio','上浮比例','number','填写倍率，例如1.05'],
    ['quoteRatio','报价比例（元/分钟）','number','必填；填写最终费率，计划和上浮均填写时须等于计划×上浮'],['manhourRate','工时率','number'],['remark','备注'],
  ], ['年度在页面选择。']),
  other: define('其他费用', '其他费用', [
    ['materialCode','物料编码'],['productName','产品名称'],['spec','规格'],['model','型号'],['customer','客户'],['expenseType','费用类型'],['expenseAmount','费用','number'],
  ]),
  quality: define('质量损失率', '报价系统展示', [
    ['bareProductCode','料号'],['productName','品名'],['materialSpec','规格'],['productModel','型号'],
    ['businessDivision','事业部'],['productCategory','大类'],['productSubcategory','小类'],['categorySpec','规格'],['fourthLevel','四级'],['lossRate','净损失率','percent','可填写0%或小于100%的正数百分比，留空跳过','0.475%'],
  ], ['年度在页面选择。填写实际裸品料号，保留表头和列顺序。']),
  property: define('产品属性', '产品属性', [
    ['productCode','料号'],['productName','品名'],['productSpec','规格'],['productModel','型号'],
    ['productAttr','产品属性','text','标准品、非标品、定制品或OEM'],['businessDivision','生产事业部'],
    ['propertyYear','年度','number','填写与页面所选导入年度一致的年份','2026'],
    ['estimatedAnnualUsageWan','预计年用量（万只）','number','填10表示10万只；留空表示未填写；支持最多6位小数','10'],
  ], ['修改已导出的数据时选择增量导入，按当前业务单元、年度和料号更新。']),
  supplier: define('供应商供货比例', '供货比率', [
    ['materialCode','物料代码'],['materialName','物料名称'],['specification','规格'],['specModel','型号'],['unit','单位'],
    ['materialShape','物料形态属性'],['supplierCode','供应商代码'],['supplierName','供应商名称'],
    ['supplyRatio','供货比例','percent','20%表示二成；0%表示退出，空白表示未填写','20%'],
    ['explanation','说明','text','仅供核对，不参与导入'],['selectionRule','取价规则','text','可填写“无供货比率，取最高价”'],
  ], [
    '按料号整组更新：导入同一料号时请保留该料号完整供应商集合。文件未出现的料号保持原值。',
    '供货比例填写实际百分比，如20%；0%表示退出供货，空白表示未填写。',
    '没有供货比率时，可在“供货比例”或“取价规则”列填写“无供货比率，取最高价”。',
    '规格与型号分别填写，型号未维护时留空；说明列仅供核对，不参与导入。',
  ], '在第一个工作表填写实际数据后保存，再通过供货比率页面导入。'),
  plate: define('板片材质映射', '提供财务', [
    ['_sequence','序号','text','A 列选填'],
    ['normalizedModel','产品型号','text','B 列必填，按文本填写完整型号，保留大小写、内部空格和后缀。'],
    ['plateMaterial','产品应用材质','text','C 列必填，填写上方六种材质之一的完整名称。'],
  ], [
    '请用“下载填写模板”，保留“提供财务”第 2 行表头，从第 3 行起连续填写。',
    '如需导入已导出的数据，请只复制 B、C 列数据到填写模板，不复制表头。',
    `产品应用材质可填 ${PLATE_MATERIAL_OPTIONS.join('、')}。`,
  ]),
  invoice: define('发票价格', '发票价格', [
    ['document_no','单据编号'],['supplier_code','立账供应商.供应商编码'],['supplier_name','立账供应商'],
    ['material_code','应付单表行.料品.料号'],['material_name','应付单表行.料品.料品名称'],['specification','应付单表行.料品.料品规格'],
    ['pricing_unit','计量单位'],['unit_price','应付单表行.未税单价','number'],['currency','币种','text','例如CNY'],
    ['voucher_no','凭证编号'],['business_type','来源业务类型'],['document_type','单据类型'],['price_type','价格类型'],
  ], ['单据编号、供应商编码、料号、计量单位、未税单价和币种必填。单价不含税；本表不可填写公式。']),
  inquiry: define('询价', '询价', [
    ['source.rule.materialCode','料号','text',inquiryMaterialNote,'示例-固定'],['source.rule.materialName','零件名称'],['source.rule.specification','规格型号'],
    ['source.rule.supplierName','供方名称'],['source.rule.unit','计量单位'],['source.rule.priceType','价格类型','text','固定价、联动价或区间价'],
    ['source.rule.originalPrice','批量价总价(元)','number'],['price','不含税价格','number'],['source.rule.formula','备注及联动公式'],
    ['source.rule.supplierCode','供应商代码'],
    ['source.rule.range.factorKey','行情因素','text','照抄财务基价里的完整名称，确保能唯一匹配','1#电解铜'],['source.rule.range.marketUnit','行情单位'],
    ['_lower','区间下限','number'],['_upper','区间上限','number'],['_price','区间单价(元)','number'],
    ['source.rule.originalFields.毛重(克)','毛重（克）','number','按询价原稿填写，可留空'],
    ['source.rule.originalFields.净重(克)','净重（克）','number','按询价原稿填写，可留空'],
  ], [inquiryMaterialNote,
    '固定价填写批量价总价；联动价在“不含税价格”保留实际Excel公式和影响因素工作表。',
    '区间价行情因素填写财务基价里的完整名称，例如“1#电解铜”。同一型号和供方的各档分别填一行，型号、供方、行情因素和单位保持一致。没有供方时各档都留空。',
    '区间不含下限、含上限。连续档位的上一档上限等于下一档下限，例如 92500 接 92500。最后一档上限可留空。超过最高档时可按连续等宽的有效档位续算。',
    '区间单价为人民币不含税价，行情因素采用财务含税口径。区间上下限与填写的行情单位一致，例如元/吨。',
    '导出保留原固定价、联动公式和全部区间，可修改后重新导入；导入月份在页面选择。']),
  household: define('家用询价', '明细表2', [
    ['materialCode','料号','text',inquiryMaterialNote,'M-001'],['materialName','名称'],['specification','规格'],['_unit','单位'],['unitPrice','报价总成本（含两项费用、不含运费）','number'],
    ['copperWeight','铜重（克）','number'],['zincWeight','锌重（克）','number'],['householdRate','两项费用比例%','percent','例如8.5%','8.5%'],
    ['stainlessWeight','不锈钢重（克）','number'],['aluminumWeight','铝重（克）','number'],
    ['stainless304Weight','304不锈钢重（克）','number'],['stainless316LWeight','316L不锈钢重（克）','number'],
    ['carbonSteelWeight','碳钢重（克）','number'],['silverWeight','白银重（克）','number'],
  ], [inquiryMaterialNote, '工作表可以改名。保留模板中的料号、名称、规格、报价总成本、铜重、锌重列及其位置。两项费用比例按列名识别，列名可带 %。', '普通数值 8.5 或百分比 8.5% 都表示 8.5%。来源年月在上传时选择。']),
  linked: define('联动价', 'ImportData', [
    ['priceOrgCode','组织','text','210商用；220板换'],['materialCode','物料代码'],['materialName','物料名称'],
    ['supplierCode','供应商代码'],['supplierName','供应商名称'],['specModel','规格型号'],['unit','单位'],['taxIncluded','是否含税','boolean','填写是或否'],
    ['blankWeight','下料重量（克）','number'],['scrapWeight','废料重量（克）','number'],['processFee','加工费（元）','number'],
    ['sourceTaxExcludedPrice','单价','number','必须为真实Excel公式，不能仅填文字说明或固定数值'],['formulaExpr','联动公式'],
  ], ['“ImportData”是唯一物料主表，保留“影响因素10”工作表。填完后在Excel中计算并保存，再上传完整工作簿。',
    '首行单价提供“(下料克重×铜价−废料克重×废料价)/1000，加加工费，再除1.13”的填写示范。请按实际报价公式修改，不适用的项应明确填0。',
    '影响因素价格填写原报价使用的实际参考值（元/公斤）；发布后仍按原财务因素规则取价。示范公式为未税价，“是否含税”应填否。']),
  settlement: define('结算价格', '结算价格', [
    ['rule.materialCode','料号'],['rule.materialName','料品名称'],['rule.specModel','型号'],['rule.plannedPrice','计划价','number'],
    ['rule.markupRatio','上浮倍率','number','倍率示例1.05，修改倍率时同步修改联动公式末尾倍率'],['rule.baseSettlePrice','基准结算价','number','本行计划价×上浮倍率'],
    ['rule.copperWeightG','铜重（克）','number'],['rule.zincWeightG','锌重（克）','number'],['rule.givenPrice','联动结算价','number','固定价也在此列填写给定价'],
    ['rule.remark','备注'],['rule.priceType','价格类型','text','填写结算固定价或结算联动价'],['rule.formulaExpr','联动公式'],
  ], ['先填写本表铜、锌预算价与原稿参考价，单位元/公斤；系统结算联动仍引用商用财务已发布基价。',
    '首行预置1.05倍率、13%税率的四位小数联动公式作为填写示范，按实际业务核对。若调整倍率，E列和L列公式末尾倍率须一致。',
    '固定价填写给定价；联动价铜重必填，空白锌重按0克。复制行时保留铜锌基价的绝对引用。填完计算并保存后再导入。']),
  scrap: define('废料价格', '废料清单', [
    ['materialCode','回收料号'],['materialName','回收料品名'],['unit','回收料单位'],['supplierName','供应商名称'],['supplierCode','供应商代码'],
    ['price','不含税价','number'],['priceType','价格类型','text','固定价或联动价'],['formulaExpression','联动公式'],['source','来源'],['approvalType','批单类型'],['approvalNo','批单编号'],
  ], ['固定价填写数值；联动价在“不含税价”中保留实际公式及本表引用的原材料基价。']),
}

workbookDefinitions.plate.leadingRows = [['板片材质映射']]
workbookDefinitions.household.leadingRows = [['', '明细表2']]
workbookDefinitions.household.exportLeadingRows = workbookDefinitions.household.leadingRows
workbookDefinitions.household.customizeTemplate = book =>
  markInquiryMaterial(book, workbookDefinitions.household.sheet, workbookDefinitions.household.leadingRows.length + 1)
workbookDefinitions.household.customizeExport = workbookDefinitions.household.customizeTemplate
workbookDefinitions.settlement.leadingRows = [
  ['结算价格填写表'], ['铜（元/公斤）', '', '', 'B列填写预算价；C列填写原稿参考价'], ['锌（元/公斤）', '', ''],
]
workbookDefinitions.settlement.templateNotes = [...workbookDefinitions.settlement.notes,
  '第5行的计划价、重量及B2:C3为演示值。填写实际料号后，请替换演示值。固定价填写I列实际给定价并清除该行L列联动公式。']
workbookDefinitions.settlement.customizeTemplate = (book, XLSX) => {
  const sheet = book.Sheets['结算价格']
  const { budgetCu, referenceCu, budgetZn, referenceZn, plannedPrice, markupRatio, copperWeightG, zincWeightG } = settlementExample
  XLSX.utils.sheet_add_aoa(sheet, [[budgetCu, referenceCu], [budgetZn, referenceZn]], { origin: 'B2' })
  XLSX.utils.sheet_add_aoa(sheet, [[plannedPrice, markupRatio]], { origin: 'D5' })
  XLSX.utils.sheet_add_aoa(sheet, [[copperWeightG, zincWeightG]], { origin: 'G5' })
  XLSX.utils.sheet_add_aoa(sheet, [['结算联动价']], { origin: 'K5' })
  formula(sheet, 'F5', 'D5*E5', settlementBasePrice)
  formula(sheet, 'L5', `ROUND(F5+(($C$2-$B$2)*G5+($C$3-$B$3)*H5)/1000/1.13*${markupRatio},4)`, settlementLinkedPrice)
  formula(sheet, 'I5', 'L5', settlementLinkedPrice)
}
workbookDefinitions.linked.customizeTemplate = (book, XLSX) => {
  const copperPrice = 100, brassPrice = 60, brassScrapPrice = 52
  const factors = XLSX.utils.aoa_to_sheet([
    ['序号', '价表影响因素名称', '简称', '取价来源', '价格', '单位', '示例引用位置'],
    [1, '电解铜', 'Cu', '平均价', copperPrice, '元/公斤', 'ImportData!O2'],
    [2, '美国柜装黄铜', '美国柜装黄铜', '平均价', brassPrice, '元/公斤', 'ImportData!O2、O3'],
    [3, 'H65黄铜边料', 'H65黄铜边料', '平均价', brassScrapPrice, '元/公斤', 'ImportData!O3'],
  ])
  factors['!cols'] = [10, 26, 18, 14, 14, 14, 25].map(wch => ({ wch }))
  XLSX.utils.book_append_sheet(book, factors, '影响因素10')

  const items = book.Sheets.ImportData
  const examples = [
    { name: '示例1：铜件', note: '电解铜投料、按美国柜装黄铜价扣回收', weightsAndFees: [100, 80, 2, 0], material: 2, recovery: 3 },
    { name: '示例2：黄铜件', note: '黄铜投料、按H65黄铜边料价扣回收', weightsAndFees: [120, 90, 1.5, 0.5], material: 3, recovery: 4 },
  ]
  items['!cols'] = [8, 10, 16, 14, 12, 18, 15, 14, 8, 37, 10, 10, 10, 10, 14, 12, 13, 13, 12].map(wch => ({ wch }))
  examples.forEach(({ name, note, weightsAndFees, material, recovery }, index) => {
    const row = index + 2
    const [blankWeight, netWeight, processFee, agentFee] = weightsAndFees
    XLSX.utils.sheet_add_aoa(items, [[
      '210', '', '', '', '', name, '', '', '只', note, ...weightsAndFees, null, '否', '', '', '联动',
    ]], { origin: `A${row}` })
    for (const column of ['A', 'C', 'D', 'G']) items[`${column}${row}`].z = '@'
    const materialPrice = factors[`E${material}`].v
    const recoveryPrice = factors[`E${recovery}`].v
    formula(items, `O${row}`,
      `((K${row}*'影响因素10'!$E$${material}-(K${row}-L${row})*'影响因素10'!$E$${recovery})/1000+M${row}+N${row})/1.13`,
      ((blankWeight * materialPrice - (blankWeight - netWeight) * recoveryPrice) / 1000 + processFee + agentFee) / 1.13)
  })
}

for (const [kind, title, sheet] of [
  ['fixed','固定采购价','固定采购价'],['u9material','U9料品主档','物料主档'],['u9byproduct','U9BOM副产品','BOM母项'],
  ['cmsWorkshop','CMS车间料工费','车间料工费'],['cmsSubject','CMS科目成本','科目成本'],['cmsSetting','CMS科目设置','科目设置'],['cmsScrap','CMS废料映射','废料映射'],
]) {
  workbookDefinitions[kind] = { title, sheet, columns: sourceColumns[kind].map(column => ({ ...column,
    type: /^(fixedPrice|blankWeight|netWeight|.*Price|.*Fee|changeAmount|changeRate|outputQty|workingHours|workingCostCent|funding|materialPrice)$/.test(column.field) ? 'number' : 'text',
  })), notes: ['保留原表头及列顺序；填写内容仍按该入口现有规则校验。'] }
  if (kind.startsWith('cms')) workbookDefinitions[kind].leadingRows = [
    sourceColumns[kind].map(column => column.sourceField), sourceColumns[kind].map(column => column.label),
  ]
}
workbookDefinitions.fixed.notes.push('id、物料代码、物料名称、现不含税价格为必需列；请填写实际来源身份和执行日期。')
workbookDefinitions.u9byproduct.notes.push('两个“母件料品.生产部门”列分别填写部门编码、名称。报价组织按原规则填写，不能跨组织混用。')
workbookDefinitions.cmsWorkshop.notes.push('工资workingCost和材料计价materialPrice单位为分；系统沿原规则转换为元。期间、父件编码和CMS原始id必填。')
workbookDefinitions.cmsSubject.notes.push('材料计价materialPrice单位为分。期间、父件编码、一级／二级科目及CMS原始id必填。')
workbookDefinitions.cmsPlan = define('CMS计划成本', '计划成本', [
  ['firstUnitCode','一级编码'],['firstUnitName','一级编码名称'],['parentCode','父件编码'],['parentName','父件名称'],['parentSpec','父件规格'],
  ['parentType','父件型号'],['unit','单位'],['workingHours','工时','number'],['effectiveDate','生效时间'],['mainMaterialCost','主材成本','number'],
  ['auxMaterialCost','辅材成本','number'],['salaryCost','工资成本','number'],['fundCost','经费成本','number'],['lossCost','损失成本','number'],
  ['totalPlanCost','计划价(总)','number'],['businessStatus','业务状态'],['unapprovedItems','未审批项'],['description','制定说明'],['oaNo','OA单号'],
])
workbookDefinitions.three = define('三项费用率', '三项费用', [
  ['periodYear','年份/期间'],['productCategory','产品口径'],['productLine','产线'],['company','公司'],['businessUnit','生产事业部'],
  ['applicantDepartment','申请部门'],['applicantOffice','申请处室'],['managementExpenseRate','管理费用','percent'],
  ['financeExpenseRate','财务费用','percent'],['salesExpenseRate','营业费用','percent'],['threeExpenseTotalRate','三项费用合计','percent'],
  ['oemExpenseRate','OEM费用率','percent'],['overseasSales','是否通过海外销'],
], ['填写年份，并在实际对应的配置区域填写；比例使用百分比，合计须等于管理＋财务＋营业费用。'])
workbookDefinitions.three.customizeTemplate = (book, XLSX) => {
  const labels = workbookDefinitions.three.columns.filter(column => !['periodYear','productCategory','productLine'].includes(column.field)).map(column => column.label)
  const rows = [['年份',''],[]]
  for (const title of ['商用直销产品-国内产线','商用直销产品-墨西哥产线','商用直销产品-越南事业部','家代商代销产品-国内产线','家代商代销产品-墨西哥产线','家代商代销产品-越南事业部']) {
    rows.push([title], labels, labels.map(() => ''), [])
  }
  book.Sheets['三项费用'] = XLSX.utils.aoa_to_sheet(rows)
  book.Sheets['三项费用']['!cols'] = labels.map(() => ({ wch: 23 }))
}
workbookDefinitions.partCosts = define('成品零件成本配置', '成品零件成本配置', [
  ['productCode','成品料号'],['productName','成品品名'],['productModel','成品型号'],['productSpec','成品规格'],
  ['partCode','零件料号'],['partName','零件品名'],['partModel','零件型号'],['shape','零件形态属性'],['manufactureRate','零件制造费用率','percent'],
])

// Template columns follow the upload contract; exports also retain the saved/current price basis.
workbookDefinitions.settlement.templateColumns = workbookDefinitions.settlement.columns.map(column =>
  column.field === 'rule.formulaExpr' ? { ...column, field: 'rule.sourceFormula' } : column)
workbookDefinitions.settlement.columns = [...workbookDefinitions.settlement.templateColumns,
  ...columns([['unitPrice','当前单价（元）','number'],['mode','取价方式'],['rule.materialUnit','物料单位'],
    ['effectivePrice.priceMonth','结果月份'],['effectivePrice.revisionNo','结果版本'],['rule.priceMonth','原稿月份'],['rule.revisionNo','原稿版本'],
    ['rule.budgetCu','预算铜价','number'],['rule.budgetZn','预算锌价','number'],['rule.referenceCu','原稿参考铜价','number'],['rule.referenceZn','原稿参考锌价','number'],
    ['base.priceMonth','商用基价月份'],['failureCode','失败代码'],['message','说明']])]
workbookDefinitions.household.columns = workbookDefinitions.household.columns.map(column =>
  column.field === '_unit' ? { ...column, field: 'priceContext.unit' } : column)
workbookDefinitions.household.templateColumns = workbookDefinitions.household.columns
// List-only exports follow the November original's business-column order.
workbookDefinitions.household.columns = columns([
  ['materialCode','料号'],['materialName','名称'],['specification','规格'],['_annual','年用量（万）'],
  ['unitPrice','报价总成本（含两项费用、不含运费）','number'],['copperWeight','铜重（克）','number'],['zincWeight','锌重（克）','number'],
  ['stainlessWeight','不锈钢重（克）','number'],['stainless304Weight','304不锈钢重（克）','number'],['stainless316LWeight','316L不锈钢重（克）','number'],
  ['carbonSteelWeight','碳钢（克）','number'],['silverWeight','白银（克）','number'],['householdRate','两项费用比例%','percent'],
  ['aluminumWeight','铝重（克）','number'],
])
workbookDefinitions.scrap.columns = workbookDefinitions.scrap.columns.map(column =>
  column.field === 'price' ? { ...column, field: 'fixedPrice' } : column.field === 'formulaExpression' ? { ...column, field: 'sourceFormula' } : column.field === 'unit' ? { ...column, field: () => '公斤' } : column)
workbookDefinitions.scrap.templateColumns = [...workbookDefinitions.scrap.columns, c('specification','回收料规格')]
workbookDefinitions.scrap.columns = [...workbookDefinitions.scrap.templateColumns,
  ...columns([['unitPrice','当前不含税单价','number'],['expression','计算表达式'],['calcStatus','取价状态'],['priceMonth','月份']])]
workbookDefinitions.scrap.leadingRows = [['1#电解铜价',''],['美国柜装黄铜',''],['长江现货A00','']]
workbookDefinitions.scrap.notes.push('联动时在B1/B2/B3填原稿铜、黄铜、铝参考价（元/公斤），公式按实际业务填写并绝对引用，例如=$B$1*0.8/1.13。固定价不需要填写这些因素。')
workbookDefinitions.scrap.templateNotes = [...workbookDefinitions.scrap.notes,
  '第5行为联动价示例，第6行为固定价示例。将所需示例行替换为实际料号、品名及价格，删除未使用的示例行。联动价请替换B1:B3中的演示基价和F5的公式，固定价在F6填写不含税元/公斤数值。']
workbookDefinitions.scrap.customizeTemplate = (book, XLSX) => {
  const sheet = book.Sheets.废料清单
  const { copperPrice, brassPrice, aluminumPrice, copperRatio } = scrapExample
  const [linked, fixed] = workbookExamples.scrap
  XLSX.utils.sheet_add_aoa(sheet, [[copperPrice], [brassPrice], [aluminumPrice]], { origin: 'B1' })
  XLSX.utils.sheet_add_aoa(sheet, [
    ['', linked.materialName, '公斤', '', '', null, linked.priceType],
    ['', fixed.materialName, '公斤', '', '', fixed.fixedPrice, fixed.priceType],
  ], { origin: 'A5' })
  formula(sheet, 'F5', `$B$1*${copperRatio}/1.13`, scrapLinkedPrice)
}

const rangeExportColumns = columns([
  ['orgCode','组织'],['materialCode','物料代码'],['materialName','物料名称'],['supplierCode','供应商代码'],['supplierName','供应商名称'],['specModel','规格型号'],['unit','单位'],
  ['rangeLow','区间下限','number'],['rangeHigh','区间上限','number'],['priceExclTax','不含税价','number'],['priceInclTax','含税价','number'],['taxIncluded','是否含税','boolean'],
  ['effectiveFrom','生效日期'],['effectiveTo','失效日期'],['blankWeight','下料重','number'],['netWeight','净重','number'],['processFee','加工费','number'],['agentFee','代理费','number'],
  ['sourceName','来源'],['purchaseClass','采购分类'],['orderType','订单类型'],['quota','配额','number'],
])
workbookDefinitions.range = {
  title: '区间价格', sheet: 'ImportData',
  templateColumns: columns([['orgCode','组织'],['materialCode','物料代码'],['supplierName','供应商名称'],['supplierCode','供应商代码'],['specModel','规格型号'],['unit','单位'],['priceExclTax','单价','number'],['taxIncluded','是否含税','boolean']]),
  columns: [...rangeExportColumns, ...columns([['rangeBasis','区间依据'],['factorCode','行情因素'],['factorUnit','行情单位'],['formulaExpr','公式'],['currentFlag','当前标记']])],
  notes: ['维护已有行情档位时，请在区间价列表使用“下载模板数据”。'],
  templateNotes: ['新料号请同时填写ImportData物料主表和“铜价区间表”，保留同一料号、规格和供应商名称。已有料号请在列表选择“下载模板数据”。',
    '矩阵表头90000-94999和95000-99999为铜价档位示范（元/吨），请按实际报价改写并向右添加成对列。每档填写未税及含13%税价格。'],
  customizeTemplate(book, XLSX) {
    const sheet = XLSX.utils.aoa_to_sheet([['铜价区间表'],['U9代码','图号','供应商名称','90000-94999','','95000-99999',''],['','','','不含税元/米','含13%税价','不含税元/米','含13%税价'],['','','','','','','']])
    sheet['!cols'] = Array.from({length:7}, () => ({wch:24}))
    XLSX.utils.book_append_sheet(book,sheet,'铜价区间表')
  },
}
for (const [kind,title,entries] of [
  ['financeCommercial','商用财务基价',[['factorName','基价名称'],['shortName','基价代号'],['unit','计量单位'],['average','上月均价','number'],['price','联动基价调整','number']]],
  ['financePlate','板换财务基价',[['factorName','价表影响因素名称'],['shortName','简称'],['source','取价来源'],['unit','单位'],['average','上月均价','number'],['nonTender','非招标基价','number'],['tender','招标基价','number']]],
]) {
  workbookDefinitions[kind] = define(title,title,entries,['填写实际含税基价，单位元/公斤或元/吨。商用必须保留Cu行，Cu值决定方案；可增加“联动基价调整”方案列。板换须同时填写招标与非招标价格。导入月份在页面选择。'])
  workbookDefinitions[kind].customizeTemplate = book => {
    const sheet=book.Sheets[title]
    sheet.A2={t:'s',v:'1#电解铜'};sheet.B2={t:'s',v:'Cu'}
    sheet.C2={t:'s',v:kind==='financePlate'?'平均价':'元/公斤'}
    if(kind==='financePlate')sheet.D2={t:'s',v:'元/公斤'}
  }
}

// Raw exports include fields that the corresponding stored records actually retain.
workbookDefinitions.cmsWorkshop.templateColumns = workbookDefinitions.cmsWorkshop.columns
workbookDefinitions.cmsWorkshop.columns = workbookDefinitions.cmsWorkshop.columns.filter(column => ["id", "importBatchId", "rowNo", "period", "firstUnitCode", "firstUnitName", "parentCode", "parentName", "parentSpec", "parentType", "lastUnitName", "lastUnitCode", "workingHours", "funding", "workingCostCent", "workingCostYuan", "buildFlag", "path", "sourceRowId", "sequenceNo", "sequenceStatus", "materialPrice", "firstSubjectCode", "firstSubjectName", "secondSubjectCode", "secondSubjectName", "thirdSubjectCode", "thirdSubjectName", "businessUnitType", "createdAt"].includes(column.field))
workbookDefinitions.cmsSubject.templateColumns = workbookDefinitions.cmsSubject.columns
workbookDefinitions.cmsSubject.columns = workbookDefinitions.cmsSubject.columns.filter(column => ["id", "importBatchId", "rowNo", "period", "firstUnitCode", "firstUnitName", "parentCode", "parentName", "parentSpec", "parentType", "lastSubjectCode", "lastSubjectName", "lastSubjectLevel", "materialPrice", "materialPriceYuan", "buildFlag", "path", "firstSubjectCode", "firstSubjectName", "secondSubjectCode", "secondSubjectName", "thirdSubjectCode", "thirdSubjectName", "sourceRowId", "sequenceNo", "sequenceStatus", "businessUnitType", "createdAt"].includes(column.field))
workbookDefinitions.cmsScrap.templateRequiredFields = ['materialCode', 'scrapCode']
workbookDefinitions.cmsScrap.templateColumns = workbookDefinitions.cmsScrap.columns
workbookDefinitions.cmsScrap.columns = workbookDefinitions.cmsScrap.columns.map(column => ({ ...column, field: ({ sourceRowId: 'cmsRecordId', effectiveDate: 'cmsEffectiveDate', postingPeriod: 'cmsPostingPeriod' })[column.field] || column.field }))
workbookDefinitions.cmsScrap.columns = workbookDefinitions.cmsScrap.columns.filter(column => ["id", "materialCode", "materialName", "materialSpec", "materialUnit", "scrapCode", "scrapName", "scrapSpec", "scrapUnit", "ratio", "effectiveFrom", "effectiveTo", "businessUnitType", "sourceType", "sourceDocNo", "cmsRecordId", "linkDetailId", "cmsPostingPeriod", "cmsEffectiveDate", "approvalTime", "syncTime", "remark", "createdAt", "updatedAt"].includes(column.field))

// 财务补录只填写两方的料号和物料信息。工作台缺项文件继续使用完整 CMS 列序。
export const scrapMappingWorkbook = {
  ...workbookDefinitions.cmsScrap,
  leadingRows: [],
  templateExamples: [],
  templateColumns: workbookDefinitions.cmsScrap.templateColumns.filter(column => [
    'materialCode', 'materialName', 'materialSpec', 'materialUnit',
    'scrapCode', 'scrapName', 'scrapSpec', 'scrapUnit',
  ].includes(column.field)),
  templateNotes: [
    '从第 2 行起，每行填写一组映射。红色 * 标注的物料料号和回收料号必填。',
    '两边的品名、规格和单位均为选填。同月再次填写同一组料号时，空白项保留原值。',
  ],
}

workbookDefinitions.u9material.columns = workbookDefinitions.u9material.columns.map(column => ({ ...column, field: column.field.replace(/_(?=\d)/g, '') }))

workbookDefinitions.linked.templateColumns = columns([
  ['priceOrgCode','组织','text','210商用；220板换','210'],['sourceName','来源'],['supplierName','供应商名称'],
  ['supplierCode','供应商代码'],['purchaseClass','采购分类'],['materialName','物料名称'],
  ['materialCode','物料代码','text','按实际料号填写，保留前导零'],['specModel','规格型号'],['unit','单位'],
  ['formulaExpr','联动公式','text','可填写公式说明，实际公式编辑在O列“单价”'],
  ['blankWeight','下料重','number','克'],['netWeight','净重','number','克'],
  ['processFee','加工费','number','元'],['agentFee','代理费','number','元'],
  ['sourceTaxExcludedPrice','单价','number','在公式栏输入真实Excel公式，O2和O3为可编辑范例'],
  ['taxIncluded','是否含税','boolean','与单价格结果一致；范例已除以1.13，填否','否'],
  ['effectiveFrom','生效日期'],['effectiveTo','失效日期'],['orderType','订单类型','text','联动','联动'],
])
workbookDefinitions.linked.templateNotes = [
  ['浅黄表头', '填齐浅黄色表头对应的字段。供应商名称（C列）和代码（D列）至少填一项。'],
  ['1. 核对因素', '在“影响因素10”按月度基价核对简称、取价来源和单位（Cu对应1#电解铜）。E列改为实际参考价，本例用含税元/公斤。'],
  ['2. 填写主表', '在“ImportData”填写实际料号和供应商。把示例品名、单位、重量和费用改成实际值。不使用的示例行可删除。'],
  ['3. 核对公式', '点击O2或O3看公式栏。铜件引用因素表E2、E3，黄铜件引用E3、E4。$锁定因素价格格，向下复制时重量和费用随本行变化。'],
  ['4. 核对税价', '重量填克，费用填元，无费用填0。示例公式除以1.13得到未税价，所以P列填“否”。实际公式和P列税口径要一致。'],
  ['5. 预检导入', '保留工作表、表头及顺序。在Excel重新计算并保存整份工作簿，再到“导入联动原稿”预检。系统按已发布的月度基价生成有效价。'],
]
workbookDefinitions.linked.templateRequiredHeaders = {
  ImportData: ['A1', 'C1', 'D1', 'G1', 'I1', 'O1', 'P1'],
  影响因素10: ['C1', 'D1', 'E1', 'F1'],
}
workbookDefinitions.linked.columns = workbookDefinitions.linked.columns.filter(column => column.field !== 'scrapWeight').map(column =>
  column.field === 'priceOrgCode' ? { ...column, field: 'orgCode' } : column)
for (const kind of ['linked','range']) workbookDefinitions[kind].columns.push(...columns([
  ['exportPrice','当前不含税单价','number'],['exportStatus','取价状态'],['exportFinanceMonth','财务基价月份'],['exportMessage','取价说明'],
]))
workbookDefinitions.linked.columns.push(...columns([
  ['pricingMonth','价格月份'],['ruleRevision','原稿版本'],['sourceFormulaExpr','原稿Excel公式'],['sourceName','来源'],['effectiveFrom','生效日期'],['effectiveTo','失效日期'],
]))

// 月度调价文件夹继续使用供管部原模板，只有联动价格表的单独上传要求逐行填写来源。
const linked = workbookDefinitions.linked
export const financeLinkedWorkbook = {
  ...linked,
  templateRequiredFields: ['sourceName'],
  templateRequiredHeaders: { ...linked.templateRequiredHeaders, ImportData: [...linked.templateRequiredHeaders.ImportData, 'B1'] },
  templateNotes: [
    ...linked.templateNotes,
    ['红色 * 来源（B 列）', '联动价格表单独导入时，逐行填写该料号的用途，最多 64 个字。例如「017 报价单补价」。月度调价上传文件夹无需填写。'],
  ],
  customizeTemplate(book, XLSX) {
    linked.customizeTemplate(book, XLSX)
    book.Sheets.ImportData['!cols'][1].wch = 32
  },
}

for (const [kind, entries] of [
  ['property',[['upliftRate','上浮比例','percent'],['coefficient','系数','number']]],
  ['manufacture',[['rateYear','年度'],['businessUnitType','业务单元']]],
  ['department',[['rateYear','年度'],['rateCalculationMode','费率口径']]],
  ['quality',[['rateYear','年度']]],
]) {
  const definition=workbookDefinitions[kind]
  definition.templateColumns ||= definition.columns
  definition.columns=[...definition.columns,...columns(entries)]
}

for (const [kind, examples] of Object.entries(workbookExamples)) {
  workbookDefinitions[kind].templateExamples = examples
}
workbookDefinitions.settlement.templateExampleColumns = columns([
  ['budgetCu', '铜预算价 B2（元/公斤）', 'number'], ['referenceCu', '铜参考价 C2（元/公斤）', 'number'],
  ['budgetZn', '锌预算价 B3（元/公斤）', 'number'], ['referenceZn', '锌参考价 C3（元/公斤）', 'number'],
])
workbookDefinitions.scrap.templateExampleColumns = columns([
  ['copperPrice', '电解铜参考价 B1（元/公斤）', 'number'], ['brassPrice', '黄铜参考价 B2（元/公斤）', 'number'],
  ['aluminumPrice', '铝参考价 B3（元/公斤）', 'number'],
])
workbookDefinitions.range.templateExampleColumns = columns([
  ['band', '铜价区间表：铜价档位（元/吨）'], ['bandNet', '铜价区间表：不含税元/米', 'number'],
  ['bandGross', '铜价区间表：含13%税价', 'number'],
])

workbookDefinitions.inquiry.customizeTemplate = (book, XLSX) =>
  writeInquiryWorkbook(book, XLSX, workbookDefinitions.inquiry, inquiryTemplateRows())
workbookDefinitions.inquiry.customizeExport = (book, XLSX, rows) =>
  writeInquiryWorkbook(book, XLSX, workbookDefinitions.inquiry, rows)

workbookDefinitions.inquiry.templateNotes = [
  ['先填实际数据', '在「询价」表替换为实际报价，删除未使用的示例行。'],
  ['固定价', '填 G 列「批量价总价」。'],
  ['联动价', 'H 列「不含税价格」保留 Excel 公式，同时保留「影响因素」工作表。'],
  ['区间价填 K–O 列', 'K 行情因素，L 行情单位，M 区间下限，N 区间上限，O 未税区间单价。'],
  ['同一报价的各档', '每档一行。同一料号或型号、同一供方的各档填写相同的行情因素和单位。'],
  ['红色 * 料号', inquiryMaterialNote],
  ['多档报价', '各档使用相同的料号，不加档位编号。无供方时，各档供方名称和代码均留空。'],
  [],
  ['K 列常用行情因素', '照抄下列财务基价全称。其他因素可从财务基价目录复制。', 'L 列单位举例'],
  ['铜价', '1#电解铜', '元/吨'],
  ['锌价', '1#锌', '元/公斤'],
  ['铝价', 'A00铝', '元/公斤'],
  ['H65 黄铜边料价', 'H65黄铜边料', '元/公斤'],
  ['美国柜装黄铜价', '美国柜装黄铜', '元/公斤'],
  ['单位跟上下限一致', '报价区间是 90000 到 100000 元/吨时，L 填「元/吨」，M、N 填 90000、100000。'],
  ['报价用元/公斤时', '同一段也可填 L「元/公斤」，M、N 填 90、100。各档统一用一种单位。'],
  [],
  ['铜价三档示例', '三行的 A、C 列都填「示例-区间」，K 都填「1#电解铜」，L 都填「元/吨」。'],
  ['铜价第1档', 'M 填 90000，N 填 100000', 'O 填 2'],
  ['铜价第2档', 'M 填 100000，N 填 110000', 'O 填 2.4'],
  ['铜价第3档', 'M 填 110000，N 留空', 'O 填 2.8'],
  ['锌价两档示例', '两行的 A、C 列都填同一个实际型号，K 都填「1#锌」，L 都填「元/公斤」。'],
  ['锌价第1档', 'M 填 25，N 填 30', 'O 填 1.40'],
  ['锌价第2档', 'M 填 30，N 留空', 'O 填 1.65'],
  ['示例数字按实填写', 'M、N 按供应商约定的行情档位，O 填对应的人民币未税单价。行情采用财务含税基价。'],
  ['区间如何衔接', '下限不含，上限包含。要连续衔接，上一档上限与下一档下限填同一个数，例如 92500 接 92500。'],
  ['分界值取上一档', '铜价正好 100000 元/吨时进入第 1 档，取 2 元/件。末档上限留空表示向上不限。'],
  ['未命中当月行情', '基价超过最高区间时，末段至少四个连续等宽有效档、未税档差非负且最大最小档差相差不超过 0.001 元，按平均档差续算到四位小数。缺少依据时本行单价留空。点「查看」核对实际基价及档位。'],
]
