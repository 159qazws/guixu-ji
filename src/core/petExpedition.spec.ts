import { describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useInventory } from '@/stores/inventory'
import {
  PET_EXPEDITIONS, auditExpeditionPools, expeditionBonus, expeditionDef, expeditionEggChance,
  rollExpedition, type ExpeditionDef
} from '@/data/petExpedition'
import { PET_EGG_MATERIAL_ID } from '@/data/petSource'
import { stoneByTier } from '@/core/formulas'
import { gnValue } from '@/utils/gnum'
import { createRandom, type RandomService } from '@/utils/random'
import { petDef } from '@/data/pets'

// 灵兽远征:只管「闲置的兽能出去换材料」,不产战力。
// 这组用例守住三件事:
//   ① 池里的材料 id 真的存在(否则一生都拿不到);
//   ② 门槛、名额、归期、召回都真的会拦;
//   ③ 奖励不碰任何战斗词条(加成路径仍只有 petMods)。

const DEF: ExpeditionDef = PET_EXPEDITIONS[0]

/** 固定结果的骰子:必出卵、必抽池中第一个 —— 便于断言件数 */
const alwaysRng: RandomService = {
  next: () => 0,
  chance: () => true,
  float: (lo) => lo,
  int: (lo) => lo,
  pick: (arr) => arr[0],
  weighted: (arr) => arr[0]
}

const neverRng: RandomService = { ...alwaysRng, chance: () => false }

function boot(major = 12) {
  freshStores()
  const player = usePlayer()
  player.major = major
  player.ownedPetIds = ['pet_fox', 'pet_crane', 'pet_wolf', 'pet_turtle']
  return player
}

describe('灵兽远征:数据', () => {
  it('三条去路,时长/名额/门槛/产出都成立', () => {
    expect(PET_EXPEDITIONS).toHaveLength(3)
    for (const d of PET_EXPEDITIONS) {
      expect(d.hours, `${d.id} 时长为零`).toBeGreaterThan(0)
      expect(d.slots, `${d.id} 名额为零`).toBeGreaterThan(0)
      expect(d.baseStone, `${d.id} 无灵石`).toBeGreaterThan(0)
      expect(d.baseDrops, `${d.id} 无产出`).toBeGreaterThan(0)
      expect(d.pool.length, `${d.id} 池空`).toBeGreaterThan(0)
    }
  })

  it('材料池一行都不悬空', () => {
    expect(auditExpeditionPools()).toEqual([])
  })

  it('门槛不超过大罗(12),否则永远够不着', () => {
    for (const d of PET_EXPEDITIONS) {
      expect(d.minMajor).toBeGreaterThanOrEqual(1)
      expect(d.minMajor).toBeLessThanOrEqual(12)
    }
  })

  it('越深的路要求越高、给得越多(不是倒挂)', () => {
    const sorted = [...PET_EXPEDITIONS].sort((a, b) => a.hours - b.hours)
    for (let i = 1; i < sorted.length; i++) {
      expect(sorted[i].minMajor).toBeGreaterThanOrEqual(sorted[i - 1].minMajor)
      expect(sorted[i].baseStone).toBeGreaterThan(sorted[i - 1].baseStone)
    }
  })

  it('未知 id 不炸', () => {
    expect(expeditionDef('pe_nope')).toBeUndefined()
  })
})

