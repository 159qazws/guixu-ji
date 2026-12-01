import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useDaily } from '@/stores/daily'
import { useResources } from '@/stores/resources'
import { stoneByTier } from '@/core/formulas'
import { dayNumberOf } from '@/core/daily'
import { gnValue } from '@/utils/gnum'

// 「今日圆满」:待办全清后的一次性彩头。
// 判定本身在 core/today(见 today.spec),这里只守 store 的三条纪律:
//   ① 未清不发;② 同一 UTC 日只发一次;③ 数额仍走 stoneByTier 唯一价格曲线。

const DAY = 86_400_000
const NOW = Date.UTC(2026, 9, 20, 4, 0, 0)

describe('今日圆满:发奖与幂等', () => {
  beforeEach(() => freshStores())

  it('未全清一律不发', () => {
    const daily = useDaily()
    const res = useResources()
    const before = gnValue(res.spiritStone)
    const r = daily.claimPerfectDay(false, NOW)
    expect(r.ok).toBe(false)
    expect(daily.perfectDay).toBe(0)
    expect(gnValue(res.spiritStone)).toBe(before)
    expect(res.wudao).toBe(0)
  })

  it('全清可领:灵石按 stoneByTier 发放,道韵 +2', () => {
    const daily = useDaily()
    const res = useResources()
    const before = gnValue(res.spiritStone)
    const r = daily.claimPerfectDay(true, NOW)
    expect(r.ok).toBe(true)
    expect(r.stone).toBeDefined()
    expect(gnValue(r.stone!)).toBeCloseTo(gnValue(stoneByTier(1, 8)), 6)
    expect(gnValue(res.spiritStone) - before).toBeCloseTo(gnValue(stoneByTier(1, 8)), 6)
    expect(res.wudao).toBe(2)
    expect(daily.perfectDay).toBe(dayNumberOf(NOW))
  })

  it('同一 UTC 日第二次拒绝,跨日可再领', () => {
    const daily = useDaily()
    expect(daily.claimPerfectDay(true, NOW).ok).toBe(true)
    expect(daily.claimPerfectDay(true, NOW + 60_000).ok).toBe(false)
    expect(daily.claimPerfectDay(true, NOW + DAY).ok).toBe(true)
  })

  it('坏值自愈:负数日号归 0', () => {
    const daily = useDaily()
    daily.perfectDay = -7
    daily.sanitize()
    expect(daily.perfectDay).toBe(0)
  })
})
