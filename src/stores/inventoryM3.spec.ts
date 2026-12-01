import { beforeEach, describe, expect, it } from 'vitest'
import type { EquipSlot, EquipmentInstance } from '@/types'
import { freshStores } from '@/utils/test-setup'
import type { RandomService } from '@/utils/random'
import { HUNYUAN_CRYSTAL_ID, SIGN_MAX_LEVEL } from '@/data/sign'
import { DRILL_ORE_ID, drillOreQty, maxHoles } from '@/core/gems'
import { CRAFT_ID } from '@/core/craft'
import { useLore } from '@/stores/lore'
import { useInventory, ENHANCE_MAX_LEVEL } from './inventory'
import { useAdventure } from './adventure'
import { usePlayer } from './player'
import { useResources } from './resources'

// M3 装备系统 store 侧:强化 +50 上限、仙品签名(落签/升阶)、手动打孔、分解产天晶。
// 纯函数层已由 core/signService.spec 覆盖,这里守 store 的原子性与账本。

let seq = 0
/** 直接构造合法器件(不依赖随机生成器,槽位/品质可控) */
function make(slot: EquipSlot, over: Partial<EquipmentInstance> = {}): EquipmentInstance {
  seq += 1
  return {
    uid: `u${seq}_${slot}`, templateId: `${slot}_t5`, qualityRank: 5,
    attack: 100, defense: 100, maxHp: 1000, speed: 0, affixes: [], createdAt: 0, ...over
  }
}

/** 定死随机源:next() 返回给定值 —— 打孔判定只读它 */
function rngWith(next: number): RandomService {
  return {
    next: () => next,
    chance: () => false,
    float: (lo: number, hi: number) => (lo + hi) / 2,
    int: () => 0,
    pick: <T>(arr: readonly T[]): T => arr[0],
    weighted: <T>(arr: readonly T[]): T => arr[0]
  }
}

describe('强化上限 +50(store)', () => {
  beforeEach(() => freshStores())

  it('未达上限可强化,投入账本 +1', () => {
    const inv = useInventory()
    const res = useResources()
    const it = make('weapon')
    inv.acquire(it)
    res.addDust(99999)
    res.spiritStone = { m: 9, e: 9 }
    expect(inv.enhance(it.uid).ok).toBe(true)
    expect(inv.items.find((x) => x.uid === it.uid)!.invested!.times).toBe(1)
  })

  it('已达 +50 拒绝,且不扣料', () => {
    const inv = useInventory()
    const res = useResources()
    const it = make('weapon', { invested: { dust: 0, stone: 0, times: ENHANCE_MAX_LEVEL } })
    inv.acquire(it)
    res.addDust(99999)
    res.spiritStone = { m: 9, e: 9 }
    const r = inv.enhance(it.uid)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('上限')
    expect(res.dust).toBe(99999)
  })

  it('强化与淬炼解耦:强化不改 temper', () => {
    const inv = useInventory()
    const res = useResources()
    const it = make('weapon', { temper: 7 })
    inv.acquire(it)
    res.addDust(99999)
    res.spiritStone = { m: 9, e: 9 }
    inv.enhance(it.uid)
    expect(inv.items.find((x) => x.uid === it.uid)!.temper).toBe(7)
  })
})

