import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { parse, babelParse } from '@vue/compiler-sfc'
import { computed, ref } from 'vue'
import { findModule, TECHNICAL_DATA_MODULES, canEditTechnicalModule } from '../src/utils/technicalDataWorkbench.js'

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
