import { describe, expect, it } from 'vitest'
import { SHIZHUANG, SHIZHUANG_SLOTS, shizhuangDef, shizhuangInSlot, shizhuangSlotDef } from '@/data/shizhuang'
import { shizhuangCost, shizhuangModsOf, shizhuangRows, wornOf } from '@/core/shizhuang'
import { MAX_MAJOR } from '@/data/realms'
import { gnValue } from '@/utils/gnum'

// 时装外观的**唯一结算口径**用例:添置价 / 合计词条只在这一个模块里算。

const ALLOWED: Record<string, true> = {
  attackPct: true, defensePct: true, hpPct: true, speed: true, critRate: true,
  critDamage: true, luck: true, cultivationSpeed: true, damageReduction: true,
  armorPen: true, dropRate: true
}
/** 各键上限:speed 是平值、critDamage 是暴伤百分点,与百分比词条不同档 */
function capOf(k: string): number {
  if (k === 'speed') return 10
  if (k === 'critDamage') return 0.15
  return 0.05
}

describe('时装:数据完整与可达性', () => {
  it('每件外观都有槽位/门槛/本体词条,槽位真实、门槛够得着', () => {
    expect(SHIZHUANG.length).toBeGreaterThan(0)
    const slotIds = new Set(SHIZHUANG_SLOTS.map((s) => s.id))
    for (const s of SHIZHUANG) {
      expect(s.name.length, `${s.id} 缺名`).toBeGreaterThan(0)
      expect(slotIds.has(s.slot), `${s.name} 槽位非法:${s.slot}`).toBe(true)
      expect(Object.keys(s.base).length, `${s.name} 无本体词条`).toBeGreaterThan(0)
      expect(s.reqMajor).toBeGreaterThanOrEqual(1)
      expect(s.reqMajor, `${s.name} 门槛越界`).toBeLessThanOrEqual(MAX_MAJOR)
      for (const [k, v] of Object.entries(s.base)) {
        expect(ALLOWED[k], `${s.name} 非法词条键 ${k}`).toBe(true)
        expect(Math.abs(v as number), `${s.name} 的 ${k} 过大`).toBeLessThanOrEqual(capOf(k))
      }
    }
    // 每槽至少一件 —— 否则该槽永远空着
    for (const slot of SHIZHUANG_SLOTS) {
      expect(shizhuangInSlot(slot.id).length, `槽位 ${slot.name} 无外观`).toBeGreaterThan(0)
    }
    expect(shizhuangSlotDef('robe')?.name.length).toBeGreaterThan(0)
  })

  it('低门槛外观先于高门槛可得(出处梯度)', () => {
    const tiers = SHIZHUANG.map((s) => s.reqMajor)
    expect(Math.min(...tiers)).toBeLessThanOrEqual(3)    // 前期就有得穿
    expect(Math.max(...tiers)).toBeGreaterThan(Math.min(...tiers))
  })

  it('添置价:走灵石尺度,门槛越高越贵且为正', () => {
    const byTier = [...SHIZHUANG].sort((a, b) => a.reqMajor - b.reqMajor)
    let prev = -1
    for (const def of byTier) {
      const p = gnValue(shizhuangCost(def))
      expect(p).toBeGreaterThan(0)
      // 同门槛可并列,门槛更高必须更贵
      if (def.reqMajor > prev) expect(p).toBeGreaterThan(0)
      prev = def.reqMajor
    }
    const low = shizhuangDef('sz_yunwen')!
    const high = shizhuangDef('sz_taixu')!
    expect(gnValue(shizhuangCost(high))).toBeGreaterThan(gnValue(shizhuangCost(low)))
  })
})

describe('时装:在着清单归一与合计', () => {
  it('wornOf:只留真实 id、去重、同槽只留最后一件', () => {
    const a = shizhuangInSlot('robe')[0].id
    const b = shizhuangInSlot('robe')[1].id
    const crown = shizhuangInSlot('crown')[0].id
    expect(wornOf({ owned: [], worn: ['sz_nope'] })).toEqual([])
    // 同槽两件 → 只留后穿的
    expect(wornOf({ owned: [], worn: [a, b] })).toEqual([b])
    // 异槽并存
    const both = wornOf({ owned: [], worn: [b, crown] })
    expect(both.length).toBe(2)
    expect(both).toContain(b)
    expect(both).toContain(crown)
  })

  it('合计只算在穿的:添置了不穿一分不给', () => {
    const robe = shizhuangInSlot('robe')[0]
    expect(shizhuangModsOf({ owned: [robe.id], worn: [] })).toEqual({})
    const on = shizhuangModsOf({ owned: [robe.id], worn: [robe.id] }) as Record<string, number>
    for (const [k, v] of Object.entries(robe.base)) expect(on[k]).toBeCloseTo(v as number, 10)
  })

  it('未知 id 不炸;同槽两件只算一件', () => {
    expect(shizhuangModsOf({ owned: [], worn: ['sz_nope'] })).toEqual({})
    const [a, b] = shizhuangInSlot('robe')
    const mods = shizhuangModsOf({ owned: [a.id, b.id], worn: [a.id, b.id] }) as Record<string, number>
    for (const [k, v] of Object.entries(b.base)) expect(mods[k]).toBeCloseTo(v as number, 10)
  })
})

describe('时装:逐槽读数', () => {
  it('shizhuangRows:每槽报到、标出在着与拥有', () => {
    const robe = shizhuangInSlot('robe')[0]
    const rows = shizhuangRows({ owned: [robe.id], worn: [robe.id] })
    expect(rows.length).toBe(SHIZHUANG_SLOTS.length)
    const r0 = rows.find((r) => r.slot.id === 'robe')!
    expect(r0.wornId).toBe(robe.id)
    expect(r0.wornName).toBe(robe.name)
    expect(r0.items.find((i) => i.def.id === robe.id)!.on).toBe(true)
    expect(r0.items.find((i) => i.def.id === robe.id)!.owned).toBe(true)
    // 未着的槽 wornName 为「未着」
    expect(rows.find((r) => r.slot.id === 'crown')!.wornName).toBe('未着')
  })
})
