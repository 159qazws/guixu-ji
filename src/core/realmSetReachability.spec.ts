import { beforeEach, describe, expect, it } from 'vitest'
import type { EquipmentInstance } from '@/types'
import { freshStores } from '@/utils/test-setup'
import { EQUIPMENT_TEMPLATES, templateDef } from '@/data/equipment'
import { SLOTS } from '@/data/slots'
import { AFFIXES } from '@/data/affixes'
import { GEM_DEFS } from '@/data/gems'
import { SIGN_LEVEL_MODS } from '@/data/sign'
import { MAPS } from '@/data/tables/maps'
import { MATERIALS } from '@/data/materials'
import { REALMS } from '@/data/realms'
import { SET_BONUSES, SET_TIER_NEEDS, setDef, setsForTier } from '@/data/setBonuses'
import { DRILL_ORE_ID } from './gems'
import { useInventory } from '@/stores/inventory'

// 可达性审计(需求 §6/§9):新增的装备体系不得只落数据表 ——
// 每个境界 ≥2 套、≥1 模板;套装 mods 键都是合法 StatKey;打孔材料有真实产出点;
// 新增持久化字段都有 sanitize 分支。漏一个即红灯。

/** 全项目已知的合法 StatKey 全集(从真实数据源取并,不放宽为「任意字符串」) */
function knownStatKeys(): Set<string> {
  const s = new Set<string>()
  for (const a of AFFIXES) s.add(a.key)
  for (const g of GEM_DEFS) s.add(g.key)
  for (const k of Object.keys(SIGN_LEVEL_MODS)) s.add(k)
  return s
}

describe('可达性:每境界 ≥2 套套装', () => {
  it('12 境界 × 2 定位 = 24 套', () => {
    expect(REALMS).toHaveLength(12)
    expect(SET_BONUSES).toHaveLength(24)
  })

  it('每个境界阶恰好 ≥2 套,且套件覆盖全部 8 槽', () => {
    const allSlots = SLOTS.map((s) => s.id).sort()
    for (let tier = 1; tier <= 12; tier++) {
      const sets = setsForTier(tier)
      expect(sets.length, `tier${tier} 套装不足 2 套`).toBeGreaterThanOrEqual(2)
      for (const def of sets) {
        expect(def.tier).toBe(tier)
        expect([...def.slots].sort()).toEqual(allSlots)
        expect(def.tiers.map((t) => t.need)).toEqual([...SET_TIER_NEEDS])
        expect(setDef(def.id)).toBe(def)
      }
    }
  })

  it('套装 mods 键全部是合法 StatKey', () => {
    const keys = knownStatKeys()
    for (const def of SET_BONUSES) {
      for (const t of def.tiers) {
        for (const k of Object.keys(t.mods)) {
          expect(keys.has(k), `${def.id} 的套装键 ${k} 不在 StatKey 内`).toBe(true)
        }
      }
    }
  })
})

describe('可达性:每境界 ≥1 模板且阶对齐', () => {
  it('12 阶 × 8 槽各有模板,且模板阶严格等于所属阶', () => {
    for (let tier = 1; tier <= 12; tier++) {
      for (const slot of SLOTS) {
        const pool = EQUIPMENT_TEMPLATES.filter((t) => t.slot === slot.id && t.tier === tier)
        expect(pool.length, `tier${tier}/${slot.id} 无模板`).toBeGreaterThanOrEqual(1)
        for (const t of pool) expect(templateDef(t.id).tier).toBe(tier)
      }
    }
  })
})

describe('可达性:打孔材料的真实产出点', () => {
  it('m_ore_iron 在灵材表内,且至少一处掉落地图的 dropPool 会产出它', () => {
    expect(MATERIALS.some((m) => m.id === DRILL_ORE_ID)).toBe(true)
    const produced = MAPS.some((m) => (m.dropPool ?? []).includes(DRILL_ORE_ID))
    expect(produced, '打孔材料无任何产出点,打孔将成为死功能').toBe(true)
  })
})

describe('可达性:新增持久化字段都有 sanitize 分支', () => {
  beforeEach(() => freshStores())

  it('path 字段:坏 setId / 越界 holes / 非法 sign 均被自愈', () => {
    const inv = useInventory()
    const bad: EquipmentInstance = {
      uid: 'audit', templateId: 'weapon_t5', qualityRank: 5,
      attack: 1, defense: 1, maxHp: 1, speed: 0, affixes: [], createdAt: 0,
      tier: 5, setId: 'set_bogus', holes: 999,
      sign: { text: 'x', level: -3 }
    }
    inv.items.push(bad)
    inv.sanitize()
    const it = inv.items.find((i) => i.uid === 'audit')!
    expect(it.setId).toBeUndefined()          // setId 分支:不注册即抹
    expect(it.holes).toBe(5)                  // holes 分支:夹回 [0,maxHoles]
    expect(it.sign).toEqual({ text: 'x', level: 1 }) // sign 分支:等级夹回 [1,30]
  })

  it('无 tier 的老件由 sanitize 反演出合法阶(不炸、不越界)', () => {
    const inv = useInventory()
    inv.items.push({
      uid: 'notier', templateId: 'weapon_t3', qualityRank: 1,
      attack: 40, defense: 4, maxHp: 16, speed: 0, affixes: [], createdAt: 0
    })
    inv.sanitize()
    const it = inv.items.find((i) => i.uid === 'notier')!
    expect(typeof it.tier).toBe('number')
    expect(it.tier!).toBeGreaterThanOrEqual(1)
    expect(it.tier!).toBeLessThanOrEqual(12)
  })
})
