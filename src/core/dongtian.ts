import type { StatMods } from '@/types'
import type { GNum } from '@/utils/gnum'
import { stoneByTier } from './formulas'
import { DONGTIAN, DONGTIAN_SLOT_MAX, dongtianDef, type DongtianDef } from '@/data/dongtian'

// 洞天福地的**唯一出口**(纯函数)。
//
// 定位:开辟价与合计词条「怎么算」只在这里算一遍 —— 不碰 store。
// store 只组装输入(owned 已开辟 / housed 已安府),core 负责把词条合出来;
// 结果经 player 注入位进面板(与器魂/法宝/古宝/神台/时装/心愿同一注入手法)。

export { DONGTIAN_SLOT_MAX }

export interface DongtianInputs {
  /** 已开辟的洞天 id */
  owned: readonly string[]
  /** 已安入府中的洞天 id(仅这些计入面板) */
  housed: readonly string[]
}

/** 开辟价:走灵石唯一尺度 stoneByTier(门槛越高越贵) */
export function dongtianCost(def: DongtianDef): GNum {
  return stoneByTier(def.reqMajor + 1, def.costN)
}

/**
 * 洞天合计词条(**唯一结算口径**):
 *   只算**已安入府中**的洞天;开辟了不安一分不给。安入数夹到 DONGTIAN_SLOT_MAX。
 * 返回的 mods 经 player 注入位并入 finalStats;战斗侧不另算。
 */
export function dongtianModsOf(input: DongtianInputs): StatMods {
  const out: Record<string, number> = {}
  const housed = housedOf(input)
  for (const id of housed) {
    const def = dongtianDef(id)
    if (!def) continue
    for (const [k, v] of Object.entries(def.mods)) out[k] = (out[k] ?? 0) + (v as number)
  }
  return out
}

/** 归一「安府清单」:只留真实 id、去重、且不超府位上限。与 sanitize 共用这一处判定。 */
export function housedOf(input: DongtianInputs): string[] {
  const housed = Array.isArray(input.housed) ? input.housed : []
  const seen = new Set<string>()
  const out: string[] = []
  for (const id of housed) {
    if (!dongtianDef(id) || seen.has(id)) continue
    seen.add(id)
    out.push(id)
    if (out.length >= DONGTIAN_SLOT_MAX) break
  }
  return out
}

/** UI:一洞一行 —— 开没开辟、安没安府 */
export interface DongtianRow {
  def: DongtianDef
  owned: boolean
  housed: boolean
}

export function dongtianRows(input: DongtianInputs): DongtianRow[] {
  const owned = new Set(Array.isArray(input.owned) ? input.owned : [])
  const housed = new Set(housedOf(input))
  return DONGTIAN.map((def) => ({ def, owned: owned.has(def.id), housed: housed.has(def.id) }))
}

/** 全表 id(供 sanitize 自愈) */
export const ALL_DONGTIAN_IDS: readonly string[] = DONGTIAN.map((d) => d.id)
