// 灵兽远征:把闲置的兽派出去走一趟,回来时背篓是满的。
//
// 纪律:
//   · 远征只产材料 / 灵石 / 兽卵,**不产任何战斗属性** —— 加成路径仍只有 petMods 一条;
//   · 灵石不另立曲线,一律走既有的 stoneByTier;
//   · 同时只容一队在外 —— 再多一队,「谁在看家」就说不清了;
//   · 池里的材料 id 必须真实存在(可达性用例逐条验)。

import { MATERIALS } from './materials'
import { PET_EGG_MATERIAL_ID } from './petSource'
import { stoneByTier } from '@/core/formulas'
import type { RandomService } from '@/utils/random'
import type { GNum } from '@/utils/gnum'

export interface ExpeditionDef {
  id: string
  name: string
  desc: string
  /** 时长(小时) */
  hours: number
  /** 可带的兽数 */
  slots: number
  /** 开启所需大境界 */
  minMajor: number
  /** 灵石尺度阶(走 stoneByTier) */
  stoneTier: number
  /** 基础灵石份数 */
  baseStone: number
  /** 基础材料件数 */
  baseDrops: number
  /** 材料池:必须是 MATERIALS 里真实存在的 id */
  pool: string[]
  /** 基础兽卵概率(0 = 不出卵) */
  eggChance: number
}

export const PET_EXPEDITIONS: ExpeditionDef[] = [
  {
    id: 'pe_hill', name: '近山采药',
    desc: '就在山背后。两天一夜,够它们把背篓装满。',
    hours: 2, slots: 2, minMajor: 1, stoneTier: 1, baseStone: 3, baseDrops: 2,
    pool: ['m_herb_common', 'm_spirit_sand', 'm_herb_blood'], eggChance: 0
  },
  {
    id: 'pe_ridge', name: '远岭寻矿',
    desc: '翻过两道岭。回来时,爪子上都带着铁锈味。',
    hours: 4, slots: 3, minMajor: 3, stoneTier: 3, baseStone: 6, baseDrops: 3,
    pool: ['m_ore_cloud', 'm_ore_blood', 'm_herb_moon', 'm_ore_star'], eggChance: 0.08
  },
  {
    id: 'pe_abyss', name: '幽渊探秘',
    desc: '渊底没有风。它们回来时,谁都不肯先开口。',
    hours: 8, slots: 3, minMajor: 6, stoneTier: 5, baseStone: 9, baseDrops: 4,
    pool: ['m_ore_dark', 'm_ore_void', 'm_herb_soul', 'm_beast_core'], eggChance: 0.18
  }
]

export function expeditionDef(id: string): ExpeditionDef | undefined {
  return PET_EXPEDITIONS.find((e) => e.id === id)
}

/** 在外的一队:只存「谁、去哪、何时回」,奖励在领取时才掷 */
export interface PetExpedition {
  defId: string
  petIds: string[]
  startAt: number
  endsAt: number
}

/** 一只兽对远征的贡献:品阶 + 升格 + 修行层数,三项都取自既有养成读数 */
export interface ExpeditionPet {
  quality: number
  rank: number
  level: number
}

export function expeditionBonus(pets: readonly ExpeditionPet[]): number {
  let sum = 0
  for (const p of pets) {
    const q = Math.max(1, Math.min(3, Math.floor(p.quality) || 1))
    const rank = Math.max(0, Math.floor(p.rank) || 0)
    const level = Math.max(0, Math.floor(p.level) || 0)
    sum += q + rank * 2 + Math.floor(level / 5)
  }
  return sum
}

/** 兽卵概率随队伍贡献缓涨,封顶 60%(不给「必出」的错觉) */
export function expeditionEggChance(def: ExpeditionDef, bonus: number): number {
  if (def.eggChance <= 0) return 0
  return Math.min(0.6, def.eggChance + Math.max(0, bonus) * 0.01)
}

export interface ExpeditionReward {
  materials: Record<string, number>
  stone: GNum
  egg: boolean
}

/**
 * 掷一次远征奖励。纯函数,rng 由调用方注入 —— 与战斗/渡劫同一条随机纪律。
 * 材料件数 = 基础件数 + 队伍贡献/4;灵石 = stoneByTier(阶, 基础份数 + 贡献)。
 */
export function rollExpedition(
  def: ExpeditionDef, pets: readonly ExpeditionPet[], rng: RandomService
): ExpeditionReward {
  const bonus = expeditionBonus(pets)
  const drops = def.baseDrops + Math.floor(bonus / 4)
  const materials: Record<string, number> = {}
  for (let i = 0; i < drops; i++) {
    const id = rng.pick(def.pool)
    materials[id] = (materials[id] ?? 0) + 1
  }
  const egg = def.eggChance > 0 && rng.chance(expeditionEggChance(def, bonus))
  if (egg) materials[PET_EGG_MATERIAL_ID] = (materials[PET_EGG_MATERIAL_ID] ?? 0) + 1
  return { materials, stone: stoneByTier(def.stoneTier, def.baseStone + bonus), egg }
}

/** 材料池自检:返回不存在的 id(空数组 = 全对得上) */
export function auditExpeditionPools(): string[] {
  const known = new Set(MATERIALS.map((m) => m.id))
  const bad: string[] = []
  for (const def of PET_EXPEDITIONS) {
    if (def.pool.length === 0) bad.push(`${def.id} 材料池为空`)
    for (const id of def.pool) if (!known.has(id)) bad.push(`${def.id} 的材料 ${id} 不存在`)
  }
  return bad
}
