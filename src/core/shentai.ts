import type { StatMods } from '@/types'
import type { GNum } from '@/utils/gnum'
import { stoneByTier } from './formulas'
import {
  SHENTAI_COMBOS, SHENTAI_SLOT_MAX, SHENTONG, shentongDef, type ShentongDef
} from '@/data/shentai'

// 神台·神通的**唯一出口**(纯函数)。
//
// 定位:神通本体(含升级)+ 组合档「怎么算」只在这里算一遍 —— 不碰 store。
// store 只组装输入(owned 升级账 / placed 台位),core 负责把词条合出来;
// 结果经 player 注入位进面板(与器魂/法宝/古宝同一注入手法),不新开第二条注入路径。

/** 升级账:神通 id -> 级数(0~maxLevel) */
export type ShentongLevelMap = Record<string, number>

export interface ShentaiInputs {
  /** 已收集的神通 id */
  owned: readonly string[]
  /** 台上安着的神通 id(仅这些计入面板) */
  placed: readonly string[]
  /** 各神通的级数 */
  levels: ShentongLevelMap
}

/** 能否再升:未知 id / 已封顶均否 */
export function canUpgradeShentong(id: string, levels: ShentongLevelMap): boolean {
  const def = shentongDef(id)
  if (!def) return false
  const lv = Math.floor(levels[id] ?? 0) || 0
  return lv < def.maxLevel
}

/** 升下一级的价:走灵石唯一尺度 stoneByTier(越升越贵) */
export function shentongUpgradeCost(def: ShentongDef, fromLevel: number): GNum {
  const from = Math.max(0, Math.min(def.maxLevel - 1, Math.floor(fromLevel) || 0))
  return stoneByTier(def.fromTier + from, 60)
}

/** 一门神通的词条:本体 + 每级叠加(级数夹到 [0, maxLevel]) */
export function shentongItemMods(def: ShentongDef, level: number): StatMods {
  const lv = Math.max(0, Math.min(def.maxLevel, Math.floor(level) || 0))
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(def.base)) out[k] = (out[k] ?? 0) + (v as number)
  for (const [k, v] of Object.entries(def.perLevel)) out[k] = (out[k] ?? 0) + (v as number) * lv
  return out
}

/** 台上凑齐的组合档(按台位上的神通集合判定,可多组并存) */
export function shentaiComboMods(placed: readonly string[]): StatMods {
  const on = new Set(Array.isArray(placed) ? placed : [])
  const out: Record<string, number> = {}
  for (const c of SHENTAI_COMBOS) {
    if (!c.members.every((m) => on.has(m))) continue
    for (const [k, v] of Object.entries(c.mods)) out[k] = (out[k] ?? 0) + (v as number)
  }
  return out
}

/**
 * 神台合计词条(**唯一结算口径**):
 *   台上每一门 → 本体 + 每级;再叠加各组「组合」档。
 * 返回的 mods 经 player 注入位并入 finalStats;战斗侧不另算。
 */
export function shentaiModsOf(input: ShentaiInputs): StatMods {
  const out: Record<string, number> = {}
  const placed = Array.isArray(input.placed) ? input.placed : []
  for (const id of placed) {
    const def = shentongDef(id)
    if (!def) continue
    for (const [k, v] of Object.entries(shentongItemMods(def, input.levels?.[id] ?? 0))) {
      out[k] = (out[k] ?? 0) + (v as number)
    }
  }
  for (const [k, v] of Object.entries(shentaiComboMods(placed))) out[k] = (out[k] ?? 0) + (v as number)
  return out
}

/** UI:一条组合的达成情况 */
export interface ShentaiComboRow {
  id: string
  name: string
  members: string[]
  active: boolean
  mods: StatMods
  lore: string
}

export function shentaiComboRows(placed: readonly string[]): ShentaiComboRow[] {
  const on = new Set(Array.isArray(placed) ? placed : [])
  return SHENTAI_COMBOS.map((c) => ({
    id: c.id, name: c.name, members: c.members, lore: c.lore, mods: c.mods,
    active: c.members.every((m) => on.has(m))
  }))
}

/** 全表 id(供 sanitize 自愈) */
export const ALL_SHENTONG_IDS: readonly string[] = SHENTONG.map((s) => s.id)
/** 台位上限透出(界面用) */
export const SHENTAI_SLOTS = SHENTAI_SLOT_MAX
