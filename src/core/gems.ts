import type { EquipmentInstance, StatMods } from '@/types'
import {
  GEM_COMBINE_NEED, GEM_DEFS, GEM_MAX_LEVEL, GEM_TOWER_REWARD_INTERVAL,
  gemDef, gemValue, makeGemId, parseGemId
} from '@/data/gems'

// ============================================================
// 镶嵌/拆卸/合成/打孔的纯函数层。
//
// 孔是**手动打**出来的(需求 §5):所有品质、所有境界的装备都可打孔,
// 打孔有成功率、可失败(失败材料照扣、不增孔);孔上限按品质 1/2/3/4/5。
// `EquipmentInstance.holes` 记已打孔数;老档无该字段时按旧 sockets 长度派生
// —— 读时派生,零迁移。
// ============================================================

/** 各品质档的孔上限(rank 1..5 → 1/2/3/4/5) */
export const MAX_HOLES_BY_RANK: Record<number, number> = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5 }

/** 打孔消耗的炼器矿石 materialId(与炼器炉同一门材料) */
export const DRILL_ORE_ID = 'm_ore_iron'
/** 单次打孔成功的基础概率 */
export const DRILL_SUCCESS_RATE = 0.6

/** 某品质的孔上限 */
export function maxHoles(rank: number): number {
  const r = Math.min(5, Math.max(1, Math.round(rank)))
  return MAX_HOLES_BY_RANK[r] ?? 1
}

/** 单次打孔消耗的炼器矿石枚数(随品质递增) */
export function drillOreQty(rank: number): number {
  return Math.min(5, Math.max(1, Math.round(rank)))
}

/**
 * 已打孔数:优先读 `holes` 字段;老档无字段时按旧 sockets 长度派生。
 * 一律夹回 [0, maxHoles(rank)]。
 */
export function holesOf(item: EquipmentInstance): number {
  const cap = maxHoles(item.qualityRank)
  const raw = typeof item.holes === 'number' && Number.isFinite(item.holes)
    ? item.holes
    : (Array.isArray(item.sockets) ? item.sockets.length : 0)
  return Math.min(cap, Math.max(0, Math.floor(raw)))
}

/**
 * 孔槽视图(长度恒等于已打孔数):
 *   · 无 sockets 字段(老装备)→ 全空孔;
 *   · 字段长于/短于孔数 → 按孔数裁剪/补 null;
 *   · 槽内是坏宝石 id(坏档)→ 该槽回落空孔。
 */
export function socketsOf(item: EquipmentInstance): (string | null)[] {
  const holes = holesOf(item)
  const raw = item.sockets
  if (!Array.isArray(raw)) return Array.from({ length: holes }, () => null)
  return Array.from({ length: holes }, (_, i) => (parseGemId(raw[i]) ? (raw[i] as string) : null))
}

/** 一键兼容旧名:孔上限不再按品质派生,而是 maxHoles */
export function socketCapacity(item: EquipmentInstance): number {
  return maxHoles(item.qualityRank)
}

/** 一件装备上已嵌宝石汇总出的 mods(同件宝石+词条在 equipGen 同一出口并进战) */
export function gemModsOf(item: EquipmentInstance): StatMods {
  const out: StatMods = {}
  for (const gemId of socketsOf(item)) {
    if (!gemId) continue
    const p = parseGemId(gemId)!
    const def = gemDef(p.defId)!
    out[def.key] = (out[def.key] ?? 0) + gemValue(def, p.level)
  }
  return out
}

/** 孔槽写盘归一:返回可直接挂到实例上的 sockets(或无孔时 undefined) */
export function normalizeSockets(item: EquipmentInstance): (string | null)[] | undefined {
  const holes = holesOf(item)
  if (holes === 0) return undefined
  return socketsOf(item)
}

/** 该件当前是否还能打孔(未达孔上限) */
export function canDrill(item: EquipmentInstance): boolean {
  return holesOf(item) < maxHoles(item.qualityRank)
}

/**
 * 纯打孔:成功则已打孔数 +1 并补一个空孔;失败原样返回。
 * 材料扣除与成功率掷点在 store(inventory.drill)。
 */
export function drillHole(item: EquipmentInstance, success: boolean): EquipmentInstance {
  if (!success || !canDrill(item)) return item
  const holes = holesOf(item) + 1
  const sockets = [...socketsOf(item), null]
  return { ...item, holes, sockets }
}

/** 镶嵌前置校验:孔位合法、当前为空、宝石 id 真实 */
export function canSocket(item: EquipmentInstance, index: number, gemId: string): boolean {
  if (!parseGemId(gemId)) return false
  const sockets = socketsOf(item)
  if (index < 0 || index >= sockets.length) return false
  return sockets[index] === null
}

/** 纯镶嵌:返回带新孔槽的实例副本(不扣背包 —— 扣持有在 store) */
export function socketGem(item: EquipmentInstance, index: number, gemId: string): EquipmentInstance {
  if (!canSocket(item, index, gemId)) return item
  const sockets = socketsOf(item)
  sockets[index] = gemId
  return { ...item, holes: sockets.length, sockets }
}

/** 纯拆卸:取下的宝石经返回值交还(免费返还),孔回落空 —— 孔数不减(孔还在) */
export function unsocketGem(item: EquipmentInstance, index: number): { item: EquipmentInstance; gemId: string | null } {
  const sockets = socketsOf(item)
  if (index < 0 || index >= sockets.length) return { item, gemId: null }
  const gemId = sockets[index]
  if (!gemId) return { item, gemId: null }
  sockets[index] = null
  return { item: { ...item, sockets }, gemId }
}

export interface CombineResult {
  ok: boolean
  reason: string
  /** 合成产物 gemId(成功时) */
  out?: string
  need?: number
}

/** 合成数值校验:同级 3 合 1,lvl5 已满不可再合;材料够不够由 store 判 */
export function combineCheck(gemId: string, owned: number): CombineResult {
  const p = parseGemId(gemId)
  if (!p) return { ok: false, reason: '无此宝石' }
  if (p.level >= GEM_MAX_LEVEL) return { ok: false, reason: '已是五重极品,无可再合', need: GEM_COMBINE_NEED }
  if (owned < GEM_COMBINE_NEED) return { ok: false, reason: `需 ${GEM_COMBINE_NEED} 颗同重宝石`, need: GEM_COMBINE_NEED }
  return { ok: true, reason: '', out: makeGemId(p.defId, p.level + 1), need: GEM_COMBINE_NEED }
}

/** 掉落用:六种宝石等概率取一,给定重数 */
export function randomGemId(rng: { pick: <T>(arr: readonly T[]) => T }, level: number): string {
  return makeGemId(rng.pick(GEM_DEFS).id, level)
}

/**
 * 宝石楼通关奖励(§5.7 / §11):每 3 层通关奖励 1 颗 2 级宝石。
 * 纯函数 —— 返回「通关第 floor 层时本次应发的 2 级宝石颗数」(0 或 1)。
 * 宝石楼本体在 M6,本轮只落这条奖励口径。
 */
export function gemTowerReward(floor: number): number {
  if (!Number.isFinite(floor) || floor <= 0) return 0
  return Math.floor(floor) % GEM_TOWER_REWARD_INTERVAL === 0 ? 1 : 0
}

/** 满重(五重)等级导出给 UI 置灰用 */
export { GEM_MAX_LEVEL }
