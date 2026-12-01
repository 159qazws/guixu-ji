import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useInventory } from '@/stores/inventory'
import { useResources } from '@/stores/resources'
import { createRandom } from '@/utils/random'
import { gnValue } from '@/utils/gnum'
import type { EquipmentInstance } from '@/types'
import { EQUIPMENT_TEMPLATES, templateDef } from '@/data/equipment'
import { qualityByRank } from '@/data/qualities'
import { SMELT_DAILY_LIMIT, smeltColorOf, smeltNextRank } from '@/data/smelt'
import { smeltItemPure, smeltStoneCostOf, smeltTargetColorOf } from './smeltService'
import { generateEquipment } from './equipGen'
import { dayNumberOf } from './daily'

// 熔炼(§5.8):花灵石把一件器物沿五档色链升一档(灰→绿→蓝→黄→红),每日次数有上限。
// 这组用例守住三件事:色链映射正确、属性随新品质重算、次数账与先问后扣纪律成立。

function makeItem(rank: number, tier = 3, seed = 1): EquipmentInstance {
  return generateEquipment(tier, createRandom(seed), rank)
}

describe('熔炼 · 色链与目标档', () => {
  it('品质 rank(1~5) 与五档色一一对应', () => {
    expect(smeltColorOf(1)).toBe('grey')
    expect(smeltColorOf(2)).toBe('green')
    expect(smeltColorOf(3)).toBe('blue')
    expect(smeltColorOf(4)).toBe('yellow')
    expect(smeltColorOf(5)).toBe('red')
  })

  it('逐档升,红为终点', () => {
    expect(smeltNextRank(1)).toBe(2)
    expect(smeltNextRank(2)).toBe(3)
    expect(smeltNextRank(3)).toBe(4)
    expect(smeltNextRank(4)).toBe(5)
    expect(smeltNextRank(5)).toBeNull()
  })

  it('目标是「下一色」,红品无目标', () => {
    expect(smeltTargetColorOf(makeItem(1))).toBe('green')
    expect(smeltTargetColorOf(makeItem(2))).toBe('blue')
    expect(smeltTargetColorOf(makeItem(4))).toBe('red')
    expect(smeltTargetColorOf(makeItem(5))).toBeNull()
  })
})

describe('熔炼 · 成本', () => {
  it('按目标色递增:绿 < 蓝 < 黄 < 红', () => {
    const green = gnValue(smeltStoneCostOf(makeItem(1, 3, 1)))
    const blue = gnValue(smeltStoneCostOf(makeItem(2, 3, 1)))
    const yellow = gnValue(smeltStoneCostOf(makeItem(3, 3, 1)))
    const red = gnValue(smeltStoneCostOf(makeItem(4, 3, 1)))
    expect(green).toBeGreaterThan(0)
    expect(blue).toBeGreaterThan(green)
    expect(yellow).toBeGreaterThan(blue)
    expect(red).toBeGreaterThan(yellow)
  })

  it('器阶越高越贵(同一条 stoneByTier 曲线)', () => {
    const ofTemplate = (templateId: string): EquipmentInstance => ({
      uid: templateId, templateId, qualityRank: 1,
      attack: 10, defense: 20, maxHp: 30, speed: 0, affixes: [], createdAt: 0
    })
    // 同目标色、不同器阶:价差只来自模板阶
    const low = gnValue(smeltStoneCostOf(ofTemplate('boots_t3')))
    const high = gnValue(smeltStoneCostOf(ofTemplate('boots_t6')))
    expect(high).toBeGreaterThan(low)
  })

  it('红品无价(无处可炼)', () => {
    expect(gnValue(smeltStoneCostOf(makeItem(5)))).toBe(0)
  })
})

