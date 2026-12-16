import assert from 'node:assert/strict'
import { test } from 'node:test'
import { costingGapMessage } from '../src/utils/quoteCostingGapEntry.js'
import { readFileSync } from 'node:fs'
import { parse, babelParse } from '@vue/compiler-sfc'

const file = process.env.GAP_PAGE_SOURCE || new URL('../src/pages/QuoteProductCostingWorkbenchPage.vue', import.meta.url)
const source = parse(readFileSync(file, 'utf8')).descriptor.scriptSetup.content
const declarations = babelParse(source, { sourceType: 'module' }).program.body
const ref = value => ({ value })
function methods(names, deps) {
  const functions = names.map(name => {
    const node = declarations.find(node => node.type === 'FunctionDeclaration' && node.id.name === name)
    return source.slice(node.start, node.end)
  }).join('\n')
  return new Function(...Object.keys(deps), `${functions}; return { ${names.join(',')} }`)(...Object.values(deps))
}

test('a summary reload invalidates the memo for the unsaved gap details', async () => {
  const summary = { readiness: { status: 'PARTIAL', gapCount: 5 }, gaps: { records: [] } }
  const deps = {
    oaNo: ref('OA'), itemId: ref('162'), pricePrepareReadRequest: 0, currentTechnicalTree: ref(false), historyViewMode: ref(false), workbench: ref({ periodMonth: '2026-11' }),
    pricePrepare: ref({ gaps: { records: [{ gapMaterialCode: '301260158' }] } }),
    pricePrepareLoading: ref(false), autoPriceSourceCheckedKey: ref('OA|162|2026-11'),
    fetchQuotePricePrepare: async () => summary, emptyPricePrepareResponse: () => ({}),
    ElMessage: { error: e => assert.fail(e) },
  }
  await methods(['loadPricePrepare'], deps).loadPricePrepare()
  assert.equal(deps.pricePrepare.value, summary)
  assert.equal(deps.autoPriceSourceCheckedKey.value, '')
  assert.equal(deps.pricePrepareLoading.value, false)
})

test('旧产品迟到的财务缺口不能覆盖新产品或历史页', async () => {
  let finish
  const deps = {
    oaNo: ref('OA'), itemId: ref('718'), pricePrepareReadRequest: 0, currentTechnicalTree: ref(false), historyViewMode: ref(false),
    workbench: ref({ periodMonth: '2026-11' }), pricePrepare: ref({}), pricePrepareLoading: ref(false),
    autoPriceSourceCheckedKey: ref(''), fetchQuotePricePrepare: () => new Promise(resolve => { finish = resolve }),
  }
  const { loadPricePrepare } = methods(['loadPricePrepare'], deps)
  const request = loadPricePrepare()
  deps.itemId.value = '719'
  finish({ technicalPriceCorrection: { items: ['718'] } })
  await request
  assert.deepEqual(deps.pricePrepare.value, {})
})

for (const history of [false, true]) {
  test(`blocked recheck ${history ? 'history stays read only' : 'restores details after the busy flag ends'}`, async () => {
    const preview = { gaps: { records: [{ gapMaterialCode: '301260158' }] } }
    let displayed = preview, checks = 0
    const deps = {
      oaNo: ref('OA'), itemId: ref('162'), historyViewMode: ref(history),
      workbench: ref({ periodMonth: '2026-11' }), costRunActionLoading: ref(false), costRunError: ref(''),
      quotationWritesAllowed: ref(true), classificationRevision: ref(0), activeTab: ref('PRICE_SOURCE_SUPPLEMENT'),
      localWorkflowGuideText: ref(''), costingGapMessage,
      materials: { submit: async () => ({ checks: [{ oaFormItemId: 162, pipelineStatus: 'BLOCKED', currentStep: 'PRICE_PREPARE',
        message: '检查发现缺口', priceGaps: [{ gapMaterialCode: '301260158', materialName: '隔离样料', message: '缺少固定采购价' }],
        technicalDataCheck: { modules: [{ required: true, availability: 'MISSING', reason: '缺本品用量' },
          { required: false, availability: 'AVAILABLE', reason: '旧记录' }] } }] }) },
      drawingContinuation: { remember: async () => {} },
      loadWorkbench: async () => { displayed = { readiness: { gapCount: 5 }, gaps: { records: [] } } },
      productCostingResultTab: () => 'PRICE_SOURCE_SUPPLEMENT',
      ElMessage: { warning: () => {}, error: e => assert.fail(e) },
      ensurePriceSourceChecked: async () => {
        assert.equal(deps.costRunActionLoading.value, false, 'the busy guard must be released first')
        checks++
        displayed = preview
      },
    }
    await methods(['submitProductCosting'], deps).submitProductCosting()
    assert.equal(deps.localWorkflowGuideText.value, history ? '' : '检查发现缺口\n301260158 · 隔离样料 · 缺少固定采购价\n缺本品用量')
    assert.equal(checks, history ? 0 : 1)
    assert.equal(displayed, preview, 'a count-only response cannot leave the active gap panel empty')
  })
}

test('只有已生效技术树和取价权限同时满足时才读取本月的两组试算', async () => {
  for (const allowed of [true, false]) {
    const calls = []
    const deps = {
      currentTechnicalTree: ref(true), canCheckGapMaterials: ref(allowed), pricingBomReadyForNextStep: ref(true),
      oaNo: ref('OA'), itemId: ref('11'), workbench: ref({ periodMonth: '2026-12' }), pricePrepareReadRequest: 0,
      historyViewMode: ref(false), pricePrepareLoading: ref(false), pricePrepare: ref(null),
      autoPriceSourceCheckedKey: ref(''), priceSourceAutoCheckKey: () => 'OA|11|2026-12',
      fetchQuoteGapMaterials: async (...args) => calls.push(['preview', ...args]),
      fetchQuotePricePrepare: async (...args) => calls.push(['stored', ...args]),
    }
    await methods(['loadPricePrepare'], deps).loadPricePrepare()
    assert.deepEqual(calls, [allowed
      ? ['preview', 'OA', '11', { periodMonth: '2026-12', includeFinanceComparison: true }]
      : ['stored', 'OA', '11', { periodMonth: '2026-12' }]])
  }
})
