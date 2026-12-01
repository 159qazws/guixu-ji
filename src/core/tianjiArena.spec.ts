import { describe, expect, it } from 'vitest'
import { createRandom } from '@/utils/random'
import { resolveCombat } from '@/core/combat'
import { celestialAnchor } from '@/core/gauntlet'
import { gnMulN } from '@/utils/gnum'
import {
  ARENA_MAX_RANK, ARENA_RANKS, arenaRankByIndex
} from '@/data/tianjiArena'
import { arenaAnchorTier, arenaFoeOf, arenaPromoteReward, arenaStoneOf } from '@/core/tianjiArena'
import { gnValue } from '@/utils/gnum'
import type { CombatantSnap, StatMods } from '@/types'

// 天机之争的可达性审计(「定义了就得真能打」)。
// 擂台段位表若定义了一段**永远打不过**的敌影,玩家爬到那里就卡死 —— 这条必须红灯。
// 两把尺:
//   ① 数值自洽:段位偏移 ≤ 3、倍率有上限、奖赏单调不减(不出现「高段反而少给」);
//   ② 实际可胜:该段敌影**至少在一个境界**上打得赢(段位自限:打不过就爬不上去,故只需
//      证明「不是死段」)。为免依赖 pinia,这里手搓一份「朴素构筑」的玩家快照。

/** 一个朴素构筑玩家的面板(只用基础模组,不叠极端词条) */
function plainMods(): StatMods {
  return { attackPct: 0.3, defensePct: 0.3, hpPct: 0.3 }
}

/**
 * 手搓玩家快照:锚点取 powerScale(major+1)(「本国圆满」基准)× 成长度 g × 朴素模组。
 * g 表示「在本境内练到什么程度」—— 1 是同境界刚入门,3.6(≈跨一境的倍率)是小成者。
 */
function plainSnap(major: number, g = 1): CombatantSnap {
  const ref = celestialAnchor(Math.min(12, major + 1))
  const scale = g * (1 + (plainMods().attackPct ?? 0))
  return {
    name: '试法者',
    attack: gnMulN(ref.attack, scale),
    defense: gnMulN(ref.defense, scale),
    maxHp: gnMulN(ref.maxHp, scale),
    speed: 1,
    mods: plainMods(),
    skills: [],
    phases: []
  }
}

describe('天机之争:段表自洽', () => {
  it('段位偏移不超过 3 阶,倍率有上限(不会出现碾压级敌影)', () => {
    for (const r of ARENA_RANKS) {
      expect(r.tierOffset, `${r.name} 偏移过大`).toBeLessThanOrEqual(3)
      expect(r.tierOffset).toBeGreaterThanOrEqual(0)
      for (const mul of [r.atkR, r.defR, r.hpR]) {
        expect(mul, `${r.name} 倍率过大`).toBeLessThanOrEqual(1.5)
        expect(mul).toBeGreaterThan(0)
      }
    }
  })

  it('奖赏单调不减:高段一场胜,名声与灵石不比低段少', () => {
    for (let i = 1; i < ARENA_RANKS.length; i++) {
      expect(arenaRankByIndex(i).fame, `${ARENA_RANKS[i].name} 名声倒退`).toBeGreaterThanOrEqual(arenaRankByIndex(i - 1).fame)
      expect(arenaRankByIndex(i).stoneN).toBeGreaterThanOrEqual(arenaRankByIndex(i - 1).stoneN)
    }
  })

  it('锚点阶封顶 12(大罗上限),不越界', () => {
    for (const major of [1, 2, 6, 12]) {
      for (let i = 0; i <= ARENA_MAX_RANK; i++) {
        const t = arenaAnchorTier(major, i)
        expect(t).toBeGreaterThanOrEqual(1)
        expect(t).toBeLessThanOrEqual(12)
      }
    }
  })
})

describe('天机之争:每段真能打赢(可达性)', () => {
  it('每一段:存在「某境界 × 某成长度」的玩家打得赢(不是死段)', () => {
    const GROWTH = [1, 1.8, 2.6, 3.6]
    for (let rank = 0; rank <= ARENA_MAX_RANK; rank++) {
      let anyWin = 0
      for (let major = 2; major <= 12 && anyWin === 0; major++) {
        for (const g of GROWTH) {
          const foe = arenaFoeOf(rank, major, plainMods())
          const player = plainSnap(major, g)
          for (let s = 0; s < 24; s++) {
            if (resolveCombat(player, foe, createRandom(major * 1000 + rank * 31 + s)).win) { anyWin++; break }
          }
          if (anyWin > 0) break
        }
      }
      expect(anyWin, `第 ${rank + 1} 段(${arenaRankByIndex(rank).name})任何境界 / 成长度都一局不胜`).toBeGreaterThan(0)
    }
  })

  it('同段(offset 0 的两段)在该境界即可胜,无须跨阶', () => {
    // 初照 / 照影偏移为 0,锚点 = 境界+1(同境界圆满者),朴素玩家应当打得动
    for (const rank of [0, 1]) {
      const major = 4
      const foe = arenaFoeOf(rank, major, plainMods())
      const player = plainSnap(major)
      let wins = 0
      for (let s = 0; s < 40; s++) {
        if (resolveCombat(player, foe, createRandom(s + rank * 7)).win) wins++
      }
      expect(wins, `第 ${rank + 1} 段同境界不应一局不胜`).toBeGreaterThan(0)
    }
  })

  it('升段奖与胜场奖都为正(升段不会是空手)', () => {
    const p = arenaPromoteReward(4)
    expect(p.fame).toBeGreaterThan(0)
    expect(gnValue(p.stone)).toBeGreaterThan(0)
    expect(gnValue(arenaStoneOf(0, 4, true))).toBeGreaterThan(0)
  })
})
