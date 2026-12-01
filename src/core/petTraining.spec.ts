import { describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useInventory } from '@/stores/inventory'
import { useResources } from '@/stores/resources'
import {
  PET_LEVEL_MAX, PET_SKILLS, PET_SKILL_MOD_CAP, PETS,
  petDef, petGrownRatio, petRankMaxOf, petSkillDef, petUnitRatio, petUnitStats
} from '@/data/pets'
import { PET_EGG_MATERIAL_ID, petPathsOf } from '@/data/petSource'
import { PET_MERGED_MOD_CAP, auditPetTraining, nextGrowthStep } from '@/core/petTraining'
import { gn, gnValue } from '@/utils/gnum'

// 灵兽养成(修炼 / 进化 / 神通)这组用例守三件事:
//   1. 全表可达 —— 每只兽都有可走的路、每门神通都有人学得会,且成长曲线只升不降;
//   2. 真的改了数据 —— 修炼 / 升格 / 神通都会改变出战折算或面板词条,不是只加个按钮;
//   3. 红线 —— 单条 ≤5%、本体 + 神通的同一属性键 ≤20%,且加成只从既有的「灵兽」出口进面板。

const FOX = PETS.find((p) => p.quality === 1)!.id
const hero = { attack: gn(1000), defense: gn(500), maxHp: gn(8000), speed: 10 }

/** 备好一只已收服且随行的兽 + 足量兽卵灵石(先问后扣的用例会自行改小存量) */
function prepPet(id: string, eggs = 500, stones = 1e9) {
  const player = usePlayer()
  const inv = useInventory()
  const res = useResources()
  inv.addMaterial(PET_EGG_MATERIAL_ID, eggs)
  res.spiritStone = gn(stones)
  player.acquirePet(id)
  player.setPet(id)
  return player
}

describe('灵兽养成:数据与曲线自审', () => {
  it('自审无问题(神通齐全、幅度不越线、曲线不回落)', () => {
    expect(auditPetTraining()).toEqual([])
  })

  it('全表可达:每只兽都有可学的神通与可走的第一档', () => {
    for (const p of PETS) {
      expect(p.skills.length, `${p.name} 无候选神通`).toBeGreaterThan(0)
      for (const sid of p.skills) expect(petSkillDef(sid), `${p.name} 的神通 ${sid} 不存在`).toBeTruthy()
      // 有来路(怎么得)与有养法(怎么练),两头都要闭合
      expect(petPathsOf(p.id).length, `${p.name} 无从取得`).toBeGreaterThan(0)
      const step = nextGrowthStep(p, 0, 0)
      expect(step, `${p.name} 无从开始养成`).toBeTruthy()
      expect(step!.cost.eggs, `${p.name} 的养成不吃既有材料`).toBeGreaterThan(0)
    }
  })

  it('每门神通都至少有一只兽学得会(不留死数据)', () => {
    for (const s of PET_SKILLS) {
      expect(PETS.filter((p) => p.skills.includes(s.id)).length, `神通 ${s.name} 无人可学`).toBeGreaterThan(0)
    }
  })

  it('成长曲线:逐层逐格只升不降,且不越 10 成', () => {
    for (const p of PETS) {
      const base = petUnitRatio(p)
      const rankMax = petRankMaxOf(p)
      expect(petGrownRatio(p, rankMax, PET_LEVEL_MAX), `${p.name} 满养成不严于未养成`).toBeGreaterThan(base)
      for (let r = 0; r <= rankMax; r++) {
        for (let lv = 0; lv <= PET_LEVEL_MAX; lv++) {
          const ratio = petGrownRatio(p, r, lv)
          expect(ratio).toBeLessThanOrEqual(1 + 1e-9)
          expect(ratio).toBeGreaterThanOrEqual(base - 1e-9)
          if (lv > 0) expect(ratio).toBeGreaterThanOrEqual(petGrownRatio(p, r, lv - 1) - 1e-9)
          if (r > 0) expect(ratio).toBeGreaterThan(petGrownRatio(p, r - 1, lv))
        }
      }
    }
  })

  it('长线红线:单条神通 ≤5%,本体 + 同一属性键合并 ≤20%', () => {
    expect(PET_SKILL_MOD_CAP).toBeLessThanOrEqual(0.05)
    expect(PET_MERGED_MOD_CAP).toBeLessThanOrEqual(0.2)
    // 三维与身法是 flat 值,量纲不同,红线的尺子不管它们
    const abs = new Set(['attack', 'defense', 'maxHp', 'speed'])
    for (const s of PET_SKILLS) {
      for (const [k, v] of Object.entries(s.mods)) {
        if (abs.has(k)) continue
        expect(Math.abs(v as number)).toBeLessThanOrEqual(PET_SKILL_MOD_CAP)
      }
    }
    for (const p of PETS) {
      for (const sid of p.skills) {
        const merged: Record<string, number> = { ...(p.mods as Record<string, number>) }
        for (const [k, v] of Object.entries(petSkillDef(sid)!.mods)) merged[k] = (merged[k] ?? 0) + (v as number)
        for (const [k, v] of Object.entries(merged)) {
          if (abs.has(k)) continue
          expect(Math.abs(v), `${p.name} + ${sid} 的 ${k}`).toBeLessThanOrEqual(PET_MERGED_MOD_CAP)
        }
      }
    }
  })

  it('3 品兽无格可升(不给白吞兽卵的空按钮)', () => {
    const q3 = PETS.filter((p) => p.quality >= 3)
    expect(q3.length).toBeGreaterThan(0)
    for (const p of q3) {
      expect(petRankMaxOf(p)).toBe(0)
      expect(nextGrowthStep(p, 0, PET_LEVEL_MAX)).toBeUndefined()
    }
  })
})