describe('仙品签名(store)', () => {
  beforeEach(() => freshStores())

  it('非仙品拒绝落签,不扣天晶', () => {
    const inv = useInventory()
    const it = make('weapon', { qualityRank: 3 })
    inv.acquire(it)
    inv.addMaterial(HUNYUAN_CRYSTAL_ID, 1)
    const r = inv.sign(it.uid, '甲')
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('仙品')
    expect(inv.materialCount(HUNYUAN_CRYSTAL_ID)).toBe(1)
    expect(inv.items.find((x) => x.uid === it.uid)!.sign).toBeUndefined()
  })

  it('仙品落签耗 1 混元天晶,level 从 1 起', () => {
    const inv = useInventory()
    const it = make('weapon', { qualityRank: 5 })
    inv.acquire(it)
    inv.addMaterial(HUNYUAN_CRYSTAL_ID, 1)
    const r = inv.sign(it.uid, '归墟')
    expect(r.ok).toBe(true)
    expect(r.level).toBe(1)
    expect(inv.items.find((x) => x.uid === it.uid)!.sign).toEqual({ text: '归墟', level: 1 })
    expect(inv.materialCount(HUNYUAN_CRYSTAL_ID)).toBe(0)
  })

  it('天晶不足拒绝,不落签名', () => {
    const inv = useInventory()
    const it = make('weapon', { qualityRank: 5 })
    inv.acquire(it)
    expect(inv.sign(it.uid, '甲').ok).toBe(false)
    expect(inv.items.find((x) => x.uid === it.uid)!.sign).toBeUndefined()
  })

  it('已有签名不可再签(不可改不可删)', () => {
    const inv = useInventory()
    const it = make('weapon', { qualityRank: 5, sign: { text: '旧', level: 3 } })
    inv.acquire(it)
    inv.addMaterial(HUNYUAN_CRYSTAL_ID, 1)
    expect(inv.sign(it.uid, '新').ok).toBe(false)
    expect(inv.items.find((x) => x.uid === it.uid)!.sign!.text).toBe('旧')
  })

  it('已问得东头土贡可记器铭,仍只扣 1 颗天晶', () => {
    const inv = useInventory()
    const adv = useAdventure()
    const it = make('weapon', { qualityRank: 5 })
    inv.acquire(it)
    inv.addMaterial(HUNYUAN_CRYSTAL_ID, 1)
    adv.postTributes = { r_dongtou: HUNYUAN_CRYSTAL_ID }
    const r = inv.sign(it.uid, '归墟', 'r_dongtou')
    expect(r.ok).toBe(true)
    expect(inv.items.find((x) => x.uid === it.uid)!.sign).toEqual({
      text: '归墟',
      level: 1,
      inscription: { regionId: 'r_dongtou', materialId: HUNYUAN_CRYSTAL_ID }
    })
    expect(inv.materialCount(HUNYUAN_CRYSTAL_ID)).toBe(0)
  })

  it('未问得东头土贡时拒绝记器铭,不扣天晶、不落签名', () => {
    const inv = useInventory()
    const it = make('weapon', { qualityRank: 5 })
    inv.acquire(it)
    inv.addMaterial(HUNYUAN_CRYSTAL_ID, 1)
    const r = inv.sign(it.uid, '甲', 'r_dongtou')
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('尚未问得')
    expect(inv.materialCount(HUNYUAN_CRYSTAL_ID)).toBe(1)
    expect(inv.items.find((x) => x.uid === it.uid)!.sign).toBeUndefined()
  })

  it('器铭随升阶保留,不改变每级 +1% 口径', () => {
    const inv = useInventory()
    const adv = useAdventure()
    const it = make('weapon', { qualityRank: 5 })
    inv.acquire(it)
    inv.addMaterial(HUNYUAN_CRYSTAL_ID, 3)
    adv.postTributes = { r_dongtou: HUNYUAN_CRYSTAL_ID }
    inv.sign(it.uid, '甲', 'r_dongtou')
    expect(inv.levelUpSign(it.uid).ok).toBe(true)
    expect(inv.items.find((x) => x.uid === it.uid)!.sign).toEqual({
      text: '甲',
      level: 2,
      inscription: { regionId: 'r_dongtou', materialId: HUNYUAN_CRYSTAL_ID }
    })
  })

  it('升阶耗天晶逐级 +1,封顶 +30', () => {
    const inv = useInventory()
    const it = make('weapon', { qualityRank: 5 })
    inv.acquire(it)
    inv.addMaterial(HUNYUAN_CRYSTAL_ID, 5)
    inv.sign(it.uid, '甲')
    expect(inv.levelUpSign(it.uid).level).toBe(2)
    expect(inv.materialCount(HUNYUAN_CRYSTAL_ID)).toBe(3)

    const maxed = make('robe', { qualityRank: 5, sign: { text: '满', level: SIGN_MAX_LEVEL } })
    inv.acquire(maxed)
    const r = inv.levelUpSign(maxed.uid)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('上限')
  })

  it('签名属性计入 equipMods 唯一出口', () => {
    const inv = useInventory()
    const player = usePlayer()
    player.major = 4 // tier5 装备方可穿
    const it = make('weapon', { sign: { text: '甲', level: 10 } })
    inv.acquire(it)
    inv.equip(it.uid)
    expect(inv.equipMods.attackPct ?? 0).toBeCloseTo(0.1, 6)
  })
})

