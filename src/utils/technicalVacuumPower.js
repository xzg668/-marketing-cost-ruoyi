// 辅料按完整型号确认用电。旧版已分派的焊料草稿沿用同样的输入校验。
export function vacuumFields(vacuum) {
  if (!['YES', 'NO'].includes(vacuum?.choice)) throw new Error('请选择是否需要真空炉用电')
  if (vacuum.choice === 'NO') return { vacuumChoice: 'NO' }
  const count = String(vacuum.quantity || '').trim()
  if (!/^\d+$/.test(count) || Number(count) < 1 || Number(count) > 2147483647) {
    throw new Error('满炉摆放总数量 N 必须为正整数，且不超过 2147483647')
  }
  return { vacuumChoice: 'YES', vacuumQuantity: Number(count) }
}
