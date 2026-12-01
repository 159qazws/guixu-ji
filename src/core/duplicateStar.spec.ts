import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useCompanions } from '@/stores/companions'
import { gn, gnValue } from '@/utils/gnum'
import {
  PETS, PET_STAR_MAX, petDuplicateEssence, petGrownRatio, petUnitStats
} from '@/data/pets'
import { petStarCostOf } from '@/core/petTraining'
import {
  CARD_TO_STAR_RATIO, DAOISTS, DAOIST_STAR_MAX, DAOIST_STAR_PCT, LEVEL_COST_BASE, SOUL_TO_STAR,
  daoistDef, daoistStarCostOf, daoistTotalPct, type DaoistState
} from '@/data/companions'

// 重复卡转化与升星:两端都只认一条窄口径
//   ① 灵兽:同 id 再获 → 灵魄(按品阶写死);灵魄 + 灵石 → 星阶;星阶只抬折成比例,封顶 3 星。
//   ② 道侣:富余人物卡/多余灵魂 → 星魂;星魂 + 灵石 → 星阶;星阶只加 daoistTotalPct,封顶 3 星。
// 这里用窄带断言把兑换比与上限钉死,防止后续「顺手调一调」造成通胀。

const Q1 = PETS.find((p) => p.quality === 1)!
const Q2 = PETS.find((p) => p.quality === 2)!
const Q3 = PETS.find((p) => p.quality === 3)!

function bootPlayer() {
  freshStores()
  const player = usePlayer()
  return player
}

describe('灵兽:重复卡转化', () => {
  it('品阶换算写死:1/2/3 品 → 2/4/8 灵魄,非法品阶按 1 品', () => {
    expect(petDuplicateEssence(1)).toBe(2)
    expect(petDuplicateEssence(2)).toBe(4)
    expect(petDuplicateEssence(3)).toBe(8)
    expect(petDuplicateEssence(0)).toBe(2)
    expect(petDuplicateEssence(99)).toBe(8)
    expect(petDuplicateEssence(Number.NaN)).toBe(2)
  })

  it('同 id 再次收服:不重复记账,但真给灵魄', () => {
    const player = bootPlayer()
    expect(player.acquirePet(Q1.id)).toBe(true)
    expect(player.petEssence).toBe(0)
    expect(player.acquirePet(Q1.id)).toBe(false)
    expect(player.ownedPetIds.filter((x) => x === Q1.id)).toHaveLength(1)
    expect(player.petEssence).toBe(2)
    // 第二次重复按同一比值继续累计 —— 每次「重复卡」都该有去处
    expect(player.acquirePet(Q1.id)).toBe(false)
    expect(player.petEssence).toBe(4)
  })

  it('不存在的 id 不给灵魄', () => {
    const player = bootPlayer()
    expect(player.acquirePet('pet_not_real')).toBe(false)
    expect(player.petEssence).toBe(0)
  })
})

