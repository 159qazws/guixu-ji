import { describe, expect, it } from 'vitest'
import { computeHomeSubDots, computeTabDots, type TabDotInput } from './tabDots'

// 红点口径:只标「此刻有可领/可处置之事」,处理完即灭。
// 立这条规矩的直接动因:旧口径把「新科试炼未交卷」也算作待办,于是不答卷就天天亮点。

function input(over: Partial<TabDotInput> = {}): TabDotInput {
  return {
    today: 100,
    lastSigninDay: 100,        // 今日已签
    questClaimable: 0,
    festivalGiftCanClaim: false,
    freeDivineDraw: false,
    cropsReady: false,
    sectTaskClaimable: 0,
    expeditionReady: false,
    ...over
  }
}

describe('页签红点 · 主页', () => {
  it('签到未领亮', () => {
    expect(computeTabDots(input({ lastSigninDay: 99 })).home).toBe(true)
  })

  it('日常任务可领亮', () => {
    expect(computeTabDots(input({ questClaimable: 3 })).home).toBe(true)
  })

  it('节庆礼未领亮', () => {
    expect(computeTabDots(input({ festivalGiftCanClaim: true })).home).toBe(true)
  })

  it('三件都清了就灭 —— 不因「卷子没交」而死亮', () => {
    expect(computeTabDots(input()).home).toBe(false)
  })
})

describe('页签红点 · 主页二级页签(与一级同源)', () => {
  it('签到未领只亮「日常」,不碰「节庆」', () => {
    expect(computeHomeSubDots(input({ lastSigninDay: 99 }))).toEqual({ daily: true, festival: false })
  })

  it('日常任务可领只亮「日常」', () => {
    expect(computeHomeSubDots(input({ questClaimable: 1 }))).toEqual({ daily: true, festival: false })
  })

  it('节庆礼未领只亮「节庆」,不误伤「日常」', () => {
    expect(computeHomeSubDots(input({ festivalGiftCanClaim: true }))).toEqual({ daily: false, festival: true })
  })

  it('一级点恒等于两者的或 —— 拆开后不许各自为政', () => {
    const cases: Partial<TabDotInput>[] = [{}, { lastSigninDay: 0 }, { questClaimable: 2 }, { festivalGiftCanClaim: true }]
    for (const c of cases) {
      const i = input(c)
      expect(computeTabDots(i).home).toBe(computeHomeSubDots(i).daily || computeHomeSubDots(i).festival)
    }
  })
})

describe('页签红点 · 其余归属', () => {
  it('诸域改走格子后无「后台挂起首领」,「战斗」不点亮', () => {
    const d = computeTabDots(input())
    expect(d.battle).toBe(false)
    expect(d.home).toBe(false)
  })

  it('免费卜卦挂到「坊市」', () => {
    expect(computeTabDots(input({ freeDivineDraw: true })).market).toBe(true)
  })

  it('药田成熟挂到「洞府」', () => {
    expect(computeTabDots(input({ cropsReady: true })).dongfu).toBe(true)
  })

  it('门派任务已达成未领挂到「门派」', () => {
    expect(computeTabDots(input({ sectTaskClaimable: 1 })).sect).toBe(true)
    expect(computeTabDots(input({ sectTaskClaimable: 0 })).sect).toBe(false)
  })

  it('灵兽远征到点未领挂到「伙伴」,领完即灭', () => {
    expect(computeTabDots(input({ expeditionReady: true })).companion).toBe(true)
    expect(computeTabDots(input({ expeditionReady: false })).companion).toBe(false)
  })

  it('无账本支撑的页签不点亮(宁缺勿噪)', () => {
    const all: TabDotInput = input({
      lastSigninDay: 0, questClaimable: 9, festivalGiftCanClaim: true,
      freeDivineDraw: true, cropsReady: true, sectTaskClaimable: 3
    })
    const d = computeTabDots(all)
    // 伙伴已补上真实账本(远征到点未领),这条从「不亮」改为「亮」;
    // 行囊仍没有可领未领的账本字段,继续熄着
    expect(d.bag).toBe(false)
    expect(d.sect).toBe(true)
  })
})
