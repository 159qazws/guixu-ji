import type { RegionDef } from '@/types'
import { EXPLORE_SESSION_SEC } from '@/data/constants'
import { personalityEffects } from '@/data/pets'

// 历练相关的纯派生:危险系数与会话剩余时长。
// 原先内嵌在 core/exploration.ts(那个文件反向依赖 store),这里抽出纯部分,
// 使 core/settle 的离线结算能在无 Pinia 环境下复用同一套公式。

/** 灵兽性格修正后的危险系数:谨慎者遇险更浅,性烈者更深 */
export function dangerFactorFor(region: RegionDef, petId: string | undefined): number {
  const pet = personalityEffects(petId)
  // 0.12 → 0.05:实测这条系数极其敏感 —— 同一套满装下,
  // dangerMult 1.0 → 胜率 100%,1.2 → 8%,1.4 → 0%。
  // 危险度该是「更难」的梯度,不是「打不过」的开关;降到 0.05 后 danger 5 为 1.25 倍。
  return (1 + region.danger * 0.05) * pet.dangerMult
}

/** 会话剩余秒数(1 小时 - 已用);<=0 表示应结算。入参为会话起点,纯函数 */
export function sessionRemainingFrom(startedAt: number, now: number): number {
  return Math.max(0, EXPLORE_SESSION_SEC - (now - startedAt) / 1000)
}