describe('灵兽养成:修炼 / 进化真的改数据', () => {
  it('一路养到化境:档位封顶,出战折算随之提高', () => {
    freshStores()
    const player = prepPet(FOX)
    const def = petDef(FOX)!
    const before = petUnitStats(def, hero, 0, 0)

    let guard = 0
    while (player.petNextStep(FOX) && guard++ < 50) {
      const r = player.advancePetGrowth(FOX)
      expect(r.ok, r.reason).toBe(true)
    }
    expect(guard).toBeLessThan(50)
    expect(player.petLevelOf(FOX)).toBe(PET_LEVEL_MAX)
    expect(player.petRankOf(FOX)).toBe(petRankMaxOf(def))

    const after = petUnitStats(def, hero, player.petRankOf(FOX), player.petLevelOf(FOX))
    expect(gnValue(after.attack)).toBeGreaterThan(gnValue(before.attack))
    expect(gnValue(after.maxHp)).toBeGreaterThan(gnValue(before.maxHp))
  })

  it('吐纳一步:兽卵少一枚、灵石按价扣,档位 +1', () => {
    freshStores()
    const player = prepPet(FOX)
    const inv = useInventory()
    const res = useResources()
    const eggsBefore = inv.materialCount(PET_EGG_MATERIAL_ID)
    const stonesBefore = gnValue(res.spiritStone)
    const r = player.advancePetGrowth(FOX)
    expect(r.ok).toBe(true)
    expect(player.petLevelOf(FOX)).toBe(1)
    expect(inv.materialCount(PET_EGG_MATERIAL_ID)).toBe(eggsBefore - 1)
    expect(gnValue(res.spiritStone)).toBeLessThan(stonesBefore)
  })

  it('未收服不可养成,且一分不扣', () => {
    freshStores()
    const player = usePlayer()
    const inv = useInventory()
    inv.addMaterial(PET_EGG_MATERIAL_ID, 10)
    const before = inv.materialCount(PET_EGG_MATERIAL_ID)
    const r = player.advancePetGrowth(FOX)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('收服')
    expect(inv.materialCount(PET_EGG_MATERIAL_ID)).toBe(before)
    expect(player.petLevelOf(FOX)).toBe(0)
  })

  it('兽卵或灵石不足一分不动', () => {
    freshStores()
    const player = prepPet(FOX, 0)
    const res = useResources()
    const inv = useInventory()
    const stonesBefore = gnValue(res.spiritStone)
    const r = player.advancePetGrowth(FOX)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('不足')
    expect(gnValue(res.spiritStone)).toBe(stonesBefore)
    expect(inv.materialCount(PET_EGG_MATERIAL_ID)).toBe(0)
  })
})

