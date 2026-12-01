// 面板结算:把各路来源的加成合并成最终三维与生效 mods。
// 两条铁律(承原作):
// 1) 同类强加成递减 —— 第 N 条同类词条按 DIMINISH_WEIGHTS 打折,逼构筑;
// 2) 软阈值 —— 堆过 cap 之后边际收益乘以 diminish,但不许归零,堆深仍有效。

import { gnAdd, gnMulN, type GNum } from '@/utils/gnum'
import type { StatKey, StatMods, StatSourceRow } from '@/types'
import { DIMINISH_WEIGHTS, SOFT_CAPS } from '@/data/constants'

const DIMINISH_KEYS: StatKey[] = ['attackPct', 'defensePct', 'hpPct', 'critRate', 'dodgeRate']

export interface ModsSource {
  name: string
  mods: StatMods
}

/** 合并多路 mods 并留下来源账:每个数字都能回答「从哪来」 */
export function mergeModsDetailed(sources: ModsSource[]): { mods: StatMods; breakdown: StatSourceRow[] } {
  const byKey = new Map<StatKey, { source: string; value: number }[]>()
  for (const src of sources) {
    for (const [k, v] of Object.entries(src.mods)) {
      if (!v) continue
      const key = k as StatKey
      const arr = byKey.get(key) ?? []
      arr.push({ source: src.name, value: v })
      byKey.set(key, arr)
    }
  }

  const mods: StatMods = {}
  const breakdown: StatSourceRow[] = []
  for (const [key, entries] of byKey) {
    // 递减按「贡献从大到小」排序后套权重:让第一条吃满,而不是按登记顺序
    const sorted = [...entries].sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
    let total = 0
    sorted.forEach((entry, i) => {
      const w = DIMINISH_KEYS.includes(key)
        ? DIMINISH_WEIGHTS[Math.min(i, DIMINISH_WEIGHTS.length - 1)]
        : 1
      const eff = entry.value * w
      total += eff
      breakdown.push({ source: `${entry.source}${w < 1 ? ` ×${w}` : ''}`, key, value: eff })
    })
    const soft = SOFT_CAPS[key]
    if (soft && total > soft.cap) {
      total = soft.cap + (total - soft.cap) * soft.diminish
      breakdown.push({ source: `软阈值(>${soft.cap} ×${soft.diminish})`, key, value: 0 })
    }
    ;(mods as Record<string, number>)[key] = total
  }
  return { mods, breakdown }
}

export interface FinalStats {
  attack: GNum
  defense: GNum
  maxHp: GNum
  speed: number
  /** 生效后的全部加成(战斗快照直接带走) */
  mods: StatMods
  breakdown: StatSourceRow[]
}

/**
 * @param base    境界基础三维
 * @param flats   装备等直接加在面板上的绝对值
 * @param sources 百分比/属性类加成的多路来源(受递减与软阈值管辖)
 * @param onTop   道果等「叠加在乘区之上」的系数:不吃同类递减,单独一段(原作口径)
 */
export function computeFinalStats(
  base: { attack: number; defense: number; maxHp: number },
  flats: { attack: GNum; defense: GNum; maxHp: GNum; speed: number; mods: StatMods },
  sources: ModsSource[],
  onTop: { attackPct: number; defensePct: number; hpPct: number } = { attackPct: 0, defensePct: 0, hpPct: 0 }
): FinalStats {
  const { mods, breakdown } = mergeModsDetailed([
    { name: '装备', mods: flats.mods },
    ...sources
  ])
  const m = mods as Record<string, number>
  if (onTop.attackPct) breakdown.push({ source: `道果(on-top ×${onTop.attackPct})`, key: 'attackPct', value: onTop.attackPct })
  const atkMul = Math.max(0.1, 1 + (m.attackPct ?? 0)) * (1 + onTop.attackPct)
  const defMul = Math.max(0.1, 1 + (m.defensePct ?? 0)) * (1 + onTop.defensePct)
  const hpMul = Math.max(0.1, 1 + (m.hpPct ?? 0)) * (1 + onTop.hpPct)
  return {
    attack: gnAdd(gnMulN({ m: base.attack, e: 0 }, atkMul), gnMulN(flats.attack, atkMul)),
    defense: gnAdd(gnMulN({ m: base.defense, e: 0 }, defMul), gnMulN(flats.defense, defMul)),
    maxHp: gnAdd(gnMulN({ m: base.maxHp, e: 0 }, hpMul), gnMulN(flats.maxHp, hpMul)),
    speed: 10 + Math.round(m.speed ?? 0) + flats.speed,
    mods,
    breakdown
  }
}

/** 修行速度倍率(全加算,可负到 −90%):cultivationSpeed 汇总出口 */
export function cultivationMultiplier(mods: StatMods): number {
  return Math.max(0.1, 1 + (mods.cultivationSpeed ?? 0))
}

/**
 * 构筑厚度:所有「正向特效类」词条之和 —— 三大百分比(攻/防/血)不算,
 * 因为它们只是「多大」,不是「多深」。天界的道之理解读的就是这个数。
 */
export function modDepth(mods: StatMods): number {
  let sum = 0
  for (const [k, v] of Object.entries(mods)) {
    if (k === 'attackPct' || k === 'defensePct' || k === 'hpPct' || k === 'cultivationSpeed') continue
    if (typeof v === 'number' && v > 0) sum += v
  }
  return sum
}

export function modOf(mods: StatMods, key: StatKey): number {
  return (mods as Record<string, number>)[key] ?? 0
}

/** 灵气回复倍率 */
export function qiRegenMultiplier(mods: StatMods): number {
  return Math.max(0.1, 1 + (mods.qiRegenPct ?? 0))
}
