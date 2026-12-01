import { beforeEach, describe, expect, it } from 'vitest'
import type { EquipSlot, EquipmentInstance } from '@/types'
import { freshStores } from '@/utils/test-setup'
import { profileFromLegacy } from '@/core/linggenGen'
import { HUNYUAN_CRYSTAL_ID, SIGN_MAX_LEVEL, SIGN_REQUIRE_RANK } from '@/data/sign'
import * as signService from './signService'
import { useInventory } from '@/stores/inventory'
import { usePlayer } from '@/stores/player'

// 仙品专属签名(需求 §3):仅仙品可签;签名附加固定数值;永久绑定单件、
// 不可修改不可移除;等级上限 +30。store 侧守账本与门槛,纯函数层由
// core/signService.spec 覆盖。

let seq = 0
function make(slot: EquipSlot, rank: number, over: Partial<EquipmentInstance> = {}): EquipmentInstance {
  seq += 1
  return {
    uid: `sg${seq}_${slot}`, templateId: `${slot}_t5`, qualityRank: rank,
    attack: 100, defense: 100, maxHp: 1000, speed: 0, affixes: [], createdAt: 0, tier: 5, ...over
  }
}

describe('签名:仅仙品可签', () => {
  beforeEach(() => freshStores())

  it('非仙品拒绝落签且不扣天晶', () => {
    const inv = useInventory()
    inv.addMaterial(HUNYUAN_CRYSTAL_ID, 1)
    for (const rank of [1, 2, 3, 4]) {
      const it = make('weapon', rank)
      inv.acquire(it)
      const r = inv.sign(it.uid, '甲')
      expect(r.ok, `rank${rank} 不该可签`).toBe(false)
      expect(r.reason).toContain('仙品')
      expect(inv.items.find((x) => x.uid === it.uid)!.sign).toBeUndefined()
    }
    expect(inv.materialCount(HUNYUAN_CRYSTAL_ID)).toBe(1) // 一分未扣
    expect(SIGN_REQUIRE_RANK).toBe(5)
  })

  it('仙品落签耗 1 混元天晶,level 从 1 起', () => {
    const inv = useInventory()
    const it = make('weapon', 5)
    inv.acquire(it)
    inv.addMaterial(HUNYUAN_CRYSTAL_ID, 1)
    expect(inv.sign(it.uid, '归墟').level).toBe(1)
    expect(inv.items.find((x) => x.uid === it.uid)!.sign).toEqual({ text: '归墟', level: 1 })
    expect(inv.materialCount(HUNYUAN_CRYSTAL_ID)).toBe(0)
  })

  it('天晶不足拒绝落签', () => {
    const inv = useInventory()
    const it = make('weapon', 5)
    inv.acquire(it)
    expect(inv.sign(it.uid, '甲').ok).toBe(false)
    expect(inv.items.find((x) => x.uid === it.uid)!.sign).toBeUndefined()
  })
})

describe('签名:永久绑定、不可改不可删', () => {
  beforeEach(() => freshStores())

  it('已有签名不可再次落签(文字不变)', () => {
    const inv = useInventory()
    const it = make('weapon', 5, { sign: { text: '旧', level: 3 } })
    inv.acquire(it)
    inv.addMaterial(HUNYUAN_CRYSTAL_ID, 1)
    expect(inv.sign(it.uid, '新').ok).toBe(false)
    expect(inv.items.find((x) => x.uid === it.uid)!.sign!.text).toBe('旧')
  })

  it('升阶只加等级,永不改文字', () => {
    const inv = useInventory()
    const it = make('weapon', 5)
    inv.acquire(it)
    inv.addMaterial(HUNYUAN_CRYSTAL_ID, 5)
    inv.sign(it.uid, '剑')
    inv.levelUpSign(it.uid)
    const s = inv.items.find((x) => x.uid === it.uid)!.sign!
    expect(s.text).toBe('剑')
    expect(s.level).toBe(2)
  })

  it('旧重掷/星级/传承模型已彻底移除(不自留死接口)', () => {
    const legacy = ['signOnce', 'rollSignAttrs', 'absorbOnce', 'signStarMult', 'tierFromCount', 'attrsCountOf', 'signTransferCheck']
    for (const name of legacy) {
      expect((signService as Record<string, unknown>)[name], `${name} 应已删除`).toBeUndefined()
    }
  })
})

describe('签名:等级上限 +30', () => {
  beforeEach(() => freshStores())

  it('逐级 +1,封顶后再升被拒', () => {
    const inv = useInventory()
    const it = make('weapon', 5)
    inv.acquire(it)
    inv.addMaterial(HUNYUAN_CRYSTAL_ID, SIGN_MAX_LEVEL + 5)
    inv.sign(it.uid, '甲')
    for (let i = 1; i < SIGN_MAX_LEVEL; i++) expect(inv.levelUpSign(it.uid).ok).toBe(true)
    expect(inv.items.find((x) => x.uid === it.uid)!.sign!.level).toBe(SIGN_MAX_LEVEL)
    const r = inv.levelUpSign(it.uid)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('上限')
  })

  it('无签名者不可升阶', () => {
    const inv = useInventory()
    const it = make('weapon', 5)
    inv.acquire(it)
    inv.addMaterial(HUNYUAN_CRYSTAL_ID, 1)
    expect(inv.levelUpSign(it.uid).ok).toBe(false)
  })
})

describe('签名:每级固定属性并计入唯一出口', () => {
  beforeEach(() => freshStores())

  it('+10 级签名给三维各 +10%,并入 equipMods 与 player.finalStats', () => {
    const inv = useInventory()
    const p = usePlayer()
    p.initCharacter('试法者', profileFromLegacy('wood'))
    p.major = 4 // tier5 装备方可穿
    const it = make('weapon', 5, { sign: { text: '甲', level: 10 } })
    inv.acquire(it)
    expect(inv.equip(it.uid)).toBe(true)
    expect(inv.equipMods.attackPct ?? 0).toBeCloseTo(0.1, 6)
    expect(inv.equipMods.defensePct ?? 0).toBeCloseTo(0.1, 6)
    expect(p.finalStats.mods.attackPct ?? 0).toBeGreaterThanOrEqual(0.1)
  })
})
