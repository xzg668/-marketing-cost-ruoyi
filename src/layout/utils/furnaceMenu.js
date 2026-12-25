export const furnaceDirectory = '/base/furnace-quotas'
const costingDirectory = '/base/costing-config'
const furnacePrefix = '炉焊单班能耗定额-'

// 菜单和业务页共用后端标题。只在这组子项里省略父目录已经显示的文字。
export function menuDisplayTitle(parentPath, title) {
  if (parentPath !== furnaceDirectory || !title.startsWith(furnacePrefix)) return title
  return title.slice(furnacePrefix.length).trim() || title
}

export function shouldRevealFurnace(index, matchedRoutes, collapsed) {
  if (collapsed) return false
  // 刷新时组件会自动打开当前页的所有上级目录，不能把其他配置页也滚到炉焊。
  return index === furnaceDirectory ||
    (index === costingDirectory && !matchedRoutes.some(route => route.path === costingDirectory))
}

export async function revealFurnaceDirectory(sidebar) {
  // 子菜单在下一帧开始展开。等高度稳定后只滚动必要距离，不改变其他已展开的分组。
  await new Promise(resolve => requestAnimationFrame(resolve))
  const transitions = sidebar.getAnimations({ subtree: true })
    .filter(animation => animation.transitionProperty === 'max-height')
  await Promise.allSettled(transitions.map(animation => animation.finished))
  const directory = sidebar.querySelector('.furnace-directory')
  if (directory?.getClientRects().length) directory.scrollIntoView({ block: 'nearest' })
}
