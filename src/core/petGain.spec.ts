import { describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { PETS } from '@/data/pets'
import { EVENTS } from '@/data/events'
import { MAX_MAJOR } from '@/data/realms'
import { eggPathOf, marketPets, petPathsOf } from '@/data/petSource'
import { gainPetFrom, hatchableEggPets, petPoolFor } from './petGain'
import { createRandom, type RandomService } from '@/utils/random'

// ROADMAP §2.3:六条来路里 tame / secret / egg 这三条「要掷一次」的由本模块产出。
// 这里守两件事:
//   1. 掷点行为本身 —— 池空不消耗随机数、命中才记账、门槛与 trialKind 真的在把关;
//   2. 20 只兽**全都**接在一条真会产出的来路上 —— 数据表里写了来路不算数,得有代码给兽。

/** 会记账的 rng:用来确认「池空时一次随机数都不消耗」(不扰动既有序列) */
function spyRandom(seed = 1): { rng: RandomService; calls: () => number } {
  const base = createRandom(seed)
  let calls = 0
  const rng: RandomService = {
    next: () => { calls++; return base.next() },
    chance: (p) => { calls++; return base.chance(p) },
    float: (lo, hi) => { calls++; return base.float(lo, hi) },
    int: (lo, hi) => { calls++; return base.int(lo, hi) },
    pick: <T>(arr: readonly T[]) => { calls++; return base.pick(arr) },
    weighted: <T>(arr: readonly T[], w: (x: T) => number) => { calls++; return base.weighted(arr, w) }
  }
  return { rng, calls: () => calls }
}

describe('灵兽来路:战而伏之 / 秘境内得(掷点)', () => {
  it('池空时直接返回,一次随机数都不消耗', () => {
    freshStores()
    const { rng, calls } = spyRandom()
    // 炼气期(大境界 0)够不着任何 tame 来路 —— 池空,不该白掷
    expect(gainPetFrom('tame', 0, rng, { chance: 1 })).toBeUndefined()
    expect(calls()).toBe(0)
  })

  it('概率命中即收服,并记进「已收服」', () => {
    freshStores()
    const player = usePlayer()
    const got = gainPetFrom('tame', 2, createRandom(7), { chance: 1 })
    expect(got).toBeDefined()
    expect(player.ownsPet(got!.id)).toBe(true)
  })

  it('概率不中则一只不取', () => {
    freshStores()
    const player = usePlayer()
    expect(gainPetFrom('tame', 2, createRandom(7), { chance: 0 })).toBeUndefined()
    expect(player.ownedPetIds).toEqual([])
  })

  it('境界不够就够不着(门槛由 reqMajor 把关)', () => {
    freshStores()
    expect(petPoolFor('tame', 1)).toHaveLength(0)
    expect(petPoolFor('tame', 2).length).toBeGreaterThan(0)
  })

  it('已收服的兽不入池 —— 同一条来路不会重复给在册的兽', () => {
    freshStores()
    const player = usePlayer()
    for (const p of petPoolFor('tame', MAX_MAJOR)) player.acquirePet(p.id)
    const { rng, calls } = spyRandom()
    expect(gainPetFrom('tame', MAX_MAJOR, rng, { chance: 1 })).toBeUndefined()
    expect(calls()).toBe(0)
  })

  it('秘境内得:trialKind 把「秘境」与「天界远征」两批兽分开', () => {
    freshStores()
    const secretIds = petPoolFor('secret', MAX_MAJOR, 'secret').map((p) => p.id)
    const expeditionIds = petPoolFor('secret', MAX_MAJOR, 'expedition').map((p) => p.id)
    expect(secretIds).toContain('pet_zhenling')
    expect(expeditionIds).toContain('pet_yinglong')
    expect(expeditionIds).not.toContain('pet_zhenling')
    // 两批不重叠:一只兽只归一处秘境
    expect(secretIds.some((id) => expeditionIds.includes(id))).toBe(false)
  })
})

describe('灵兽来路:蛋中孵化(可孵清单)', () => {
  it('只列门槛够、且还没收服的蛋生兽', () => {
    freshStores()
    const player = usePlayer()
    expect(hatchableEggPets(0)).toEqual([])
    const atMax = hatchableEggPets(MAX_MAJOR).map((p) => p.id)
    expect(atMax.length).toBeGreaterThan(0)
    for (const id of atMax) expect(eggPathOf(id)).toBeDefined()
    // 收服一只后从可孵清单里消失
    const first = atMax[0]
    player.acquirePet(first)
    expect(hatchableEggPets(MAX_MAJOR).map((p) => p.id)).not.toContain(first)
  })
})

/** events.ts 里真会发给玩家的灵兽 id —— wild / gift 两条来路的真实产出点 */
function eventPetIds(): Set<string> {
  const ids = new Set<string>()
  for (const ev of EVENTS) {
    for (const choice of ev.choices) {
      for (const outcome of choice.outcomes) {
        for (const ef of outcome.effects) {
          if (ef.type === 'pet') ids.add(ef.id)
        }
      }
    }
  }
  return ids
}

describe('灵兽取得:20 只全都真的有路可走', () => {
  it('每只兽都接在一条「真会产出」的来路上', () => {
    freshStores()
    const market = new Set(marketPets().map((m) => m.def.id))
    const eventGrants = eventPetIds()
    const unreachable: string[] = []
    for (const p of PETS) {
      const paths = petPathsOf(p.id)
      const ok =
        market.has(p.id) ||                                   // 坊市买(PathView)
        !!eggPathOf(p.id) ||                                  // 蛋中孵化(stores/player.startEggHatch)
        paths.some((x) => x.source === 'tame' && (x.reqMajor ?? 0) <= MAX_MAJOR) ||   // 战而伏之(exploration 首领战)
        paths.some((x) => x.source === 'secret' && (x.reqMajor ?? 0) <= MAX_MAJOR) || // 秘境内得(secretRealm / CelestialView)
        eventGrants.has(p.id)                                 // 野外遇着 / 前辈相赠(events 的 pet 效果)
      if (!ok) unreachable.push(`${p.name}(${p.id})`)
    }
    expect(unreachable, `以下灵兽没有任何代码会给:${unreachable.join('、')}`).toEqual([])
  })

  it('events 里的 pet 效果不会指向不存在的兽', () => {
    for (const id of eventPetIds()) {
      expect(PETS.some((p) => p.id === id), `事件发了不存在的兽 ${id}`).toBe(true)
    }
  })
})
