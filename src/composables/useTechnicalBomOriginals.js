import { shallowRef, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { fetchTechnicalBomOriginals } from '../api/technicalDataTasks'
import { isTechnicalDataAdmin } from '../utils/technicalDataWorkbench'

// 以报价产品行批量查询，避免逐个打开技术明细。换单或切换账号时丢弃上次响应。
export function useTechnicalBomOriginals(user, items) {
  const byItem = shallowRef({})
  watch(() => {
    const allowed = isTechnicalDataAdmin(user) ||
      user.permissions?.some(p => p === '*:*:*' || p === 'ingest:quote:cost-run:execute')
    return { user: user.userId, unit: user.businessUnitType, ids: allowed ? items() : [] }
  }, async ({ ids }, _, onCleanup) => {
    byItem.value = {}
    let stale = false
    onCleanup(() => { stale = true })
    const unique = [...new Set(ids.filter(Boolean))]
    const result = {}
    try {
      for (let i = 0; i < unique.length; i += 200) {
        const files = await fetchTechnicalBomOriginals(unique.slice(i, i + 200))
        if (stale) return
        for (const file of files) (result[file.itemId] ||= []).push(file)
      }
      byItem.value = result
    } catch (error) {
      if (!stale) ElMessage.warning(error?.message || 'BOM 原表清单读取失败，请刷新后重试')
    }
  }, { immediate: true })
  return byItem
}
