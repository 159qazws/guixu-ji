import { describe, expect, it } from 'vitest'
import { gn } from '@/utils/gnum'
import { computeFinalStats, mergeModsDetailed } from './statsCalc'
import { DIMINISH_WEIGHTS } from '@/data/constants'

const emptyFlats = { attack: gn(0), defense: gn(0), maxHp: gn(0), speed: 0, mods: {} }

describe('同类递减与软阈值', () => {
  it('三条 attackPct 不再线性堆:第二条起按权重打折', () => {
    const { mods } = mergeModsDetailed([
      { name: 'A', mods: { attackPct: 0.5 } },
      { name: 'B', mods: { attackPct: 0.5 } },
      { name: 'C', mods: { attackPct: 0.5 } }
    ])
    const expected = 0.5 * DIMINISH_WEIGHTS[0] + 0.5 * DIMINISH_WEIGHTS[1] + 0.5 * DIMINISH_WEIGHTS[2]
    expect(mods.attackPct).toBeCloseTo(expected, 10)
  })

  it('不同键互不递减:speed 与 hpPct 各吃满', () => {
    const { mods } = mergeModsDetailed([
      { name: 'A', mods: { speed: 3 } },
      { name: 'B', mods: { hpPct: 0.2 } }
    ])
    expect(mods.speed).toBeCloseTo(3, 10)
    expect(mods.hpPct).toBeCloseTo(0.2, 10)
  })

  it('堆过软阈值后边际打折,但不许归零', () => {
    // critRate cap 0.6 diminish 0.3:两条 0.5 —— 第二条递减 0.75 =0.375,和 0.875>0.6
    const { mods } = mergeModsDetailed([
      { name: 'A', mods: { critRate: 0.5 } },
      { name: 'B', mods: { critRate: 0.5 } }
    ])
    expect(mods.critRate).toBeGreaterThan(0.6)
    expect(mods.critRate).toBeLessThan(0.875)
  })

  it('道果 on-top 不吃同类递减:乘在百分比段之外', () => {
    const stats = computeFinalStats(
      { attack: 100, defense: 100, maxHp: 100 },
      emptyFlats,
      [{ name: '装备', mods: { attackPct: 0.5 } }],
      { attackPct: 0.2, defensePct: 0, hpPct: 0 }
    )
    // (1+0.5)*(1+0.2)=1.8 → attack 180
    expect(stats.attack.m * 10 ** stats.attack.e).toBeCloseTo(180, 6)
  })

  it('每一分面板属性都有来处:breakdown 行数 ≥ 来源数', () => {
    const stats = computeFinalStats(
      { attack: 100, defense: 100, maxHp: 100 },
      { ...emptyFlats, mods: { critRate: 0.1 } },
      [{ name: '功法', mods: { speed: 2 } }]
    )
    expect(stats.breakdown.length).toBeGreaterThanOrEqual(2)
    for (const row of stats.breakdown) {
      expect(typeof row.source).toBe('string')
      expect(row.source.length).toBeGreaterThan(0)
    }
  })
})
