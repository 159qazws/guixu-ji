import { describe, expect, it } from 'vitest'
import { SEASON_GOALS } from '@/data/seasonGoals'
import { SEASONS } from '@/data/season'

// 「本季三愿」是纯数据里程：三条、递增、落在每一季的最大档位内，且不重名。
// 它不接领取/发奖，故这里只锁数据口径，不锁 store。

describe('赛季里程 · 本季三愿', () => {
  it('恰好三愿，id 与愿名唯一', () => {
    expect(SEASON_GOALS).toHaveLength(3)
    expect(new Set(SEASON_GOALS.map((g) => g.id)).size).toBe(3)
    expect(new Set(SEASON_GOALS.map((g) => g.name)).size).toBe(3)
  })

  it('档位严格递增，且落在每一季的档位上限内', () => {
    const tiers = SEASON_GOALS.map((g) => g.tier)
    for (let i = 1; i < tiers.length; i++) expect(tiers[i]).toBeGreaterThan(tiers[i - 1])
    const maxTier = Math.min(...SEASONS.map((s) => s.maxTier))
    for (const t of tiers) expect(t).toBeGreaterThan(0)
    for (const t of tiers) expect(t).toBeLessThanOrEqual(maxTier)
  })

  it('愿文短到能在一行内读完，且不带换行', () => {
    for (const g of SEASON_GOALS) {
      expect(g.line.length).toBeGreaterThan(4)
      expect(g.line.length).toBeLessThanOrEqual(24)
      expect(g.line).not.toContain('\n')
    }
  })
})
