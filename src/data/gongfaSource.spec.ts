import { describe, expect, it } from 'vitest'
import { GONGFA } from '@/data/gongfa'
import {
  SOURCES, OBTAIN_PATHS, pathsOf, hasSource, priceOf, obtainDifficulty,
  canObtainByInsight, auditPaths, starterIds, insightObtainable, sourceDef
} from '@/data/gongfaSource'

// 获得途径的纪律(这才是「品级越高越难获得」的可执行定义):
//   ① 每部功法都必须至少有一条来路 —— 没有来路的功法是死条目;
//   ② 5 品不许在坊市出售 —— 最高品级若标价,「大乘」就成了商品;
//   ③ 3 品以上不能只有市场一条路 —— 否则「难得」只是「贵」;
//   ④ 难度随品级单调递增 —— 这是需求里的核心承诺。

describe('功法获得途径', () => {
  it('六种来路俱全,且各有说明', () => {
    expect(SOURCES.length).toBe(6)
    for (const s of SOURCES) {
      expect(s.name.length).toBeGreaterThan(0)
      expect(s.desc.length).toBeGreaterThan(0)
      expect(sourceDef(s.id).id).toBe(s.id)
    }
  })

  it('每部功法都有来路', () => {
    const problems = auditPaths()
    expect(problems).toEqual([])
    for (const g of GONGFA) expect(pathsOf(g.id).length).toBeGreaterThan(0)
  })

  it('5 品绝不上市:最高品级买不到', () => {
    for (const g of GONGFA.filter((x) => x.quality >= 5)) {
      expect(hasSource(g.id, 'market')).toBe(false)
      // 且必然有一条「非市场」的路
      expect(pathsOf(g.id).some((p) => p.source !== 'market')).toBe(true)
    }
  })

  it('3 品以上不能只有市场一条路', () => {
    for (const g of GONGFA.filter((x) => x.quality >= 3)) {
      expect(pathsOf(g.id).some((p) => p.source !== 'market')).toBe(true)
    }
  })

  it('难度随品级单调不减(核心承诺)', () => {
    const byQ = new Map<number, number[]>()
    for (const g of GONGFA) {
      const arr = byQ.get(g.quality) ?? []
      arr.push(obtainDifficulty(g))
      byQ.set(g.quality, arr)
    }
    const avg = (q: number) => {
      const a = byQ.get(q) ?? []
      return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0
    }
    for (let q = 1; q < 5; q++) {
      expect(avg(q + 1)).toBeGreaterThan(avg(q))
    }
  })

  it('低品级买得到,且价随品级涨', () => {
    const cheap = GONGFA.find((g) => g.quality === 2)!
    const dear = GONGFA.find((g) => g.quality === 4)!
    expect(priceOf(dear)).toBeGreaterThan(priceOf(cheap))
  })

  it('悟道所得有明确门槛;门槛不满足则不可得', () => {
    const insightOnes = GONGFA.filter((g) => hasSource(g.id, 'insight'))
    expect(insightOnes.length).toBeGreaterThanOrEqual(5)
    for (const g of insightOnes) {
      expect(canObtainByInsight(g, 0, 0)).toBe(false) // 白身并无所悟
    }
    // 高境界 + 足道韵 → 至少能悟出一些
    expect(insightObtainable(11, 9999).length).toBeGreaterThan(0)
  })

  it('开局可选的那些存在(供建号页随机)', () => {
    const ids = starterIds()
    expect(ids.length).toBeGreaterThanOrEqual(2)
    for (const id of ids) expect(GONGFA.some((g) => g.id === id)).toBe(true)
  })

  it('来路不止「买」:掉落/际遇/试炼/悟道都真的被用上', () => {
    const used = new Set(Object.values(OBTAIN_PATHS).flat().map((p) => p.source))
    for (const s of ['starter', 'market', 'loot', 'event', 'insight', 'trial'] as const) {
      expect(used.has(s)).toBe(true)
    }
  })
})
