// 福猪储蓄(§17「金猪送福」的单机无氪化改造)。
//
// 原作「金猪送福」是充值/掉落型活动:掉金猪 → 兑换前期刚需(霓光纱/逐风心决)。
// 本项目单机无氪、不接真钱,故改造为**储蓄型**:玩家日常产出的**一小撮**(很低的比例)
// 自动存进一只福猪,存满一档即可开启取回,并额外获赠一成至二成半。
//
// 数值纪律(不许破坏经济):
//   · 存入比例 PIG_DEPOSIT_RATE 刻意压低(3%),且每日存入有硬上限 PIG_DAILY_CAP_N;
//     上限到顶即不再累积 —— 这是「限时活动不是常驻通胀源」的闸。
//   · 一切石量走 stoneByTier 唯一成长尺(与坊市/秘境/塔同尺),不在此另立曲线。
//   · 赠送只按**存满那一档本金**的一成~二成半计,本金有上限 → 赠送自然有上限。
// 本文件只放纯函数与常量,store 动作在 stores/activities.ts。

import { gnValue, type GNum } from '@/utils/gnum'
import { stoneByTier } from './formulas'

/** 日常产出的存入比例:3% —— 取「一小撮」,不夺主线产出的主体 */
export const PIG_DEPOSIT_RATE = 0.03

/** 每日存入上限(n 单位,经 stoneByTier 折算):到顶即不再涨,防无限膨胀 */
export const PIG_DAILY_CAP_N = 40

/** 分档:陶猪 → 铜猪 → 金猪,门槛越高赠送越厚 */
export interface PigStageDef {
  id: number
  name: string
  /** 存满该档需要的点数(n 单位) */
  needN: number
  /** 开启时按本金的额外赠送比例 */
  bonusRate: number
}

export const PIG_STAGES: readonly PigStageDef[] = [
  { id: 1, name: '陶猪', needN: 12, bonusRate: 0.10 },
  { id: 2, name: '铜猪', needN: 40, bonusRate: 0.15 },
  { id: 3, name: '金猪', needN: 100, bonusRate: 0.25 }
]

/**
 * 由「自上次结算以来新增的灵石(绝对石量)」折出可存入的 n 点数(未计当日上限)。
 * n 是全项目跨阶统一的收益单位:灵石 / stoneByTier(tier,1) = n,故存入点数不随复利漂移。
 */
export function pigDepositN(earnedStone: number, tier: number): number {
  const unit = gnValue(stoneByTier(Math.max(1, Math.floor(tier)), 1))
  if (!(unit > 0) || !(earnedStone > 0)) return 0
  return Math.max(0, Math.floor((earnedStone / unit) * PIG_DEPOSIT_RATE))
}

/** 套上当日上限后,真正可存的点数(到顶给 0) */
export function pigAllowedN(earnedStone: number, tier: number, depositedTodayN: number): number {
  const room = Math.max(0, PIG_DAILY_CAP_N - Math.max(0, Math.floor(depositedTodayN)))
  return Math.min(pigDepositN(earnedStone, tier), room)
}

/** n 点数 → 本阶石量 */
export function pigStoneOfN(tier: number, n: number): GNum {
  return n > 0 ? stoneByTier(Math.max(1, Math.floor(tier)), n) : { m: 0, e: 0 }
}

/** 当前已存满的最高档位序号(0 = 尚未存满任何一档) */
export function pigStageOf(savedN: number): number {
  let idx = 0
  for (let i = 0; i < PIG_STAGES.length; i++) {
    if (savedN >= PIG_STAGES[i].needN) idx = i + 1
  }
  return idx
}

/**
 * 开启第 stage 档(1-based):取出本金 + 额外赠送。
 * 返回本金点数、赠送点数与折算到本阶的石量;档位非法给 null。
 */
export function pigOpenReward(stage: number, tier: number): { principalN: number; bonusN: number; stone: GNum } | null {
  const def = PIG_STAGES[Math.floor(stage) - 1]
  if (!def) return null
  const bonusN = Math.max(1, Math.round(def.needN * def.bonusRate))
  return { principalN: def.needN, bonusN, stone: pigStoneOfN(tier, def.needN + bonusN) }
}
