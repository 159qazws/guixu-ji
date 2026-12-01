import { beforeEach, describe, expect, it } from 'vitest'
import type { EquipmentInstance } from '@/types'
import { freshStores } from '@/utils/test-setup'
import { gearFlatsNow } from './equipGen'
import { useInventory } from '@/stores/inventory'
import { ENHANCE_STEP_PCT } from '@/stores/inventory'

// 品质 9 档 → 5 档旧档迁移(需求 §2/§7/§8):读时由 sanitize 自愈,
// 不写迁移脚本。映射 newRank = ceil(oldRank / 2);flats 按新口径整段重算
// (保留强化乘区);新档 rank ≤5 天然跳过 —— 迁移必须**幂等**。

let seq = 0
function raw(over: Partial<EquipmentInstance>): EquipmentInstance {
  seq += 1
  return {
    uid: `qm${seq}`, templateId: 'weapon_t9', qualityRank: 9,
    attack: 123456, defense: 123456, maxHp: 123456, speed: 0, affixes: [], createdAt: 0, tier: 9, ...over
  }
}

describe('品质迁移:9 档 → 5 档', () => {
  beforeEach(() => freshStores())

  it('ceil(old/2) 映射:9→5、8→4、7→4、6→3', () => {
    const inv = useInventory()
    for (const oldRank of [9, 8, 7, 6]) inv.items.push(raw({ uid: `u${oldRank}`, qualityRank: oldRank }))
    inv.sanitize()
    const byUid = new Map(inv.items.map((i) => [i.uid, i.qualityRank]))
    expect(byUid.get('u9')).toBe(5)
    expect(byUid.get('u8')).toBe(4)
    expect(byUid.get('u7')).toBe(4)
    expect(byUid.get('u6')).toBe(3)
  })

  it('迁移后 flats 按新口径重算(保留强化乘区)', () => {
    const inv = useInventory()
    inv.items.push(raw({ uid: 'legacy', qualityRank: 9, tier: 9, invested: { dust: 0, stone: 0, times: 3 } }))
    inv.sanitize()
    const it = inv.items.find((i) => i.uid === 'legacy')!
    const flats = gearFlatsNow(9, 'weapon_t9', 5)
    const mult = (1 + ENHANCE_STEP_PCT) ** 3
    expect(it.qualityRank).toBe(5)
    expect(it.attack).toBe(Math.round(flats.attack * mult))
    expect(it.defense).toBe(Math.round(flats.defense * mult))
    expect(it.maxHp).toBe(Math.round(flats.maxHp * mult))
  })

  it('迁移幂等:再 sanitize 一次结果不变', () => {
    const inv = useInventory()
    inv.items.push(raw({ uid: 'k1', qualityRank: 7, templateId: 'robe_t7', tier: 7 }))
    inv.sanitize()
    const first = JSON.stringify(inv.items)
    inv.sanitize()
    expect(JSON.stringify(inv.items)).toBe(first)
  })

  it('已是新档(rank ≤5)的装备原样保留', () => {
    const inv = useInventory()
    inv.items.push(raw({ uid: 'new5', qualityRank: 5, templateId: 'weapon_t5', tier: 5, attack: 777, defense: 777, maxHp: 777 }))
    inv.sanitize()
    const it = inv.items.find((i) => i.uid === 'new5')!
    expect(it.qualityRank).toBe(5)
    // 新档不走 legacy 重算分支,原值不动
    expect(it.attack).toBe(777)
  })
})

describe('品质迁移:旧签名模型一律清洗', () => {
  beforeEach(() => freshStores())

  it('旧模型结构(档位/星级)被抹掉,不连累整件', () => {
    const inv = useInventory()
    inv.items.push(raw({
      uid: 'oldsign', qualityRank: 5, templateId: 'weapon_t5', tier: 5,
      sign: { kind: 'equip', star: 3, attrs: [] } as never
    }))
    inv.sanitize()
    const it = inv.items.find((i) => i.uid === 'oldsign')!
    expect(it).toBeDefined()
    expect(it.sign).toBeUndefined()
  })

  it('非仙品上的签名(坏档)被清掉', () => {
    const inv = useInventory()
    inv.items.push(raw({
      uid: 'lowrank', qualityRank: 3, templateId: 'weapon_t3', tier: 3,
      sign: { text: '甲', level: 2 }
    }))
    inv.sanitize()
    expect(inv.items.find((i) => i.uid === 'lowrank')!.sign).toBeUndefined()
  })

  it('仙品上的合法签名保留', () => {
    const inv = useInventory()
    inv.items.push(raw({
      uid: 'good', qualityRank: 5, templateId: 'weapon_t5', tier: 5,
      sign: { text: '归墟', level: 7 }
    }))
    inv.sanitize()
    expect(inv.items.find((i) => i.uid === 'good')!.sign).toEqual({ text: '归墟', level: 7 })
  })
})
