import { describe, expect, it } from 'vitest'
import { SUB_PER_MAJOR } from '@/data/constants'
import { MAX_MAJOR } from '@/data/realms'
import type { LocalScore } from './leaderboard'
import type { LeaderboardEntry } from './types'
import {
  GHOST_MAX, GHOST_PREFIX, countGhosts, ghostRoster, isGhostId, mergeLeaderboard
} from './rankGhosts'

const REALM_IDX_MAX = MAX_MAJOR * SUB_PER_MAJOR + SUB_PER_MAJOR - 1

function anchorOf(patch: Partial<LocalScore> = {}): LocalScore {
  return { name: '试榜者', towerFloor: 0, power: 0, realmIdx: 0, ...patch }
}

function realEntry(i: number, value: number): LeaderboardEntry {
  return { rank: 0, userId: `u_${i}`, name: `真人${i}`, value, power: value, realmIdx: value }
}

describe('天机虚影(榜上陪榜者)', () => {
  it('同一 anchor 必得同一批人、同一组数值(刷新不跳变)', () => {
    const a = ghostRoster(anchorOf({ towerFloor: 40, power: 5000, realmIdx: 33 }))
    const b = ghostRoster(anchorOf({ towerFloor: 40, power: 5000, realmIdx: 33 }))
    expect(a).toEqual(b)
  })

  it('人数固定、名字不重、userId 全部带虚影前缀', () => {
    const list = ghostRoster(anchorOf())
    expect(list).toHaveLength(GHOST_MAX)
    expect(new Set(list.map((g) => g.name)).size).toBe(GHOST_MAX)
    expect(list.every((g) => isGhostId(g.userId))).toBe(true)
    expect(list.every((g) => g.userId.startsWith(GHOST_PREFIX))).toBe(true)
    // 名字是「姓 + 双字名」,不许出现空串或数字
    expect(list.every((g) => g.name.length === 3)).toBe(true)
  })

  it('新号(三项全 0)也有可看的榜:塔层/战力/境界都不为零', () => {
    const list = ghostRoster(anchorOf())
    expect(list.every((g) => g.towerFloor >= 1)).toBe(true)
    expect(list.every((g) => g.power > 0)).toBe(true)
    expect(list.every((g) => g.realmIdx > 0)).toBe(true)
  })

  it('境界序号夹在合法区间内,塔层不越硬顶', () => {
    const wild = ghostRoster(anchorOf({ towerFloor: 999999, power: 1e15, realmIdx: 9999 }))
    expect(wild.every((g) => g.realmIdx >= 0 && g.realmIdx <= REALM_IDX_MAX)).toBe(true)
    expect(wild.every((g) => g.towerFloor >= 1 && g.towerFloor <= 1000)).toBe(true)
    expect(wild.every((g) => Number.isFinite(g.power) && g.power >= 0)).toBe(true)
  })

  it('榜民随玩家成长上移(不是一张写死的表)', () => {
    const low = ghostRoster(anchorOf({ towerFloor: 20, power: 800, realmIdx: 20 }))
    const high = ghostRoster(anchorOf({ towerFloor: 200, power: 400000, realmIdx: 60 }))
    expect(Math.max(...high.map((g) => g.towerFloor))).toBeGreaterThan(Math.max(...low.map((g) => g.towerFloor)))
    expect(Math.max(...high.map((g) => g.power))).toBeGreaterThan(Math.max(...low.map((g) => g.power)))
  })

  it('三榜取的是同一个人的三项实值(自洽,不出现战力榜首塔层垫底)', () => {
    const list = ghostRoster(anchorOf({ towerFloor: 60, power: 12000, realmIdx: 40 }))
    // 战力最高者,塔层与境界都不该是这批里最低的
    const top = list.reduce((a, b) => (b.power > a.power ? b : a))
    const minTower = Math.min(...list.map((g) => g.towerFloor))
    const minRealm = Math.min(...list.map((g) => g.realmIdx))
    expect(top.towerFloor).toBeGreaterThan(minTower)
    expect(top.realmIdx).toBeGreaterThan(minRealm)
  })
})

describe('真人 + 虚影合并成榜', () => {
  it('空榜时补满 GHOST_MAX 条,名次连续且值降序', () => {
    const merged = mergeLeaderboard([], 'tower', anchorOf(), 50)
    expect(merged).toHaveLength(GHOST_MAX)
    expect(merged.map((e) => e.rank)).toEqual(merged.map((_, i) => i + 1))
    for (let i = 1; i < merged.length; i++) {
      expect(merged[i - 1].value).toBeGreaterThanOrEqual(merged[i].value)
    }
    expect(countGhosts(merged)).toBe(GHOST_MAX)
  })

  it('真人只占部分位置时补到 limit 之内(不超员)', () => {
    const real = Array.from({ length: 40 }, (_, i) => realEntry(i, 1000 - i))
    const merged = mergeLeaderboard(real, 'tower', anchorOf(), 50)
    expect(merged).toHaveLength(50)
    expect(countGhosts(merged)).toBe(10)
  })

  it('真人满员时一条不补(线上真服自动退场)', () => {
    const real = Array.from({ length: 50 }, (_, i) => realEntry(i, 1000 - i))
    const merged = mergeLeaderboard(real, 'power', anchorOf(), 50)
    expect(merged).toHaveLength(50)
    expect(countGhosts(merged)).toBe(0)
  })

  it('真人超过 limit 时按值截断,不掺虚影', () => {
    const real = Array.from({ length: 60 }, (_, i) => realEntry(i, 1000 - i))
    const merged = mergeLeaderboard(real, 'tower', anchorOf(), 50)
    expect(merged).toHaveLength(50)
    expect(countGhosts(merged)).toBe(0)
    expect(merged[49].value).toBe(1000 - 49)
  })

  it('真人名次由值决定,虚影插在其间而不是垫底', () => {
    // 真人只有 1 条且值极小 → 必然被大部分虚影压过
    const real = [realEntry(0, 1)]
    const merged = mergeLeaderboard(real, 'tower', anchorOf(), 50)
    const me = merged.find((e) => e.userId === 'u_0')!
    expect(me.rank).toBeGreaterThan(1)
    expect(merged[0].value).toBeGreaterThanOrEqual(me.value)
  })

  it('不修改传入的真人数组', () => {
    const real = [realEntry(0, 10), realEntry(1, 20)]
    const before = JSON.parse(JSON.stringify(real))
    mergeLeaderboard(real, 'realm', anchorOf(), 50)
    expect(real).toEqual(before)
  })

  it('同一次输入两次合并结果一致(可复现,刷新不乱跳)', () => {
    const real = [realEntry(0, 10)]
    const a = mergeLeaderboard(real, 'power', anchorOf({ power: 300 }), 50)
    const b = mergeLeaderboard(real, 'power', anchorOf({ power: 300 }), 50)
    expect(a).toEqual(b)
  })
})
