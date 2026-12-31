import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { parse, babelParse } from '@vue/compiler-sfc'
import { computed, nextTick, reactive, ref, watch } from 'vue'

const script = parse(readFileSync(new URL('../src/components/technical-data/TechnicalPriceSlips.vue', import.meta.url), 'utf8')).descriptor.scriptSetup.content
const setup = babelParse(script, { sourceType: 'module' }).program.body
  .filter(node => node.type !== 'ImportDeclaration').map(node => script.slice(node.start, node.end)).join('\n')

async function panel(t, options = {}) {
  const props = reactive({ productId: 318, expectedVersion: 7, ...options.props })
  const deps = {
    computed, ref, watch, onBeforeUnmount: fn => t.after(fn), defineProps: () => props, defineExpose() {},
    ElMessage: { success() {} },
    fetchTechnicalPriceSlips: options.list || (async () => ({ editable: true, files: [] })),
    uploadTechnicalPriceSlip: options.upload, downloadTechnicalPriceSlip: options.download,
  }
  const vm = new Function(...Object.keys(deps),
    setup + '\nreturn { available, files, loadError, refresh, upload, uploading, failures, download }')(...Object.values(deps))
  await nextTick()
  return { ...vm, props }
}

const pick = (...names) => ({ target: { value: 'selection', files: names.map(name => ({ name, size: 1024 })) } })
test('optional price tab exposes a failed first read so the same page can retry', async t => {
  let calls = 0
  const vm = await panel(t, { list: async () => {
    if (!calls++) throw new Error('读取失败')
    return { editable: true, files: [] }
  } })
  assert.equal(vm.loadError.value, '读取失败')
  assert.equal(vm.available.value, true)
  await vm.refresh()
  assert.equal(vm.loadError.value, '')
  assert.equal(vm.available.value, true)
})

test('multiple PDFs use the original product version, keep different contents and continue after a failure', async t => {
  const calls = []
  const vm = await panel(t, { upload: async (id, file, version) => {
    calls.push([id, version])
    if (file.name === '坏.pdf') throw new Error('PDF无法读取')
    return { fileName: file.name, sha256: file.name === '第二份.PDF' ? 'B' : 'A' }
  } })
  const event = pick('批单.pdf', '坏.pdf', '错误.xlsx', '第二份.PDF', '重复.pdf')
  await vm.upload(event)
  assert.equal(event.target.value, '')
  assert.deepEqual(calls, Array(4).fill([318, 7]))
  assert.deepEqual(vm.files.value.map(file => file.fileName), ['批单.pdf', '第二份.PDF'])
  assert.deepEqual(vm.failures.value, ['坏.pdf：PDF无法读取', '错误.xlsx：请选择 PDF 文件'])
  assert.equal(vm.uploading.value, false)
})

test('read-only history downloads only the requested submission and never uploads', async t => {
  const calls = []
  const file = { fileName: '批单.pdf', sha256: 'A' }
  const vm = await panel(t, {
    props: { versionId: 421 },
    list: async (id, version) => { calls.push([id, version]); return { editable: false, files: [file] } },
    download: async (id, item, version) => calls.push([id, item.sha256, version]),
    upload: async () => calls.push('upload'),
  })
  await vm.upload(pick('退回后.pdf'))
  await vm.download(file)
  assert.deepEqual(calls, [[318, 421], [318, 'A', 421]])
  assert.equal(vm.available.value, true)
})

test('a late upload cannot add files to another product or continue the previous selection', async t => {
  const pending = Promise.withResolvers()
  let calls = 0
  const vm = await panel(t, { upload: () => { calls++; return pending.promise } })
  const first = vm.upload(pick('一.pdf', '二.pdf'))
  assert.equal(vm.uploading.value, true)
  vm.props.productId = 319
  await nextTick()
  pending.resolve({ sha256: 'A' })
  await first
  assert.equal(calls, 1)
  assert.equal(vm.uploading.value, false)
  assert.deepEqual(vm.files.value, [])
})
