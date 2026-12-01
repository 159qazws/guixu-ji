import type { StatMods } from '@/types'
import type { GNum } from '@/utils/gnum'
import { stoneByTier } from './formulas'
import { XUYUAN, xuYuanDef, type XuYuanDef } from '@/data/xuYuan'

// 心愿的**唯一出口**(纯函数)。
//
// 定位:许愿价、达成判定、还愿词条的合计「怎么算」只在这里算一遍 —— 不碰 store。
// store 只组装输入(wished 已许 / fulfilled 已还愿),core 负责把词条合出来;
// 结果经 player 注入位进面板(与器魂/法宝/古宝/神台/时装同一注入手法)。

/** 许愿价:走灵石唯一尺度 stoneByTier(tier=2 的中段尺度)—— 灵石的一条真出口 */
export function xuYuanCost(def: XuYuanDef): GNum {
  return stoneByTier(2, def.costN)
}

/** 计数快照(来自 game.counters) */
export type XuYuanCounters = Record<string, number>

/** 某个愿是否已达成条件 */
export function xuYuanDone(def: XuYuanDef, counters: XuYuanCounters): boolean {
  const cur = counters?.[def.counter] ?? 0
  return Number.isFinite(cur) && cur >= def.target
}

/** 达成进度(供界面展示:0~target 与比值) */
export function xuYuanProgress(def: XuYuanDef, counters: XuYuanCounters): { cur: number; target: number; ratio: number } {
  const raw = counters?.[def.counter] ?? 0
  const cur = Math.max(0, Math.min(def.target, Number.isFinite(raw) ? raw : 0))
  return { cur, target: def.target, ratio: def.target > 0 ? cur / def.target : 1 }
}

/**
 * 心愿合计词条(**唯一结算口径**):
 *   只算**已还愿**的那些愿的 rewardMods;许了愿未还愿一分不给。
 * 返回的 mods 经 player 注入位并入 finalStats;战斗侧不另算。
 */
export function xuYuanModsOf(fulfilled: readonly string[]): StatMods {
  const out: Record<string, number> = {}
  for (const id of Array.isArray(fulfilled) ? fulfilled : []) {
    const def = xuYuanDef(id)
    if (!def) continue
    for (const [k, v] of Object.entries(def.rewardMods)) out[k] = (out[k] ?? 0) + (v as number)
  }
  return out
}

/** UI:一愿一行 —— 许没许、达没达成、还没还愿 */
export interface XuYuanRow {
  def: XuYuanDef
  wished: boolean
  fulfilled: boolean
  done: boolean
  cur: number
  ratio: number
}

export function xuYuanRows(
  counters: XuYuanCounters,
  wished: readonly string[],
  fulfilled: readonly string[]
): XuYuanRow[] {
  const w = new Set(Array.isArray(wished) ? wished : [])
  const f = new Set(Array.isArray(fulfilled) ? fulfilled : [])
  return XUYUAN.map((def) => {
    const p = xuYuanProgress(def, counters)
    return {
      def,
      wished: w.has(def.id),
      fulfilled: f.has(def.id),
      done: xuYuanDone(def, counters),
      cur: p.cur,
      ratio: p.ratio
    }
  })
}

/** 全表 id(供 sanitize 自愈) */
export const ALL_XUYUAN_IDS: readonly string[] = XUYUAN.map((x) => x.id)
