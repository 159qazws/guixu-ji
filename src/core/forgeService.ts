// 炼器炉:灵材谱「炼器」门类的唯一消耗出口(纯函数层)。
//
// 设计口径与坊市/灵田同一把尺 —— 矿石品阶到装备阶的换算直接取 fieldRankAt 的反推,
// 石耗走 stoneByTier,不在此另造第二条曲线。真正扣料/发货在 stores/inventory.forge。

import type { GNum } from '@/utils/gnum'
import { MATERIALS, type MaterialDef } from '@/data/materials'
import { FORGE_ORE_QTY, FORGE_STONE_N } from '@/data/constants'
import { stoneByTier } from './formulas'

/**
 * 矿石品阶 → 可锻装备阶。
 *
 * fieldRankAt(tier) = min(5, 1 + floor(tier/2)),即 t1→1、t2→2、t4→3、t6→4、t8→5。
 * 这里取其反推:rank1→t1、rank2→t2、rank3→t4、rank4→t6、rank5→t8 ——
 * 与坊市紧俏货 hotHomeTier 同一套换算,三处口径一致,不各算各的。
 */
export function forgeTierOf(rank: number): number {
  const r = Math.max(1, Math.floor(rank))
  return r <= 1 ? 1 : r * 2 - 2
}

/** 可入炉的矿石:灵材谱里 use='炼器' 的那一批 */
export function forgeableOres(): MaterialDef[] {
  return MATERIALS.filter((m) => m.use === '炼器')
}

/** 单炉耗矿石枚数 */
export function forgeOreQty(): number {
  return FORGE_ORE_QTY
}

/** 单炉灵石成本(按该矿石品阶对应的装备阶定价) */
export function forgeStoneCost(rank: number): GNum {
  return stoneByTier(forgeTierOf(rank), FORGE_STONE_N)
}
