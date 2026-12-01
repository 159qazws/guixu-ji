// 等级经验曲线 —— 规格书 §4.3(上限 155 级)+ §22(1–155 级经验曲线自配平)。
// 拟合口径:指数曲线,终点约束 = 「155 级 + 每日打怪 3000 次恰好到顶」(§22)。
// 实现:以每级权重 w(lv)=r^(lv-1) 归一化到总经验 = 每日上限 × 单场经验参考值,故终点约束由构造保证。

import { DAILY_BATTLE_CAP } from './battleConst'

/** §4.3 等级上限 */
export const LV_MAX = 155
/** 单场挂机经验参考值(供「3000 次到顶」的终点约束用) */
export const EXP_PER_BATTLE_REF = 200
/** 曲线底数:每级经验 ≈ ×1.05 递增(指数拟合) */
export const LV_GROWTH = 1.05

/** 终点总经验 = 每日打怪 3000 次 × 单场经验参考值(§22 终点约束) */
const TOTAL_TO_CAP = DAILY_BATTLE_CAP * EXP_PER_BATTLE_REF

/** 每级权重 w(lv) = r^(lv-1),按总和归一化。
 *  注意:到 155 级只需 1→154 级的累计经验(155 级本身不再升级),故只拟合 154 段。 */
const LEVELS_WITH_EXP = LV_MAX - 1
const WEIGHTS: number[] = Array.from({ length: LEVELS_WITH_EXP }, (_, i) => LV_GROWTH ** i)
const SUM_WEIGHTS = WEIGHTS.reduce((s, w) => s + w, 0)

/** 精确份额:指数拟合结果(非整数) */
const EXACT = WEIGHTS.map((w) => (TOTAL_TO_CAP * w) / SUM_WEIGHTS)

/**
 * 取整用「最大余数法」分配:先下取整,再把剩余的整数单位补给余数最大者。
 * 这样 Σ expToNext(1..154) 精确等于终点总经验(§22「3000 次恰好到顶」),
 * 单纯四舍五入会因逐级累积误差偏离终点 4% 以上。
 */
const EXP_TABLE: number[] = (() => {
  const table = EXACT.map((v) => Math.floor(v))
  const remainder = TOTAL_TO_CAP - table.reduce((s, v) => s + v, 0)
  const byFrac = EXACT.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac)
  for (let k = 0; k < remainder; k++) table[byFrac[k % byFrac.length].i] += 1
  table.push(0) // 155 级为满级,无下一级经验
  return table
})()

/** 从 level 升到 level+1 所需经验(满级返回 0) */
export function expToNext(level: number): number {
  if (level < 1 || level >= LV_MAX) return 0
  return EXP_TABLE[level - 1]
}

/** 从 1 级累计到 level 级所需总经验 */
export function totalExpTo(level: number): number {
  const top = Math.min(Math.max(level, 1), LV_MAX)
  let sum = 0
  for (let lv = 1; lv < top; lv++) sum += expToNext(lv)
  return sum
}