describe('灵兽远征:掷奖', () => {
  it('材料件数 = 基础件数 + 贡献/4', () => {
    const eggDef = PET_EXPEDITIONS.find((d) => d.eggChance > 0)!
    const pets = [{ quality: 3, rank: 2, level: 10 }]
    const bonus = expeditionBonus(pets)
    const r = rollExpedition(eggDef, pets, alwaysRng)
    const total = Object.values(r.materials).reduce((a, b) => a + b, 0)
    // 全抽同一个 id,件数叠加;必出卵时再 +1
    expect(total).toBe(eggDef.baseDrops + Math.floor(bonus / 4) + 1)
    expect(r.egg).toBe(true)
    expect(r.materials[PET_EGG_MATERIAL_ID]).toBe(1)
  })

  it('灵石走既有 stoneByTier,不另立曲线', () => {
    const pets = [{ quality: 2, rank: 0, level: 0 }]
    const bonus = expeditionBonus(pets)
    const r = rollExpedition(DEF, pets, neverRng)
    expect(gnValue(r.stone)).toBe(gnValue(stoneByTier(DEF.stoneTier, DEF.baseStone + bonus)))
  })

  it('不出卵的路,骰子再怎么偏也不出卵', () => {
    const noEgg = PET_EXPEDITIONS.find((d) => d.eggChance === 0)!
    const r = rollExpedition(noEgg, [], alwaysRng)
    expect(r.egg).toBe(false)
    expect(r.materials[PET_EGG_MATERIAL_ID]).toBeUndefined()
  })

  it('兽卵概率随贡献上涨但封顶 60%', () => {
    const eggDef = PET_EXPEDITIONS.find((d) => d.eggChance > 0)!
    expect(expeditionEggChance(eggDef, 0)).toBe(eggDef.eggChance)
    expect(expeditionEggChance(eggDef, 3)).toBeGreaterThan(eggDef.eggChance)
    expect(expeditionEggChance(eggDef, 999)).toBeCloseTo(0.6)
  })

  it('贡献按品阶/升格/层数算,且不吃 NaN', () => {
    const a = expeditionBonus([{ quality: 1, rank: 0, level: 0 }])
    const b = expeditionBonus([{ quality: 3, rank: 2, level: 10 }])
    expect(b).toBeGreaterThan(a)
    expect(expeditionBonus([{ quality: Number.NaN, rank: Number.NaN, level: Number.NaN }])).toBe(1)
  })
})

describe('灵兽远征:派遣闸门', () => {
  it('境界不足不许遣队', () => {
    const player = boot(1)
    const deep = PET_EXPEDITIONS.find((d) => d.minMajor > 1)!
    const r = player.sendExpedition(deep.id, ['pet_fox'])
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('境')
    expect(player.petExpedition).toBeNull()
  })

  it('未收服/查无此兽不许遣', () => {
    const player = boot()
    expect(player.sendExpedition(DEF.id, ['pet_nope']).ok).toBe(false)
    player.ownedPetIds = ['pet_fox']
    expect(player.sendExpedition(DEF.id, ['pet_crane']).ok).toBe(false)
  })

  it('随行的兽要先遣返', () => {
    const player = boot()
    expect(player.setPet('pet_fox')).toBe(true)
    const r = player.sendExpedition(DEF.id, ['pet_fox'])
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('随行')
  })

  it('名额与空队都拦', () => {
    const player = boot()
    expect(player.sendExpedition(DEF.id, []).ok).toBe(false)
    expect(player.sendExpedition(DEF.id, ['pet_fox', 'pet_crane', 'pet_wolf']).ok).toBe(false)
    expect(player.sendExpedition(DEF.id, ['pet_fox', 'pet_fox']).ok).toBe(true)
    expect(player.petExpedition!.petIds).toEqual(['pet_fox'])
  })

  it('同时只容一队在外', () => {
    const player = boot()
    expect(player.sendExpedition(DEF.id, ['pet_fox']).ok).toBe(true)
    const again = player.sendExpedition(DEF.id, ['pet_crane'])
    expect(again.ok).toBe(false)
    expect(again.reason).toContain('在外')
  })

  it('在外的兽不许设为随行', () => {
    const player = boot()
    player.sendExpedition(DEF.id, ['pet_fox'])
    expect(player.setPet('pet_fox')).toBe(false)
    expect(player.petId).toBe('')
  })

  it('可派的兽排除随行与在外的', () => {
    const player = boot()
    player.setPet('pet_fox')
    player.sendExpedition(DEF.id, ['pet_crane'])
    expect(player.idlePets()).toEqual(['pet_wolf', 'pet_turtle'])
  })
})

