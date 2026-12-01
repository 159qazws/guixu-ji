import { describe, expect, it } from 'vitest'
import type { RandomService } from '@/utils/random'
import { lootObtainable, pathsOf, trialObtainable } from '@/data/gongfaSource'
import {
  LOOT_GONGFA_BOSS_CHANCE, LOOT_GONGFA_MOB_CHANCE,
  rollLootGongfa, rollTrialGongfa
} from './gongfaRoll'

// 功法「非买卖」来路的掷法。三条通道(loot / trial)原先只写在数据里却无人兑现,
// 这组用例把「掷出来的东西一定在正确的池子里、且门槛真的生效」钉死。

/** 定序随机源:按给定数列取数,超出则重复最后一个 —— 结果完全可复现 */
function stubRng(seq: number[]): RandomService {
  let i = 0
  const next = () => seq[Math.min(i++, seq.length - 1)] ?? 0
  return {
    next,
    chance: (p) => next() < p,
    float: (lo, hi) => lo + next() * (hi - lo),
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    weighted: (arr) => arr[0]
  }
}

describe('功法掷法:历练掉落(loot)', () => {
  it('首领比杂兵更常掉(两条概率口径分明)', () => {
    expect(LOOT_GONGFA_BOSS_CHANCE).toBeGreaterThan(LOOT_GONGFA_MOB_CHANCE)
    // 同一个 roll,杂兵过不了、首领过得了
    expect(rollLootGongfa(11, stubRng([0.05]), [], false)).toBeUndefined()
    expect(rollLootGongfa(11, stubRng([0.05, 0]), [], true)).toBeDefined()
  })

  it('掷出的功法一定在「当前境界可掉」的池子里', () => {
    for (let major = 1; major <= 11; major++) {
      const pool = lootObtainable(major)
      const id = rollLootGongfa(major, stubRng([0]), [], true)
      if (!pool.length) { expect(id).toBeUndefined(); continue }
      expect(id).toBeDefined()
      expect(pool.map((g) => g.id)).toContain(id)
      // 且其掉落门槛确实已被当前境界满足
      const req = pathsOf(id!).find((p) => p.source === 'loot')!.reqMajor ?? 0
      expect(major).toBeGreaterThanOrEqual(req)
    }
  })

  it('已学的不再掉重样', () => {
    const pool = lootObtainable(11)
    expect(pool.length).toBeGreaterThan(1)
    const owned = pool.slice(0, pool.length - 1).map((g) => g.id)
    const id = rollLootGongfa(11, stubRng([0]), owned, true)
    expect(id).toBe(pool[pool.length - 1].id)
    expect(owned).not.toContain(id)
  })

  it('境界太低、无货可掉时返回 undefined,不硬塞', () => {
    expect(lootObtainable(0, [])).toHaveLength(1) // 只有一条 reqMajor 缺省的门路
    const onlyOne = lootObtainable(0).map((g) => g.id)
    expect(rollLootGongfa(0, stubRng([0]), onlyOne, true)).toBeUndefined()
  })
})

describe('功法掷法:试炼流传(trial)', () => {
  it('三类试炼各自只发对应来路的功法', () => {
    const kinds = ['secret', 'expedition', 'tribulation'] as const
    for (const kind of kinds) {
      const pool = trialObtainable(kind, 11)
      expect(pool.length, `${kind} 池子为空`).toBeGreaterThan(0)
      const id = rollTrialGongfa(kind, 11, stubRng([0]))
      expect(id).toBeDefined()
      expect(pool.map((g) => g.id)).toContain(id)
    }
  })

  it('境界未到门槛则不发(试炼有硬门槛,不是抽就有)', () => {
    // 试炼类功法门槛普遍在 5 境以上,白身自然拿不到
    for (const kind of ['secret', 'expedition', 'tribulation'] as const) {
      expect(trialObtainable(kind, 0)).toHaveLength(0)
      expect(rollTrialGongfa(kind, 0, stubRng([0]))).toBeUndefined()
    }
  })

  it('已学过的不再重复发', () => {
    const pool = trialObtainable('expedition', 11)
    expect(pool.length).toBeGreaterThan(1)
    const owned = pool.slice(0, pool.length - 1).map((g) => g.id)
    expect(rollTrialGongfa('expedition', 11, stubRng([0]), owned)).toBe(pool[pool.length - 1].id)
  })
})
