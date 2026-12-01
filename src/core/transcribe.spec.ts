import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useResources } from '@/stores/resources'
import { useCultivation } from '@/stores/cultivation'
import { pageInventory, transcribe, PAGE_SECONDS, pageName } from '@/core/transcribe'
import { pageRankOfTier } from '@/core/worldMemory'
import { gongfaDef } from '@/data/gongfa'

// 残页经济:原先 resources 里没有 page 字段,materials 的三件残页无人引用,
// 而产出表给出的 'page' 在 offline 里被悄悄折成道韵 —— 一整条资源轴是死的。
// 这组用例把它钉住:残页能收、能花、能换成参悟时辰。

describe('残页:资源本身', () => {
  beforeEach(() => freshStores())

  it('三阶残页各自计数,互不串味', () => {
    const res = useResources()
    res.addPage(1, 5)
    res.addPage(2, 3)
    res.addPage(3, 1)
    expect(res.pageOf(1)).toBe(5)
    expect(res.pageOf(2)).toBe(3)
    expect(res.pageOf(3)).toBe(1)
    expect(res.totalPages()).toBe(9)
  })

  it('阶数越界按最近合法阶收下,不吞玩家东西', () => {
    const res = useResources()
    res.addPage(0, 2)   // → 1 阶
    res.addPage(99, 3)  // → 3 阶
    expect(res.pageOf(1)).toBe(2)
    expect(res.pageOf(3)).toBe(3)
  })

  it('花残页:不够则一分不动', () => {
    const res = useResources()
    res.addPage(1, 2)
    expect(res.spendPage(1, 3)).toBe(false)
    expect(res.pageOf(1)).toBe(2)
    expect(res.spendPage(1, 2)).toBe(true)
    expect(res.pageOf(1)).toBe(0)
  })

  it('区域阶数映射到残页品阶,且收敛在 1~3', () => {
    for (const tier of [0, 1, 3, 4, 6, 7, 9, 12]) {
      const r = pageRankOfTier(tier)
      expect(r).toBeGreaterThanOrEqual(1)
      expect(r).toBeLessThanOrEqual(3)
    }
    // 低阶出凡品,高阶出仙篆
    expect(pageRankOfTier(1)).toBe(1)
    expect(pageRankOfTier(9)).toBe(3)
  })

  it('三件残页都有名字(不会显示 undefined)', () => {
    expect(pageName(1)).toBe('残页')
    expect(pageName(2)).toBe('真解残章')
    expect(pageName(3)).toBe('仙篆残页')
    // 未知阶不炸
    expect(pageName(7).length).toBeGreaterThan(0)
  })
})

describe('残页:抄经换参悟时辰', () => {
  beforeEach(() => freshStores())

  it('没在参悟时拒绝抄经,且不扣残页', () => {
    const res = useResources()
    res.addPage(1, 3)
    const r = transcribe(1)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('参悟')
    expect(res.pageOf(1)).toBe(3) // 一张都不能少
  })

  it('残页不足时拒绝,且不动参悟状态', () => {
    const cult = useCultivation()
    cult.learn('gf_duanchao')
    const t0 = Date.now()
    cult.beginStudy({ gongfaId: 'gf_duanchao', startedAt: t0, needSec: 600, cost: 5, toLevel: 2 })
    const r = transcribe(2) // 没有二阶残页
    expect(r.ok).toBe(false)
    expect(cult.studying!.startedAt).toBe(t0)
  })

  it('抄经把起点往前推,进度随之变快,且扣掉一张', () => {
    const cult = useCultivation()
    const res = useResources()
    cult.learn('gf_duanchao')
    const t0 = Date.now()
    cult.beginStudy({ gongfaId: 'gf_duanchao', startedAt: t0, needSec: 600, cost: 5, toLevel: 2 })
    res.addPage(1, 2)

    const before = cult.studying!.startedAt
    const r = transcribe(1)
    expect(r.ok).toBe(true)
    expect(cult.studying!.startedAt).toBeLessThan(before)   // 起点被推前
    expect(res.pageOf(1)).toBe(1)                            // 花掉一张
    expect(r.gainedSec).toBeGreaterThan(0)
  })

  it('抄经不会把参悟直接推完成 —— 时间仍是门槛', () => {
    const cult = useCultivation()
    const res = useResources()
    cult.learn('gf_duanchao')
    // 很短的参悟,但一次给足够多的仙篆残页
    cult.beginStudy({ gongfaId: 'gf_duanchao', startedAt: Date.now(), needSec: 60, cost: 5, toLevel: 2 })
    res.addPage(3, 99)
    for (let i = 0; i < 20; i++) transcribe(3)
    // 起点最多被推到「还差 1 秒」,绝不能到 0 或负数(否则一抄就完成)
    const elapsed = (Date.now() - cult.studying!.startedAt) / 1000
    expect(elapsed).toBeLessThan(cult.studying!.needSec)
    expect(elapsed).toBeGreaterThanOrEqual(0)
  })

  it('阶数越高抵的时辰越多', () => {
    expect(PAGE_SECONDS[3]).toBeGreaterThan(PAGE_SECONDS[2])
    expect(PAGE_SECONDS[2]).toBeGreaterThan(PAGE_SECONDS[1])
  })

  it('页清单与资源同源(UI 不会显示假数字)', () => {
    const res = useResources()
    res.addPage(2, 7)
    const list = pageInventory()
    expect(list.find((p) => p.rank === 2)!.have).toBe(7)
    expect(list).toHaveLength(3)
  })
})

describe('残页:与功法品级的关系', () => {
  it('高阶功法确实存在(残页才有用武之地)', () => {
    const def = gongfaDef('gf_xuan')
    expect(def).toBeDefined()
    expect(def!.quality).toBeGreaterThanOrEqual(4)
  })
})
