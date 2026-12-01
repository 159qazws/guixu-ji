import { describe, expect, it } from 'vitest'
import type { EquipmentInstance } from '@/types'
import { equipmentMods } from '@/core/equipGen'
import { affixDef } from './affixes'
import {
  REFORGE_STONE_COST, TEMPER_CAP_BASE, TEMPER_CAP_MAX, TIANJI_STONE_ID,
  canReforgeTemper, hiddenAffixesOf, temperCapOf, temperOf
} from './temper'

// 淬炼(§5.4):初始上限 30,天机重铸石清零并把上限 +1 直至 40;
// 隐藏属性在 10 / 20 / 40 各激活一条(爆伤 > 暴击 ≈ 命中),值取满级。

function item(over: Partial<EquipmentInstance> = {}): EquipmentInstance {
  return {
    uid: 'x', templateId: 'weapon_t5', qualityRank: 5,
    attack: 1, defense: 1, maxHp: 1, speed: 0, affixes: [], createdAt: 0, ...over
  }
}

describe('淬炼硬数字与派生', () => {
  it('初始上限 30、极值 40、重铸耗 1 颗天机重铸石', () => {
    expect(TEMPER_CAP_BASE).toBe(30)
    expect(TEMPER_CAP_MAX).toBe(40)
    expect(REFORGE_STONE_COST).toBe(1)
    expect(TIANJI_STONE_ID).toBe('m_tianji_stone')
  })

  it('temperOf 只读 temper 字段(与强化投入解耦)', () => {
    expect(temperOf(item())).toBe(0)
    // 强化(记 invested.times)不再等同淬炼:缺 temper 即 0
    expect(temperOf(item({ invested: { dust: 12, stone: 3, times: 5 } }))).toBe(0)
    expect(temperOf(item({ temper: 7, invested: { dust: 1, stone: 1, times: 5 } }))).toBe(7)
    expect(temperOf(item({ temper: -3 }))).toBe(0)
  })

  it('temperCapOf 缺省 30,裁剪到 [1,40]', () => {
    expect(temperCapOf(item())).toBe(TEMPER_CAP_BASE)
    expect(temperCapOf(item({ temperCap: 33 }))).toBe(33)
    expect(temperCapOf(item({ temperCap: 99 }))).toBe(TEMPER_CAP_MAX)
    expect(temperCapOf(item({ temperCap: 0 }))).toBe(1)
  })
})

describe('隐藏属性节点 10/20/40', () => {
  it('按淬炼等级逐条解锁', () => {
    expect(hiddenAffixesOf(9)).toEqual([])
    expect(hiddenAffixesOf(10)).toEqual(['a_critd'])
    expect(hiddenAffixesOf(19)).toEqual(['a_critd'])
    expect(hiddenAffixesOf(20)).toEqual(['a_critd', 'a_crit'])
    expect(hiddenAffixesOf(39)).toEqual(['a_critd', 'a_crit'])
    expect(hiddenAffixesOf(40)).toEqual(['a_critd', 'a_crit', 'a_acc'])
    expect(hiddenAffixesOf(40)).toHaveLength(3)
  })

  it('隐藏属性值取该词条满级并入装备 mods 唯一出口', () => {
    expect(equipmentMods(item({ temper: 9 })).mods).toEqual({})
    expect(equipmentMods(item({ temper: 10 })).mods.critDamage)
      .toBeCloseTo(affixDef('a_critd').max, 6)
    const m40 = equipmentMods(item({ temper: 40 })).mods
    expect(m40.critDamage).toBeCloseTo(affixDef('a_critd').max, 6)
    expect(m40.critRate).toBeCloseTo(affixDef('a_crit').max, 6)
    expect(m40.accuracy).toBeCloseTo(affixDef('a_acc').max, 6)
  })
})

describe('天机重铸资格', () => {
  it('满当前上限且未到 40 才可重铸', () => {
    expect(canReforgeTemper(item({ temper: 30, temperCap: 30 }))).toBe(true)
    expect(canReforgeTemper(item({ temper: 10, temperCap: 30 }))).toBe(false)
    expect(canReforgeTemper(item({ temper: 40, temperCap: 40 }))).toBe(false)
    // 只有 invested(强化投入)、无 temper:淬炼仍为 0,未满上限,不可重铸
    expect(canReforgeTemper(item({ invested: { dust: 0, stone: 0, times: 30 } }))).toBe(false)
  })
})
