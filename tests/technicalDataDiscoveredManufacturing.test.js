import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { parse, babelParse } from '@vue/compiler-sfc'
import { computed, ref } from 'vue'
import { findModule, TECHNICAL_DATA_MODULES, canEditTechnicalModule } from '../src/utils/technicalDataWorkbench.js'
import { bomGroup } from '../src/utils/technicalBomWorkbench.js'

const source = parse(readFileSync(new URL('../src/components/technical-data/TechnicalDataProductEditor.vue', import.meta.url), 'utf8')).descriptor.scriptSetup.content
const names = ['discoveredManufacturing', 'scope', 'editableScope']
const statements = babelParse(source, { sourceType: 'module' }).program.body.filter(node => node.type === 'VariableDeclaration'
  && node.declarations.some(d => names.includes(d.id.name))).map(node => source.slice(node.start, node.end)).join('\n')
function state() {
  const deps = { computed, findModule, TECHNICAL_DATA_MODULES, canEditTechnicalModule, readOnly: ref(false), props: {},
    product: ref({ modules: [{moduleType:'MANUFACTURING',required:false,moduleStatus:'NOT_REQUIRED'}] }),
    workflow: ref({assignedModules:[],editableModules:[]}), currentCheck: ref({modules:[]}) }
  const view = new Function(...Object.keys(deps), statements+';return {scope,editableScope}')(...Object.values(deps))
  return {...deps,...view}
}
test('a newly confirmed gap appears in the original editable BOM scope and stays while input becomes complete', () => {
  const s=state();assert.deepEqual(s.scope.value,[])
  for(const value of ['MISSING','INPUT_COMPLETE']) {
    s.currentCheck.value.modules=[{type:'MANUFACTURING',state:value,editable:true}]
    assert.deepEqual(s.scope.value,['MANUFACTURING']);assert.deepEqual(s.editableScope.value,['MANUFACTURING'])
  }
  s.currentCheck.value.modules=[{type:'MANUFACTURING',state:'AVAILABLE',editable:true}]
  assert.deepEqual(s.editableScope.value,[]);assert.equal(s.product.value.modules[0].required,false)
})
test('readonly history, another owner and unknown source cannot expose editing', () => {
  for(const variant of ['readonly','history','owner','waiting','error']) {
    const s=state();s.currentCheck.value.modules=[{type:'MANUFACTURING',state:'MISSING',editable:true}]
    if(variant==='readonly')s.readOnly.value=true
    if(variant==='history')s.props.submissionId='saved'
    if(variant==='owner')s.currentCheck.value.modules[0].editable=false
    if(variant==='waiting')s.currentCheck.value.modules[0].state='WAITING'
    if(variant==='error')s.currentCheck.value.modules[0].state='ERROR'
    assert.deepEqual(s.editableScope.value,[],variant)
  }
})

test('a product owner can open an existing BOM without adding it to the five required steps', () => {
  const steps = ['PACKAGE', 'AUXILIARY', 'SOLDER', 'SALARY', 'NET_LOSS']
  const deps = { computed, bomGroup, scope: ref(steps), editableScope: ref(steps), priceSlips: ref(null),
    workflow: ref({ canCorrectMakePartUsage: true }), readOnly: ref(false), props: {} }
  const body = babelParse(source, { sourceType: 'module' }).program.body.filter(node =>
    node.type === 'VariableDeclaration' && ['optionalMakeParts', 'visibleScope', 'visibleEditableScope']
      .includes(node.declarations[0].id.name)).map(node => source.slice(node.start, node.end)).join('\n')
  const view = new Function(...Object.keys(deps), body + ';return {visibleScope, visibleEditableScope}')(...Object.values(deps))
  assert.ok(view.visibleScope.value.includes('BOM'), 'BOM补录应可打开')
  assert.deepEqual(view.visibleEditableScope.value, steps)
  deps.priceSlips.value = { available: true }
  assert.ok(view.visibleScope.value.includes('PRICE'), '价格已齐也能上传价格批单')
  assert.deepEqual(view.visibleEditableScope.value, steps, '选填批单不新增必填步骤')
  deps.priceSlips.value = null
  for (const props of [{ submissionId: 'saved' }, { productFeeScope: { feeCode: 'AUXILIARY' } }]) {
    Object.assign(deps.props, props)
    deps.workflow.value = { canCorrectMakePartUsage: true }
    assert.ok(!view.visibleScope.value.includes('BOM'))
    for (const key of Object.keys(props)) delete deps.props[key]
  }
  deps.readOnly.value = true
  assert.ok(!view.visibleScope.value.includes('BOM'))
  deps.readOnly.value = false
  deps.workflow.value = { canCorrectMakePartUsage: false }
  assert.ok(!view.visibleScope.value.includes('BOM'))
})
