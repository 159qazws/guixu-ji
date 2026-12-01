import { describe, expect, it } from 'vitest'
import { GONGFA, GONGFA_TIERS, TIER_MAJOR, gongfaAtTier, starterGongfa, tierOfMajor, gongfaDef, branchesOf } from '@/data/gongfa'

// 功法库分层的三条纪律:
//   ① 每层都要有主修,否则那一层「换功法」是空的;
//   ② 开局只从最低层抽,且最低层不止一部 —— 否则又变成人人同一部;
//   ③ 层的门槛随境界递增,高层的功法不许在低境可学。

describe('功法库分层', () => {
  it('四层俱全,每层都有主修', () => {
    expect(GONGFA_TIERS.length).toBe(4)
    for (const t of GONGFA_TIERS) {
      const mains = gongfaAtTier(t.id).filter((g) => g.type === 'main')
      expect(mains.length).toBeGreaterThanOrEqual(4)
    }
  })

  it('每层都有辅修或秘术,不是只有主修', () => {
    for (const t of GONGFA_TIERS) {
      const off = gongfaAtTier(t.id).filter((g) => g.type !== 'main')
      expect(off.length).toBeGreaterThanOrEqual(1)
    }
  })

  it('层门槛随境界递增,且第一层为 0', () => {
    expect(TIER_MAJOR[0]).toBe(0)
    for (let i = 1; i < TIER_MAJOR.length; i++) expect(TIER_MAJOR[i]).toBeGreaterThan(TIER_MAJOR[i - 1])
  })

  it('tierOfMajor 随境界单调不减', () => {
    let last = -1
    for (let m = 0; m <= 11; m++) {
      const t = tierOfMajor(m)
      expect(t).toBeGreaterThanOrEqual(last)
      last = t
    }
    expect(tierOfMajor(0)).toBe(0)
    expect(tierOfMajor(11)).toBe(3)
  })

  it('开局池:只取最低层主修,且不止一部(每局起点不同)', () => {
    const pool = starterGongfa()
    expect(pool.length).toBeGreaterThanOrEqual(4)
    for (const g of pool) {
      expect(g.tier).toBe(0)
      expect(g.type).toBe('main')
      expect(g.minMajor).toBe(0) // 开局必能学
    }
  })

  it('高阶功法门槛够高:大乘层不接受低境', () => {
    for (const g of gongfaAtTier(3)) {
      expect(g.minMajor).toBeGreaterThanOrEqual(TIER_MAJOR[3])
    }
  })

  it('每部功法都有招式或被动,且 id 唯一', () => {
    const ids = new Set<string>()
    for (const g of GONGFA) {
      expect(ids.has(g.id)).toBe(false)
      ids.add(g.id)
      const ok = g.type === 'main' ? !!g.skill : Object.keys(g.baseMods).length > 0
      expect(ok).toBe(true)
    }
  })

  it('圆满可悟道:每个主修层都配了分支', () => {
    const mains = GONGFA.filter((g) => g.type === 'main')
    for (const m of mains) {
      expect(branchesOf(m.id).length).toBeGreaterThanOrEqual(2)
    }
  })

  it('gongfaDef 查得到每一部', () => {
    for (const g of GONGFA) expect(gongfaDef(g.id)).toBeTruthy()
  })
})
