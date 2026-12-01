import type { StatMods } from '@/types'
import type { GNum } from '@/utils/gnum'
import { stoneByTier } from './formulas'
import {
  SHIZHUANG, SHIZHUANG_SLOTS, shizhuangDef, shizhuangInSlot, shizhuangSlotDef,
  type ShizhuangDef
} from '@/data/shizhuang'

// 时装外观的**唯一出口**(纯函数)。
//
// 定位:穿戴账「怎么算」只在这里算一遍 —— 不碰 store。
// store 只组装输入(owned 已添置 / worn 各槽在穿的),core 负责把词条合出来;
// 结果经 player 注入位进面板(与器魂/法宝/古宝/神台同一注入手法),不新开第二条注入路径。

/** 可同时穿戴的件数 = 槽位数(每槽一件) */
export const SHIZHUANG_SLOT_MAX = SHIZHUANG_SLOTS.length

/** 面板输入 */
export interface ShizhuangInputs {
  /** 已添置的外观 id */
  owned: readonly string[]
  /** 各槽在穿的外观 id(仅这些计入面板) */
  worn: readonly string[]
}

/** 添置价:走灵石唯一尺度 stoneByTier(门槛越高越贵)—— 灵石的一条真出口 */
export function shizhuangCost(def: ShizhuangDef): GNum {
  return stoneByTier(def.reqMajor + 1, 150)
}

/**
 * 时装合计词条(**唯一结算口径**):
 *   只算各槽在穿的那一件的本体词条;同槽多穿只留一件(见 sanitize 与 wornOf)。
 * 返回的 mods 经 player 注入位并入 finalStats;战斗侧不另算。
 */
export function shizhuangModsOf(input: ShizhuangInputs): StatMods {
  const out: Record<string, number> = {}
  for (const id of wornOf(input)) {
    const def = shizhuangDef(id)
    if (!def) continue
    for (const [k, v] of Object.entries(def.base)) out[k] = (out[k] ?? 0) + (v as number)
  }
  return out
}

/**
 * 归一「在穿清单」:只留真实 id、去重、且**同槽只留最后一件**。
 * 面板计数与 sanitize 共用这一处判定,不存在第二套口径。
 */
export function wornOf(input: ShizhuangInputs): string[] {
  const worn = Array.isArray(input.worn) ? input.worn : []
  const bySlot = new Map<string, string>()
  for (const id of worn) {
    const def = shizhuangDef(id)
    if (!def) continue
    bySlot.set(def.slot, id)   // 同槽后者覆盖前者
  }
  return [...bySlot.values()]
}

/** UI:一槽一行 —— 本槽在穿哪件、有哪些可换 */
export interface ShizhuangSlotRow {
  slot: { id: string; name: string }
  wornId: string
  wornName: string
  items: { def: ShizhuangDef; owned: boolean; on: boolean }[]
}

export function shizhuangRows(input: ShizhuangInputs): ShizhuangSlotRow[] {
  const owned = new Set(Array.isArray(input.owned) ? input.owned : [])
  const on = new Set(wornOf(input))
  const wornIdOf = (slotId: string) => [...on].find((id) => shizhuangDef(id)?.slot === slotId) ?? ''
  return SHIZHUANG_SLOTS.map((slot) => {
    const wornId = wornIdOf(slot.id)
    return {
      slot,
      wornId,
      wornName: shizhuangDef(wornId)?.name ?? '未着',
      items: shizhuangInSlot(slot.id).map((def) => ({
        def, owned: owned.has(def.id), on: on.has(def.id)
      }))
    }
  })
}

/** 全表 id(供 sanitize 自愈) */
export const ALL_SHIZHUANG_IDS: readonly string[] = SHIZHUANG.map((s) => s.id)

/** 槽位存在性(供 store 校验) */
export function isShizhuangSlot(id: string): boolean {
  return !!shizhuangSlotDef(id)
}
