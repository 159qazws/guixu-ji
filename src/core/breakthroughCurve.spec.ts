import { describe, expect, it } from 'vitest'
import { gn, gnValue } from '@/utils/gnum'
import type { FinalStats } from './statsCalc'
import { buildTribulationPanel, tribulationEstimate } from './tribulation'
import { NO_RELIEF } from '@/data/linggen'
import { MAX_MAJOR } from '@/data/realms'
import { expRequirement, breakthroughBaseRate, realmScale, tribulationWaves } from './formulas'
import { BT_RATE_FLOOR, TRIB_BURN_RESTORE, TRIB_WAVES_BASE } from '@/data/constants'

// 破境难度曲线审计(§5):先审、后调。审计结论 —— 现状**无需微调**:
//   1. 小关率随 sub 严格不增、步长恒定,无断层;
//   2. 大关道数 tribulationWaves 随 major 单调不减、到 9 封顶,总额有界;
//   3. 大关预估恒落在 [0.02, 0.98](下限不为 0);
//   4. 存在「备劫画像 + 焚符姿态」使每个 major 的预估 ≥ 0.5(堵死「守卫恒 0」);
//   5. 一大境修为需求按等比增长(10× / 后期 4×),无单境暴涨断层。
// 本文件是**回归守卫**:若日后有人把曲线改出断层,这几条会先红。

/** 备劫画像:把该有的减伤/护体/生机堆上,三维超境界基准(与 tribulation.spec 同构) */
const PREP_MODS = {
  tribulationResist: 0.6, damageReduction: 0.5, tribulationShield: 0.5, tribulationHeal: 0.08
}
/** 焚符强渡:致命一道回池五成半(付得起口径) */
const BURN = { id: 'burn_charm' as const, restore: TRIB_BURN_RESTORE, affordable: true }

function prepAt(major: number): FinalStats {
  const scale = realmScale(major, 0)
  return {
    attack: gn(100), defense: gn(scale * 7 * 3), maxHp: gn(scale * 150 * 4), speed: 10,
    mods: PREP_MODS as never, breakdown: []
  }
}

function bareAt(major: number): FinalStats {
  const scale = realmScale(major, 0)
  return {
    attack: gn(100), defense: gn(scale * 7), maxHp: gn(scale * 150), speed: 10,
    mods: {} as never, breakdown: []
  }
}

describe('破境难度曲线:小关率(无断层)', () => {
  it('率随 sub 严格不增,且相邻落差恒定 —— 不出现陡然加难的一层', () => {
    const rates: number[] = []
    for (let sub = 0; sub < 12; sub++) rates.push(breakthroughBaseRate(false, sub))
    for (let i = 1; i < rates.length; i++) {
      expect(rates[i]).toBeLessThanOrEqual(rates[i - 1] + 1e-9)
      expect(rates[i - 1] - rates[i]).toBeLessThanOrEqual(0.031) // 一档 0.03 + 容差
    }
    // 地板守得住:再高的 sub 也不会低过 BT_RATE_FLOOR
    expect(breakthroughBaseRate(false, 99)).toBeCloseTo(BT_RATE_FLOOR, 6)
    expect(breakthroughBaseRate(false, 0)).toBeCloseTo(0.95, 6)
  })
})

describe('破境难度曲线:大关道数与预估', () => {
  it('道数随 major 单调不减,且到 9 封顶(有界不失控)', () => {
    let prev = 0
    for (let m = 0; m <= MAX_MAJOR; m++) {
      const w = tribulationWaves(m)
      expect(w).toBeGreaterThanOrEqual(prev)
      prev = w
    }
    expect(tribulationWaves(0)).toBe(TRIB_WAVES_BASE)
    expect(tribulationWaves(9)).toBe(tribulationWaves(MAX_MAJOR)) // 9 起封顶
  })

  it('预估恒落在 [0.02, 0.98]:下限不为 0(留一分天意,但绝不判死)', () => {
    for (let m = 0; m <= MAX_MAJOR; m++) {
      const est = tribulationEstimate(buildTribulationPanel(bareAt(m), NO_RELIEF, m), m)
      expect(est).toBeGreaterThan(0)
      expect(est).toBeGreaterThanOrEqual(0.02 - 1e-9)
      expect(est).toBeLessThanOrEqual(0.98 + 1e-9)
    }
  })

  it('可达性守卫:备劫画像 + 焚符,每个 major 的预估都 ≥ 0.5', () => {
    for (let m = 0; m <= MAX_MAJOR; m++) {
      const panel = buildTribulationPanel(prepAt(m), NO_RELIEF, m)
      const est = tribulationEstimate(panel, m, BURN)
      expect(est, `major ${m} 备劫后仍不可渡,曲线塌陷`).toBeGreaterThanOrEqual(0.5)
    }
  })
})

describe('破境难度曲线:修为需求增长(一大境时长 vs 断层)', () => {
  it('相邻大境的修为需求按等比增长,比值落窄带(无单境暴涨)', () => {
    let prev = 0
    for (let m = 0; m <= MAX_MAJOR; m++) {
      const e = gnValue(expRequirement(m, 9))
      if (prev > 0) {
        const ratio = e / prev
        expect(ratio, `major ${m} 修为需求比值 ${ratio}`).toBeGreaterThanOrEqual(2)
        expect(ratio).toBeLessThanOrEqual(12)
      }
      prev = e
    }
  })
})
