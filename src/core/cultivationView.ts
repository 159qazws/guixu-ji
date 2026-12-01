import { baseCultPerSec } from './formulas'
import { usePlayer } from '@/stores/player'
import { useCultivation } from '@/stores/cultivation'
import { useResources } from '@/stores/resources'
import { cultivationMultiplier } from './statsCalc'
import { DAO_FRUIT_CULT_BONUS } from '@/data/constants'

// 修行速度「来路」:面板上最常盯的数,必须就地摊开 —— 基础 × (1 + 各来源)。
// 与人物页属性明细同源,不另起一套口径。

export interface CultSource { name: string; value: number }

export interface CultBreakdown {
  base: number
  multiplier: number
  total: number
  sources: CultSource[]
  /** 灵气丰盈等非 mods 来源的说明行 */
  notes: string[]
}

export function cultBreakdown(): CultBreakdown {
  const player = usePlayer()
  const res = useResources()
  const mods = player.finalStats.mods as Record<string, number>

  const base = baseCultPerSec(player.major, player.sub)
  const sources: CultSource[] = []
  const notes: string[] = []

  // 灵根
  const ling = player.linggen.growthMult - 1
  if (ling) sources.push({ name: `灵根·${player.linggen.gradeName}`, value: ling })

  // 面板词条(功法/丹药/洞府灵脉/天赋/称号/器魂/卦象/师承)
  for (const row of player.finalStats.breakdown) {
    if (row.key !== 'cultivationSpeed') continue
    if (row.value === 0) continue
    sources.push({ name: row.source, value: row.value })
  }

  // 道果(跨世复利)
  const fruit = player.reincarnation.daoFruit * DAO_FRUIT_CULT_BONUS
  if (fruit) sources.push({ name: `道果 ×${player.reincarnation.daoFruit}`, value: fruit })

  // 灵气丰盈:近满时 +10%(非词条,故单列说明)
  if (res.qiRatio > 0.9) {
    sources.push({ name: '灵气丰盈', value: 0.1 })
    notes.push('灵气近满时静坐更快(+10%)')
  }

  const multiplier = cultivationMultiplier(player.finalStats.mods)
  void mods
  return {
    base,
    multiplier,
    total: player.cultPerSec,
    sources: sources.sort((a, b) => b.value - a.value),
    notes
  }
}

// ---------- 灵气疗伤 ----------

/** 疗伤代价随境界指数增长:低境便宜,高境不该靠它续命 */
export const REPAIR_COST_PER_HP = 0.04
export const REPAIR_MIN_PCT = 0.05

export interface RepairInfo {
  injured: boolean
  needQi: number
  canAfford: boolean
}

/** 以灵气疗伤:把「受伤」状态洗掉,代价是一笔灵气 */
export function repairInfo(): RepairInfo {
  const player = usePlayer()
  const res = useResources()
  const injured = (player.finalStats.mods.cultivationSpeed ?? 0) < 0
  const needQi = Math.ceil(player.qiCapValue * REPAIR_COST_PER_HP * (1 + player.major * 0.15))
  return { injured, needQi, canAfford: res.qi >= needQi }
}

export function repairWithQi(): { ok: boolean; reason: string } {
  const player = usePlayer()
  const res = useResources()
  const info = repairInfo()
  if (!info.injured) return { ok: false, reason: '并无道伤' }
  if (!info.canAfford) return { ok: false, reason: '灵气不足' }
  res.spendQi(info.needQi)
  // 洗掉负面状态(道伤/中毒)
  const cult = useCultivation()
  cult.clearNegativeBuffs()
  void player
  return { ok: true, reason: '' }
}

