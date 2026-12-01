import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useDongfu } from '@/stores/dongfu'
import { stoneByTier } from '@/core/formulas'
import { gnValue } from '@/utils/gnum'
import { VEIN_SWITCH_MULT } from '@/data/veins'
import {
  VEIN_COST_MAX_MULT, VEIN_COST_STEP, switchCost, veinCostMult, veinPointCost, veinTotalPoints
} from './veinService'

// 灵脉深处:单点价随已投点数递增的**唯一口径**。
// 基价永远走 stoneByTier,这里只守倍率曲线与封顶;投资/转脉实际扣费都经同一函数。

const TIER1_BASE = gnValue(stoneByTier(1, 12))

describe('灵脉深处:单点价倍率', () => {
  beforeEach(() => freshStores())

  it('总点数取主副脉之和,坏值不计数', () => {
    const d = useDongfu()
    d.veinPoints = { ling: 7, fire: 4 }
    expect(veinTotalPoints()).toBe(11)
    d.veinPoints = { ling: Number.NaN, fire: 5 }
    expect(veinTotalPoints()).toBe(5)
  })

  it('每满 10 点抬 25%,未满不抬', () => {
    expect(veinCostMult(0)).toBe(1)
    expect(veinCostMult(9)).toBe(1)
    expect(veinCostMult(10)).toBeCloseTo(1 + VEIN_COST_STEP, 6)
    expect(veinCostMult(25)).toBeCloseTo(1 + VEIN_COST_STEP * 2, 6)
  })

  it('封顶 4 倍,投得再深也不无限涨', () => {
    expect(veinCostMult(200)).toBe(VEIN_COST_MAX_MULT)
    expect(veinCostMult(9999)).toBe(VEIN_COST_MAX_MULT)
  })

  it('单点价 = stoneByTier 基价 × 深处倍率', () => {
    const d = useDongfu()
    d.veinPoints = {}
    expect(gnValue(veinPointCost())).toBeCloseTo(TIER1_BASE, 6)
    d.veinPoints = { ling: 30 }
    expect(gnValue(veinPointCost())).toBeCloseTo(TIER1_BASE * 1.75, 6)
  })

  it('转脉费同步跟随(仍是单点价 × 既有倍数)', () => {
    const d = useDongfu()
    d.veinPoints = { ling: 20 }
    expect(gnValue(switchCost())).toBeCloseTo(gnValue(veinPointCost()) * VEIN_SWITCH_MULT, 4)
  })
})
