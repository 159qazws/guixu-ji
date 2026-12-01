import type { StatMods } from '@/types'
import type { GNum } from '@/utils/gnum'
import { stoneByTier } from './formulas'
import {
  GUBAO, GUBAO_REFINE_MAX, GUBAO_SETS, gubaoDef, gubaoInSet, gubaoSetDef,
  type GubaoDef
} from '@/data/gubao'

// 古宝的**唯一出口**(纯函数)。
//
// 定位:本体(含养炼放大)+ 额外属性 + 套装档「怎么算」只在这里算一遍 —— 不碰 store。
// store 只负责组装输入(owned 养炼账 / equipped 供奉位),core 负责把词条合出来;
// 结果经 player 的注入位进面板(与器魂/法宝/同游同一注入手法),不新开第二条注入路径。

/** 养炼账:古宝 id -> 层数(0~GUBAO_REFINE_MAX) */
export type GubaoRefineMap = Record<string, number>

/** 面板输入 */
export interface GubaoInputs {
  /** 已收集的宝 id */
  owned: readonly string[]
  /** 供奉位上的宝 id(仅这些计入面板) */
  equipped: readonly string[]
  /** 各宝的养炼层数 */
  refine: GubaoRefineMap
}

/**
 * 本体词条随养炼放大:每层 +15%,封顶 GUBAO_REFINE_MAX 层。
 * 只是让「同一个本体」越养越实在,不是新开一条成长曲线。
 */
export function gubaoRefineScale(refine: number): number {
  const r = Math.max(0, Math.min(GUBAO_REFINE_MAX, Math.floor(refine) || 0))
  return 1 + 0.15 * r
}

/** 升到下一层的养炼价:走灵石唯一尺度 stoneByTier(阶随层数走,越养越贵) */
export function gubaoRefineCost(def: GubaoDef, fromRefine: number): GNum {
  const from = Math.max(0, Math.min(GUBAO_REFINE_MAX - 1, Math.floor(fromRefine) || 0))
  return stoneByTier(def.fromTier + from, 80)
}

/** 能否再养:已到顶则否(未知 id 亦否) */
export function canRefineGubao(id: string, refine: GubaoRefineMap): boolean {
  const def = gubaoDef(id)
  if (!def) return false
  return (Math.floor(refine[id] ?? 0) || 0) < GUBAO_REFINE_MAX
}

/** 把一部的本体 + 额外属性(够层即解锁)合出来(不含套装) */
export function gubaoItemMods(def: GubaoDef, refine: number): StatMods {
  const scale = gubaoRefineScale(refine)
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(def.base)) out[k] = (out[k] ?? 0) + (v as number) * scale
  const r = Math.max(0, Math.floor(refine) || 0)
  if (r >= def.extraAt) {
    for (const [k, v] of Object.entries(def.extra)) out[k] = (out[k] ?? 0) + (v as number)
  }
  return out
}

/**
 * 一套古宝的激活档:统计**供奉位**上同套件数,够档即给(2/4 可叠加)。
 * 只算供奉位 —— 收在库里不计数(与装备套装「未穿戴不计数」同一条纪律)。
 */
export function gubaoSetBonusOf(equipped: readonly string[], setId: string): StatMods {
  const eqSet = new Set(Array.isArray(equipped) ? equipped : [])
  const count = gubaoInSet(setId).filter((g) => eqSet.has(g.id)).length
  const out: Record<string, number> = {}
  const def = gubaoSetDef(setId)
  if (!def) return out
  for (const tier of def.tiers) {
    if (count < tier.need) continue
    for (const [k, v] of Object.entries(tier.mods)) out[k] = (out[k] ?? 0) + (v as number)
  }
  return out
}

/**
 * 古宝合计词条(**唯一结算口径**):
 *   供奉位上的每一件 → 本体×养炼 + 额外属性;再叠加各套的激活档。
 * 返回的 mods 经 player 注入位并入 finalStats;战斗侧不另算。
 */
export function gubaoModsOf(input: GubaoInputs): StatMods {
  const out: Record<string, number> = {}
  const eq = Array.isArray(input.equipped) ? input.equipped : []
  for (const id of eq) {
    const def = gubaoDef(id)
    if (!def) continue
    const mods = gubaoItemMods(def, input.refine?.[id] ?? 0)
    for (const [k, v] of Object.entries(mods)) out[k] = (out[k] ?? 0) + (v as number)
  }
  for (const set of GUBAO_SETS) {
    for (const [k, v] of Object.entries(gubaoSetBonusOf(eq, set.id))) out[k] = (out[k] ?? 0) + (v as number)
  }
  return out
}

/** UI 行:每套的收集 / 供奉进度与逐档亮灭 */
export interface GubaoSetRow {
  def: ReturnType<typeof gubaoSetDef> & object
  collected: number
  equipped: number
  total: number
  tierActive: boolean[]
}

export function gubaoSetRows(input: GubaoInputs): GubaoSetRow[] {
  const owned = new Set(Array.isArray(input.owned) ? input.owned : [])
  const eq = new Set(Array.isArray(input.equipped) ? input.equipped : [])
  return GUBAO_SETS.map((def) => {
    const members = gubaoInSet(def.id)
    const collected = members.filter((g) => owned.has(g.id)).length
    const equipped = members.filter((g) => eq.has(g.id)).length
    return {
      def,
      collected,
      equipped,
      total: members.length,
      tierActive: def.tiers.map((t) => equipped >= t.need)
    }
  })
}

/** 全表 id(供 sanitize 自愈) */
export const ALL_GUBAO_IDS: readonly string[] = GUBAO.map((g) => g.id)
