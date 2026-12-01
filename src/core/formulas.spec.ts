import { describe, expect, it } from 'vitest'
import { gnValue } from '@/utils/gnum'
import {
  baseCombatStats, baseCultPerSec, breakthroughBaseRate, expFromSecs, expRequirement,
  realmScale, stoneByTier, tribulationWaves
} from './formulas'
import { SUB_PER_MAJOR, QI_CAP_BASE, QI_CAP_MAJOR_GROWTH, QI_CAP_LATE_GROWTH, QI_REGEN_BASE, QI_REGEN_MAJOR_GROWTH, QI_REGEN_LATE_GROWTH } from '@/data/constants'

describe('formulas 曲线', () => {
  it('每升一小层/一大境界,攻/防/血与经验需求都严格上涨', () => {
    for (let m = 0; m < 8; m++) {
      expect(realmScale(m + 1, 0)).toBeGreaterThan(realmScale(m, SUB_PER_MAJOR - 1))
      const a = baseCombatStats(m, 0)
      const b = baseCombatStats(m + 1, 0)
      expect(b.attack).toBeGreaterThan(a.attack)
      // 同位相邻大境:需求严格上涨;层与层之间(含世界壁加倍)亦单调
      expect(gnValue(expRequirement(m + 1, 0))).toBeGreaterThan(gnValue(expRequirement(m, 0)))
      for (let s = 0; s < SUB_PER_MAJOR - 1; s++) {
        expect(gnValue(expRequirement(m, s + 1))).toBeGreaterThan(gnValue(expRequirement(m, s)))
      }
    }
    for (let s = 0; s < SUB_PER_MAJOR - 1; s++) {
      expect(baseCombatStats(3, s + 1).attack).toBeGreaterThan(baseCombatStats(3, s).attack)
    }
  })

  it('净耗时随境界变长(修为涨得比产出快)', () => {
    const secs = (m: number) => gnValue(expRequirement(m, 0)) / baseCultPerSec(m, 0)
    expect(secs(5)).toBeGreaterThan(secs(1))
    expect(secs(1)).toBeGreaterThan(secs(0))
  })

  it('仙界不得比人间陡(2026-10 曲线调参的守卫)', () => {
    // 调参前 EXP_LATE/CULT_LATE = 4.4/3.3,仙界每境净耗时再 ×1.33,
    // 叠在人间 ×1.667⁹ 上,末境最后一小层 ≈7.6h —— 一面墙。
    // 调参后仙界每境增幅(≈×1.11)必须**低于**人间界的 ×1.667:
    // 卡关感留在突破判定,不许曲线再叠一层。
    const secs = (m: number) => gnValue(expRequirement(m, 0)) / baseCultPerSec(m, 0)
    const lateStep = secs(11) / secs(10)
    const earlyStep = secs(9) / secs(8)
    expect(lateStep).toBeLessThan(earlyStep)
    // 灵气同坡:回满一次突破的耗时,仙界增幅也不得高于人间界
    const qiSecs = (m: number) => {
      const { early, late } = { early: Math.min(m, 9), late: Math.max(0, m - 9) }
      // 只比底数曲线,不引 store —— cap 与 regen 用同一组 early/late 指数
      const cap = QI_CAP_BASE * QI_CAP_MAJOR_GROWTH ** early * QI_CAP_LATE_GROWTH ** late
      const regen = QI_REGEN_BASE * QI_REGEN_MAJOR_GROWTH ** early * QI_REGEN_LATE_GROWTH ** late
      return cap / regen
    }
    expect(qiSecs(11) / qiSecs(10)).toBeLessThan(qiSecs(9) / qiSecs(8))
  })

  it('突破基础率随位置递减且被钳在 [0.15,0.98]', () => {
    expect(breakthroughBaseRate(false, 0)).toBeGreaterThan(breakthroughBaseRate(false, 8))
    expect(breakthroughBaseRate(true, 11)).toBeGreaterThanOrEqual(0.15)
    expect(breakthroughBaseRate(true, 0)).toBeLessThanOrEqual(0.98)
  })

  it('渡劫波数 = 3 + min(major,9)', () => {
    expect(tribulationWaves(0)).toBe(3)
    expect(tribulationWaves(9)).toBe(12)
    expect(tribulationWaves(11)).toBe(12)
  })

  it('expFromSecs 是唯一尺:cap 生效,不许一丹跳境', () => {
    const req = { m: 1000, e: 0 }
    expect(gnValue(expFromSecs(req, 100, 10, 0.5))).toBe(500) // 10×100=1000 但 cap=500
    expect(gnValue(expFromSecs(req, 5, 10, 0.5))).toBe(50)
  })

  it('石按阶指数掉落,低阶永远比高阶少', () => {
    for (let t = 1; t < 12; t++) {
      expect(gnValue(stoneByTier(t + 1, 1))).toBeGreaterThan(gnValue(stoneByTier(t, 1)))
    }
  })
})