describe('灵兽养成:神通并入既有面板出口', () => {
  /** 面板词条(唯一出口的产物)当普通字典读 */
  const panelMods = (player: ReturnType<typeof usePlayer>) =>
    player.finalStats.mods as Record<string, number>

  it('装配神通后,随行兽的词条在面板上真的多一条(走同一条 petMods 出口)', () => {
    freshStores()
    const player = prepPet(FOX)
    const def = petDef(FOX)!
    const skill = def.skills.map((id) => petSkillDef(id)!).find((s) => (s.mods as Record<string, number>).luck)!
    const key = Object.keys(skill.mods)[0]
    const before = panelMods(player)[key] ?? 0
    expect(player.equipPetSkill(FOX, skill.id)).toBe(true)
    expect(player.petSkillOf(FOX)).toBe(skill.id)
    const after = panelMods(player)[key] ?? 0
    expect(after - before).toBeCloseTo((skill.mods as Record<string, number>)[key], 6)
  })

  it('未随行时不生效 —— 神通也守「收服 + 随行」这道闸', () => {
    freshStores()
    const player = prepPet(FOX)
    const def = petDef(FOX)!
    const skill = def.skills.map((id) => petSkillDef(id)!).find((s) => (s.mods as Record<string, number>).luck)!
    const key = Object.keys(skill.mods)[0]
    player.setPet('')
    const before = panelMods(player)[key] ?? 0
    expect(player.equipPetSkill(FOX, skill.id)).toBe(true)
    expect(panelMods(player)[key] ?? 0).toBeCloseTo(before, 6)
  })

  it('跨兽偷学被拒;空串卸下', () => {
    freshStores()
    const player = prepPet(FOX)
    const other = PETS.find((p) => !p.skills.some((s) => petDef(FOX)!.skills.includes(s)))!
    const alien = other.skills.find((s) => !petDef(FOX)!.skills.includes(s))!
    expect(player.equipPetSkill(FOX, alien)).toBe(false)
    expect(player.petSkillOf(FOX)).toBe('')
    expect(player.equipPetSkill(FOX, petDef(FOX)!.skills[0])).toBe(true)
    expect(player.equipPetSkill(FOX, '')).toBe(true)
    expect(player.petSkillOf(FOX)).toBe('')
  })

  it('未收服不许装神通', () => {
    freshStores()
    const player = usePlayer()
    expect(player.equipPetSkill(FOX, petDef(FOX)!.skills[0])).toBe(false)
  })
})

describe('灵兽养成:存档自愈(旧档零迁移)', () => {
  it('旧档无养成字段 → 视为未养成,不炸', () => {
    freshStores()
    const player = usePlayer()
    expect(player.petLevels).toEqual({})
    expect(player.petRanks).toEqual({})
    expect(player.petSkillIds).toEqual({})
    player.sanitize()
    expect(player.petLevelOf(FOX)).toBe(0)
    expect(player.petRankOf(FOX)).toBe(0)
    expect(player.petSkillOf(FOX)).toBe('')
  })

  it('假 id / 超上限档位 / 非法神通一律夹回', () => {
    freshStores()
    const player = usePlayer()
    const q3 = PETS.find((p) => p.quality >= 3)!
    player.petLevels = { [FOX]: 999, 'pet_ghost': 3, [PETS[1].id]: -5 } as never
    player.petRanks = { [FOX]: 99, [q3.id]: 2 } as never
    player.petSkillIds = { [FOX]: 'sk_not_real', [q3.id]: q3.skills[0], 'pet_ghost': 'sk_bite' } as never
    player.sanitize()
    expect(player.petLevelOf(FOX)).toBe(PET_LEVEL_MAX)
    expect(player.petRankOf(FOX)).toBe(petRankMaxOf(petDef(FOX)!))
    expect(player.petRankOf(q3.id)).toBe(0)
    expect(player.petSkillOf(FOX)).toBe('')
    expect(player.petSkillOf(q3.id)).toBe(q3.skills[0])
    expect(player.petLevels['pet_ghost']).toBeUndefined()
  })

  it('非对象快照归一成空表,不炸', () => {
    freshStores()
    const player = usePlayer()
    player.petLevels = 'oops' as never
    player.petRanks = 42 as never
    player.petSkillIds = null as never
    player.sanitize()
    expect(player.petLevels).toEqual({})
    expect(player.petRanks).toEqual({})
    expect(player.petSkillIds).toEqual({})
  })

  it('转世保留养成(与已收服同命)', () => {
    freshStores()
    const player = prepPet(FOX)
    player.advancePetGrowth(FOX)
    player.equipPetSkill(FOX, petDef(FOX)!.skills[0])
    player.rebirth({ roots: [{ element: 'wood', aptitude: 70 }], gradeName: '单灵根', growthMult: 1.4 })
    expect(player.petLevelOf(FOX)).toBe(1)
    expect(player.petSkillOf(FOX)).toBe(petDef(FOX)!.skills[0])
  })
})