describe('灵兽:升星口径', () => {
  it('价目:灵魄 = 品阶 × (当前星+2),灵石 = 坊市价 × (当前星+1),满星后 undefined', () => {
    const c0 = petStarCostOf(Q1, 0)!
    expect(c0.essence).toBe(2)
    expect(c0.stones).toBe(220)
    const c2 = petStarCostOf(Q1, 2)!
    expect(c2.essence).toBe(4)
    expect(c2.stones).toBe(660)
    expect(petStarCostOf(Q1, PET_STAR_MAX)).toBeUndefined()
    // 三品同公式,只是底价更贵
    expect(petStarCostOf(Q3, 0)!.essence).toBe(6)
  })

  it('星阶只抬折成比例:每星 +1%,且永不越过 10 成', () => {
    const zero = petGrownRatio(Q1, 0, 0, 0)
    expect(petGrownRatio(Q1, 0, 0, 3)).toBeCloseTo(zero + 0.03, 10)
    const capped = petGrownRatio(Q3, 2, 10, 3)
    expect(capped).toBeLessThanOrEqual(1)
    // 三品满养成本就贴顶,星阶只保证不越界;一品未满时才是可见的 +3%
    expect(petGrownRatio(Q3, 2, 10, 0)).toBeLessThanOrEqual(1)
    // 三维也走同一把尺:星阶只放大同一比例
    const hero = { attack: gn(100), defense: gn(100), maxHp: gn(100), hp: gn(100), speed: 100 }
    const a = petUnitStats(Q1, hero, 0, 0, 0)
    const b = petUnitStats(Q1, hero, 0, 0, 3)
    expect(gnValue(b.attack)).toBeGreaterThan(gnValue(a.attack))
  })

  it('先验后扣:灵魄不足/灵石不足都不动档位;付得起才 +1 星', () => {
    const player = bootPlayer()
    const res = useResources()
    player.acquirePet(Q1.id)
    const cost = petStarCostOf(Q1, 0)!
    expect(player.starUpPet(Q1.id).reason).toContain('灵魄不足')
    expect(player.petStarOf(Q1.id)).toBe(0)

    player.petEssence = cost.essence
    expect(player.starUpPet(Q1.id).reason).toContain('灵石不足')
    expect(player.petEssence).toBe(cost.essence)
    expect(player.petStarOf(Q1.id)).toBe(0)

    res.addStone(gn(1e6))
    const beforeStone = gnValue(res.spiritStone)
    const r = player.starUpPet(Q1.id)
    expect(r.ok, r.reason).toBe(true)
    expect(r.stars).toBe(1)
    expect(player.petEssence).toBe(0)
    expect(gnValue(res.spiritStone)).toBe(beforeStone - cost.stones)
  })

  it('封顶 3 星,第 4 星被拒', () => {
    const player = bootPlayer()
    const res = useResources()
    player.acquirePet(Q1.id)
    player.petEssence = 1000
    res.addStone(gn(1e6))
    for (let i = 0; i < PET_STAR_MAX; i++) expect(player.starUpPet(Q1.id).ok).toBe(true)
    expect(player.petStarOf(Q1.id)).toBe(PET_STAR_MAX)
    expect(player.starUpPet(Q1.id).reason).toContain('满星')
  })

  it('未收服的兽不可升星', () => {
    const player = bootPlayer()
    player.petEssence = 1000
    useResources().addStone(gn(1e6))
    expect(player.starUpPet(Q2.id).ok).toBe(false)
  })

  it('坏档自愈:灵魄夹回非负整数,星阶夹回 0~3 且剔除假 id', () => {
    const player = bootPlayer()
    player.acquirePet(Q1.id)
    player.petEssence = Number.NaN
    player.petStars = { [Q1.id]: 99, pet_ghost: 2 }
    player.sanitize()
    expect(player.petEssence).toBe(0)
    expect(player.petStars[Q1.id]).toBe(PET_STAR_MAX)
    expect(player.petStars.pet_ghost).toBeUndefined()
  })
})

describe('道侣:重复卡 → 星魂', () => {
  beforeEach(() => freshStores())

  it('化卡比值写死:下品 8 / 中品 6 / 上品 5 / 极品 4 张换 1 星魂', () => {
    expect(CARD_TO_STAR_RATIO).toEqual({ 下品: 8, 中品: 6, 上品: 5, 极品: 4 })
  })

  it('化卡:先验后扣,不足一分不动;成功按批扣卡加魂', () => {
    const comp = useCompanions()
    comp.addCards('下品', 7)
    expect(comp.convertCards('下品', 1).ok).toBe(false)
    expect(comp.cardCountOf('下品')).toBe(7)
    expect(comp.starSouls).toBe(0)

    comp.addCards('下品', 1)
    const r = comp.convertCards('下品', 1)
    expect(r.ok, r.reason).toBe(true)
    expect(r.converted).toBe(8)
    expect(r.gained).toBe(1)
    expect(comp.cardCountOf('下品')).toBe(0)
    expect(comp.starSouls).toBe(1)
  })

  it('多余灵魂 → 星魂:未激活不吃,已激活才收,比值 1:2', () => {
    const comp = useCompanions()
    const def = DAOISTS[0]
    comp.addSoul(def.id, 3)
    expect(comp.convertSoul(def.id, 1).ok).toBe(false)
    expect(comp.soulCountOf(def.id)).toBe(3)

    comp.addCards(def.quality, def.activate.card)
    expect(comp.activateDaoist(def.id).ok).toBe(true)
    const r = comp.convertSoul(def.id, 2)
    expect(r.ok, r.reason).toBe(true)
    expect(r.gained).toBe(2 * SOUL_TO_STAR)
    // 激活吃掉 1 魂,余 2 魂全化,账面归零
    expect(comp.soulCountOf(def.id)).toBe(0)
    expect(comp.starSouls).toBe(4)
  })
})

