import test from 'node:test'
import assert from 'node:assert/strict'
import { organizationTree, scopeSelection, departmentMatches } from '../src/utils/oaPersonScope.js'

const department = (id, parentId, name) => ({ id, parentId, name, path: '集团/' + name })
const view = {
  configured: ['商用制冷业务单元/技术中心', '商用制冷业务单元/越南事业部'],
  defaultIds: ['03'],
  missingDefaults: ['商用制冷业务单元/越南事业部'],
  additions: [{ id: '08', name: '市场部' }, { id: '09', name: '旧部门' }],
  departments: [
    department('03', '02', '技术中心'), department('06', '05', '技术组'),
    department('01', '', '集团'), department('02', '01', '商用制冷业务单元'),
    department('04', '03', '技术组'), department('05', '02', '动力装备部'),
    department('07', '02', '欧洲三花(商用）'), department('08', '02', '市场部'),
    department('10', '02', '同名'), department('11', '02', '同名'),
  ],
}

test('使用 OA 返回的真实父子关系，默认展开到现有范围的上级，保留缺失的原配置和已保存部门', () => {
  const tree = organizationTree(view)
  assert.deepEqual(tree.roots.map(d => d.id), ['01'])
  assert.deepEqual(tree.expanded.sort(), ['01', '02'])
  assert.equal(tree.byId.get('02').children.length, 6)
  assert.equal(tree.byId.get('04').included, true)
  assert.equal(tree.byId.get('08').included, true)
  assert.equal(tree.byId.get('05').included, false)
  assert.equal(tree.current.length, 4)
  assert.deepEqual(tree.current.filter(item => item.missing).map(item => item.name), ['越南事业部', '旧部门'])
  assert.equal(tree.byId.get('10').duplicate, true)
  assert.equal(tree.byId.get('11').duplicate, true)
})

test('重复勾选、已覆盖和失效的部门不重复派发，选中上级包含下级，同名但不同编号可分开选', () => {
  const tree = organizationTree(view)
  const selected = scopeSelection(tree, ['04', '06', '05', '05', '08', '09', '10', '11'])
  assert.deepEqual(selected.roots.map(d => d.id), ['05', '10', '11'])
  assert.deepEqual([...selected.covered].sort(), ['05', '06', '10', '11'])
  assert.deepEqual(scopeSelection(tree, ['02']).roots.map(d => d.id), ['02'])
  assert.equal(scopeSelection(tree, ['02']).covered.has('03'), false)
  assert.equal(scopeSelection(tree, []).covered.size, 0)
})

test('部门搜索兼容 OA 全半角括号、空格及编号，树与待选部门不因搜索变化', () => {
  const tree = organizationTree(view)
  const row = tree.byId.get('07')
  assert.equal(departmentMatches(' 欧洲三花（商用） ', row), true)
  assert.equal(departmentMatches('07', row), true)
  assert.equal(departmentMatches('技术中心', row), false)
  assert.equal(scopeSelection(tree, ['05','07']).roots.length, 2)
})