describe('熔炼 · 属性重算', () => {
  it('升档后三维随品质比放大,身份字段原封保留', () => {
    const it = makeItem(1)
    const next = smeltItemPure(it)
    expect(next.qualityRank).toBe(2)
    expect(next.uid).toBe(it.uid)
    expect(next.templateId).toBe(it.templateId)
    expect(next.attack).toBeGreaterThan(it.attack)
    expect(next.defense).toBeGreaterThan(it.defense)
    expect(next.maxHp).toBeGreaterThan(it.maxHp)
    expect(next.affixes.length).toBe(it.affixes.length)
    // 品质乘区按品质表走,不是另写一份
    expect(qualityByRank(2).mult).toBeGreaterThan(qualityByRank(1).mult)
  })

  it('词条数值随品质比抬升,取整口径不变(非负、有限)', () => {
    const it = makeItem(1)
    const next = smeltItemPure(it)
    for (let i = 0; i < next.affixes.length; i++) {
      expect(Number.isFinite(next.affixes[i].value)).toBe(true)
      expect(next.affixes[i].value).toBeGreaterThanOrEqual(it.affixes[i].value)
    }
  })

  it('身法不随品质比走:按新 rank 照生成口径重算', () => {
    const boots = EQUIPMENT_TEMPLATES.find((t) => t.slot === 'boots')!
    const it: EquipmentInstance = {
      uid: 'test_boots', templateId: boots.id, qualityRank: 1,
      attack: 10, defense: 20, maxHp: 30,
      speed: Math.round(1 / 2), affixes: [], createdAt: 0
    }
    const next = smeltItemPure(it)
    expect(templateDef(next.templateId).base.speed).toBeGreaterThan(0)
    expect(next.speed).toBe(Math.round(2 / 2)) // 新 rank = 2
  })

  it('无身法模板的器物:熔炼后身法仍为 0', () => {
    const weapon = EQUIPMENT_TEMPLATES.find((t) => t.slot === 'weapon')!
    const it: EquipmentInstance = {
      uid: 'test_weapon', templateId: weapon.id, qualityRank: 1,
      attack: 10, defense: 20, maxHp: 30, speed: 0, affixes: [], createdAt: 0
    }
    expect(smeltItemPure(it).speed).toBe(0)
  })

  it('红品原样返回(不炸也不变)', () => {
    const it = makeItem(5)
    const next = smeltItemPure(it)
    expect(next.qualityRank).toBe(it.qualityRank)
    expect(next.attack).toBe(it.attack)
  })
})

describe('熔炼 · 次数账与先问后扣', () => {
  beforeEach(() => freshStores())

  function setup(rank = 1, seed = 1) {
    const inv = useInventory()
    const res = useResources()
    res.spiritStone = { m: 9, e: 9 }
    const it = makeItem(rank, 3, seed)
    inv.acquire(it)
    return { inv, res, it }
  }

  it('灰品熔炼一次:晋为绿品、扣灵石、记一次账', () => {
    const { inv, res, it } = setup(1)
    const before = gnValue(res.spiritStone)
    const cost = gnValue(smeltStoneCostOf(it))
    const r = inv.smelt(it.uid)
    expect(r.ok).toBe(true)
    expect(r.to).toBe('green')
    expect(inv.smeltUsed).toBe(1)
    expect(gnValue(res.spiritStone)).toBeLessThan(before)
    expect(inv.items.find((x) => x.uid === it.uid)!.qualityRank).toBe(2)
    // 扣的正是报价那一笔
    expect(before - gnValue(res.spiritStone)).toBeGreaterThanOrEqual(cost * 0.99)
  })

  it('灵石不足:一步不动(器物与次数都不动)', () => {
    const { inv, res, it } = setup(1)
    res.spiritStone = { m: 0, e: 0 }
    const r = inv.smelt(it.uid)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('灵石')
    expect(inv.smeltUsed).toBe(0)
    expect(inv.items.find((x) => x.uid === it.uid)!.qualityRank).toBe(1)
  })

  it('红品:拒之且说明无处可炼', () => {
    const { inv, res, it } = setup(5)
    const before = gnValue(res.spiritStone)
    const r = inv.smelt(it.uid)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('红品')
    expect(gnValue(res.spiritStone)).toBe(before)
  })

  it('每日上限:第 6 次被拒,且不扣灵石', () => {
    const inv = useInventory()
    const res = useResources()
    res.spiritStone = { m: 9, e: 9 }
    const uids: string[] = []
    for (let i = 0; i < SMELT_DAILY_LIMIT + 1; i++) {
      const it = makeItem(1, 3, i + 1)
      inv.acquire(it)
      uids.push(it.uid)
    }
    for (let i = 0; i < SMELT_DAILY_LIMIT; i++) {
      expect(inv.smelt(uids[i]).ok, `第 ${i + 1} 次应当成功`).toBe(true)
    }
    const before = gnValue(res.spiritStone)
    const r = inv.smelt(uids[SMELT_DAILY_LIMIT])
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('用尽')
    expect(gnValue(res.spiritStone)).toBe(before)
    expect(inv.smeltUsed).toBe(SMELT_DAILY_LIMIT)
  })

  it('剩余次数:未初始化按满额算,当日按已用递减', () => {
    const inv = useInventory()
    expect(inv.smeltRemainingToday()).toBe(SMELT_DAILY_LIMIT)
    inv.smeltDay = dayNumberOf(Date.now())
    inv.smeltUsed = 2
    expect(inv.smeltRemainingToday()).toBe(SMELT_DAILY_LIMIT - 2)
  })

  it('坏档自愈:已用次数夹回上限、日号归零', () => {
    const inv = useInventory()
    inv.smeltUsed = 999
    inv.smeltDay = -5
    inv.sanitize()
    expect(inv.smeltUsed).toBeLessThanOrEqual(SMELT_DAILY_LIMIT)
    expect(inv.smeltUsed).toBeGreaterThanOrEqual(0)
    expect(inv.smeltDay).toBe(0)
  })
})