describe('灵兽远征:归期与领取', () => {
  const T0 = 1_700_000_000_000

  it('未到归期不许领,队伍不动', () => {
    const player = boot()
    player.sendExpedition(DEF.id, ['pet_fox'], T0)
    const r = player.claimExpedition(T0 + 1000, alwaysRng)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('归期')
    expect(player.petExpedition).not.toBeNull()
  })

  it('到点可领:材料进背包、灵石进账、队伍回营', () => {
    const player = boot()
    const inv = useInventory()
    const res = useResources()
    player.sendExpedition(DEF.id, ['pet_fox'], T0)
    const before = gnValue(res.spiritStone)
    const r = player.claimExpedition(T0 + DEF.hours * 3_600_000, alwaysRng)
    expect(r.ok).toBe(true)
    const reward = r.reward!
    for (const [id, n] of Object.entries(reward.materials)) {
      expect(inv.materialCount(id)).toBeGreaterThanOrEqual(n)
    }
    expect(gnValue(res.spiritStone)).toBe(before + gnValue(reward.stone))
    expect(player.petExpedition).toBeNull()
    expect(player.petOnExpedition('pet_fox')).toBe(false)
  })

  it('远征不产任何战斗词条(底线)', () => {
    const player = boot()
    const before = JSON.stringify(player.finalStats.mods)
    player.sendExpedition(DEF.id, ['pet_fox'], T0)
    player.claimExpedition(T0 + DEF.hours * 3_600_000, alwaysRng)
    expect(JSON.stringify(player.finalStats.mods)).toBe(before)
  })

  it('没有队伍时领取/召回都是空操作', () => {
    const player = boot()
    expect(player.claimExpedition(T0, alwaysRng).ok).toBe(false)
    expect(player.recallExpedition()).toBe(false)
  })

  it('召回:队伍回营,不给东西', () => {
    const player = boot()
    const inv = useInventory()
    player.sendExpedition(DEF.id, ['pet_fox'], T0)
    expect(player.recallExpedition()).toBe(true)
    expect(player.petExpedition).toBeNull()
    expect(inv.materialCount(PET_EGG_MATERIAL_ID)).toBe(0)
  })

  it('领奖用的是同一套随机口径(可复现)', () => {
    const player = boot()
    player.sendExpedition(DEF.id, ['pet_fox'], T0)
    const r = player.claimExpedition(T0 + DEF.hours * 3_600_000, createRandom(42))
    expect(r.ok).toBe(true)
    expect(Object.keys(r.reward!.materials).length).toBeGreaterThan(0)
  })
})

describe('灵兽远征:存档自愈', () => {
  it('无此远征 → 清空', () => {
    const player = boot()
    player.petExpedition = { defId: 'pe_nope', petIds: ['pet_fox'], startAt: 1, endsAt: 2 }
    player.sanitize()
    expect(player.petExpedition).toBeNull()
  })

  it('时间不成立 → 清空', () => {
    const player = boot()
    player.petExpedition = { defId: DEF.id, petIds: ['pet_fox'], startAt: 100, endsAt: 50 }
    player.sanitize()
    expect(player.petExpedition).toBeNull()
  })

  it('兽已不在家 → 队伍作废(而不是带着不存在的人跑)', () => {
    const player = boot()
    player.petExpedition = { defId: DEF.id, petIds: ['p_ghost'], startAt: 1, endsAt: 2 }
    player.sanitize()
    expect(player.petExpedition).toBeNull()
  })

  it('随行与远征撞车 → 清随行', () => {
    const player = boot()
    player.petId = 'pet_fox'
    player.petExpedition = { defId: DEF.id, petIds: ['pet_fox'], startAt: 1, endsAt: 2 }
    player.sanitize()
    expect(player.petId).toBe('')
  })

  it('合法记录原样保留', () => {
    const player = boot()
    const st = { defId: DEF.id, petIds: ['pet_fox'], startAt: 100, endsAt: 100 + DEF.hours * 3_600_000 }
    player.petExpedition = { ...st }
    player.sanitize()
    expect(player.petExpedition).toEqual(st)
  })
})

describe('灵兽远征:名册对得上', () => {
  it('用到的兽都是真实灵兽', () => {
    expect(petDef('pet_fox')).toBeTruthy()
    for (const d of PET_EXPEDITIONS) {
      expect(d.pool.every((id) => typeof id === 'string' && id.length > 0)).toBe(true)
    }
  })
})
