import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useBosses } from '@/stores/bosses'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { createRandom } from '@/utils/random'
import { gnValue } from '@/utils/gnum'
import {
  ARENA_MAX_RANK, ARENA_STARS_PER_RANK, ARENA_RANKS, arenaRankByIndex
} from '@/data/tianjiArena'
import {
  arenaAnchorTier, arenaFoeOf, arenaFameOf, arenaStoneOf, starStep
} from '@/core/tianjiArena'

// 天机之争(擂台段位赛):造敌走既有唯一出口,段位只认净胜星,奖赏只落两把尺。
// 这组用例守三件事:① 造敌真的与境界挂钩(不是写死);② 升/降段口径确定;
// ③ 奖赏真的到账,且不动任何属性(擂台不给你属性加成,只给名声与灵石)。

function setMajor(major: number) {
  const p = usePlayer()
  p.major = major
  return p
}

describe('天机之争:造敌出口', () => {
  it('敌影锚点阶 = 玩家境界 + 1 + 段位偏移,封顶 12 阶', () => {
    expect(arenaAnchorTier(2, 0)).toBe(3) // 同境界圆满者
    expect(arenaAnchorTier(2, 3)).toBe(4) // tierOffset 1
    expect(arenaAnchorTier(2, 8)).toBe(6) // tierOffset 3
    // 封顶:高境界 + 偏移 3 也不越 12
    expect(arenaAnchorTier(11, 8)).toBe(12)
    expect(arenaAnchorTier(99, 8)).toBe(12)
  })

  it('敌影三维随段位抬升(高段不会比低段还弱)', () => {
    freshStores()
    const p = setMajor(4)
    const low = arenaFoeOf(0, p.major, p.finalStats.mods)
    const high = arenaFoeOf(ARENA_MAX_RANK, p.major, p.finalStats.mods)
    expect(gnValue(high.maxHp)).toBeGreaterThan(gnValue(low.maxHp))
    expect(gnValue(high.attack)).toBeGreaterThan(0)
  })

  it('未知段下标不炸(夹回合法范围)', () => {
    freshStores()
    const p = setMajor(3)
    expect(arenaFoeOf(-5, p.major, p.finalStats.mods).name).toContain(ARENA_RANKS[0].name)
    expect(arenaFoeOf(999, p.major, p.finalStats.mods).name).toContain(arenaRankByIndex(ARENA_MAX_RANK).name)
  })
})

describe('天机之争:净胜星升降段', () => {
  it('胜 +1 星;满星升段并清零', () => {
    let s = { rankIndex: 0, stars: 0 }
    for (let i = 0; i < ARENA_STARS_PER_RANK - 1; i++) {
      const r = starStep(s.rankIndex, s.stars, true)
      expect(r.promoted).toBe(false)
      s = { rankIndex: r.rankIndex, stars: r.stars }
    }
    const up = starStep(s.rankIndex, s.stars, true)
    expect(up.promoted).toBe(true)
    expect(up.rankIndex).toBe(1)
    expect(up.stars).toBe(0)
  })

  it('负 -1 星;见负跌段但不跌穿地板', () => {
    // 段内:星级递减
    const a = starStep(2, 2, false)
    expect(a.rankIndex).toBe(2)
    expect(a.stars).toBe(1)
    // 0 星再败:跌一段,星级回到满星差一
    const b = starStep(2, 0, false)
    expect(b.rankIndex).toBe(1)
    expect(b.stars).toBe(ARENA_STARS_PER_RANK - 1)
    // 地板:初段 0 星再败仍在初段 0 星
    const c = starStep(0, 0, false)
    expect(c.rankIndex).toBe(0)
    expect(c.stars).toBe(0)
  })

  it('已至顶段:满星不再溢出(封在满星)', () => {
    const r = starStep(ARENA_MAX_RANK, ARENA_STARS_PER_RANK - 1, true)
    expect(r.rankIndex).toBe(ARENA_MAX_RANK)
    expect(r.stars).toBe(ARENA_STARS_PER_RANK)
    expect(r.atCeiling).toBe(true)
    expect(r.promoted).toBe(false)
  })
})