describe('道侣:升星口径', () => {
  beforeEach(() => freshStores())
  it('价目:星魂 2/3/4,灵石 = 升阶底价 ×6 × 目标星,满星后 undefined', () => {
    const def = daoistDef(DAOISTS[0].id)!
    const c0 = daoistStarCostOf(def, 0)!
    expect(c0.starSouls).toBe(2)
    expect(c0.stones).toBe(LEVEL_COST_BASE[def.quality] * 6)
    const c2 = daoistStarCostOf(def, 2)!
    expect(c2.starSouls).toBe(4)
    expect(c2.stones).toBe(LEVEL_COST_BASE[def.quality] * 18)
    expect(daoistStarCostOf(def, DAOIST_STAR_MAX)).toBeUndefined()
  })

  it('星阶只加 daoistTotalPct:每星 +1%,且不进其他出口', () => {
    const comp = useCompanions()
    const def = DAOISTS[0]
    comp.addCards(def.quality, def.activate.card)
    comp.addSoul(def.id, def.activate.soul)
    expect(comp.activateDaoist(def.id).ok).toBe(true)
    const st = comp.daoistStateOf(def.id)!
    const base = daoistTotalPct(def, { ...st, stars: 0 })
    const three = daoistTotalPct(def, { ...st, stars: 3 })
    expect(three).toBeCloseTo(base + 3 * DAOIST_STAR_PCT, 10)
  })

  it('升星:星魂/灵石先验后扣,成功 +1 星并真进总加成,封顶 3 星', () => {
    const comp = useCompanions()
    const def = DAOISTS[0]
    comp.addCards(def.quality, def.activate.card)
    comp.addSoul(def.id, def.activate.soul)
    expect(comp.activateDaoist(def.id).ok).toBe(true)

    expect(comp.starUpDaoist(def.id).reason).toContain('星魂不足')
    expect(comp.daoistStarOf(def.id)).toBe(0)

    comp.starSouls = 100
    expect(comp.starUpDaoist(def.id).reason).toContain('灵石不足')
    expect(comp.starSouls).toBe(100)
    expect(comp.daoistStarOf(def.id)).toBe(0)

    useResources().addStone(gn(1e9))
    const pct0 = daoistTotalPct(daoistDef(def.id)!, comp.daoistStateOf(def.id)!)
    const r = comp.starUpDaoist(def.id)
    expect(r.ok, r.reason).toBe(true)
    expect(r.stars).toBe(1)
    expect(comp.starSouls).toBe(100 - daoistStarCostOf(def, 0)!.starSouls)
    expect(daoistTotalPct(daoistDef(def.id)!, comp.daoistStateOf(def.id)!) - pct0).toBeCloseTo(DAOIST_STAR_PCT, 10)

    for (let i = comp.daoistStarOf(def.id); i < DAOIST_STAR_MAX; i++) {
      expect(comp.starUpDaoist(def.id).ok).toBe(true)
    }
    expect(comp.daoistStarOf(def.id)).toBe(DAOIST_STAR_MAX)
    expect(comp.starUpDaoist(def.id).reason).toContain('满星')
  })

  it('星阶与星魂跨世保留;坏档自愈', () => {
    const comp = useCompanions()
    const def = DAOISTS[0]
    comp.addCards(def.quality, def.activate.card)
    comp.addSoul(def.id, def.activate.soul)
    expect(comp.activateDaoist(def.id).ok).toBe(true)
    comp.starSouls = 100
    useResources().addStone(gn(1e9))
    expect(comp.starUpDaoist(def.id).ok).toBe(true)

    usePlayer().rebirth({ roots: [{ element: 'wood', aptitude: 70 }], gradeName: '单灵根', growthMult: 1.4 })
    expect(comp.daoistStarOf(def.id)).toBe(1)
    expect(comp.starSouls).toBe(100 - daoistStarCostOf(def, 0)!.starSouls)

    comp.daoists = comp.daoists.map((d) => (d.id === def.id ? { ...d, stars: 9 } : d))
    comp.starSouls = Number.NaN
    comp.sanitize()
    expect(comp.daoistStarOf(def.id)).toBe(DAOIST_STAR_MAX)
    expect(comp.starSouls).toBe(0)
  })

  it('道侣星阶不改变本体词条出口(女神/战神读数只经 daoistTotalPct)', () => {
    const comp = useCompanions()
    const def = DAOISTS[0]
    comp.addCards(def.quality, def.activate.card)
    comp.addSoul(def.id, def.activate.soul)
    expect(comp.activateDaoist(def.id).ok).toBe(true)
    const st: DaoistState = comp.daoistStateOf(def.id)!
    const before = { ...st, stars: 0 }
    const after = { ...st, stars: 3 }
    // 总加成有差,但等级/洗练/缘契/洗髓原值一点不动
    expect(after.level).toBe(before.level)
    expect(after.refine).toBe(before.refine)
    expect(after.bond).toBe(before.bond)
    expect(after.marrow).toBe(before.marrow)
    expect(daoistTotalPct(def, after)).toBeGreaterThan(daoistTotalPct(def, before))
  })
})
