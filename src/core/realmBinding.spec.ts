import { beforeEach, describe, expect, it } from 'vitest'
import type { EquipSlot, EquipmentInstance } from '@/types'
import { freshStores } from '@/utils/test-setup'
import { createRandom } from '@/utils/random'
import { templateDef } from '@/data/equipment'
import { equipAllBest } from './equipBest'
import { generateEquipment } from './equipGen'
import { useInventory } from '@/stores/inventory'
import { usePlayer } from '@/stores/player'

// 境界绑定(需求 §1):每件装备绑定一个境界阶(tier = major + 1)。
// 穿戴向下兼容 —— 装备所需境界 ≤ 玩家当前境界即可穿:升境后旧装备(低阶)仍可穿、
// 属性照常生效;只有**高于**自身境界的装备才拒绝。这里守 store 侧硬线 + 一键装备的过滤。

let seq = 0
/** 直接构造合法器件(不依赖随机生成器,阶可控) */
function make(slot: EquipSlot, tier: number, over: Partial<EquipmentInstance> = {}): EquipmentInstance {
  seq += 1
  return {
    uid: `rb${seq}_${slot}`, templateId: `${slot}_t${tier}`, qualityRank: 1,
    attack: 10, defense: 10, maxHp: 100, speed: 0, affixes: [], createdAt: 0, tier, ...over
  }
}

describe('境界绑定:穿戴权限', () => {
  beforeEach(() => freshStores())

  it('同境界(tier = major+1)可穿', () => {
    const inv = useInventory()
    usePlayer().major = 2 // 只能穿 tier3
    const it = make('weapon', 3)
    inv.acquire(it)
    expect(inv.equip(it.uid)).toBe(true)
    expect(inv.equipped.weapon).toBe(it.uid)
  })

  it('高于境界的装备被拒:装备栏不落位', () => {
    const inv = useInventory()
    usePlayer().major = 0 // 至多穿 tier1
    const high = make('weapon', 5)
    const low = make('weapon', 1)
    inv.acquire(high)
    inv.acquire(low)
    expect(inv.equip(high.uid)).toBe(false)
    expect(inv.equipped.weapon).toBeUndefined()
    expect(inv.equip(low.uid)).toBe(true)
    expect(inv.equipped.weapon).toBe(low.uid)
  })

  it('向下兼容:升境后低境界装备仍可穿、属性生效', () => {
    const inv = useInventory()
    usePlayer().major = 5 // major+1 = 6
    const old = make('weapon', 2, { attack: 777 })
    inv.acquire(old)
    expect(inv.equip(old.uid)).toBe(true)
    expect(inv.equipped.weapon).toBe(old.uid)
    expect(inv.equipFlats.attack).toBeGreaterThanOrEqual(777)
  })

  it('高于境界的装备属性不生效(equipFlats 不变)', () => {
    const inv = useInventory()
    usePlayer().major = 0
    const before = { ...inv.equipFlats }
    const high = make('weapon', 6, { attack: 99999, maxHp: 88888 })
    inv.acquire(high)
    inv.equip(high.uid)
    expect(inv.equipFlats).toEqual(before)
  })

  it('高于境界的装备,升境后转为可穿(门槛是动态的)', () => {
    const inv = useInventory()
    const p = usePlayer()
    p.major = 0
    const it = make('robe', 4)
    inv.acquire(it)
    expect(inv.equip(it.uid)).toBe(false)
    p.major = 3
    expect(inv.equip(it.uid)).toBe(true)
    expect(inv.equipped.robe).toBe(it.uid)
  })

  it('卸下不受境界限制(限制的是穿戴动作本身)', () => {
    const inv = useInventory()
    usePlayer().major = 3
    const it = make('hat', 4)
    inv.acquire(it)
    inv.equip(it.uid)
    expect(inv.equipped.hat).toBe(it.uid)
    inv.unequip('hat')
    expect(inv.equipped.hat).toBeUndefined()
  })

  it('不存在的 uid 拒绝', () => {
    const inv = useInventory()
    expect(inv.equip('nope')).toBe(false)
  })
})

describe('境界绑定:一键装备只收 ≤ 本境界的件', () => {
  beforeEach(() => freshStores())

  it('高于境界的候选不参与,只挑可穿里最优', () => {
    const inv = useInventory()
    usePlayer().major = 0 // 至多 tier1
    const t1 = make('weapon', 1, { attack: 50 })
    const t2 = make('weapon', 2, { attack: 99999 })
    inv.acquire(t2)
    inv.acquire(t1)
    equipAllBest()
    expect(inv.equipped.weapon).toBe(t1.uid)
  })

  it('向下兼容:升境后一键装备可挑到低境界的强件', () => {
    const inv = useInventory()
    usePlayer().major = 3 // major+1 = 4
    const low = make('weapon', 3, { attack: 99999 })
    const same = make('weapon', 4, { attack: 50 })
    inv.acquire(same)
    inv.acquire(low)
    equipAllBest()
    expect(inv.equipped.weapon).toBe(low.uid)
  })

  it('全是高于境界的候选时该槽不动', () => {
    const inv = useInventory()
    usePlayer().major = 0
    inv.acquire(make('boots', 2, { attack: 99999 }))
    equipAllBest()
    expect(inv.equipped.boots).toBeUndefined()
  })
})

describe('境界绑定:生成即绑定(名/阶不漂)', () => {
  it('任意阶生成出的器件,tier 与模板阶严格一致', () => {
    for (let tier = 1; tier <= 12; tier++) {
      for (let s = 0; s < 20; s++) {
        const it = generateEquipment(tier, createRandom(tier * 100 + s), undefined, 1_700_000_000_000)
        expect(it.tier, `tier${tier} 生成件落盘 tier 漂了`).toBe(tier)
        expect(templateDef(it.templateId).tier, `tier${tier} 生成件的模板阶不一致`).toBe(tier)
      }
    }
  })
})