describe('铭纹技艺放大签名数值(零级完全中性)', () => {
  beforeEach(() => freshStores())

  it('零级 = 无技艺基线;满级等比放大', () => {
    const inv = useInventory()
    const lore = useLore()
    const player = usePlayer()
    player.major = 4
    const it = make('weapon', { sign: { text: '甲', level: 10 } })
    inv.acquire(it)
    inv.equip(it.uid)
    lore.crafts = {}
    const base = inv.equipMods.attackPct ?? 0
    expect(base).toBeCloseTo(0.1, 6)
    lore.crafts = { [CRAFT_ID.mingwen]: 100 }
    expect(inv.equipMods.attackPct ?? 0).toBeCloseTo(0.11, 6)
  })
})

describe('手动打孔(store)', () => {
  beforeEach(() => freshStores())

  it('成功增孔;失败矿石照扣、孔不增', () => {
    const inv = useInventory()
    const it = make('weapon', { qualityRank: 5 })
    inv.acquire(it)
    inv.addMaterial(DRILL_ORE_ID, 20)
    expect(inv.drill(it.uid, rngWith(0)).ok).toBe(true) // 0 < 0.6 → 成功
    expect(inv.items.find((x) => x.uid === it.uid)!.holes).toBe(1)

    const before = inv.materialCount(DRILL_ORE_ID)
    expect(inv.drill(it.uid, rngWith(1)).ok).toBe(false) // 1 >= 0.6 → 失败
    expect(inv.materialCount(DRILL_ORE_ID)).toBe(before - drillOreQty(5))
    expect(inv.items.find((x) => x.uid === it.uid)!.holes).toBe(1)
  })

  it('矿石不足拒绝', () => {
    const inv = useInventory()
    const it = make('weapon')
    inv.acquire(it)
    expect(inv.drill(it.uid, rngWith(0)).ok).toBe(false)
    expect(inv.items.find((x) => x.uid === it.uid)!.holes ?? 0).toBe(0)
  })

  it('已打满孔拒绝', () => {
    const inv = useInventory()
    const it = make('weapon', { qualityRank: 1, holes: maxHoles(1) })
    inv.acquire(it)
    inv.addMaterial(DRILL_ORE_ID, 20)
    const r = inv.drill(it.uid, rngWith(0))
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('打满')
  })
})

describe('分解产混元天晶(store)', () => {
  beforeEach(() => freshStores())

  it('仅极品(rank4)给 1 颗;仙品与上品不给', () => {
    const inv = useInventory()
    const fine = make('weapon', { qualityRank: 4 })
    const immortal = make('robe', { qualityRank: 5 })
    const good = make('hat', { qualityRank: 3 })
    inv.acquire(fine)
    inv.acquire(immortal)
    inv.acquire(good)
    inv.salvage(fine.uid)
    inv.salvage(immortal.uid)
    inv.salvage(good.uid)
    expect(inv.materialCount(HUNYUAN_CRYSTAL_ID)).toBe(1)
  })
})
