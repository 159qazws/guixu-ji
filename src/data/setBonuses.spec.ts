import { describe, expect, it } from 'vitest'
import { createRandom } from '@/utils/random'
import type { EquipmentInstance, EquipSlot, StatKey } from '@/types'
import { generateEquipment } from '@/core/equipGen'
import { AFFIXES } from '@/data/affixes'
import { templateDef } from '@/data/equipment'
import {
  SET_BONUSES, SET_FULL_PIECES, setBonusScale,
  setBonusesActive, setDef, setsCoveringSlot, setsForTier
} from './setBonuses'

// 套装系统:每境界(tier)配「守御 / 征伐」两套,共 24 套;计件按 setId。

function gear(uid: string, slot: EquipSlot, setId?: string, rank = 5): EquipmentInstance {
  return {
    uid, templateId: `${slot}_t5`, qualityRank: rank,
    attack: 1, defense: 1, maxHp: 1, speed: 0, affixes: [], createdAt: 0,
    ...(setId ? { setId } : {})
  }
}

/** 两档 mods 合并的期望值 */
function expectMods(got: Record<string, number>, def: (typeof SET_BONUSES)[number], upToTier: number) {
  const want: Record<string, number> = {}
  for (const tier of def.tiers.slice(0, upToTier)) {
    for (const [k, v] of Object.entries(tier.mods)) want[k] = (want[k] ?? 0) + (v ?? 0)
  }
  expect(got).toEqual(want)
}

describe('套装表结构', () => {
  it('每境界 2 套(守御 + 征伐),共 24 套', () => {
    expect(SET_BONUSES).toHaveLength(24)
    for (let tier = 1; tier <= 12; tier++) {
      const sets = setsForTier(tier)
      expect(sets).toHaveLength(2)
      expect(sets.map((s) => s.kind).sort()).toEqual(['guard', 'strike'])
    }
  })

  it('强度随境界线性微涨', () => {
    expect(setBonusScale(1)).toBeCloseTo(1, 6)
    expect(setBonusScale(2)).toBeCloseTo(1.12, 6)
    expect(setBonusScale(3)).toBeGreaterThan(setBonusScale(2))
  })

  it('所有套装键都是既有 StatKey(与词条同一张键表)', () => {
    const keys = new Set<StatKey>(AFFIXES.map((a) => a.key))
    for (const def of SET_BONUSES) {
      for (const tier of def.tiers) {
        for (const k of Object.keys(tier.mods)) expect(keys.has(k as StatKey)).toBe(true)
      }
    }
  })

  it('槽位覆盖:每套落满八槽,槽位查询恒为全表', () => {
    const all = ['weapon', 'robe', 'hat', 'boots', 'ring', 'pendant', 'jade', 'scroll'] as EquipSlot[]
    for (const def of SET_BONUSES) expect(def.slots.length).toBe(SET_FULL_PIECES)
    for (const slot of all) {
      expect(setsCoveringSlot(slot).length).toBe(SET_BONUSES.length)
    }
  })
})

describe('套装激活纯函数', () => {
  it('件数边界 0~8:按 2/4/6/8 四档递增,超过 8 不溢出', () => {
    for (const def of SET_BONUSES) {
      const mk = (n: number) =>
        Array.from({ length: n }, (_, i) => gear(`${def.id}_${i}`, def.slots[i % def.slots.length], def.id))
      expect(setBonusesActive(mk(0))).toEqual({})
      expect(setBonusesActive(mk(1))).toEqual({})
      expectMods(setBonusesActive(mk(2)), def, 1)
      expectMods(setBonusesActive(mk(3)), def, 1)
      expectMods(setBonusesActive(mk(4)), def, 2)
      expectMods(setBonusesActive(mk(5)), def, 2)
      expectMods(setBonusesActive(mk(6)), def, 3)
      expectMods(setBonusesActive(mk(7)), def, 3)
      expectMods(setBonusesActive(mk(8)), def, 4)
      // 第 9 件无处可放(只有 8 槽),至少不退化
      expectMods(setBonusesActive(mk(9)), def, 4)
    }
  })

  it('同套跨槽计数:不同槽位的两件照常激活 2 件档', () => {
    const guard = SET_BONUSES[0]
    const mods = setBonusesActive([gear('a', 'robe', guard.id), gear('b', 'hat', guard.id)])
    expect(mods.hpPct).toBeCloseTo(guard.tiers[0].mods.hpPct!, 6)
  })

  it('混套不串档:两套各两件只给各自 2 件档,都不给 4 件档', () => {
    const guard = SET_BONUSES[0]
    const strike = SET_BONUSES[1]
    const mods = setBonusesActive([
      gear('g1', 'robe', guard.id), gear('g2', 'hat', guard.id),
      gear('s1', 'weapon', strike.id), gear('s2', 'ring', strike.id)
    ])
    // 两套各自的 2 件档叠加在同一份 mods 里(守御给 hpPct、征伐给 attackPct)
    const want: Record<string, number> = {}
    for (const def of [guard, strike]) {
      for (const [k, v] of Object.entries(def.tiers[0].mods)) want[k] = (want[k] ?? 0) + (v ?? 0)
    }
    expect(mods).toEqual(want)
    // 4 件档的键未出现
    expect(mods.damageReduction).toBeUndefined()
    expect(mods.critRate).toBeUndefined()
  })

  it('同套聚齐 4 件才亮 4 件档;混套不凑数', () => {
    const guard = SET_BONUSES[0]
    const strike = SET_BONUSES[1]
    const mods = setBonusesActive([
      gear('g1', 'robe', guard.id), gear('g2', 'hat', guard.id),
      gear('s1', 'weapon', strike.id), gear('s2', 'ring', strike.id)
    ])
    expect(mods.damageReduction).toBeUndefined() // 守御 4 件档未亮
    const four = setBonusesActive([
      gear('g1', 'robe', guard.id), gear('g2', 'hat', guard.id),
      gear('g3', 'boots', guard.id), gear('g4', 'ring', guard.id)
    ])
    expectMods(four, guard, 2)
  })

  it('未穿戴(不在入参里)不计;散件无 setId 不炸也不给', () => {
    expect(() => setBonusesActive([gear('x', 'robe'), gear('y', 'hat')])).not.toThrow()
    expect(setBonusesActive([gear('x', 'robe'), gear('y', 'hat')])).toEqual({})
  })

  it('坏印记自愈:未注册套 id 不计数', () => {
    expect(setBonusesActive([gear('a', 'robe', 'set_nope'), gear('b', 'hat', 'set_nope')])).toEqual({})
  })
})

describe('装备生成 · 套装打标', () => {
  it('每件生成的装备都带所属境界的注册印记,且印记覆盖该槽', () => {
    const rng = createRandom(7)
    for (let i = 0; i < 300; i++) {
      const tier = 1 + (i % 12)
      const it = generateEquipment(tier, rng)
      const def = setDef(it.setId)
      expect(def, `tier ${tier} 应带注册套装`).toBeTruthy()
      expect(def!.tier).toBe(tier)
      expect(def!.slots).toContain(templateDef(it.templateId).slot)
    }
  })

  it('forceRank 路径同样按境界打标', () => {
    const rng = createRandom(42)
    for (let i = 0; i < 100; i++) {
      const tier = 1 + (i % 12)
      const it = generateEquipment(tier, rng, 5)
      const def = setDef(it.setId)
      expect(def).toBeTruthy()
      expect(def!.tier).toBe(tier)
    }
  })
})
