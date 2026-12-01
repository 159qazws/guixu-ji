import type { StatKey } from '@/types'
import type { RandomService } from '@/utils/random'

// ============================================================
// 洗髓丹 · 道体:对标「洗髓刷属性」的单机化实现 —— 只洗战斗肉身,
// 绝不碰灵根(天赋那一副牌面)。
//
// 词条池只放战斗向 8 条:修行/突破/机缘等跨轴键一律禁止 ——
// 道体是「凡身」,转世即清空,不该长出影响修炼速度的跨轴收益。
// 数值带 MARROW_MIN~MAX(3%~6%)刻意压在装备单条词条之下:
// 三槽开满约等于多半件装备,是调味层,不是新的成长主轴。
// ============================================================

export interface MarrowAffixDef {
  key: StatKey
  /** 道体名目(与装备词条同名,沿用归墟世界的语感) */
  name: string
  /** 洗出数值下限(比例) */
  min: number
  /** 洗出数值上限(比例) */
  max: number
}

export const MARROW_SLOT_COUNT = 3
export const MARROW_MIN = 0.03
export const MARROW_MAX = 0.06

export const MARROW_AFFIXES: MarrowAffixDef[] = [
  { key: 'attackPct', name: '锋锐', min: MARROW_MIN, max: MARROW_MAX },
  { key: 'defensePct', name: '坚壁', min: MARROW_MIN, max: MARROW_MAX },
  { key: 'hpPct', name: '厚藏', min: MARROW_MIN, max: MARROW_MAX },
  { key: 'critRate', name: '见隙', min: MARROW_MIN, max: MARROW_MAX },
  { key: 'armorPen', name: '穿云', min: MARROW_MIN, max: MARROW_MAX },
  { key: 'damageReduction', name: '金刚', min: MARROW_MIN, max: MARROW_MAX },
  { key: 'lifesteal', name: '噬血', min: MARROW_MIN, max: MARROW_MAX },
  { key: 'regenPerRound', name: '回春', min: MARROW_MIN, max: MARROW_MAX }
]

export interface MarrowEntry {
  key: StatKey
  value: number
}

export function marrowAffixDef(key: string): MarrowAffixDef | undefined {
  return MARROW_AFFIXES.find((a) => a.key === key)
}

/** 洗一次:八味等概率出一味,数值在区间内均匀掷点(三位小数) */
export function rollMarrowEntry(rng: RandomService): MarrowEntry {
  const def = rng.pick(MARROW_AFFIXES)
  const t = rng.next()
  return { key: def.key, value: Number((def.min + t * (def.max - def.min)).toFixed(3)) }
}

/** 值域裁剪(sanitize 用):坏值夹回本味区间,坏键由上层弃槽 */
export function clampMarrowValue(key: string, value: number): number {
  const def = marrowAffixDef(key)
  if (!def) return MARROW_MIN
  return Math.min(def.max, Math.max(def.min, value))
}