describe('天机之争:奖赏只落两把尺,不动属性', () => {
  beforeEach(() => freshStores())

  it('段位越高,一场胜的名声与灵石越多', () => {
    expect(arenaFameOf(ARENA_MAX_RANK, true)).toBeGreaterThan(arenaFameOf(0, true))
    expect(gnValue(arenaStoneOf(ARENA_MAX_RANK, 4, true))).toBeGreaterThan(gnValue(arenaStoneOf(0, 4, true)))
    // 败无奖
    expect(arenaFameOf(5, false)).toBe(0)
  })

  it('fightArena:胜则名声与灵石到账,不产生任何属性加成', () => {
    freshStores()
    const p = setMajor(3)
    const bosses = useBosses()
    const res = useResources()
    const beforeFame = gnValue(res.currencyOf('mingsheng'))
    const beforeStone = gnValue(res.spiritStone)
    const beforeMods = JSON.stringify(p.finalStats.mods)
    // 用固定种子反复上台,直到有一场胜利(段位赛本身有胜负,不强求首战必胜)
    let won = false
    for (let i = 0; i < 20 && !won; i++) {
      const r = bosses.fightArena(createRandom(i + 1), Date.UTC(2026, 0, 1) + i)
      if (r.ok && r.win) won = true
    }
    expect(won).toBe(true)
    expect(gnValue(res.currencyOf('mingsheng'))).toBeGreaterThan(beforeFame)
    expect(gnValue(res.spiritStone)).toBeGreaterThan(beforeStone)
    // 底线:擂台不给属性
    expect(JSON.stringify(p.finalStats.mods)).toBe(beforeMods)
  })

  it('未达金丹:上台被拦;达则放行', () => {
    freshStores()
    const bosses = useBosses()
    setMajor(1)
    const gateLow = bosses.arenaGate()
    expect(gateLow.ok).toBe(false)
    setMajor(2)
    expect(bosses.arenaGate().ok).toBe(true)
  })

  it('今日次数用尽即拦下,跨日重置', () => {
    freshStores()
    const bosses = useBosses()
    setMajor(3)
    const day = Date.UTC(2026, 0, 5)
    for (let i = 0; i < 3; i++) bosses.fightArena(createRandom(i + 7), day + i)
    expect(bosses.arenaLeft(day)).toBe(0)
    expect(bosses.arenaGate(day).ok).toBe(false)
    // 次日:次数回来了
    expect(bosses.arenaLeft(day + 86_400_000)).toBe(3)
    expect(bosses.arenaGate(day + 86_400_000).ok).toBe(true)
  })
})

describe('天机之争:存档与转世', () => {
  beforeEach(() => freshStores())

  it('坏档自愈:越界段位夹回,日志里的非串剔掉,生涯不低于当下', () => {
    freshStores()
    localStorage.setItem('guixu.bosses', JSON.stringify({
      arenaRank: 99,
      arenaStars: 99,
      arenaBest: -3,
      arenaStreak: 'x',
      arenaDay: -1,
      arenaToday: 99,
      arenaLog: ['ok', 3, null, 'ok2'],
      tianjiToday: 5
    }))
    const bosses = useBosses()
    expect(bosses.arenaRank).toBe(ARENA_MAX_RANK)
    expect(bosses.arenaStars).toBe(ARENA_STARS_PER_RANK)
    expect(bosses.arenaBest).toBe(ARENA_MAX_RANK)
    expect(bosses.arenaStreak).toBe(0)
    expect(bosses.arenaToday).toBe(3)
    expect(bosses.arenaLog).toEqual(['ok', 'ok2'])
  })

  it('转世:段位/连胜清零,生涯最高段位跨世保留', () => {
    freshStores()
    const bosses = useBosses()
    setMajor(5)
    bosses.arenaRank = 4
    bosses.arenaBest = 4
    bosses.arenaStars = 2
    bosses.arenaStreak = 3
    bosses.resetForRebirth()
    expect(bosses.arenaRank).toBe(0)
    expect(bosses.arenaStars).toBe(0)
    expect(bosses.arenaStreak).toBe(0)
    expect(bosses.arenaBest).toBe(4) // 生涯纪录跨世
  })
})
